import type { ReactNode } from "react";

/**
 * `mode  acceptEdits` — one session-wide setting as a small square chip, in the
 * layer-badge family: structure, not state, so no colour. Opens the file that
 * set it; inert (no `onOpen`) when the value is the agent's default.
 */
export function SettingChip({
  label,
  value,
  title,
  active,
  onOpen,
}: {
  label: string;
  value: string;
  title: string;
  active: boolean;
  onOpen?: () => void;
}) {
  const body = (
    <>
      <span className="text-om-muted">{label}</span>
      <span className="text-om-text font-mono">{value}</span>
    </>
  );
  const base =
    "flex h-6 shrink-0 items-center gap-1.5 rounded-[4px] border px-2 text-[11px]";
  if (!onOpen) {
    return (
      <span className={`${base} border-om-border`} title={title}>
        {body}
      </span>
    );
  }
  return (
    <button
      type="button"
      onClick={onOpen}
      title={title}
      className={`${base} cursor-pointer transition-colors ${
        active
          ? "border-om-amber bg-om-amber-bg"
          : "border-om-border hover:bg-om-raised"
      }`}
    >
      {body}
    </button>
  );
}

/**
 * A row of session chips, then an optional muted note (why a setting reads the
 * way it does), truncated with the full text in its tooltip, then optional
 * controls pushed to the right end of the row.
 */
export function ChipRow({
  note,
  actions,
  children,
}: {
  note?: string;
  /** Header controls (refresh, copy), at the right end; omitted, nothing is drawn. */
  actions?: ReactNode;
  children: ReactNode;
}) {
  return (
    <div className="flex shrink-0 flex-wrap items-center gap-1.5">
      {children}
      {note ? (
        <span className="text-om-muted min-w-0 truncate text-[11px]" title={note}>
          {note}
        </span>
      ) : null}
      {actions ? <div className="ml-auto flex shrink-0 items-center gap-1.5">{actions}</div> : null}
    </div>
  );
}
