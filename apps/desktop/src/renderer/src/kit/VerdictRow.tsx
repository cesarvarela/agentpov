import type { VerdictDecision } from "@agentpov/core";

import { DecisionBadge } from "./badges";
import { InertRow, RowButton } from "./RowButton";

/** One `DENY  Edit(foo.ts)  from <rule> · <layer> · <file>` line. */
export function VerdictRow({
  decision,
  call,
  callTitle,
  explanation,
  active,
  onOpen,
}: {
  decision: VerdictDecision;
  call: string;
  /** Full `Tool(path)` text for the tooltip when `call` is just the tool name. */
  callTitle?: string;
  explanation: string;
  active: boolean;
  /** Omitted when no rule backs the verdict, which makes the row inert. */
  onOpen?: () => void;
}) {
  const body = (
    <>
      <DecisionBadge decision={decision}>{decision.toUpperCase()}</DecisionBadge>
      <span className="min-w-0 flex-1 truncate font-mono text-xs" title={callTitle ?? call}>
        {call}
      </span>
      <span
        className="text-om-muted shrink-0 text-[11px] whitespace-nowrap"
        title={explanation}
      >
        {explanation}
      </span>
    </>
  );

  if (!onOpen) {
    return <InertRow>{body}</InertRow>;
  }

  return (
    <RowButton active={active} height="h-[30px]" title={explanation} onClick={onOpen}>
      {body}
    </RowButton>
  );
}
