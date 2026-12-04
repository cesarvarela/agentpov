/**
 * Shared screen helpers that need the renderer's path functions, so cannot
 * live in the kit: how a screen shortens paths and words provenance, its
 * title, and the folder view's own-versus-inherited splits. Provider-neutral.
 */
import type {
  AgentContext,
  CodexContext,
  ConfigSource,
  ContextConclusions,
  HookEntry,
  MemoryEntry,
  ResolvedContext,
  SettingOrigin,
} from "@agentpov/core";

import type { SourceTarget } from "../hooks/useSource";
import { countContributions, layerLabel, type PluginContributions, type RowEnv } from "../kit";
import {
  basename,
  dirname,
  displayPath,
  formatBytes,
  languageOf,
  projectPath,
  relativeTo,
  rowPath,
} from "./paths";

/** What every screen's rows read: the env the kit sections take, plus where the screen is. */
export interface ScreenEnv extends RowEnv {
  /** Project root. */
  folder: string;
  homeDir: string;
}

export function screenEnv(
  folder: string,
  homeDir: string,
  activeSourceKey: string | null,
  onOpenSource: (target: SourceTarget) => void,
): ScreenEnv {
  return {
    folder,
    homeDir,
    activeSourceKey,
    onOpenSource,
    rowPath: (path) => rowPath(path, folder, homeDir),
    projectPath: (path) => relativeTo(path, folder) ?? path,
    fileName: basename,
    size: formatBytes,
    provenance: (setting) => settingProvenance(setting, folder, homeDir),
  };
}

/** The file view's title parts: directory, name, path in the project, language. */
export function fileTitle(file: string, folder: string, homeDir: string) {
  const name = basename(file);
  return {
    /** Project-relative path, for the name's tooltip and the verdict calls. */
    rel: relativeTo(file, folder) ?? file,
    dir: `${displayPath(dirname(file), null, homeDir)}/`,
    name,
    language: languageOf(name),
  };
}

/** The folder view's title: the root's own name, or the folder's path in the project. */
export function folderTitle(folder: string, target: string, homeDir: string) {
  const isRoot = target === folder;
  return { isRoot, label: isRoot ? basename(folder) : displayPath(target, folder, homeDir) };
}

/** Short form of the folder the first memory file sits in, or null with none. */
export function memoryDir(entries: readonly { path: string }[], homeDir: string): string | null {
  return entries[0] ? displayPath(dirname(entries[0].path), null, homeDir) : null;
}

/**
 * Splits instruction entries for a folder view into "this folder owns them"
 * and "inherited". An entry is folder-owned when it is a `directory`-layer
 * file (picked up because of where the target sits) that lives at or under
 * `folder`. A directory file between the project root and `folder` is an
 * ancestor's, so it counts as inherited.
 *
 * The test is the layer, so it holds for rule files too: a project-layer rule
 * loads for the whole project and is inherited here, however narrowly its
 * globs happen to point at this folder.
 *
 * @param entries instruction entries, in precedence order.
 * @param folder absolute path of the selected folder.
 */
export function splitFolderEntries<T extends ConfigSource>(
  entries: readonly T[],
  folder: string,
): { own: T[]; inherited: T[] } {
  const own: T[] = [];
  const inherited: T[] = [];
  for (const entry of entries) {
    const isOwn =
      entry.layer === "directory" && relativeTo(entry.path, folder) !== null;
    (isOwn ? own : inherited).push(entry);
  }
  return { own, inherited };
}

/**
 * Turns a rule specifier into a project-root-relative path, following the same
 * conventions as core's permission resolver: `//abs` is absolute, `~/x` is
 * home-relative, a single leading `/` is project-root relative, and `./x` and
 * bare `x` are relative to the root too. Returns null when the specifier
 * resolves outside the project.
 */
function specifierProjectPath(
  specifier: string,
  root: string,
  homeDir: string,
): string | null {
  const raw = specifier.trim();
  if (raw.length === 0) return null;
  if (raw.startsWith("//")) return relativeTo(raw.slice(1), root);
  if (raw.startsWith("~/")) {
    return relativeTo(`${homeDir}/${raw.slice(2)}`, root);
  }
  if (raw.startsWith("/")) return raw.replace(/^\/+/, "");
  return raw.replace(/^\.\//, "");
}

/** Leading segments of a glob before the first one holding a wildcard. */
function literalPrefix(pattern: string): string {
  const segments = pattern.replace(/\/+$/, "").split("/");
  const literal: string[] = [];
  for (const segment of segments) {
    if (/[*?]/.test(segment)) break;
    literal.push(segment);
  }
  return literal.join("/");
}

/**
 * Does this rule aim at `folder` rather than at the whole project?
 *
 * The specifier is resolved to a project-relative path (see
 * `specifierProjectPath`) and reduced to its wildcard-free leading segments.
 * The rule targets the folder when those literal segments are the folder's own
 * project-relative path or sit inside it — or when the specifier is exactly
 * the folder path. A rule with no specifier, or one whose pattern starts with
 * a wildcard (`**\/*.ts`), has an empty literal prefix: it covers the project
 * root too, so it is inherited, not folder-specific.
 *
 * @param rule candidate rule; callers pass ones that already `matchesFile`.
 * @param root absolute project root.
 * @param folder absolute path of the selected folder (never the root).
 * @param homeDir absolute home directory, for `~/` specifiers.
 */
export function ruleTargetsFolder(
  rule: { specifier?: string },
  root: string,
  folder: string,
  homeDir: string,
): boolean {
  if (!rule.specifier) return false;

  const folderPath = relativeTo(folder, root);
  // The root itself (`""`) is never "folder-specific", nor is a folder outside
  // the project.
  if (folderPath === null || folderPath === "") return false;

  const target = specifierProjectPath(rule.specifier, root, homeDir);
  if (target === null) return false;

  const cleanTarget = target.replace(/\/+$/, "");
  if (cleanTarget === folderPath) return true;

  const literal = literalPrefix(cleanTarget);
  if (literal === "") return false;
  return literal === folderPath || literal.startsWith(`${folderPath}/`);
}

/** `<key> in <project>/settings.json · note`, for tooltips. */
export function settingProvenance(
  setting: SettingOrigin,
  folder: string,
  homeDir: string,
): string {
  const where = setting.source
    ? `${setting.key} in ${projectPath(setting.source.path, folder, homeDir)}`
    : `${setting.key} not set, default`;
  return setting.note ? `${where} · ${setting.note}` : where;
}

// ---------------------------------------------------------------------------
// The shared screen's helpers typed on Claude Code's entries (which
// Antigravity and Grok Build still reach through `ScreenContext`).

/**
 * A context the shared `ContextView` screen shows: every agent's but Codex's,
 * which has its own screen. Each carries its provider's `conclusions`, which
 * the screen displays without deciding anything itself.
 */
export type ScreenContext = Exclude<AgentContext, CodexContext>;

/**
 * What the screens say while there is no context at all (a failed
 * resolution), where no provider has spoken. Kept as the screens worded it
 * before the provider sentences moved into core.
 */
export const NO_CONTEXT_TEXT = {
  noInstructions: {
    file: "No CLAUDE.md or AGENTS.md applies to this file.",
    folder: "No CLAUDE.md or AGENTS.md applies to this folder.",
  },
  folderIntro: "What Claude Code sees before it touches any file here.",
  editHooks: "on Edit of this path",
  noEditHooks: "No hooks fire on an Edit of this file.",
  showEmptyMemory: true,
} as const satisfies Omit<ContextConclusions["text"], "trust"> & { showEmptyMemory: boolean };

/**
 * Instruction files: every CLAUDE.md and AGENTS.md, every `.claude/rules`
 * file, the `@imports` they pull in, and the managed `claudeMd` text. Rules sit
 * here rather than in the Memory panel — they are authored instructions that
 * load at launch (or on read, when they declare `paths:`), not recalled memory.
 */
export function instructionEntries(ctx: ResolvedContext): MemoryEntry[] {
  return ctx.memory.filter(
    (entry) =>
      entry.kind === "claude-md" ||
      entry.kind === "gemini-md" ||
      entry.kind === "agents-md" ||
      entry.kind === "inline" ||
      entry.kind === "rule" ||
      entry.kind === "import",
  );
}

/**
 * Instruction files counted as files in panel notes: CLAUDE.md, GEMINI.md,
 * AGENTS.md, rules and the managed `claudeMd` text. Imports are counted inside
 * the file that pulls them in.
 */
export function isInstructionFile(entry: MemoryEntry): boolean {
  return (
    entry.kind === "claude-md" ||
    entry.kind === "gemini-md" ||
    entry.kind === "agents-md" ||
    entry.kind === "inline" ||
    entry.kind === "rule"
  );
}

export function memoryEntries(ctx: ResolvedContext): MemoryEntry[] {
  return ctx.memory.filter(
    (entry) => entry.kind === "memory-index" || entry.kind === "memory-file",
  );
}

export function editHooks(ctx: ResolvedContext): HookEntry[] {
  return ctx.hooks.filter((hook) => hook.firesOnEdit);
}

/**
 * What an enabled plugin brings into the session, counted from the entries
 * that name it in their `plugin` field.
 */
export function pluginContributions(ctx: ResolvedContext, plugin: string): PluginContributions {
  return countContributions(plugin, {
    rules: ctx.memory,
    skills: ctx.skills,
    agents: ctx.agents,
    hooks: ctx.hooks,
    mcpServers: ctx.mcpServers,
    outputStyles: ctx.outputStyles ?? [],
    workflows: ctx.workflows ?? [],
  });
}

/** An MCP server Claude Code will not start: disabled or blocked by policy. */
export function isMcpOff(server: { state: string }): boolean {
  return server.state === "disabled" || server.state === "blocked";
}

/**
 * When a hook is registered, for the ones that aren't always on. Core's `note`
 * wins; otherwise it is worded from the hook's source.
 */
export function hookScope(hook: HookEntry): string | null {
  if (hook.note) return hook.note;
  if (hook.source === "skill" && hook.owner) {
    return `while skill ${hook.owner} is running`;
  }
  if (hook.source === "agent" && hook.owner) {
    return `while subagent ${hook.owner} runs`;
  }
  return null;
}

/** `settings` hooks read as their layer; the others by what declares them. */
export function hookOrigin(hook: HookEntry): string {
  switch (hook.source) {
    case "plugin":
      return hook.plugin ? `plugin ${hook.plugin}` : "plugin";
    case "skill":
      return hook.owner ? `skill ${hook.owner}` : "skill";
    case "agent":
      return hook.owner ? `subagent ${hook.owner}` : "subagent";
    default:
      return `${layerLabel(hook.layer)} settings`;
  }
}
