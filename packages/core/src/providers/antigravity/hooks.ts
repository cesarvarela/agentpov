import { readText } from "../../kernel/run.js";
import { isRecord, parseLenientJson } from "../../kernel/json.js";
import { tidy } from "../../kernel/paths.js";
import { type ConfigLayer } from "../../kernel/types.js";
import type { AntigravityHookEntry, AntigravityHookSource } from "./types.js";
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

const AGY_EVENT_SET = new Set<string>(AGY_EVENTS);
const EDIT_EVENTS = new Set(["PreToolUse", "PostToolUse"]);
/** Antigravity CLI and IDE file-editing tool names. */
const AGY_EDIT_TOOLS = [
  "edit_file",
  "write_file",
  "replace_file_content",
  "multi_replace_file_content",
  "write_to_file",
];

/**
 * Would this Antigravity hook fire when editing/writing a file?
 * Empty or `*` matcher matches all tools; otherwise matches against
 * Antigravity's file-editing tools as a pipe list or anchored regex.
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
    return AGY_EDIT_TOOLS.some((tool) => pattern.test(tool));
  } catch {
    return false;
  }
}

interface AgyHookOrigin {
  path: string;
  layer: ConfigLayer;
  source?: AntigravityHookSource;
  plugin?: string;
  requiresTrust?: boolean;
}

function readHandler(
  run: AgyRun,
  filePath: string,
  groupName: string,
  event: string,
  raw: Record<string, unknown>,
): { type: string; command: string; timeoutSeconds?: number } | null {
  const type = typeof raw["type"] === "string" ? raw["type"] : "command";
  if (type !== "command") {
    run.diagnostics.push(
      `${filePath}: hook "${groupName}".${event} uses unsupported type "${type}" (Antigravity supports only "command")`,
    );
    return null;
  }
  const command = typeof raw["command"] === "string" ? raw["command"].trim() : "";
  if (command.length === 0) {
    run.diagnostics.push(
      `${filePath}: hook "${groupName}".${event} handler is missing a command`,
    );
    return null;
  }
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
 *
 * Note: per Antigravity's hooks spec, `PLUGIN_ROOT` and `PLUGIN_DATA` are
 * passed as environment variables at runtime and are NOT textually substituted
 * into `command`.
 */
async function readAgyHooksFile(
  run: AgyRun,
  origin: AgyHookOrigin,
): Promise<AntigravityHookEntry[]> {
  const clean = tidy(run.p, origin.path);
  const raw = await readText(run, clean);
  if (raw === null) return [];

  const parsed = parseLenientJson(raw);
  if (!isRecord(parsed)) {
    run.diagnostics.push(`${clean}: invalid JSON in hooks.json`);
    return [];
  }

  const out: AntigravityHookEntry[] = [];
  for (const [groupName, rawGroup] of Object.entries(parsed)) {
    if (!isRecord(rawGroup)) {
      run.diagnostics.push(`${clean}: hook entry "${groupName}" is not an object`);
      continue;
    }
    const disabled =
      rawGroup["enabled"] === false
        ? `disabled in ${run.p.basename(clean)} ("${groupName}".enabled: false)`
        : undefined;
    const note = origin.requiresTrust
      ? `hook "${groupName}" · requires workspace trust`
      : `hook "${groupName}"`;

    for (const [key, value] of Object.entries(rawGroup)) {
      if (key === "enabled") continue;
      if (!AGY_EVENT_SET.has(key)) {
        run.diagnostics.push(`${clean}: hook "${groupName}" has unknown event "${key}"`);
        continue;
      }
      if (!Array.isArray(value)) {
        run.diagnostics.push(`${clean}: hook "${groupName}".${key} is not a list`);
        continue;
      }

      for (const item of value) {
        if (!isRecord(item)) {
          run.diagnostics.push(`${clean}: hook "${groupName}".${key} contains a non-object entry`);
          continue;
        }

        // Grouped form (`PreToolUse`, `PostToolUse`, or flat events written grouped).
        if (Array.isArray(item["hooks"])) {
          const matcher =
            typeof item["matcher"] === "string" ? item["matcher"] : undefined;
          for (const rawHandler of item["hooks"]) {
            if (!isRecord(rawHandler)) {
              run.diagnostics.push(
                `${clean}: hook "${groupName}".${key} contains a non-object handler`,
              );
              continue;
            }
            const h = readHandler(run, clean, groupName, key, rawHandler);
            if (!h) continue;
            out.push({
              path: clean,
              layer: origin.layer,
              event: key,
              ...(matcher !== undefined ? { matcher } : {}),
              command: h.command,
              type: h.type,
              ...(h.timeoutSeconds !== undefined
                ? { timeoutSeconds: h.timeoutSeconds }
                : {}),
              firesOnEdit: agyFiresOnEdit(key, matcher),
              ...(origin.source ? { source: origin.source } : {}),
              ...(origin.plugin ? { plugin: origin.plugin } : {}),
              owner: groupName,
              note,
              ...(disabled ? { disabled } : {}),
            });
          }
          continue;
        }

        // Flat handler form (`SessionStart`, `PreInvocation`, `PostInvocation`, `Stop`).
        const h = readHandler(run, clean, groupName, key, item);
        if (!h) continue;
        out.push({
          path: clean,
          layer: origin.layer,
          event: key,
          command: h.command,
          type: h.type,
          ...(h.timeoutSeconds !== undefined
            ? { timeoutSeconds: h.timeoutSeconds }
            : {}),
          firesOnEdit: agyFiresOnEdit(key, undefined),
          ...(origin.source ? { source: origin.source } : {}),
          ...(origin.plugin ? { plugin: origin.plugin } : {}),
          owner: groupName,
          note,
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
 * - Workspace and parent `.agents/hooks.json` up to `gitRoot` (require workspace trust)
 * - Personal repo folder `.agents/hooks.json` (require workspace trust)
 * - Enabled plugin `<plugin>/hooks.json`
 */
export async function collectAgyHooks(
  run: AgyRun,
  plugins: LoadedAgyPlugin[],
): Promise<AntigravityHookEntry[]> {
  const out: AntigravityHookEntry[] = [];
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

  // 2. Ancestors top-down to workspace (project hooks load only in trusted folders).
  for (const dir of [...run.workspaceDirs].reverse()) {
    for (const dotDir of await dotDirsIn(run, dir)) {
      await load({
        path: run.p.join(dotDir, "hooks.json"),
        layer: "project",
        requiresTrust: true,
      });
    }
  }

  // 3. Personal folder in a shared repo.
  if (run.personalRepoDir) {
    for (const dotDir of await dotDirsIn(run, run.personalRepoDir)) {
      await load({
        path: run.p.join(dotDir, "hooks.json"),
        layer: "local",
        requiresTrust: true,
      });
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
      requiresTrust: plugin.entry.layer === "project" || plugin.entry.layer === "local",
    });
  }

  return out;
}
