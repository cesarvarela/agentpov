import { listDir, readText } from "../../kernel/run.js";
import { isRecord, parseLenientJson } from "../../kernel/json.js";
import { tidy } from "../../kernel/paths.js";
import type { GrokBuildPluginEntry } from "./types.js";
import { type GrokRun } from "./paths.js";

const RULE_EXT = new Set([".md", ".mdc", ".markdown"]);
const TEXT_EXT = new Set([".md", ".mdc", ".markdown", ".txt"]);

/**
 * A plugin found in `~/.cursor/plugins/local/<name>/`. Marketplace installs
 * are not modeled: they are not a stable directory this resolver can read.
 * Local plugins load only when local plugin imports are allowed; the toggle
 * is not on disk, so a found plugin is listed as enabled and the reason says so.
 */
export interface LoadedGrokPlugin {
  entry: GrokBuildPluginEntry;
  root: string;
  skillFiles: string[];
  ruleFiles: string[];
  agentFiles: string[];
  commandFiles: string[];
  hookFiles: string[];
  mcpFiles: string[];
  inlineHooks?: unknown;
  inlineMcp?: unknown;
}

export async function collectGrokPlugins(run: GrokRun): Promise<LoadedGrokPlugin[]> {
  const root = run.p.join(run.cursorHome, "plugins", "local");
  const entries = await listDir(run, root);
  const out: LoadedGrokPlugin[] = [];
  for (const entry of entries.sort((a, b) => a.name.localeCompare(b.name))) {
    if (!entry.isDirectory || entry.name.startsWith(".")) continue;
    const pluginRoot = tidy(run.p, run.p.join(root, entry.name));
    const loaded = await loadPlugin(run, pluginRoot, entry.name);
    if (loaded) out.push(loaded);
  }
  return out;
}

async function loadPlugin(
  run: GrokRun,
  pluginRoot: string,
  dirName: string,
): Promise<LoadedGrokPlugin | null> {
  const cursorManifest = run.p.join(pluginRoot, ".cursor-plugin", "plugin.json");
  const agentManifest = run.p.join(pluginRoot, "plugin.json");
  const manifestPath = (await readText(run, cursorManifest)) !== null ? cursorManifest : agentManifest;
  const raw = await readText(run, manifestPath);
  if (raw === null) return null;
  const parsed = parseLenientJson(raw);
  if (!isRecord(parsed)) {
    run.diagnostics.push(`${manifestPath}: invalid plugin manifest`);
    return null;
  }

  const name = typeof parsed["name"] === "string" && parsed["name"].trim().length > 0
    ? parsed["name"].trim()
    : dirName;
  const version = typeof parsed["version"] === "string" ? parsed["version"] : undefined;
  const description = typeof parsed["description"] === "string" ? parsed["description"] : undefined;

  const skills = await componentFiles(run, pluginRoot, parsed["skills"], "skills", "skill");
  const rules = await componentFiles(run, pluginRoot, parsed["rules"], "rules", "rule");
  const agents = await componentFiles(run, pluginRoot, parsed["agents"], "agents", "agent");
  const commands = await componentFiles(run, pluginRoot, parsed["commands"], "commands", "command");
  const hooks = await componentFiles(run, pluginRoot, parsed["hooks"], run.p.join("hooks", "hooks.json"), "hook");
  const mcp = await componentFiles(run, pluginRoot, parsed["mcpServers"], "mcp.json", "mcp");

  const entry: GrokBuildPluginEntry = {
    id: `${name}@directory`,
    name,
    origin: "directory",
    root: pluginRoot,
    ...(version ? { version } : {}),
    ...(description ? { description } : {}),
    enabled: true,
    uncertain: true,
    reason: "activation unknown; found in ~/.cursor/plugins/local, and the import switch is not on disk",
    path: tidy(run.p, manifestPath),
    layer: "user",
  };

  return {
    entry,
    root: pluginRoot,
    skillFiles: skills.files,
    ruleFiles: rules.files,
    agentFiles: agents.files,
    commandFiles: commands.files,
    hookFiles: hooks.files,
    mcpFiles: mcp.files,
    ...(hooks.inline !== undefined ? { inlineHooks: hooks.inline } : {}),
    ...(mcp.inline !== undefined ? { inlineMcp: mcp.inline } : {}),
  };
}

interface ComponentFiles {
  files: string[];
  inline?: unknown;
}

/**
 * Manifest component fields replace the default folder when set. A string or
 * string array is a path (file or directory). An object is inline config.
 */
async function componentFiles(
  run: GrokRun,
  pluginRoot: string,
  spec: unknown,
  fallback: string,
  kind: "skill" | "rule" | "agent" | "command" | "hook" | "mcp",
): Promise<ComponentFiles> {
  if (isRecord(spec)) return { files: [], inline: spec };
  const paths = spec === undefined
    ? [fallback]
    : typeof spec === "string"
      ? [spec]
      : Array.isArray(spec) && spec.every((item) => typeof item === "string")
        ? (spec as string[])
        : null;
  if (paths === null) {
    run.diagnostics.push(`${pluginRoot}: plugin manifest ${kind} field is not a path or object`);
    return { files: [] };
  }

  const files: string[] = [];
  for (const rel of paths) {
    const abs = run.p.isAbsolute(rel) ? rel : run.p.join(pluginRoot, rel);
    const dir = await run.fs.readDir(abs);
    if (dir !== null) {
      if (kind === "skill") files.push(...(await skillFiles(run, abs)));
      else if (kind === "hook" || kind === "mcp") {
        /* a directory is not a config file; look for the conventional file */
        const nested = kind === "hook"
          ? run.p.join(abs, "hooks.json")
          : run.p.join(abs, "mcp.json");
        if ((await readText(run, nested)) !== null) files.push(nested);
      } else {
        const exts = kind === "command" ? TEXT_EXT : RULE_EXT;
        files.push(...(await filesWithExtensions(run, abs, exts)));
      }
      continue;
    }
    if ((await readText(run, abs)) !== null) {
      if (kind === "skill" && run.p.basename(abs) !== "SKILL.md") continue;
      files.push(abs);
    } else if (kind === "skill") {
      const skillMd = run.p.join(abs, "SKILL.md");
      if ((await readText(run, skillMd)) !== null) files.push(skillMd);
    }
  }

  if (kind === "skill" && spec === undefined && files.length === 0) {
    const rootSkill = run.p.join(pluginRoot, "SKILL.md");
    if ((await readText(run, rootSkill)) !== null) files.push(rootSkill);
  }
  return { files };
}

async function skillFiles(run: GrokRun, dir: string): Promise<string[]> {
  const out: string[] = [];
  const entries = await listDir(run, dir);
  for (const entry of entries.sort((a, b) => a.name.localeCompare(b.name))) {
    if (entry.name === "node_modules" || entry.name === ".git") continue;
    const path = run.p.join(dir, entry.name);
    if (entry.isDirectory) out.push(...(await skillFiles(run, path)));
    else if (entry.name === "SKILL.md") out.push(path);
  }
  return out;
}

async function filesWithExtensions(
  run: GrokRun,
  dir: string,
  exts: Set<string>,
): Promise<string[]> {
  const out: string[] = [];
  const entries = await listDir(run, dir);
  for (const entry of entries.sort((a, b) => a.name.localeCompare(b.name))) {
    if (entry.name.startsWith(".") || entry.name === "node_modules") continue;
    const path = run.p.join(dir, entry.name);
    if (entry.isDirectory) out.push(...(await filesWithExtensions(run, path, exts)));
    else if (exts.has(run.p.extname(entry.name))) out.push(path);
  }
  return out;
}
