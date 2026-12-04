import { readText } from "../../kernel/run.js";
import { isRecord, parseLenientJson } from "../../kernel/json.js";
import { tidy } from "../../kernel/paths.js";
import { type ConfigLayer } from "../../kernel/types.js";
import type { GrokBuildHookEntry, GrokBuildHookSource } from "./types.js";
import { type LoadedGrokPlugin } from "./plugins.js";
import { managedHooksPath, type GrokRun } from "./paths.js";

const EDIT_TOOLS = ["Write", "TabWrite", "Edit", "StrReplace"];

/**
 * Hooks from every file Grok Build reads, highest precedence first:
 * enterprise `hooks.json`, the project's `.cursor/hooks.json`, then
 * `~/.cursor/hooks.json`. All of them run; a later file does not replace an
 * earlier one. Local plugin hooks are included after those.
 *
 * Team hooks live in the dashboard and are not on disk.
 */
export async function collectGrokHooks(
  run: GrokRun,
  plugins: LoadedGrokPlugin[],
): Promise<GrokBuildHookEntry[]> {
  const out: GrokBuildHookEntry[] = [];
  await readHookFile(run, managedHooksPath(run.platform), "managed", "settings", out);
  await readHookFile(
    run,
    run.p.join(run.projectRoot, ".cursor", "hooks.json"),
    "project",
    "settings",
    out,
  );
  await readHookFile(run, run.p.join(run.cursorHome, "hooks.json"), "user", "settings", out);

  for (const plugin of plugins) {
    for (const file of plugin.hookFiles) {
      await readHookFile(run, file, "user", "plugin", out, plugin.entry.name);
    }
    if (plugin.inlineHooks !== undefined) {
      parseHookBody(
        run,
        plugin.inlineHooks,
        plugin.entry.path,
        "user",
        "plugin",
        out,
        plugin.entry.name,
      );
    }
  }
  return out;
}

async function readHookFile(
  run: GrokRun,
  path: string,
  layer: ConfigLayer,
  source: GrokBuildHookSource,
  out: GrokBuildHookEntry[],
  plugin?: string,
): Promise<void> {
  const raw = await readText(run, path);
  if (raw === null) return;
  const parsed = parseLenientJson(raw);
  const file = tidy(run.p, path);
  if (parsed === undefined) {
    run.diagnostics.push(`${file}: invalid JSON in hooks file`);
    return;
  }
  parseHookBody(run, parsed, file, layer, source, out, plugin);
}

function parseHookBody(
  run: GrokRun,
  parsed: unknown,
  path: string,
  layer: ConfigLayer,
  source: GrokBuildHookSource,
  out: GrokBuildHookEntry[],
  plugin?: string,
): void {
  if (!isRecord(parsed) || !isRecord(parsed["hooks"])) {
    run.diagnostics.push(`${path}: hooks file has no hooks object`);
    return;
  }
  const hooks = parsed["hooks"];
  for (const [event, value] of Object.entries(hooks)) {
    if (!Array.isArray(value)) {
      run.diagnostics.push(`${path}: hook event ${event} is not a list`);
      continue;
    }
    for (const handler of value) {
      const entry = hookEntry(path, layer, source, event, handler, plugin);
      if (entry) out.push(entry);
      else run.diagnostics.push(`${path}: a ${event} hook has no command or prompt`);
    }
  }
}

function hookEntry(
  path: string,
  layer: ConfigLayer,
  source: GrokBuildHookSource,
  event: string,
  handler: unknown,
  plugin?: string,
): GrokBuildHookEntry | null {
  if (!isRecord(handler)) return null;
  const type = typeof handler["type"] === "string" ? handler["type"] : undefined;
  const command = typeof handler["command"] === "string" ? handler["command"] : undefined;
  const prompt = typeof handler["prompt"] === "string" ? handler["prompt"] : undefined;
  const body = command ?? prompt;
  if (!body || body.trim().length === 0) return null;
  const matcher = typeof handler["matcher"] === "string" ? handler["matcher"] : undefined;
  const timeout = typeof handler["timeout"] === "number" ? handler["timeout"] : undefined;
  const notes: string[] = [];
  if (handler["failClosed"] === true) notes.push("fails closed");
  if (typeof handler["model"] === "string" && handler["model"].length > 0) {
    notes.push(`model ${handler["model"]}`);
  }
  return {
    path,
    layer,
    event,
    ...(matcher ? { matcher } : {}),
    command: body,
    ...(type ? { type } : prompt && !command ? { type: "prompt" } : {}),
    ...(timeout !== undefined ? { timeoutSeconds: timeout } : {}),
    firesOnEdit: firesOnEdit(event, matcher),
    source,
    ...(plugin ? { plugin } : {}),
    ...(notes.length > 0 ? { note: notes.join("; ") } : {}),
  };
}

function firesOnEdit(event: string, matcher: string | undefined): boolean {
  if (event !== "afterFileEdit" && event !== "afterTabFileEdit" && event !== "preToolUse" && event !== "postToolUse" && event !== "postToolUseFailure") {
    return false;
  }
  if (!matcher || matcher.trim().length === 0) return true;
  let expression: RegExp;
  try {
    expression = new RegExp(matcher);
  } catch {
    return false;
  }
  return EDIT_TOOLS.some((tool) => expression.test(tool));
}
