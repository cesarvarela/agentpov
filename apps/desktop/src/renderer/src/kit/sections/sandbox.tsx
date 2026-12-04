/**
 * The agent's command sandbox, kept apart from the Permissions panel on
 * purpose: it restricts only shell commands (and their children), never the
 * file tools, so its verdicts must not be read as the file's permission
 * verdicts. The provider supplies the panel's words (`SandboxText`).
 *
 * Its read/write verdicts reuse the allow/deny pills — they mean the same
 * thing, whether an access goes through — but every row names the command
 * runner as the provider calls it.
 */
import type {
  ConfigSource,
  SandboxText,
  SettingOrigin,
  TargetKind,
  VerdictDecision,
} from "@agentpov/core";

import { SandboxIcon } from "../../components/Icons";
import type { SourceTarget } from "../../hooks/useSource";
import { AccessRow, ListRow, PathRuleRow } from "../accessRows";
import { EmptyRow, Panel, SectionDivider } from "../Panel";
import { RowButton } from "../RowButton";
import { SettingChip } from "../SettingChip";
import type { RowEnv } from "./env";
import { layerLabel, settingSource } from "./labels";

type Access = "read" | "write";
type Outcome = "allowed" | "denied";

/** Which sandbox path list an entry is in. */
export type SandboxPathList = "allowRead" | "denyRead" | "allowWrite" | "denyWrite";

/** One sandbox path rule, as the panel lists it. */
export interface SandboxPathItem extends ConfigSource {
  kind: SandboxPathList;
  /** As written. */
  pattern: string;
  /** Absolute form, for the tooltip. */
  resolved: string;
  /** It covers the target on screen. */
  matchesTarget: boolean;
  /** The permission rule it was derived from. */
  fromPermission?: string;
  /** The credentials mode it was derived from. */
  fromCredentials?: string;
  /** Set when the entry is dropped; says why. */
  ignored?: string;
}

/** A value of a list-valued sandbox setting (commands, domains). */
export interface SandboxListValue {
  value: string;
  /** Set when the value is dropped; says why. */
  ignored?: string;
}

/** What the panel reads: the switch, then what the sandbox holds when on. */
export interface SandboxInput {
  enabled: SettingOrigin & { value: boolean };
  /** What a sandboxed command could do to the target; null with none. */
  target?: { read: Outcome; write: Outcome; reason: string } | null;
  filesystem?: readonly SandboxPathItem[];
  excludedCommands?: readonly SandboxListValue[];
  allowedDomains?: readonly SandboxListValue[];
  deniedDomains?: readonly SandboxListValue[];
}

const ACCESS: Record<Outcome, VerdictDecision> = {
  allowed: "allow",
  denied: "deny",
};

/** Which access a path list governs, and which decision it hands out. */
const PATH_KIND = {
  allowRead: { access: "read", decision: "allow" },
  denyRead: { access: "read", decision: "deny" },
  allowWrite: { access: "write", decision: "allow" },
  denyWrite: { access: "write", decision: "deny" },
} as const satisfies Record<SandboxPathList, { access: Access; decision: VerdictDecision }>;

/** The matching path rule that decided `access`, if a rule (not a default) did. */
function decidingRule(
  rules: readonly SandboxPathItem[],
  access: Access,
  verdict: Outcome,
): SandboxPathItem | undefined {
  const decision = ACCESS[verdict];
  return rules.find(
    (rule) =>
      rule.matchesTarget &&
      !rule.ignored &&
      PATH_KIND[rule.kind].access === access &&
      PATH_KIND[rule.kind].decision === decision,
  );
}

function ruleTarget(rule: SandboxPathItem, key: string): SourceTarget {
  return {
    key,
    path: rule.path,
    layer: rule.layer,
    matches: [`"${rule.fromPermission ?? rule.pattern}"`, rule.pattern],
  };
}

/**
 * The resolver writes one sentence per access, `Read: … . Write: … .`; each
 * verdict row gets its own half. Falls back to the whole line.
 */
function accessReason(reason: string, access: Access): string {
  const match = /^Read: (.*?)\. Write: (.*?)\.?$/s.exec(reason.trim());
  if (!match) return reason;
  return (access === "read" ? match[1] : match[2]) ?? reason;
}

function listText(items: readonly SandboxListValue[]): string {
  return items
    .filter((item) => !item.ignored)
    .map((item) => item.value)
    .join(", ");
}

export function SandboxSection({
  sandbox,
  text,
  targetKind,
  env,
}: {
  /** Absent while there is no context. */
  sandbox: SandboxInput | undefined;
  /** The provider's words for this panel; absent with no context. */
  text: SandboxText | undefined;
  targetKind: TargetKind;
  env: RowEnv;
}) {
  // Nothing to say when nobody configured it: the default is off.
  if (!sandbox || !text || (!sandbox.enabled.value && !sandbox.enabled.source)) return null;

  const words = text;
  const { title, command: commandLabel } = words;
  const { activeSourceKey, onOpenSource } = env;
  const enabledTarget = settingSource(sandbox.enabled, "sandbox:enabled");
  const here = targetKind === "directory" ? "in this folder" : "this file";

  if (!sandbox.enabled.value) {
    return (
      <Panel
        icon={<SandboxIcon className="text-om-muted" />}
        title={title}
        note={env.provenance(sandbox.enabled)}
      >
        <RowButton
          active={activeSourceKey === "sandbox:enabled"}
          height="h-[30px]"
          onClick={() => enabledTarget && onOpenSource(enabledTarget)}
        >
          <span className="text-om-muted text-[11px]">{words.off}</span>
        </RowButton>
      </Panel>
    );
  }

  const rules = [...(sandbox.filesystem ?? [])].sort(
    (a, b) => Number(b.matchesTarget) - Number(a.matchesTarget),
  );
  const target = sandbox.target;
  const verdicts = target
    ? (["read", "write"] as const).map((access) => {
        const verdict = target[access];
        return {
          access,
          verdict,
          rule: decidingRule(rules, access, verdict),
        };
      })
    : [];

  const excluded = listText(sandbox.excludedCommands ?? []);
  const allowed = listText(sandbox.allowedDomains ?? []);
  const denied = listText(sandbox.deniedDomains ?? []);

  return (
    <Panel
      icon={<SandboxIcon className="text-om-muted" />}
      title={title}
      note={words.note}
    >
      {verdicts.map(({ access, verdict, rule }) => {
        const key = `sandbox:verdict:${access}`;
        const explanation = target ? accessReason(target.reason, access) : "";
        const opens = rule ? ruleTarget(rule, key) : enabledTarget;
        return (
          <AccessRow
            key={key}
            decision={ACCESS[verdict]}
            command={commandLabel}
            access={access}
            here={here}
            explanation={explanation}
            title={target?.reason}
            active={opens ? activeSourceKey === opens.key : false}
            onOpen={opens ? () => onOpenSource(opens) : undefined}
          />
        );
      })}

      <div className="border-om-border/60 flex flex-wrap items-center gap-1.5 border-t px-3 py-1.5">
        {words.flags.map((flag) => {
          const key = `sandbox:${flag.id}`;
          const opens = settingSource(flag.setting, key);
          return (
            <SettingChip
              key={flag.id}
              label={flag.label}
              value={flag.value}
              title={env.provenance(flag.setting)}
              active={activeSourceKey === key}
              onOpen={opens ? () => onOpenSource(opens) : undefined}
            />
          );
        })}
      </div>

      <SectionDivider label="paths" />
      {rules.length === 0 ? (
        <EmptyRow text="No sandbox path rules; writes stay inside the project." />
      ) : (
        rules.map((rule, index) => {
          const key = `sandbox:path:${rule.path}:${rule.kind}:${rule.pattern}:${index}`;
          const kind = PATH_KIND[rule.kind];
          return (
            <PathRuleRow
              key={key}
              decision={kind.decision}
              access={kind.access}
              pattern={rule.pattern}
              fromPermission={rule.fromPermission}
              fromCredentials={rule.fromCredentials}
              badge={layerLabel(rule.layer)}
              ignored={rule.ignored}
              matches={
                rule.matchesTarget
                  ? targetKind === "directory"
                    ? "matches this folder"
                    : "matches this file"
                  : null
              }
              path={env.rowPath(rule.path)}
              title={rule.ignored ? `ignored: ${rule.ignored}` : rule.resolved}
              active={activeSourceKey === key}
              onOpen={() => onOpenSource(ruleTarget(rule, key))}
            />
          );
        })
      )}

      {excluded || allowed || denied ? (
        <>
          <SectionDivider label="commands and network" />
          {excluded ? <ListRow label="excluded" value={excluded} /> : null}
          {allowed ? <ListRow label="domains allowed" value={allowed} /> : null}
          {denied ? <ListRow label="domains denied" value={denied} /> : null}
        </>
      ) : null}
    </Panel>
  );
}
