import type { VerdictDecision } from "@agentpov/core";

import { DecisionBadge, LayerBadge, OffNote } from "./badges";
import { RowButton } from "./RowButton";

/**
 * `allow  Bash read  this file  …why`: whether a command runner may read or
 * write the target. Opens the rule (or setting) that decided it; inert when
 * nothing does.
 */
export function AccessRow({
  decision,
  command,
  access,
  here,
  explanation,
  title,
  active,
  onOpen,
}: {
  decision: VerdictDecision;
  /** The command runner as the provider names it. */
  command: string;
  access: string;
  /** `this file` / `in this folder`. */
  here: string;
  explanation: string;
  title: string | undefined;
  active: boolean;
  onOpen?: () => void;
}) {
  const body = (
    <>
      <DecisionBadge decision={decision}>{decision}</DecisionBadge>
      <span className="shrink-0 font-mono text-xs">{command} {access}</span>
      <span className="text-om-muted shrink-0 text-[11px]">{here}</span>
      <span
        className="text-om-muted min-w-0 flex-1 truncate text-right text-[11px]"
        title={explanation}
      >
        {explanation}
      </span>
    </>
  );
  return onOpen ? (
    <RowButton active={active} height="h-[30px]" title={title} onClick={onOpen}>
      {body}
    </RowButton>
  ) : (
    <div
      className="border-om-border/60 flex h-[30px] items-center gap-2.5 border-t px-3 first:border-t-0"
      title={title}
    >
      {body}
    </div>
  );
}

/**
 * `read  ./secrets/**  PROJECT  matches this file`: one path rule, with where
 * it came from when it was derived from something else.
 */
export function PathRuleRow({
  decision,
  access,
  pattern,
  fromPermission,
  fromCredentials,
  badge,
  ignored,
  matches,
  path,
  title,
  active,
  onOpen,
}: {
  decision: VerdictDecision;
  access: string;
  pattern: string;
  /** The permission rule it was derived from. */
  fromPermission?: string;
  /** The credentials mode it was derived from. */
  fromCredentials?: string;
  badge: string;
  /** Why it is dropped, when it is. */
  ignored?: string;
  /** `matches this file` wording, when it covers the target. */
  matches: string | null;
  /** Short path of the file that holds it. */
  path: string;
  title: string;
  active: boolean;
  onOpen: () => void;
}) {
  return (
    <RowButton
      active={active}
      dim={ignored !== undefined}
      height="h-[30px]"
      title={title}
      onClick={onOpen}
    >
      <DecisionBadge decision={decision}>{access}</DecisionBadge>
      <span
        className={`min-w-0 flex-1 truncate font-mono text-xs ${
          ignored ? "text-om-muted line-through" : ""
        }`}
      >
        {pattern}
        {fromPermission ? (
          <span className="text-om-muted"> from {fromPermission}</span>
        ) : fromCredentials ? (
          <span className="text-om-muted"> credentials ({fromCredentials})</span>
        ) : null}
      </span>
      <LayerBadge>{badge}</LayerBadge>
      {ignored ? (
        <OffNote text={`ignored: ${ignored}`} />
      ) : matches !== null ? (
        <span
          className={`shrink-0 text-[11px] ${
            decision === "deny" ? "text-om-deny" : "text-om-allow"
          }`}
        >
          {matches}
        </span>
      ) : (
        <span className="text-om-muted max-w-[35%] shrink-0 truncate font-mono text-[11px]">
          {path}
        </span>
      )}
    </RowButton>
  );
}

/** `excluded  docker, git`: a labelled list on one line. */
export function ListRow({ label, value }: { label: string; value: string }) {
  return (
    <div className="border-om-border/60 flex h-[30px] items-center gap-2.5 border-t px-3 first:border-t-0">
      <span className="text-om-muted w-[104px] shrink-0 text-[11px]">{label}</span>
      <span className="min-w-0 flex-1 truncate font-mono text-xs" title={value}>
        {value}
      </span>
    </div>
  );
}
