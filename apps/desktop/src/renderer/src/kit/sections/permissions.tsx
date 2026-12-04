import type {
  ConfigLayer,
  ConfigSource,
  RuleNote,
  RuleRef,
  TargetKind,
  VerdictDecision,
  VerdictRow as Verdict,
} from "@agentpov/core";

import { ShieldIcon } from "../../components/Icons";
import { CountedFileRow, RuleRow } from "../entryRows";
import { EmptyRow, Panel, SectionDivider } from "../Panel";
import { VerdictRow } from "../VerdictRow";
import { rowLink, type RowEnv, type RowLink } from "./env";
import { RESOLVING } from "./instructions";
import {
  layerLabel,
  layerRank,
  plural,
  ruleNoteView,
  ruleSourceMatches,
  SETTINGS_LAYER_ORDER,
} from "./labels";

/** What the permission sections read from a rule to list, count, key and draw it. */
export interface RuleItem extends ConfigSource {
  /** Rule text as written. */
  rule: string;
  decision: VerdictDecision;
  /** It hits the target on screen. */
  matchesFile: boolean;
  /** A rule with a stronger decision beat it. */
  overridden: boolean;
  /** Set when the rule is dropped; says why. */
  ignored?: string;
}

function ruleRow(
  rule: RuleItem,
  key: string,
  note: RuleNote | undefined,
  targetKind: TargetKind,
  env: RowEnv,
) {
  return (
    <PermissionRuleRow
      key={key}
      decision={rule.decision}
      rule={rule.rule}
      overridden={rule.overridden}
      ignored={rule.ignored}
      source={rule}
      path={env.rowPath(rule.path)}
      note={note}
      targetKind={targetKind}
      link={rowLink(env, key)}
    />
  );
}

/**
 * `ALLOW  Edit(src/**)  Project  settings.json  matches this folder`:
 * one permission rule, faded when another beat it and struck through when it
 * is out of play (overridden or ignored).
 */
function PermissionRuleRow({
  decision,
  rule,
  overridden,
  ignored,
  source,
  path,
  note: conclusion,
  targetKind,
  link,
}: {
  decision: VerdictDecision;
  /** Rule text as written. */
  rule: string;
  overridden: boolean;
  ignored: string | undefined;
  /** The file that holds the rule. */
  source: ConfigSource;
  /** Short form of `source.path`. */
  path: string;
  /** The provider's note on this rule. */
  note: RuleNote | undefined;
  targetKind: TargetKind;
  link: RowLink;
}) {
  const note = conclusion ? ruleNoteView(conclusion, targetKind) : { text: "" };
  const outOfPlay = overridden || ignored !== undefined;

  return (
    <RuleRow
      decision={decision}
      rule={rule}
      faded={Boolean(overridden && !ignored)}
      struck={outOfPlay}
      dim={ignored !== undefined}
      badge={layerLabel(source.layer)}
      path={path}
      pathTitle={source.path}
      note={note}
      title={ignored ? `ignored: ${ignored}` : source.path}
      active={link.active}
      onOpen={() =>
        link.open({ path: source.path, layer: source.layer, matches: ruleSourceMatches({ rule }) })
      }
    />
  );
}

/**
 * The file view's verdict rows: what the agent does with each tool call on
 * the target, as the provider concluded, then the deny rules that still hit
 * it and are not already shown as a verdict.
 */
function VerdictRows({
  verdicts: concluded,
  denyRules: denying,
  subject,
  env,
}: {
  verdicts: readonly Verdict[];
  /** Deny rules that hit the target and were not overridden. */
  denyRules: readonly RuleRef[];
  /** The target as a call names it, e.g. `src/a.ts`. */
  subject: string;
  env: RowEnv;
}) {
  // The provider's verdicts, each with the `Tool(path)` call it judges.
  const verdicts = concluded.map((verdict) => ({
    ...verdict,
    call: `${verdict.tool}(${subject})`,
  }));
  // Deny rules that hit this file (or something it imports) and were not
  // overridden, minus any already shown as a resolved verdict above.
  const denyRules = denying.filter(
    (rule) => !verdicts.some((verdict) => verdict.call === rule.rule),
  );
  return (
    <>
      {verdicts.map((verdict) => {
        const rule = verdict.rule;
        const key = `verdict:${verdict.tool}`;
        return (
          <VerdictRow
            key={key}
            decision={verdict.decision}
            call={verdict.tool}
            callTitle={verdict.call}
            explanation={
              rule
                ? `from ${rule.rule} · ${layerLabel(rule.layer)} · ${env.rowPath(rule.path)}`
                : (verdict.reason ?? "")
            }
            active={env.activeSourceKey === key}
            onOpen={
              rule
                ? () =>
                    env.onOpenSource({
                      key,
                      path: rule.path,
                      layer: rule.layer,
                      matches: ruleSourceMatches(rule),
                    })
                : undefined
            }
          />
        );
      })}
      {denyRules.map((rule, index) => {
        const key = `verdict:deny:${rule.path}:${rule.rule}:${index}`;
        return (
          <VerdictRow
            key={key}
            decision="deny"
            call={rule.rule}
            explanation={`from ${rule.rule} · ${layerLabel(rule.layer)} · ${env.rowPath(rule.path)}`}
            active={env.activeSourceKey === key}
            onOpen={() =>
              env.onOpenSource({
                key,
                path: rule.path,
                layer: rule.layer,
                matches: ruleSourceMatches(rule),
              })
            }
          />
        );
      })}
    </>
  );
}

/**
 * The file view's Permissions panel: verdicts, the rules that match the file
 * (overridden ones included), and the settings files with how many rules
 * each holds. With nothing resolved, one empty row.
 */
export function FilePermissionsPanel({
  loading,
  resolved,
  env,
}: {
  loading: boolean;
  /** Null while there is no context. */
  resolved: {
    /** The provider's verdicts on the target, one per tool. */
    verdicts: readonly Verdict[];
    /** Deny rules that hit the target and were not overridden. */
    denyRules: readonly RuleRef[];
    /** The note beside each rule, in the order of `rules`. */
    ruleNotes: readonly RuleNote[];
    /** Every rule, in the order `ruleNotes` follows. */
    rules: readonly RuleItem[];
    /** Settings files read, in any order. */
    settings: readonly ConfigSource[];
    /** The target as a call names it. */
    subject: string;
  } | null;
  env: RowEnv;
}) {
  const rules = resolved?.rules ?? [];
  // Rules whose specifier hits this file, overridden ones included.
  const matching = rules.filter((rule) => rule.matchesFile);
  const ignored = rules.filter((rule) => rule.ignored).length;

  return (
    <Panel
      icon={<ShieldIcon className="text-om-muted" />}
      title="Permissions"
      note={
        resolved
          ? `${matching.length} matching of ${plural(rules.length, "rule")}${
              ignored > 0 ? ` · ${ignored} ignored` : ""
            }`
          : undefined
      }
    >
      {!resolved ? (
        <EmptyRow text={loading ? RESOLVING : "No verdicts resolved."} />
      ) : (
        <>
          <VerdictRows
            verdicts={resolved.verdicts}
            denyRules={resolved.denyRules}
            subject={resolved.subject}
            env={env}
          />

          <SectionDivider label="Matching rules" />
          {matching.length === 0 ? (
            <EmptyRow text="No rule matches this file." />
          ) : (
            matching.map((rule, index) => {
              const key = `permission:${rule.path}:${rule.rule}:${index}`;
              return ruleRow(rule, key, resolved.ruleNotes[rules.indexOf(rule)], "file", env);
            })
          )}

          <SectionDivider label="Settings files" />
          {resolved.settings.length === 0 ? (
            <EmptyRow text="No settings files found." />
          ) : (
            [...resolved.settings]
              .sort((a, b) => layerRank(a.layer) - layerRank(b.layer))
              .map((entry) => {
                const key = `settings:${entry.path}`;
                const count = rules.filter((rule) => rule.path === entry.path).length;
                return (
                  <CountedFileRow
                    key={key}
                    badge={layerLabel(entry.layer)}
                    path={env.rowPath(entry.path)}
                    count={`${count} rule${count === 1 ? "" : "s"}`}
                    title={entry.path}
                    active={env.activeSourceKey === key}
                    onOpen={() => env.onOpenSource({ key, path: entry.path, layer: entry.layer })}
                  />
                );
              })
          )}
        </>
      )}
    </Panel>
  );
}

/** Rules bucketed by layer, highest precedence first; empty layers dropped. */
function groupByLayer<R extends ConfigSource>(rules: readonly R[]): { layer: ConfigLayer; rules: R[] }[] {
  return SETTINGS_LAYER_ORDER.map((layer) => ({
    layer,
    rules: rules.filter((rule) => rule.layer === layer),
  })).filter((group) => group.rules.length > 0);
}

/**
 * The folder view's Permissions panel: every rule that could cover something
 * inside the folder. The project root lists them by layer; a subfolder leads
 * with the rules aimed at it, then the inherited ones by layer.
 *
 * Deliberately has no verdict rows: there is no tool call to judge yet.
 */
export function FolderPermissionsPanel<R extends RuleItem>({
  isRoot,
  loading,
  rules,
  notes,
  aimsAtFolder,
  env,
}: {
  isRoot: boolean;
  loading: boolean;
  /** Every rule, in the order `notes` follows; null while there is no context. */
  rules: readonly R[] | null;
  notes: readonly RuleNote[];
  /** Per rule, same order: it aims at the folder rather than the whole project. */
  aimsAtFolder: readonly boolean[];
  env: RowEnv;
}) {
  const all = rules ?? [];
  const matching = all.filter((rule) => rule.matchesFile);
  const folderRules = isRoot ? [] : matching.filter((rule) => aimsAtFolder[all.indexOf(rule)] === true);
  const inheritedRules = matching.filter((rule) => !folderRules.includes(rule));
  const groups = groupByLayer(isRoot ? matching : inheritedRules);
  const ignored = all.filter((rule) => rule.ignored).length;

  const rows = (list: readonly R[], keyPrefix: string) =>
    list.map((rule, index) => {
      const key = `${keyPrefix}:${rule.layer}:${rule.path}:${rule.rule}:${index}`;
      return ruleRow(rule, key, notes[all.indexOf(rule)], "directory", env);
    });

  return (
    <Panel
      icon={<ShieldIcon className="text-om-muted" />}
      title="Permissions"
      note={
        rules
          ? `${
              isRoot
                ? `${matching.length} of ${plural(rules.length, "rule")} could apply here`
                : `${folderRules.length} for this folder · ${inheritedRules.length} inherited · of ${plural(rules.length, "rule")}`
            }${ignored > 0 ? ` · ${ignored} ignored` : ""}`
          : undefined
      }
    >
      {matching.length === 0 ? (
        <EmptyRow text={loading ? RESOLVING : "No rule reaches into this folder."} />
      ) : (
        <>
          {isRoot || folderRules.length === 0 ? null : (
            <>
              <SectionDivider label="this folder" />
              {rows(folderRules, "folder-permission")}
            </>
          )}
          {isRoot ? null : <SectionDivider label="inherited" />}
          {!isRoot && inheritedRules.length === 0 ? (
            <EmptyRow text="No inherited rule reaches into this folder." />
          ) : null}
          {groups.map((group) => (
            <div key={group.layer} className="flex flex-col">
              <SectionDivider label={layerLabel(group.layer).toLowerCase()} />
              {rows(group.rules, "permission")}
            </div>
          ))}
        </>
      )}
    </Panel>
  );
}
