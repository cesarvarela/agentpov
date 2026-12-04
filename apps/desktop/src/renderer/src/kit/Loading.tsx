import type { ReactNode } from "react";

import { LoadAlwaysIcon, LoadOnDemandIcon, LoadOnReadIcon } from "../components/Icons";

/** How a file reaches the agent's context: at startup, on read, or on demand. */
export type LoadingMode = "always" | "on-read" | "on-demand";

/**
 * Single source of truth for how a loading mode is drawn: glyph, colour class
 * and the wording used in the tooltip, the aria label and the legend.
 *
 * Teal/solid is always in context; the two lazy modes share violet and are told
 * apart by shape — half-filled is pulled in when a file under it is read,
 * dashed is only recalled on demand. Amber is the app's accent and orange is
 * agent identity, so neither appears here.
 */
export const LOADING_MODES = {
  always: {
    Icon: LoadAlwaysIcon,
    className: "text-om-teal",
    label: "always",
    legend: "always loaded",
  },
  "on-read": {
    Icon: LoadOnReadIcon,
    className: "text-om-violet",
    label: "on read",
    legend: "loaded when a file under it is read",
  },
  "on-demand": {
    Icon: LoadOnDemandIcon,
    className: "text-om-violet",
    label: "on demand",
    legend: "recalled on demand",
  },
} as const satisfies Record<
  LoadingMode,
  {
    Icon: (props: { className?: string }) => ReactNode;
    className: string;
    label: string;
    legend: string;
  }
>;

export const LOADING_MODE_ORDER: LoadingMode[] = [
  "always",
  "on-read",
  "on-demand",
];

/**
 * How the agent pulls this file into context, as a 12px glyph in a fixed
 * 16px slot so rows stay aligned. The entry's `reason` rides along as the
 * tooltip; `LoadingLegend` spells the three glyphs out.
 */
export function LoadingGlyph({
  loading,
  reason,
}: {
  loading: LoadingMode;
  reason: string;
}) {
  const mode = LOADING_MODES[loading];
  return (
    <span
      className={`flex w-4 shrink-0 items-center justify-center ${mode.className}`}
      title={reason}
      aria-label={mode.label}
      role="img"
    >
      <mode.Icon />
    </span>
  );
}

/** The empty 16px slot a row keeps where another row has a loading glyph. */
export function GlyphSpacer() {
  return <span className="w-4 shrink-0" />;
}

/**
 * What the three loading glyphs mean. Rendered once at the bottom of the
 * scrolled pane, so it inherits the pane's horizontal padding and lines up with
 * the panel edges; it scrolls with the content rather than sticking.
 */
export function LoadingLegend() {
  return (
    <div className="text-om-muted flex shrink-0 flex-wrap items-center gap-x-4 gap-y-1 pt-0.5 text-[11px]">
      {LOADING_MODE_ORDER.map((loading) => {
        const mode = LOADING_MODES[loading];
        return (
          <span key={loading} className="flex items-center gap-1.5">
            <span className={`flex w-4 shrink-0 items-center justify-center ${mode.className}`}>
              <mode.Icon />
            </span>
            {mode.legend}
          </span>
        );
      })}
    </div>
  );
}
