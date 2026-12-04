import type {
  PermissionDecision,
  SandboxListItem,
  SandboxPathRule,
  SandboxSummary,
  SandboxText,
  TargetKind,
} from "@agentpov/core";

import { layerLabel, settingProvenance } from "../lib/derive";
import { rowPath } from "../lib/paths";
import type { SourceTarget } from "../hooks/useSource";
import {
  AccessRow,
  EmptyRow,
  ListRow,
  Panel,
  PathRuleRow,
  RowButton,
  SectionDivider,
  SettingChip,
} from "../kit";
import { settingSource } from "./ContextPanels";
import { SandboxIcon } from "./Icons";

/**
 * The agent's command sandbox, kept apart from the Permissions panel on
 * purpose: it restricts only shell commands (and their children), never the
 * file tools, so its verdicts must not be read as the file's permission
 * verdicts. The provider supplies the panel's words (`SandboxText`).
 *
 * Its read/write verdicts reuse the allow/deny pills — they mean the same
 * thing, whether an access goes through — but every row names the command
 * runner ("Bash", "Terminal").
 */

const ACCESS: Record<"allowed" | "denied", PermissionDecision> = {
  allowed: "allow",
  denied: "deny",
};

/** Which access a path list governs, and which decision it hands out. */
const PATH_KIND = {
  allowRead: { access: "read", decision: "allow" },
  denyRead: { access: "read", decision: "deny" },
  allowWrite: { access: "write", decision: "allow" },
  denyWrite: { access: "write", decision: "deny" },
} as const satisfies Record<
  SandboxPathRule["kind"],
  { access: "read" | "write"; decision: PermissionDecision }
>;

/** The matching path rule that decided `access`, if a rule (not a default) did. */
function decidingRule(
  rules: SandboxPathRule[],
  access: "read" | "write",
  verdict: "allowed" | "denied",
): SandboxPathRule | undefined {
  const decision = ACCESS[verdict];
  return rules.find(
    (rule) =>
      rule.matchesTarget &&
      !rule.ignored &&
      PATH_KIND[rule.kind].access === access &&
      PATH_KIND[rule.kind].decision === decision,
  );
}

function ruleTarget(rule: SandboxPathRule, key: string): SourceTarget {
  return {
    key,
    path: rule.path,
    layer: rule.layer,
    matches: [`"${rule.fromPermission ?? rule.pattern}"`, rule.pattern],
  };
}

/**
 * Core writes one sentence per access, `Read: … . Write: … .`; each verdict
 * row gets its own half. Falls back to the whole line.
 */
function accessReason(reason: string, access: "read" | "write"): string {
  const match = /^Read: (.*?)\. Write: (.*?)\.?$/s.exec(reason.trim());
  if (!match) return reason;
  return (access === "read" ? match[1] : match[2]) ?? reason;
}

function listText(items: SandboxListItem[]): string {
  return items
    .filter((item) => !item.ignored)
    .map((item) => item.value)
    .join(", ");
}

export function SandboxPanel({
  sandbox,
  text,
  targetKind,
  folder,
  homeDir,
  activeSourceKey,
  onOpenSource,
}: {
  sandbox: SandboxSummary | undefined;
  /** The provider's words for this panel; absent with no context. */
  text: SandboxText | undefined;
  targetKind: TargetKind;
  folder: string;
  homeDir: string;
  activeSourceKey: string | null;
  onOpenSource: (target: SourceTarget) => void;
}) {
  // Nothing to say when nobody configured it: the default is off.
  if (!sandbox || !text || (!sandbox.enabled.value && !sandbox.enabled.source)) return null;

  const words = text;
  const { title, command: commandLabel } = words;
  const enabledTarget = settingSource(sandbox.enabled, "sandbox:enabled");
  const here = targetKind === "directory" ? "in this folder" : "this file";

  if (!sandbox.enabled.value) {
    return (
      <Panel
        icon={<SandboxIcon className="text-om-muted" />}
        title={title}
        note={settingProvenance(sandbox.enabled, folder, homeDir)}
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

  const rules = [...sandbox.filesystem].sort(
    (a, b) => Number(b.matchesTarget) - Number(a.matchesTarget),
  );
  const verdicts = sandbox.target
    ? (["read", "write"] as const).map((access) => {
        const verdict = sandbox.target![access];
        return {
          access,
          verdict,
          rule: decidingRule(rules, access, verdict),
        };
      })
    : [];

  const excluded = listText(sandbox.excludedCommands);
  const allowed = listText(sandbox.allowedDomains);
  const denied = listText(sandbox.deniedDomains);

  return (
    <Panel
      icon={<SandboxIcon className="text-om-muted" />}
      title={title}
      note={words.note}
    >
      {verdicts.map(({ access, verdict, rule }) => {
        const key = `sandbox:verdict:${access}`;
        const explanation = sandbox.target
          ? accessReason(sandbox.target.reason, access)
          : "";
        const target = rule ? ruleTarget(rule, key) : enabledTarget;
        return (
          <AccessRow
            key={key}
            decision={ACCESS[verdict]}
            command={commandLabel}
            access={access}
            here={here}
            explanation={explanation}
            title={sandbox.target?.reason}
            active={target ? activeSourceKey === target.key : false}
            onOpen={target ? () => onOpenSource(target) : undefined}
          />
        );
      })}

      <div className="border-om-border/60 flex flex-wrap items-center gap-1.5 border-t px-3 py-1.5">
        {words.flags.map((flag) => {
          const key = `sandbox:${flag.id}`;
          const target = settingSource(flag.setting, key);
          return (
            <SettingChip
              key={flag.id}
              label={flag.label}
              value={flag.value}
              title={settingProvenance(flag.setting, folder, homeDir)}
              active={activeSourceKey === key}
              onOpen={target ? () => onOpenSource(target) : undefined}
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
              path={rowPath(rule.path, folder, homeDir)}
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
