import type { ReactNode } from "react";
import { Badge } from "@agentpov/ui";
import type { RuleNote, VerdictDecision } from "@agentpov/core";

/** Badge colour per permission decision. */
export const DECISION_VARIANT = {
  allow: "allow",
  ask: "ask",
  deny: "deny",
} as const satisfies Record<VerdictDecision, string>;

/** Text colour of a rule row's right-hand note, per the provider's tone. */
export const NOTE_TONE: Record<RuleNote["tone"], string> = {
  muted: "text-om-muted",
  overridden: "text-om-amber",
  deny: "text-om-deny",
  allow: "text-om-allow",
};

/**
 * Where something is defined (USER, PROJECT, plugin, …) as a fixed-width
 * square badge: structure, not state, so it has no colour.
 */
export function LayerBadge({ children }: { children: ReactNode }) {
  return <Badge className="w-[66px] shrink-0 justify-center">{children}</Badge>;
}

/** A decision pill (allow / ask / deny), faded when the rule lost. */
export function DecisionBadge({
  decision,
  faded = false,
  children,
}: {
  decision: VerdictDecision;
  faded?: boolean;
  children: ReactNode;
}) {
  return (
    <Badge
      variant={DECISION_VARIANT[decision]}
      className={`w-[46px] shrink-0 justify-center ${faded ? "opacity-50" : ""}`}
    >
      {children}
    </Badge>
  );
}

/** Right-hand muted note on an out-of-play row; the tooltip has the rest. */
export function OffNote({ text, title }: { text: string; title?: string }) {
  return (
    <span
      className="text-om-muted max-w-[40%] shrink-0 truncate text-[11px]"
      title={title ?? text}
    >
      {text}
    </span>
  );
}
