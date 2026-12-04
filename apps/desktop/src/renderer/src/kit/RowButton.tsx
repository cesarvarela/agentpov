import type { ReactNode } from "react";

import { LayerBadge } from "./badges";

/** A card row that opens its backing file in the source pane. */
export function RowButton({
  active,
  bg,
  dim = false,
  height,
  padding = "px-3",
  title,
  onClick,
  children,
}: {
  active: boolean;
  /** Background class for the resting state, if the row has one. */
  bg?: string;
  /**
   * Faded row: the entry is on disk but out of play — a disabled MCP server, a
   * shadowed skill or subagent. Same treatment an overridden rule gets.
   */
  dim?: boolean;
  height: string;
  padding?: string;
  title?: string;
  onClick: () => void;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      title={title}
      className={`border-om-border/60 flex w-full shrink-0 cursor-pointer items-center gap-2.5 border-t text-left transition-colors first:border-t-0 ${height} ${padding} ${
        dim ? "opacity-50" : ""
      } ${
        active
          ? "om-prism-row-active"
          : `${bg ?? ""} hover:bg-om-raised`
      }`}
    >
      {children}
    </button>
  );
}

/** A 30px row with nothing to open: same frame as `RowButton`, inert. */
export function InertRow({ children }: { children: ReactNode }) {
  return (
    <div className="border-om-border/60 flex h-[30px] w-full shrink-0 items-center gap-2.5 border-t px-3 first:border-t-0">
      {children}
    </div>
  );
}

/** A `RowButton` led by a layer badge; the caller supplies the rest of the row. */
export function BadgedRow({
  badge,
  active,
  dim,
  height,
  title,
  onClick,
  children,
}: {
  badge: string;
  active: boolean;
  dim?: boolean;
  height: string;
  title?: string;
  onClick: () => void;
  children: ReactNode;
}) {
  return (
    <RowButton active={active} dim={dim} height={height} title={title} onClick={onClick}>
      <LayerBadge>{badge}</LayerBadge>
      {children}
    </RowButton>
  );
}
