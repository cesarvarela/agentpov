import type { ReactNode } from "react";
import { Badge, ScrollArea } from "@agentpov/ui";

/**
 * The context screen's scrolled pane. `busy` sets `aria-busy` while a
 * refresh runs; screens that do not report it leave the attribute off.
 */
export function ScreenScroll({ busy, children }: { busy?: boolean; children: ReactNode }) {
  return (
    <ScrollArea
      className="flex flex-1 flex-col gap-3.5 px-5 py-4"
      {...(busy === undefined ? {} : { "aria-busy": busy })}
    >
      {children}
    </ScrollArea>
  );
}

/** The header block above the panels: title line, intro, chips. */
export function ScreenHeader({
  tight = false,
  children,
}: {
  /** Tighter spacing (`gap-1` rather than `gap-2.5`), as the folder view draws it. */
  tight?: boolean;
  children: ReactNode;
}) {
  return (
    <div className={tight ? "flex shrink-0 flex-col gap-1" : "flex shrink-0 flex-col gap-2.5"}>
      {children}
    </div>
  );
}

/** The column the panels sit in, below the header. */
export function ScreenBody({ children }: { children: ReactNode }) {
  return <div className="flex flex-col gap-3.5">{children}</div>;
}

/** The title line: the target's name, then whatever follows it. */
export function TitleLine({ children }: { children: ReactNode }) {
  return <div className="flex flex-wrap items-baseline gap-2">{children}</div>;
}

/** A folder target's title: its name, a trailing slash below the root, and the folder badge. */
export function FolderTitle({
  label,
  title,
  trailingSlash,
}: {
  label: string;
  /** Full path, as the tooltip. */
  title: string;
  trailingSlash: boolean;
}) {
  return (
    <>
      <span className="font-mono text-[17px] font-medium" title={title}>
        {label}
        {trailingSlash ? "/" : ""}
      </span>
      <Badge variant="amber">folder</Badge>
    </>
  );
}

/**
 * A file target's title, as a button that opens its source: the muted
 * directory, then the name, which each screen draws itself.
 */
export function FileTitleButton({
  dir,
  onOpen,
  children,
}: {
  dir: ReactNode;
  onOpen: () => void;
  /** The file name. */
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      onClick={onOpen}
      title="View file source"
      className="group flex cursor-pointer flex-wrap items-baseline gap-2 text-left"
    >
      <span className="text-om-muted font-mono text-xs">{dir}</span>
      {children}
    </button>
  );
}

/** Muted facts after a file title: language, line count. */
export function TitleMeta({ children }: { children: ReactNode }) {
  return <span className="text-om-muted text-[11px]">{children}</span>;
}

/** One muted sentence under the title saying what the screen shows. */
export function ScreenIntro({ children }: { children: ReactNode }) {
  return <p className="text-om-muted text-xs">{children}</p>;
}

/** What the screen shows before anything is selected. */
export function NoTargetState() {
  return (
    <div className="flex flex-1 flex-col items-center justify-center gap-2 px-8 text-center">
      <p className="text-om-text text-sm">Open a folder to get started.</p>
      <p className="text-om-muted max-w-sm text-xs">
        agentpov will show the instructions, memory, permission rules and
        hooks that apply to it.
      </p>
    </div>
  );
}

/**
 * The collapsed "what this screen does not model" footer: a list of notes,
 * then anything else the screen wants to add (paths it read from).
 */
export function CoverageNotes({
  summary,
  notes,
  children,
}: {
  summary: string;
  notes: string[];
  children?: ReactNode;
}) {
  return (
    <details className="text-om-muted shrink-0 text-[11px]">
      <summary className="cursor-pointer">{summary}</summary>
      <ul className="mt-2 list-disc space-y-1 pl-4">
        {notes.map((note) => (
          <li key={note}>{note}</li>
        ))}
      </ul>
      {children}
    </details>
  );
}
