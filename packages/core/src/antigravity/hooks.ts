import { readText } from "../context.js";
import { isRecord, parseLenientJson } from "../json.js";
import { tidy } from "../paths.js";
import { type ConfigLayer, type HookEntry, type HookSource } from "../types.js";
import { dotDirsIn, type AgyRun } from "./paths.js";
import { type LoadedAgyPlugin } from "./plugins.js";

/** Antigravity lifecycle events supported in `hooks.json`. */
const AGY_EVENTS = [
  "SessionStart",
  "PreToolUse",
  "PostToolUse",
  "PreInvocation",
  "PostInvocation",
  "Stop",
] as const;

const EDIT_EVENTS = new Set(["PreToolUse", "PostToolUse"]);
/** Antigravity's active file-editing tool names (matchers compare verbatim). */
const AGY_EDIT_TOOLS = ["edit_file", "write_file"];

/**
 * Would this Antigravity hook fire when editing/writing a file?
 * Empty or `*` matcher matches all tools; otherwise matches against
 * `edit_file` / `write_file` as pipe list or regex.
 */
export function agyFiresOnEdit(
  event: string,
  matcher: string | undefined,
): boolean {
  if (!EDIT_EVENTS.has(event)) return false;
  const value = matcher?.trim() ?? "";
  if (value.length === 0 || value === "*") return true;

  const parts = value.split("|").map((part) => part.trim());
  if (parts.some((part) => AGY_EDIT_TOOLS.includes(part))) return true;

  try {
    const pattern = new RegExp(`^(?:${value})$`);
    const partial = new RegExp(value);
    return AGY_EDIT_TOOLS.some((tool) => pattern.test(tool) || partial.test(tool));
  } catch {
    return false;
  }
}

interface AgyHookOrigin {
  path: string;
  layer: ConfigLayer;
  source?: HookSource;
  plugin?: string;
}

function readHandler(
  raw: Record<string, unknown>,
): { type: string; command: string; timeoutSeconds?: number } | null {
  const type = typeof raw["type"] === "string" ? raw["type"] : "command";
  const command = typeof raw["command"] === "string" ? raw["command"] : undefined;
  if (!command) return null;
  const timeout = raw["timeout"];
  return {
    type,
    command,
    ...(typeof timeout === "number" && Number.isFinite(timeout)
      ? { timeoutSeconds: timeout }
      : {}),
  };
}

/**
 * Parses an Antigravity `hooks.json` file:
 * `{ [hookName]: { enabled?: boolean, PreToolUse?: [{ matcher, hooks: [...] }], Stop?: [{ type, command, timeout }], ... } }`.
 */
async function readAgyHooksFile(
  run: AgyRun,
  origin: AgyHookOrigin,
): Promise<HookEntry[]> {
  const clean = tidy(run.p, origin.path);
  const raw = await readText(run, clean);
  if (raw === null) return [];

  const parsed = parseLenientJson(raw);
  if (!isRecord(parsed)) {
    run.diagnostics.push(`${clean}: invalid JSON in hooks.json`);
    return [];
  }

  const out: HookEntry[] = [];
  for (const [groupName, rawGroup] of Object.entries(parsed)) {
    if (!isRecord(rawGroup)) continue;
    const disabled =
      rawGroup["enabled"] === false
        ? `disabled in ${run.p.basename(clean)} ("${groupName}".enabled: false)`
        : undefined;

    for (const event of AGY_EVENTS) {
      const eventItems = rawGroup[event];
      if (!Array.isArray(eventItems)) continue;

      for (const item of eventItems) {
        if (!isRecord(item)) continue;

        // Grouped form (`PreToolUse`, `PostToolUse`, or flat events written grouped).
        if (Array.isArray(item["hooks"])) {
          const matcher =
            typeof item["matcher"] === "string" ? item["matcher"] : undefined;
          for (const rawHandler of item["hooks"]) {
            if (!isRecord(rawHandler)) continue;
            const h = readHandler(rawHandler);
            if (!h) continue;
            out.push({
              path: clean,
              layer: origin.layer,
              event,
              ...(matcher !== undefined ? { matcher } : {}),
              command: h.command,
              type: h.type,
              ...(h.timeoutSeconds !== undefined
                ? { timeoutSeconds: h.timeoutSeconds }
                : {}),
              firesOnEdit: agyFiresOnEdit(event, matcher),
              ...(origin.source ? { source: origin.source } : {}),
              ...(origin.plugin ? { plugin: origin.plugin } : {}),
              owner: groupName,
              note: `hook "${groupName}"`,
              ...(disabled ? { disabled } : {}),
            });
          }
          continue;
        }

        // Flat handler form (`SessionStart`, `PreInvocation`, `PostInvocation`, `Stop`).
        const h = readHandler(item);
        if (!h) continue;
        out.push({
          path: clean,
          layer: origin.layer,
          event,
          command: h.command,
          type: h.type,
          ...(h.timeoutSeconds !== undefined
            ? { timeoutSeconds: h.timeoutSeconds }
            : {}),
          firesOnEdit: agyFiresOnEdit(event, undefined),
          ...(origin.source ? { source: origin.source } : {}),
          ...(origin.plugin ? { plugin: origin.plugin } : {}),
          owner: groupName,
          note: `hook "${groupName}"`,
          ...(disabled ? { disabled } : {}),
        });
      }
    }
  }
  return out;
}

/**
 * Collects all Antigravity lifecycle hooks from:
 * - Global `~/.gemini/config/hooks.json`
 * - Workspace and parent `.agents/hooks.json` up to `gitRoot`
 * - Personal repo folder `.agents/hooks.json`
 * - Enabled plugin `<plugin>/hooks.json`
 */
export async function collectAgyHooks(
  run: AgyRun,
  plugins: LoadedAgyPlugin[],
): Promise<HookEntry[]> {
  const out: HookEntry[] = [];
  const seenFiles = new Set<string>();

  const load = async (origin: AgyHookOrigin): Promise<void> => {
    const key = tidy(run.p, origin.path);
    if (seenFiles.has(key)) return;
    seenFiles.add(key);
    out.push(...(await readAgyHooksFile(run, origin)));
  };

  // 1. Global `~/.gemini/config/hooks.json`.
  await load({
    path: run.p.join(run.globalConfigDir, "hooks.json"),
    layer: "user",
  });

  // 2. Ancestors top-down to workspace.
  for (const dir of [...run.workspaceDirs].reverse()) {
    for (const dotDir of await dotDirsIn(run, dir)) {
      await load({ path: run.p.join(dotDir, "hooks.json"), layer: "project" });
    }
  }

  // 3. Personal folder in a shared repo.
  if (run.personalRepoDir) {
    for (const dotDir of await dotDirsIn(run, run.personalRepoDir)) {
      await load({ path: run.p.join(dotDir, "hooks.json"), layer: "local" });
    }
  }

  // 4. Enabled plugins (`<plugin>/hooks.json` at plugin root only, per docs).
  for (const plugin of plugins) {
    if (!plugin.entry.enabled) continue;
    await load({
      path: run.p.join(plugin.root, "hooks.json"),
      layer: plugin.entry.layer,
      source: "plugin",
      plugin: plugin.entry.name,
    });
  }

  return out;
}
