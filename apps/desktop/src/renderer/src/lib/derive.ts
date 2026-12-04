import type {
  ConfigLayer,
  DefaultVerdict,
  EffectiveValue,
  HookEntry,
  InstructionFilesMode,
  MemoryEntry,
  PermissionDecision,
  PermissionRule,
  ResolvedContext,
} from "@agentpov/core";

import { projectPath, relativeTo } from "./paths";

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

/** Claude Code's default for `instructionFiles`. */
export const DEFAULT_INSTRUCTION_FILES: InstructionFilesMode =
  "claude-md-or-agents-md";

/** What each `instructionFiles` mode means, in a few words. */
export const INSTRUCTION_FILES_LABEL: Record<InstructionFilesMode, string> = {
  "claude-md-or-agents-md": "CLAUDE.md, else AGENTS.md",
  "claude-md-and-agents-md": "CLAUDE.md and AGENTS.md",
  "gemini-md-and-agents-md": "GEMINI.md and AGENTS.md",
  "claude-md": "CLAUDE.md only, AGENTS.md ignored",
  "managed-only": "managed instructions only",
};

/** The empty-state line for the Instructions panel, worded for the agent & mode. */
export function noInstructionsText(
  ctx: ResolvedContext | null,
  target: "file" | "folder",
): string {
  if (ctx?.agent === "antigravity") {
    return `No AGENTS.md or GEMINI.md applies to this ${target}.`;
  }
  if (ctx?.agent === "grok-build") {
    return `No AGENTS.md or project rule applies to this ${target}.`;
  }
  const mode = ctx?.effective?.instructionFiles.value ?? DEFAULT_INSTRUCTION_FILES;
  const files =
    mode === "claude-md"
      ? "CLAUDE.md"
      : mode === "managed-only"
        ? "managed instruction"
        : "CLAUDE.md or AGENTS.md";
  return `No ${files} applies to this ${target}.`;
}

/** File-level permission tools shown in the file view's Verdicts section. */
export function verdictToolsFor(ctx: ResolvedContext): readonly string[] {
  if (ctx.agent === "antigravity") return ["read_file", "write_file"] as const;
  if (ctx.agent === "grok-build") return ["Read", "Write"] as const;
  return ["Edit", "Read", "Write"] as const;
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

/** Strongest first: the merged rule set is evaluated in this order. */
const DECISION_STRENGTH: PermissionDecision[] = ["deny", "ask", "allow"];

/**
 * Tools a matching `Read(path)` deny also blocks (docs: /permissions, "Read
 * and Edit"). Mirrors core's `BLOCKED_BY_READ_DENY`.
 */
const BLOCKED_BY_READ_DENY = new Set(["Edit", "Write"]);

/** A `Read(path)` or `read_file(path)` deny that hits the target, so it blocks edits there too. */
function isPathReadDeny(rule: PermissionRule): boolean {
  return (
    (rule.tool === "Read" || rule.tool === "read_file") &&
    rule.decision === "deny" &&
    rule.specifier !== undefined &&
    rule.matchesFile
  );
}

/**
 * Do two rules compete for the selected target? Mirrors core's `competes`: the
 * same tool, and either both hit the target or the rule text is identical (for
 * tools whose specifier is not a path); across tools, a `Read(path)` /
 * `read_file(path)` deny that hits the target competes with an Edit/Write/
 * `write_file` rule that hits it too.
 */
function competes(a: PermissionRule, b: PermissionRule): boolean {
  if (a.ignored || b.ignored) return false;
  if (a.tool !== b.tool) {
    const blocksWrite =
      (b.tool === "Read" && BLOCKED_BY_READ_DENY.has(a.tool)) ||
      (b.tool === "read_file" && a.tool === "write_file");
    return isPathReadDeny(b) && blocksWrite && a.matchesFile;
  }
  if (a.matchesFile && b.matchesFile) return true;
  return a.rule === b.rule && !a.carvedOutBy && !b.carvedOutBy;
}

/**
 * The decision that overrode `rule`, for the row's annotation. Core records
 * only the winner's layer in `overriddenBy`, so the decision is recovered the
 * same way core picked it: the strongest decision among the competing rules.
 * Undefined when the rule was not overridden.
 */
export function overridingDecisionFor(
  rules: PermissionRule[],
  rule: PermissionRule,
): PermissionDecision | undefined {
  if (!rule.overridden) return undefined;
  const mine = DECISION_STRENGTH.indexOf(rule.decision);
  return DECISION_STRENGTH.find(
    (decision) =>
      DECISION_STRENGTH.indexOf(decision) < mine &&
      rules.some(
        (other) =>
          other !== rule && other.decision === decision && competes(rule, other),
      ),
  );
}

/**
 * A rule Claude Code actually evaluates: not dropped outright (`ignored`, e.g.
 * a non-managed rule under `allowManagedPermissionRulesOnly`).
 */
export function isLiveRule(rule: PermissionRule): boolean {
  return !rule.ignored;
}

const LAYER_RANK: Record<string, number> = {
  managed: 0,
  user: 1,
  project: 2,
  local: 3,
  directory: 4,
};

/**
 * Grok's file verdict. A project rule for the same tool and specifier has
 * already marked the user rule `overridden`, so overridden rules stay out.
 * Among the rules still live, a deny wins over an allow whichever layer each
 * sits in; the higher layer only picks which rule of that decision is shown.
 * Edit is not a Grok tool.
 */
function grokRuleFor(ctx: ResolvedContext, tool: string): PermissionRule | undefined {
  const rules = ctx.permissions.filter(
    (rule) =>
      isLiveRule(rule) &&
      !rule.overridden &&
      rule.matchesFile &&
      rule.tool === tool,
  );
  rules.sort(
    (a, b) =>
      DECISION_STRENGTH.indexOf(a.decision) - DECISION_STRENGTH.indexOf(b.decision) ||
      (LAYER_RANK[b.layer] ?? 0) - (LAYER_RANK[a.layer] ?? 0),
  );
  return rules[0];
}

/**
 * Does `rule` take part in deciding a `tool` call on the target?
 *
 * - its own tool, always;
 * - for Write, `Edit(path)` rules too: Claude Code checks file paths against
 *   Edit and Read rules only (a `Write(path)` rule is `ignored`), and Edit
 *   rules cover every built-in tool that edits files;
 * - for Edit and Write, a `Read(path)` deny that hits the target, which blocks
 *   edits on the same path.
 */
function decides(rule: PermissionRule, tool: string): boolean {
  if (rule.tool === tool) return true;
  if (tool === "Write" && rule.tool === "Edit") return true;
  // Antigravity: allowing write_file on a path implicitly grants read_file.
  if (tool === "read_file" && rule.tool === "write_file" && rule.decision === "allow") {
    return true;
  }
  // Antigravity: denying read_file on a path blocks write_file.
  if (tool === "write_file" && rule.tool === "read_file" && isPathReadDeny(rule)) {
    return true;
  }
  return BLOCKED_BY_READ_DENY.has(tool) && rule.tool === "Read" && isPathReadDeny(rule);
}

/**
 * Rules the agent evaluates for a `tool` call on the selected file: live
 * (not `ignored`), hitting the target, and relevant to the tool. Overridden
 * rules can stay in: the strongest decision wins either way.
 */
function liveRulesFor(ctx: ResolvedContext, tool: string): PermissionRule[] {
  return ctx.permissions.filter(
    (rule) => isLiveRule(rule) && rule.matchesFile && decides(rule, tool),
  );
}

/**
 * The resolver's no-rule outcome for `tool`, when the agent's resolver models
 * one (`ResolvedContext.defaultVerdicts`; Claude Code fills it from the
 * permission mode, working directories and protected paths).
 */
export function defaultVerdictFor(
  ctx: ResolvedContext,
  tool: string,
): DefaultVerdict | undefined {
  return ctx.defaultVerdicts?.find((verdict) => verdict.tool === tool);
}

/**
 * Deny beats ask beats allow — the order the merged rule set is evaluated in.
 * Nothing matching means the agent's default applies: the resolver's
 * `defaultVerdicts` when present (Claude Code), else Antigravity auto-allows
 * file reads and writes inside the active workspace (except under `strict`
 * toolPermission), and anything else asks.
 */
export function verdictFor(
  ctx: ResolvedContext,
  tool: string,
): PermissionDecision {
  if (ctx.agent === "grok-build") return grokRuleFor(ctx, tool)?.decision ?? "ask";
  const rules = liveRulesFor(ctx, tool);
  for (const decision of DECISION_STRENGTH) {
    if (rules.some((rule) => rule.decision === decision)) return decision;
  }
  const preset = defaultVerdictFor(ctx, tool);
  if (preset) return preset.decision;
  if (ctx.agent === "antigravity" && (tool === "read_file" || tool === "write_file")) {
    const mode = ctx.effective?.permissionMode.value;
    if (mode === "strict") return "ask";
    if (relativeTo(ctx.file, ctx.folder) !== null) return "allow";
  }
  return "ask";
}

/**
 * The rule that decides the verdict for `tool` on the selected file: the first
 * live rule in deny → ask → allow order, preferring one written for the tool
 * itself over one that reaches it from another tool. Undefined when nothing
 * matches, which is the "ask" case with no rule behind it.
 */
export function winningRuleFor(
  ctx: ResolvedContext,
  tool: string,
): PermissionRule | undefined {
  if (ctx.agent === "grok-build") return grokRuleFor(ctx, tool);
  const rules = liveRulesFor(ctx, tool);
  for (const decision of DECISION_STRENGTH) {
    const candidates = rules.filter((candidate) => candidate.decision === decision);
    const rule =
      candidates.find((candidate) => candidate.tool === tool) ?? candidates[0];
    if (rule) return rule;
  }
  return undefined;
}

/**
 * Every deny rule that still applies to the selected file: it matches the file
 * (or, once import tracking lands, something the file imports) and no higher
 * layer overrode it. These become the red chips in the header row.
 */
export function matchingDenyRules(ctx: ResolvedContext): PermissionRule[] {
  return ctx.permissions.filter(
    (rule) =>
      isLiveRule(rule) &&
      rule.decision === "deny" &&
      rule.matchesFile &&
      !rule.overridden,
  );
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

/**
 * One chip in the session settings row: a session-wide switch that changes
 * what the panels mean. Only non-default values get one, except the
 * permission mode, which every verdict depends on.
 */
export interface SessionSetting {
  id: string;
  label: string;
  value: string;
  setting: EffectiveValue<unknown>;
}

function isDefaultStyle(name: string): boolean {
  return name.toLowerCase() === "default";
}

export function sessionSettings(ctx: ResolvedContext): SessionSetting[] {
  const effective = ctx.effective;
  if (!effective) return [];
  if (ctx.agent === "grok-build" || ctx.agent === "antigravity") {
    return [
      {
        id: "permissionMode",
        // Grok's mode comes from the CLI config, not the editor; Antigravity's
        // is the editor's own mode.
        label: ctx.agent === "grok-build" ? "CLI mode" : "mode",
        value: effective.permissionMode.value,
        setting: effective.permissionMode,
      },
    ];
  }
  const out: SessionSetting[] = [
    {
      id: "permissionMode",
      label: "mode",
      value: effective.permissionMode.value,
      setting: effective.permissionMode,
    },
  ];
  if (!isDefaultStyle(effective.outputStyle.value)) {
    out.push({
      id: "outputStyle",
      label: "output style",
      value: effective.outputStyle.value,
      setting: effective.outputStyle,
    });
  }
  if (effective.instructionFiles.value !== DEFAULT_INSTRUCTION_FILES) {
    out.push({
      id: "instructionFiles",
      label: "instructions",
      value: INSTRUCTION_FILES_LABEL[effective.instructionFiles.value],
      setting: effective.instructionFiles,
    });
  }
  if (!effective.autoMemory.value) {
    out.push({
      id: "autoMemory",
      label: "auto memory",
      value: "off",
      setting: effective.autoMemory,
    });
  }
  if (effective.disableAllHooks.value) {
    out.push({
      id: "disableAllHooks",
      label: "hooks",
      value: "all disabled",
      setting: effective.disableAllHooks,
    });
  } else if (effective.allowManagedHooksOnly.value) {
    out.push({
      id: "allowManagedHooksOnly",
      label: "hooks",
      value: "managed only",
      setting: effective.allowManagedHooksOnly,
    });
  }
  if (!effective.workflows.value) {
    out.push({
      id: "workflows",
      label: "workflows",
      value: "off",
      setting: effective.workflows,
    });
  }
  return out;
}

/** Last segment of a settings key path: `permissions.defaultMode` → `defaultMode`. */
export function settingKeyName(key: string): string {
  const match = key.match(/([^.[\]"]+)["\]]*$/);
  return match?.[1] ?? key;
}

/** `from ~/.claude/settings.json · note`, for tooltips. */
export function settingProvenance(
  setting: EffectiveValue<unknown>,
  folder: string,
  homeDir: string,
): string {
  const where = setting.source
    ? `${setting.key} in ${projectPath(setting.source.path, folder, homeDir)}`
    : `${setting.key} not set, default`;
  return setting.note ? `${where} · ${setting.note}` : where;
}
