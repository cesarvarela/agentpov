/**
 * What the context screen shows for Antigravity, decided here from the
 * resolved context: file verdicts, the deny rows, the note beside each rule,
 * the mode chip, the terminal sandbox panel's words and the empty-state
 * sentences.
 *
 * Antigravity's merge rule: every layer goes into one rule set, read
 * deny → ask → allow. Allowing `write_file` on a path implicitly grants
 * `read_file` there, and denying `read_file` on a path blocks `write_file`.
 * With no matching rule, file reads and writes inside the workspace are
 * allowed, except under the `strict` mode, and anything else asks.
 */
import type {
  ConfigLayer,
  RuleNote,
  RuleRef,
  SessionChip,
  SettingOrigin,
  VerdictDecision,
  VerdictRow,
} from "../../kernel/types.js";
import { patternAimsAtFolder } from "../../kernel/glob.js";
import { relativeInside } from "../../kernel/paths.js";
import type { AntigravityConclusions, AntigravityContext } from "./types.js";

/** The resolved context the conclusions are drawn from. */
export type AgyResolved = Omit<AntigravityContext, "conclusions">;
type Rule = AgyResolved["permissions"][number];

/** File operations, in verdict-row order. */
export const VERDICT_TOOLS = ["read_file", "write_file"] as const;

/** Strongest first: the merged rule set is evaluated in this order. */
const DECISION_STRENGTH: VerdictDecision[] = ["deny", "ask", "allow"];

const layerLabel = (layer: ConfigLayer) => layer.charAt(0).toUpperCase() + layer.slice(1);

const origin = (setting: SettingOrigin): SettingOrigin => ({
  key: setting.key,
  ...(setting.source ? { source: setting.source } : {}),
  ...(setting.note !== undefined ? { note: setting.note } : {}),
});

const ruleRef = (rule: Rule): RuleRef => ({ path: rule.path, layer: rule.layer, rule: rule.rule });

/** `path` at or under `folder`, by plain string prefix. */
function isInside(path: string, folder: string): boolean {
  return path === folder || path.startsWith(`${folder}/`);
}

/** A `read_file(path)` deny that hits the target, so it blocks writes there too. */
function isPathReadDeny(rule: Rule): boolean {
  return (
    rule.tool === "read_file" &&
    rule.decision === "deny" &&
    rule.specifier !== undefined &&
    rule.matchesFile
  );
}

/**
 * Do two rules compete for the target? The same operation, and either both
 * hit the target or the rule text is identical; across operations, a
 * `read_file(path)` deny that hits the target competes with a `write_file`
 * rule that hits it too.
 */
function competes(a: Rule, b: Rule): boolean {
  if (a.ignored || b.ignored) return false;
  if (a.tool !== b.tool) {
    return isPathReadDeny(b) && a.tool === "write_file" && a.matchesFile;
  }
  if (a.matchesFile && b.matchesFile) return true;
  return a.rule === b.rule && !a.carvedOutBy && !b.carvedOutBy;
}

/**
 * The decision that overrode `rule`, for its note. The resolver records only
 * the winner's layer, so the decision is recovered the way it was picked:
 * the strongest decision among the competing rules.
 */
export function overridingDecisionFor(rules: Rule[], rule: Rule): VerdictDecision | undefined {
  if (!rule.overridden) return undefined;
  const mine = DECISION_STRENGTH.indexOf(rule.decision);
  return DECISION_STRENGTH.find(
    (decision) =>
      DECISION_STRENGTH.indexOf(decision) < mine &&
      rules.some((other) => other !== rule && other.decision === decision && competes(rule, other)),
  );
}

/** Does `rule` take part in deciding a `tool` call on the target? */
function decides(rule: Rule, tool: string): boolean {
  if (rule.tool === tool) return true;
  if (tool === "read_file" && rule.tool === "write_file" && rule.decision === "allow") return true;
  return tool === "write_file" && isPathReadDeny(rule);
}

/** Live (not `ignored`) rules that hit the target and bear on `tool`. */
function liveRulesFor(ctx: AgyResolved, tool: string): Rule[] {
  return ctx.permissions.filter((rule) => !rule.ignored && rule.matchesFile && decides(rule, tool));
}

/** The decision for a `tool` call on the target. */
export function verdictFor(ctx: AgyResolved, tool: string): VerdictDecision {
  const rules = liveRulesFor(ctx, tool);
  for (const decision of DECISION_STRENGTH) {
    if (rules.some((rule) => rule.decision === decision)) return decision;
  }
  if (tool === "read_file" || tool === "write_file") {
    if (ctx.effective.permissionMode.value === "strict") return "ask";
    if (isInside(ctx.file, ctx.folder)) return "allow";
  }
  return "ask";
}

/**
 * The rule that decides a `tool` call: the first live rule in deny → ask →
 * allow order, preferring one written for the operation itself.
 */
export function winningRuleFor(ctx: AgyResolved, tool: string): Rule | undefined {
  const rules = liveRulesFor(ctx, tool);
  for (const decision of DECISION_STRENGTH) {
    const candidates = rules.filter((candidate) => candidate.decision === decision);
    const rule = candidates.find((candidate) => candidate.tool === tool) ?? candidates[0];
    if (rule) return rule;
  }
  return undefined;
}

/** Every deny rule that still hits the target: live, matching, not overridden. */
export function denyRules(ctx: AgyResolved): Rule[] {
  return ctx.permissions.filter(
    (rule) => !rule.ignored && rule.decision === "deny" && rule.matchesFile && !rule.overridden,
  );
}

/** The note beside a rule in a rule list. */
export function ruleNote(rules: Rule[], rule: Rule): RuleNote {
  if (rule.ignored) return { tone: "muted", text: `ignored: ${rule.ignored}` };
  if (rule.carvedOutBy) return { tone: "muted", text: `carved out by ${rule.carvedOutBy}` };
  if (rule.overridden) {
    const where = rule.overriddenBy ? `${rule.overriddenBy} settings` : "another settings file";
    const stronger = overridingDecisionFor(rules, rule) ?? "a stronger rule";
    return { tone: "overridden", text: `overridden by ${stronger} in ${where}` };
  }
  if (rule.layer === "managed" && rule.decision === "deny") {
    return { tone: "muted", text: "cannot be overridden" };
  }
  if (rule.matchesFile) return { tone: rule.decision === "deny" ? "deny" : "allow" };
  return { tone: "muted", text: `${layerLabel(rule.layer)} rule` };
}

/** The editor's own mode is the only session switch shown. */
export function sessionChips(ctx: AgyResolved): SessionChip[] {
  const mode = ctx.effective.permissionMode;
  return [{ id: "permissionMode", label: "mode", value: mode.value, setting: origin(mode) }];
}

/** The empty Instructions panel. */
export function noInstructionsText(target: "file" | "folder"): string {
  return `No AGENTS.md or GEMINI.md applies to this ${target}.`;
}

function verdictRows(ctx: AgyResolved): VerdictRow[] {
  const mode = ctx.effective.permissionMode.value;
  return VERDICT_TOOLS.map((tool) => {
    const decision = verdictFor(ctx, tool);
    const rule = winningRuleFor(ctx, tool);
    if (rule) return { tool, decision, rule: ruleRef(rule) };
    return {
      tool,
      decision,
      reason:
        decision === "allow"
          ? "inside workspace · Antigravity allows by default"
          : !mode || mode === "default"
            ? "no rule matches · Antigravity will prompt"
            : `no rule matches · left to ${mode} mode`,
    };
  });
}

function sandboxFlags(ctx: AgyResolved): SessionChip[] {
  const { sandbox } = ctx;
  const onOff = (value: boolean) => (value ? "on" : "off");
  return [
    {
      id: "autoAllowBashIfSandboxed",
      label: "auto-allow commands",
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
 * be aimed at. Specifiers are read with the path
 * conventions the context screen has always applied to every provider's rules
 * (`//abs`, `~/x`, `/x`, `./x`), so the folder view lists the same rules
 * under "this folder" as before; Antigravity's own reading may differ.
 */
function ruleAimsAtFolder(ctx: AgyResolved, homeDir: string): boolean[] {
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
 * what the project root loads? Never, for Antigravity: its instructions come
 * from the global config, the workspace folder and its parents up to the git
 * root, the personal repo folder and plugins (`collectAgyRules` in
 * `rules.ts`); it does not walk the directories below the workspace, so no
 * instruction is loaded because of where the target sits. A rule whose globs
 * hit the folder is still the workspace's, so it stays inherited.
 */
function addedByFolder(ctx: AgyResolved): boolean[] {
  return ctx.memory.map(() => false);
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

export function antigravityConclusions(ctx: AgyResolved, homeDir: string): AntigravityConclusions {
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
    sandbox: {
      title: "Terminal sandbox",
      note: "Terminal commands only · read_file and write_file follow permission rules",
      off: "Off. Terminal commands run unsandboxed, under permission rules only.",
      command: "Terminal",
      flags: sandboxFlags(ctx),
    },
    // Antigravity has no memory files of its own; the panel shows only when
    // something fills it.
    showEmptyMemory: false,
    text: {
      noInstructions: { file: noInstructionsText("file"), folder: noInstructionsText("folder") },
      trust: "Antigravity assumes workspace trust here; untrusted folders withhold project hooks.",
      folderIntro: "What Antigravity sees before it touches any file here.",
      editHooks: "on file edit of this path",
      noEditHooks: "No hooks fire when editing this file.",
      // Antigravity always loads an AGENTS.md it finds, beside GEMINI.md, so
      // the note has one wording whatever the reason says.
      agentsMdNote: "AGENTS.md",
    },
  };
}
