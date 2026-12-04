/**
 * What the context screen shows for Grok Build, decided here from the
 * resolved context: file verdicts, the deny rows, the note beside each rule,
 * the session chips, the sandbox panel's words and the empty-state sentences.
 *
 * Grok Build's merge rule: a project CLI rule for the same tool and specifier
 * replaces the user rule (the resolver marks the user rule `overridden`).
 * Among the rules still live, a deny wins over an allow whichever layer each
 * sits in; the higher layer only picks which rule of that decision is shown.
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
import type { GrokBuildConclusions, GrokBuildContext } from "./types.js";

/** The resolved context the conclusions are drawn from. */
export type GrokResolved = Omit<GrokBuildContext, "conclusions">;
type Rule = GrokResolved["permissions"][number];

/** The CLI's file tools, in verdict-row order. Edit is not a Grok tool. */
export const VERDICT_TOOLS = ["Read", "Write"] as const;

/** Strongest first. */
const DECISION_STRENGTH: VerdictDecision[] = ["deny", "ask", "allow"];

const LAYER_RANK: Record<ConfigLayer, number> = {
  managed: 0,
  user: 1,
  project: 2,
  local: 3,
  directory: 4,
};

const layerLabel = (layer: ConfigLayer) => layer.charAt(0).toUpperCase() + layer.slice(1);

const origin = (setting: SettingOrigin): SettingOrigin => ({
  key: setting.key,
  ...(setting.source ? { source: setting.source } : {}),
  ...(setting.note !== undefined ? { note: setting.note } : {}),
});

const ruleRef = (rule: Rule): RuleRef => ({ path: rule.path, layer: rule.layer, rule: rule.rule });

/**
 * The rule that decides a `tool` call on the target. Replaced (overridden)
 * and ignored rules stay out; deny beats ask beats allow, then the higher
 * layer wins among rules of the same decision.
 */
export function winningRuleFor(ctx: GrokResolved, tool: string): Rule | undefined {
  const rules = ctx.permissions.filter(
    (rule) => !rule.ignored && !rule.overridden && rule.matchesFile && rule.tool === tool,
  );
  rules.sort(
    (a, b) =>
      DECISION_STRENGTH.indexOf(a.decision) - DECISION_STRENGTH.indexOf(b.decision) ||
      LAYER_RANK[b.layer] - LAYER_RANK[a.layer],
  );
  return rules[0];
}

/** The decision for a `tool` call on the target; with no rule, Grok Build asks. */
export function verdictFor(ctx: GrokResolved, tool: string): VerdictDecision {
  return winningRuleFor(ctx, tool)?.decision ?? "ask";
}

/** Every deny rule that still hits the target: live, matching, not replaced. */
export function denyRules(ctx: GrokResolved): Rule[] {
  return ctx.permissions.filter(
    (rule) => !rule.ignored && rule.decision === "deny" && rule.matchesFile && !rule.overridden,
  );
}

/** The note beside a rule in a rule list. */
export function ruleNote(rule: Rule): RuleNote {
  if (rule.ignored) return { tone: "muted", text: `ignored: ${rule.ignored}` };
  if (rule.carvedOutBy) return { tone: "muted", text: `carved out by ${rule.carvedOutBy}` };
  if (rule.overridden) {
    const where = rule.overriddenBy ? `${rule.overriddenBy} settings` : "another settings file";
    return { tone: "overridden", text: `replaced by the same tool and specifier in ${where}` };
  }
  if (rule.layer === "managed" && rule.decision === "deny") {
    return { tone: "muted", text: "cannot be overridden" };
  }
  if (rule.matchesFile) return { tone: rule.decision === "deny" ? "deny" : "allow" };
  return { tone: "muted", text: `${layerLabel(rule.layer)} rule` };
}

/** The CLI's approval mode is the only session switch shown. */
export function sessionChips(ctx: GrokResolved): SessionChip[] {
  const mode = ctx.effective.permissionMode;
  return [{ id: "permissionMode", label: "CLI mode", value: mode.value, setting: origin(mode) }];
}

function verdictRows(ctx: GrokResolved): VerdictRow[] {
  const mode = ctx.effective.permissionMode.value;
  return VERDICT_TOOLS.map((tool) => {
    const rule = winningRuleFor(ctx, tool);
    if (rule) return { tool, decision: rule.decision, rule: ruleRef(rule) };
    return {
      tool,
      decision: "ask",
      reason:
        !mode || mode === "default"
          ? "no CLI rule matches · Grok Build asks"
          : `no CLI rule matches · CLI approval mode is ${mode}`,
    };
  });
}

/**
 * One per rule: does it aim at the target folder itself rather than the whole
 * project (`patternAimsAtFolder`)? Only a folder below the project root can
 * be aimed at. Specifiers are read with the path
 * conventions the context screen has always applied to every provider's rules
 * (`//abs`, `~/x`, `/x`, `./x`), so the folder view lists the same rules
 * under "this folder" as before; Grok Build's own reading may differ.
 */
function ruleAimsAtFolder(ctx: GrokResolved, homeDir: string): boolean[] {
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

export function grokBuildConclusions(ctx: GrokResolved, homeDir: string): GrokBuildConclusions {
  const noInstructions = (target: string) =>
    `No AGENTS.md or project rule applies to this ${target}.`;
  const verdicts = verdictRows(ctx);
  return {
    verdicts,
    denyRules: denyRules(ctx)
      .map(ruleRef)
      .filter((rule) => !behindVerdict(rule, verdicts)),
    ruleNotes: ctx.permissions.map(ruleNote),
    ruleAimsAtFolder: ruleAimsAtFolder(ctx, homeDir),
    sessionChips: sessionChips(ctx),
    // The sandbox Grok Build reads is the CLI's `sandbox.mode`, not the
    // editor's, so it has no switches of its own to show.
    sandbox: {
      title: "CLI sandbox",
      note: "CLI sandbox.mode · not the editor sandbox",
      off: "Off in the CLI config. This is not the editor sandbox.",
      command: "Bash",
      flags: [],
    },
    showEmptyMemory: true,
    text: {
      noInstructions: { file: noInstructions("file"), folder: noInstructions("folder") },
      trust: "Project rules and hooks load when the workspace is trusted. This view assumes it is.",
      folderIntro: "What Grok Build sees before it touches any file here.",
      editHooks: "on Edit of this path",
      noEditHooks: "No hooks fire on an Edit of this file.",
    },
  };
}
