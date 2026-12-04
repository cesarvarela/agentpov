import { Badge } from "@agentpov/ui";

import { ImportIcon } from "../components/Icons";
import { LayerBadge } from "./badges";
import { GlyphSpacer, LoadingGlyph, type LoadingMode } from "./Loading";
import { RowButton } from "./RowButton";

/** What every instruction row carries: how it loads and how to open it. */
interface LoadedRowProps {
  loading: LoadingMode;
  /** Why it is in context; the glyph's tooltip. */
  reason: string;
  active: boolean;
  onOpen: () => void;
}

/** An imported file, indented under the file that pulls it in. */
export function ImportRow({
  path,
  title,
  note,
  loading,
  reason,
  active,
  onOpen,
}: LoadedRowProps & {
  /** Short path shown in the row. */
  path: string;
  title: string;
  /** Where it is inlined, e.g. `inlined at line 3 of README.md`. */
  note: string;
}) {
  return (
    <RowButton
      active={active}
      height="h-7"
      padding="pr-3 pl-[34px]"
      title={title}
      onClick={onOpen}
    >
      <ImportIcon className="text-om-muted shrink-0" />
      <Badge className="w-[52px] shrink-0 justify-center">import</Badge>
      <LoadingGlyph loading={loading} reason={reason} />
      <span className="text-om-muted min-w-0 flex-1 truncate font-mono text-xs">
        {path}
      </span>
      <span className="text-om-muted shrink-0 text-[11px]">{note}</span>
    </RowButton>
  );
}

/**
 * Instruction text held in a setting rather than a file of its own: the row
 * names the setting and opens the file that holds it.
 */
export function InlineTextRow({
  badge,
  name,
  summary,
  size,
  title,
  loading,
  reason,
  active,
  onOpen,
}: LoadedRowProps & {
  badge: string;
  /** The setting's key. */
  name: string;
  summary: string;
  size: string | null;
  title: string;
}) {
  return (
    <RowButton active={active} height="h-[30px]" title={title} onClick={onOpen}>
      <LayerBadge>{badge}</LayerBadge>
      <LoadingGlyph loading={loading} reason={reason} />
      <span className="text-om-text shrink-0 font-mono text-xs">{name}</span>
      <span className="text-om-muted min-w-0 flex-1 truncate text-[11px]">
        {summary}
      </span>
      <span className="text-om-muted shrink-0 text-[11px]">{size}</span>
    </RowButton>
  );
}

/**
 * A file that only loads for some paths: the glyph already says "on read";
 * the second line says what for.
 */
export function ScopedFileRow({
  badge,
  path,
  globs,
  size,
  title,
  loading,
  reason,
  active,
  onOpen,
}: LoadedRowProps & {
  badge: string;
  path: string;
  /** The globs it applies to, joined; absent when it has none. */
  globs?: string;
  size: string | null;
  title: string;
}) {
  return (
    <RowButton
      active={active}
      height={globs ? "min-h-[42px] py-1.5" : "h-[30px]"}
      title={title}
      onClick={onOpen}
    >
      <LayerBadge>{badge}</LayerBadge>
      <LoadingGlyph loading={loading} reason={reason} />
      <span className="flex min-w-0 flex-1 flex-col">
        <span className="text-om-text truncate font-mono text-xs">{path}</span>
        {globs ? (
          <span
            className="text-om-muted truncate font-mono text-[11px]"
            title={globs}
          >
            {globs}
          </span>
        ) : null}
      </span>
      <span className="text-om-muted shrink-0 text-[11px]">{size}</span>
    </RowButton>
  );
}

/**
 * One instruction file: layer, glyph, path, an optional note, size. A file
 * found but not in context keeps the glyph's slot empty, and may be faded.
 */
export function InstructionFileRow({
  badge,
  path,
  note,
  size,
  title,
  loading,
  reason,
  dim = false,
  active,
  onOpen,
}: Omit<LoadedRowProps, "loading"> & {
  /** How it loads; null when it is not in context (an empty glyph slot). */
  loading: LoadingMode | null;
  badge: string;
  path: string;
  /** A few words on why it is read, with a longer tooltip. */
  note?: { text: string; title: string };
  size: string | null;
  title: string;
  /** Faded: found on disk but out of play. */
  dim?: boolean;
}) {
  return (
    <RowButton active={active} dim={dim} height="h-[30px]" title={title} onClick={onOpen}>
      <LayerBadge>{badge}</LayerBadge>
      {loading === null ? <GlyphSpacer /> : <LoadingGlyph loading={loading} reason={reason} />}
      <span className="text-om-text min-w-0 flex-1 truncate font-mono text-xs">
        {path}
      </span>
      {note ? (
        <span className="text-om-muted shrink-0 text-[11px]" title={note.title}>
          {note.text}
        </span>
      ) : null}
      <span className="text-om-muted shrink-0 text-[11px]">{size}</span>
    </RowButton>
  );
}

/** One memory file: layer, glyph, file name, one-line summary. */
export function MemoryFileRow({
  badge,
  name,
  summary,
  title,
  loading,
  reason,
  active,
  onOpen,
}: LoadedRowProps & {
  badge: string;
  name: string;
  summary: string | undefined;
  title: string;
}) {
  return (
    <RowButton active={active} height="h-8" title={title} onClick={onOpen}>
      <LayerBadge>{badge}</LayerBadge>
      <LoadingGlyph loading={loading} reason={reason} />
      <span className="w-[150px] shrink-0 truncate font-mono text-xs">{name}</span>
      <span className="text-om-muted min-w-0 flex-1 truncate text-[11px]">
        {summary}
      </span>
    </RowButton>
  );
}
