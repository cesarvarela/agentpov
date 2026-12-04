import type {
  AgentContext,
  CodexContext,
  ConfigLayer,
  ContextConclusions,
  HookEntry,
  MemoryEntry,
  PermissionRule,
  ResolvedContext,
  SettingOrigin,
} from "@agentpov/core";

import { projectPath, relativeTo } from "./paths";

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

export function layerLabel(layer: ConfigLayer): string {
  return layer.charAt(0).toUpperCase() + layer.slice(1);
}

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

/** Just the `.claude/rules` files, in precedence order. */
export function ruleEntries(ctx: ResolvedContext): MemoryEntry[] {
  return ctx.memory.filter((entry) => entry.kind === "rule");
}

export function memoryEntries(ctx: ResolvedContext): MemoryEntry[] {
  return ctx.memory.filter(
    (entry) => entry.kind === "memory-index" || entry.kind === "memory-file",
  );
}

export function editHooks(ctx: ResolvedContext): HookEntry[] {
  return ctx.hooks.filter((hook) => hook.firesOnEdit);
}

/** Instruction entries split into "this folder owns them" and "inherited". */
export interface FolderMemorySplit {
  /** CLAUDE.md files living at or under the selected folder. */
  own: MemoryEntry[];
  /** Everything the folder inherits: user/project layers and ancestor dirs. */
  inherited: MemoryEntry[];
}

/**
 * Splits `memory` for a folder view. An entry is folder-owned when it is a
 * `directory`-layer file (a CLAUDE.md picked up because of where the target
 * sits) that lives at or under `folder`. A directory CLAUDE.md between the
 * project root and `folder` is an ancestor's, so it counts as inherited.
 *
 * The test is the layer, so it holds for `.claude/rules` files too: a project-
 * layer rule loads for the whole project and is inherited here, however
 * narrowly its `paths:` globs happen to point at this folder.
 *
 * @param memory entries from the resolved context, in precedence order.
 * @param folder absolute path of the selected folder.
 */
export function splitFolderMemory(
  memory: MemoryEntry[],
  folder: string,
): FolderMemorySplit {
  const own: MemoryEntry[] = [];
  const inherited: MemoryEntry[] = [];
  for (const entry of memory) {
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
  rule: PermissionRule,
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

/** `3 skills` / `1 skill`. */
export function plural(total: number, noun: string): string {
  return `${total} ${noun}${total === 1 ? "" : "s"}`;
}

/**
 * What an enabled plugin brings into the session, counted from the entries
 * that name it in their `plugin` field.
 */
export interface PluginContributions {
  rules: number;
  skills: number;
  agents: number;
  hooks: number;
  mcpServers: number;
  outputStyles: number;
  workflows: number;
}

export function pluginContributions(
  ctx: ResolvedContext,
  plugin: string,
): PluginContributions {
  const mine = (entry: { plugin?: string }) => entry.plugin === plugin;
  return {
    rules: ctx.memory.filter(mine).length,
    skills: ctx.skills.filter(mine).length,
    agents: ctx.agents.filter(mine).length,
    hooks: ctx.hooks.filter(mine).length,
    mcpServers: ctx.mcpServers.filter(mine).length,
    outputStyles: (ctx.outputStyles ?? []).filter(mine).length,
    workflows: (ctx.workflows ?? []).filter(mine).length,
  };
}

/** `2 skills · 1 subagent · 3 hooks`, or null when it brings nothing. */
export function contributionSummary(c: PluginContributions): string | null {
  const parts = [
    c.rules > 0 ? plural(c.rules, "rule") : null,
    c.skills > 0 ? plural(c.skills, "skill") : null,
    c.agents > 0 ? plural(c.agents, "subagent") : null,
    c.hooks > 0 ? plural(c.hooks, "hook") : null,
    c.mcpServers > 0 ? `${c.mcpServers} MCP` : null,
    c.outputStyles > 0 ? plural(c.outputStyles, "output style") : null,
    c.workflows > 0 ? plural(c.workflows, "workflow") : null,
  ].filter((part): part is string => part !== null);
  return parts.length > 0 ? parts.join(" · ") : null;
}

/** On disk but out of play: shadowed by a same-named entry, or turned off. */
export function isOff(entry: {
  shadowedBy?: unknown;
  disabled?: string;
}): boolean {
  return entry.shadowedBy !== undefined || entry.disabled !== undefined;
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

/** Last segment of a settings key path: `permissions.defaultMode` → `defaultMode`. */
export function settingKeyName(key: string): string {
  const match = key.match(/([^.[\]"]+)["\]]*$/);
  return match?.[1] ?? key;
}

/** `from ~/.claude/settings.json · note`, for tooltips. */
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
