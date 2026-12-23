/**
 * What the context screen shows for Claude Code, decided here from the
 * resolved context: file verdicts, the deny rows, the note beside each rule,
 * the session chips, the instruction-files row, the Bash sandbox panel's
 * words and the empty-state sentences.
 *
 * Claude Code's merge rule: every layer goes into one rule set. File paths
 * are checked against `Edit(path)` and `Read(path)` rules only, Edit rules
 * cover Write, and a `Read(path)` deny blocks Edit and Write on the same
 * path. Rules and the resolver's `defaultVerdicts` (mode, working
 * directories, protected paths, block switches) are weighed in this order
 * (docs: /permission-modes, "Available modes" and "Protected paths"; checked
 * against Claude Code 2.1.329):
 *
 * 1. a hard block (`beats: "all-rules"`) stands whatever rules match;
 * 2. a deny rule denies;
 * 3. an ask rule prompts, which `dontAsk` turns into a denial;
 * 4. a safety check (`beats: "allow-rules"`: protected paths, plan mode)
 *    decides, and an allow rule can't pre-approve it;
 * 5. an allow rule allows;
 * 6. otherwise the default verdict decides, else Claude Code prompts.
 */
import type {
  ConfigLayer,
  RuleNote,
  RuleRef,
  SessionChip,
  SettingOrigin,
  SettingRowConclusion,
  VerdictRow,
} from "../../kernel/types.js";
import { patternAimsAtFolder } from "../../kernel/glob.js";
import { relativeInside } from "../../kernel/paths.js";
import { ruleToolCovers } from "./permissions.js";
import type {
  ClaudeCodeConclusions,
  ClaudeCodeContext,
  DefaultVerdict,
  InstructionFilesMode,
  PermissionDecision,
  PermissionRule,
} from "./types.js";

/** The resolved context the conclusions are drawn from. */
export type ClaudeResolved = Omit<ClaudeCodeContext, "conclusions">;

/** File tools, in verdict-row order. */
export const VERDICT_TOOLS = ["Edit", "Read", "Write"] as const;

/** Claude Code's default for `instructionFiles`. */
export const DEFAULT_INSTRUCTION_FILES: InstructionFilesMode = "claude-md-or-agents-md";

/** What each `instructionFiles` mode means, in a few words. */
export const INSTRUCTION_FILES_LABEL: Record<InstructionFilesMode, string> = {
  "claude-md-or-agents-md": "CLAUDE.md, else AGENTS.md",
  "claude-md-and-agents-md": "CLAUDE.md and AGENTS.md",
  "claude-md": "CLAUDE.md only, AGENTS.md ignored",
  "managed-only": "managed instructions only",
};

/** Tools a matching `Read(path)` deny also blocks (docs: /permissions, "Read and Edit"). */
const BLOCKED_BY_READ_DENY = new Set(["Edit", "Write"]);

const layerLabel = (layer: ConfigLayer) => layer.charAt(0).toUpperCase() + layer.slice(1);

const origin = (setting: SettingOrigin): SettingOrigin => ({
  key: setting.key,
  ...(setting.source ? { source: setting.source } : {}),
  ...(setting.note !== undefined ? { note: setting.note } : {}),
});

const ruleRef = (rule: PermissionRule): RuleRef => ({
  path: rule.path,
  layer: rule.layer,
  rule: rule.rule,
});

/** A `Read(path)` deny that hits the target, so it blocks edits there too. */
function isPathReadDeny(rule: PermissionRule): boolean {
  return (
    rule.tool === "Read" &&
    rule.decision === "deny" &&
    rule.specifier !== undefined &&
    rule.matchesFile
  );
}

/**
 * The decision that overrode `rule`, for its note: the strongest decision
 * among the rules that override it, which the resolver records in
 * `overriddenByDecision` (only it can tell, for a folder, whether one rule's
 * paths contain another's). Undefined when the rule was not overridden.
 */
export function overridingDecisionFor(
  _rules: PermissionRule[],
  rule: PermissionRule,
): PermissionDecision | undefined {
  if (!rule.overridden) return undefined;
  return rule.overriddenByDecision;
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
  if (ruleToolCovers(rule.tool, tool)) return true;
  if (tool === "Write" && rule.tool === "Edit") return true;
  return BLOCKED_BY_READ_DENY.has(tool) && isPathReadDeny(rule);
}

/**
 * Rules Claude Code evaluates for a `tool` call on the target: live (not
 * `ignored`), hitting the target, and relevant to the tool. Overridden rules
 * can stay in: the strongest decision wins either way.
 */
function liveRulesFor(ctx: ClaudeResolved, tool: string): PermissionRule[] {
  return ctx.permissions.filter((rule) => !rule.ignored && rule.matchesFile && decides(rule, tool));
}

/** The resolver's no-rule outcome for `tool`. */
function defaultVerdictFor(ctx: ClaudeResolved, tool: string): DefaultVerdict | undefined {
  return ctx.defaultVerdicts?.find((verdict) => verdict.tool === tool);
}

/**
 * The live rule with `decision` that takes part for `tool`, preferring one
 * written for the tool itself over one that reaches it from another tool.
 */
function firstRule(
  rules: PermissionRule[],
  tool: string,
  decision: PermissionDecision,
): PermissionRule | undefined {
  const candidates = rules.filter((candidate) => candidate.decision === decision);
  return candidates.find((candidate) => candidate.tool === tool) ?? candidates[0];
}

interface Outcome {
  decision: PermissionDecision;
  /** The rule that decides, when one does. */
  rule?: PermissionRule;
  /** Why, when no rule decides. */
  reason?: string;
}

/** How Claude Code decides a `tool` call on the target, in the order in the header. */
function outcomeFor(ctx: ClaudeResolved, tool: string): Outcome {
  const rules = liveRulesFor(ctx, tool);
  const preset = defaultVerdictFor(ctx, tool);
  const noRule = (reason: string) => (rules.length === 0 ? `no rule matches · ${reason}` : reason);

  if (preset?.beats === "all-rules") {
    return { decision: preset.decision, reason: noRule(preset.reason) };
  }
  const deny = firstRule(rules, tool, "deny");
  if (deny) return { decision: "deny", rule: deny };
  const ask = firstRule(rules, tool, "ask");
  if (ask) {
    if (ctx.effective.permissionMode.value === "dontAsk") {
      return { decision: "deny", reason: `dontAsk denies the prompt ${ask.rule} would show` };
    }
    return { decision: "ask", rule: ask };
  }
  const allow = firstRule(rules, tool, "allow");
  if (preset?.beats === "allow-rules") {
    return {
      decision: preset.decision,
      reason: allow ? `${allow.rule} can't pre-approve it · ${preset.reason}` : `no rule matches · ${preset.reason}`,
    };
  }
  if (allow) return { decision: "allow", rule: allow };
  if (preset) return { decision: preset.decision, reason: `no rule matches · ${preset.reason}` };
  // With no rule, the permission mode decides (acceptEdits, plan, ...).
  const mode = ctx.effective.permissionMode.value;
  return {
    decision: "ask",
    reason:
      !mode || mode === "default"
        ? "no rule matches · Claude Code will prompt"
        : `no rule matches · left to ${mode} mode`,
  };
}

/** The decision for a `tool` call on the target (order in the header). */
export function verdictFor(ctx: ClaudeResolved, tool: string): PermissionDecision {
  return outcomeFor(ctx, tool).decision;
}

/**
 * The rule that decides the verdict for `tool`, preferring one written for
 * the tool itself over one that reaches it from another tool. Undefined when
 * no rule decides: nothing matches, or a hard block, a safety check or
 * `dontAsk` decides instead.
 */
export function winningRuleFor(ctx: ClaudeResolved, tool: string): PermissionRule | undefined {
  return outcomeFor(ctx, tool).rule;
}

/** Every deny rule that still applies to the target: live, matching, not overridden. */
export function denyRules(ctx: ClaudeResolved): PermissionRule[] {
  return ctx.permissions.filter(
    (rule) => !rule.ignored && rule.decision === "deny" && rule.matchesFile && !rule.overridden,
  );
}

/**
 * The note beside a rule in a rule list. What overrides a rule is a stronger
 * decision, not a higher layer; the layer only says which file to look in.
 */
export function ruleNote(rules: PermissionRule[], rule: PermissionRule): RuleNote {
  // Dropped before evaluation, so it neither wins nor loses anything.
  if (rule.ignored) return { tone: "muted", text: `ignored: ${rule.ignored}` };
  if (rule.carvedOutBy) return { tone: "muted", text: `carved out by ${rule.carvedOutBy}` };
  if (rule.overridden) {
    const where = rule.overriddenBy ? `${rule.overriddenBy} settings` : "another settings file";
    const stronger = overridingDecisionFor(rules, rule) ?? "a stronger rule";
    return { tone: "overridden", text: `overridden by ${stronger} in ${where}` };
  }
  // Only a managed deny is truly untouchable: deny is the strongest decision
  // and no layer can edit managed settings.
  if (rule.layer === "managed" && rule.decision === "deny") {
    return { tone: "muted", text: "cannot be overridden" };
  }
  if (rule.matchesFile) return { tone: rule.decision === "deny" ? "deny" : "allow" };
  return { tone: "muted", text: `${layerLabel(rule.layer)} rule` };
}

/**
 * The session-wide switches that change what the panels mean: the permission
 * mode always, the rest only when they are not the default.
 * `instructionFiles` is left to the Instructions panel (`instructionFilesRow`).
 */
export function sessionChips(ctx: ClaudeResolved): SessionChip[] {
  const { effective } = ctx;
  const chip = (id: string, label: string, value: string, setting: SettingOrigin): SessionChip => ({
    id,
    label,
    value,
    setting: origin(setting),
  });
  const out = [chip("permissionMode", "mode", effective.permissionMode.value, effective.permissionMode)];
  if (effective.outputStyle.value.toLowerCase() !== "default") {
    out.push(chip("outputStyle", "output style", effective.outputStyle.value, effective.outputStyle));
  }
  if (!effective.autoMemory.value) {
    out.push(chip("autoMemory", "auto memory", "off", effective.autoMemory));
  }
  if (effective.disableAllHooks.value) {
    out.push(chip("disableAllHooks", "hooks", "all disabled", effective.disableAllHooks));
  } else if (effective.allowManagedHooksOnly.value) {
    out.push(chip("allowManagedHooksOnly", "hooks", "managed only", effective.allowManagedHooksOnly));
  }
  if (!effective.workflows.value) {
    out.push(chip("workflows", "workflows", "off", effective.workflows));
  }
  return out;
}

/** The `instructionFiles` row, only when it is not the default. */
export function instructionFilesRow(ctx: ClaudeResolved): SettingRowConclusion | undefined {
  const setting = ctx.effective.instructionFiles;
  if (setting.value === DEFAULT_INSTRUCTION_FILES) return undefined;
  return { value: INSTRUCTION_FILES_LABEL[setting.value], setting: origin(setting) };
}

/** The empty Instructions panel, worded for the `instructionFiles` mode. */
export function noInstructionsText(ctx: ClaudeResolved, target: "file" | "folder"): string {
  const mode = ctx.effective.instructionFiles.value;
  const files =
    mode === "claude-md"
      ? "CLAUDE.md"
      : mode === "managed-only"
        ? "managed instruction"
        : "CLAUDE.md or AGENTS.md";
  return `No ${files} applies to this ${target}.`;
}

function verdictRows(ctx: ClaudeResolved): VerdictRow[] {
  return VERDICT_TOOLS.map((tool) => {
    const { decision, rule, reason } = outcomeFor(ctx, tool);
    if (rule) return { tool, decision, rule: ruleRef(rule) };
    return { tool, decision, reason: reason ?? "" };
  });
}

function sandboxFlags(ctx: ClaudeResolved): SessionChip[] {
  const { sandbox } = ctx;
  const onOff = (value: boolean) => (value ? "on" : "off");
  return [
    {
      id: "autoAllowBashIfSandboxed",
      label: "auto-allow Bash",
      value: onOff(sandbox.autoAllowBashIfSandboxed.value),
      setting: origin(sandbox.autoAllowBashIfSandboxed),
    },
    {
      id: "allowUnsandboxedCommands",
      label: "unsandboxed retry",
      value: onOff(sandbox.allowUnsandboxedCommands.value),
      setting: origin(sandbox.allowUnsandboxedCommands),
    },
    ...(sandbox.filesystemDisabled?.value
      ? [
          {
            id: "filesystemDisabled",
            label: "filesystem isolation",
            value: "off",
            setting: origin(sandbox.filesystemDisabled),
          },
        ]
      : []),
  ];
}

/**
 * One per rule: does it aim at the target folder itself rather than the whole
 * project (`patternAimsAtFolder`)? Only a folder below the project root can
 * be aimed at. Specifiers are read with Claude Code's
 * path conventions (`specifierPattern`).
 */
function ruleAimsAtFolder(ctx: ClaudeResolved, homeDir: string): boolean[] {
  const folderPath = ctx.targetKind === "directory" ? relativeInside(ctx.file, ctx.folder) : null;
  return ctx.permissions.map((rule) => {
    if (!rule.specifier || !folderPath) return false;
    const pattern = specifierPattern(rule.specifier, ctx.folder, homeDir);
    return pattern !== null && patternAimsAtFolder(pattern, folderPath);
  });
}

/**
 * A rule specifier as a project-relative pattern: `//abs` is absolute, `~/x`
 * is under the home directory, a leading `/` and `./` (or nothing) are
 * relative to the project root. Null when it points outside the project.
 */
function specifierPattern(specifier: string, root: string, homeDir: string): string | null {
  const raw = specifier.trim();
  if (raw.length === 0) return null;
  if (raw.startsWith("//")) return relativeInside(raw.slice(1), root);
  if (raw.startsWith("~/")) return relativeInside(`${homeDir}/${raw.slice(2)}`, root);
  if (raw.startsWith("/")) return raw.replace(/^\/+/, "");
  return raw.replace(/^\.\//, "");
}

/**
 * One per memory entry: does the selected folder itself add it on top of
 * what the project root loads? A `directory`-layer file (picked up because of
 * where the target sits) at or under the folder. A directory file between the
 * project root and the folder is an ancestor's, so it is inherited; so is a
 * project-layer rule, which loads for the whole project however narrowly its
 * globs point at this folder. All false for a file and for the project root.
 */
function addedByFolder(ctx: ClaudeResolved): boolean[] {
  const below = ctx.targetKind === "directory" && ctx.file !== ctx.folder;
  return ctx.memory.map(
    (entry) => below && entry.layer === "directory" && relativeInside(entry.path, ctx.file) !== null,
  );
}

/**
 * Whether `rule` is the rule behind one of the verdict rows: the same rule
 * (file, layer and text), not merely text that reads like the verdict's call.
 */
function behindVerdict(rule: RuleRef, verdicts: readonly VerdictRow[]): boolean {
  return verdicts.some(
    ({ rule: decided }) =>
      decided !== undefined &&
      decided.path === rule.path &&
      decided.layer === rule.layer &&
      decided.rule === rule.rule,
  );
}

export function claudeCodeConclusions(ctx: ClaudeResolved, homeDir: string): ClaudeCodeConclusions {
  const instructionFiles = instructionFilesRow(ctx);
  const verdicts = verdictRows(ctx);
  return {
    verdicts,
    denyRules: denyRules(ctx)
      .map(ruleRef)
      .filter((rule) => !behindVerdict(rule, verdicts)),
    ruleNotes: ctx.permissions.map((rule) => ruleNote(ctx.permissions, rule)),
    ruleAimsAtFolder: ruleAimsAtFolder(ctx, homeDir),
    addedByFolder: addedByFolder(ctx),
    sessionChips: sessionChips(ctx),
    ...(instructionFiles ? { instructionFiles } : {}),
    sandbox: {
      title: "Bash sandbox",
      note: "Bash commands only · Read, Edit and Write follow permission rules",
      off: "Off. Bash commands run unsandboxed, under permission rules only.",
      command: "Bash",
      flags: sandboxFlags(ctx),
    },
    showEmptyMemory: true,
    text: {
      noInstructions: {
        file: noInstructionsText(ctx, "file"),
        folder: noInstructionsText(ctx, "folder"),
      },
      trust: "The Claude Code lens assumes workspace trust when resolving project configuration.",
      folderIntro: "What Claude Code sees before it touches any file here.",
      editHooks: "on Edit of this path",
      noEditHooks: "No hooks fire on an Edit of this file.",
    },
  };
}
