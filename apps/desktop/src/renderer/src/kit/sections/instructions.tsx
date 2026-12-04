import { Fragment, type ReactNode } from "react";
import type { SettingRowConclusion } from "@agentpov/core";

import { DocIcon, MemoryIcon } from "../../components/Icons";
import { EmptyRow, Panel, SectionDivider } from "../Panel";
import { rowLink, type RowEnv, type RowLink } from "./env";
import { MemoryItemRow, type InstructionItem } from "./items";
import { SettingOriginRow } from "./settings";

/** The empty-row sentence while a context is still being resolved. */
export const RESOLVING = "Resolving…";

/** What an instruction row is keyed by: its kind, file and import line. */
export interface InstructionKeyFields {
  kind: string;
  path: string;
  importedAtLine?: number;
}

/** Key identifying an instruction row, shared by the file and folder views. */
export function instructionKey(entry: InstructionKeyFields): string {
  return `${entry.kind}:${entry.path}:${entry.importedAtLine ?? 0}`;
}

type RenderEntry<E> = (entry: E, link: RowLink) => ReactNode;

function instructionRows<E extends InstructionKeyFields>(
  entries: readonly E[],
  env: RowEnv,
  render: RenderEntry<E>,
): ReactNode[] {
  return entries.map((entry) => {
    const key = instructionKey(entry);
    return <Fragment key={key}>{render(entry, rowLink(env, key))}</Fragment>;
  });
}

/** The provider's instruction-files setting, when it reports one. */
function InstructionFilesSetting({
  row,
  env,
}: {
  row: SettingRowConclusion | undefined;
  env: RowEnv;
}) {
  if (!row) return null;
  return (
    <SettingOriginRow
      setting={row.setting}
      value={row.value}
      sourceKey="setting:instructionFiles"
      env={env}
    />
  );
}

/**
 * The file view's Instructions panel: the instruction-files setting, then one
 * row per entry in precedence order, lowest first.
 */
export function FileInstructionsPanel<E extends InstructionKeyFields>({
  setting,
  entries,
  files,
  rules,
  loading,
  empty,
  env,
  render,
}: {
  setting: SettingRowConclusion | undefined;
  entries: readonly E[];
  /** How many entries count as files in the note (imports do not). */
  files: number;
  /** How many of them are rule files. */
  rules: number;
  loading: boolean;
  /** The provider's sentence for an empty panel. */
  empty: string;
  env: RowEnv;
  render: RenderEntry<E>;
}) {
  return (
    <Panel
      icon={<DocIcon className="text-om-muted" />}
      title="Instructions"
      note={
        entries.length > 0
          ? `${files} files${
              rules > 0 ? ` · ${rules} rule${rules === 1 ? "" : "s"}` : ""
            } · ordered by precedence, lowest first`
          : undefined
      }
    >
      <InstructionFilesSetting row={setting} env={env} />
      {entries.length === 0 ? (
        <EmptyRow text={loading ? RESOLVING : empty} />
      ) : (
        instructionRows(entries, env, render)
      )}
    </Panel>
  );
}

/**
 * The folder view's Instructions panel. The project root shows one list; a
 * subfolder leads with what it adds on top of the root, then what it
 * inherits.
 */
export function FolderInstructionsPanel<E extends InstructionKeyFields>({
  isRoot,
  setting,
  own,
  inherited,
  loading,
  empty,
  env,
  render,
}: {
  isRoot: boolean;
  setting: SettingRowConclusion | undefined;
  /** Entries the folder itself adds (none at the root). */
  own: readonly E[];
  /** Everything else, in precedence order (all of them at the root). */
  inherited: readonly E[];
  loading: boolean;
  /** The provider's sentence for an empty panel. */
  empty: string;
  env: RowEnv;
  render: RenderEntry<E>;
}) {
  return (
    <Panel
      icon={<DocIcon className="text-om-muted" />}
      title="Instructions"
      note={
        isRoot
          ? inherited.length > 0
            ? `${inherited.length} ${inherited.length === 1 ? "entry" : "entries"} · ordered by precedence, lowest first`
            : undefined
          : `${own.length} added here · ${inherited.length} inherited`
      }
    >
      <InstructionFilesSetting row={setting} env={env} />
      {isRoot ? (
        inherited.length === 0 ? (
          <EmptyRow text={loading ? RESOLVING : empty} />
        ) : (
          instructionRows(inherited, env, render)
        )
      ) : (
        <>
          {own.length === 0 ? (
            <EmptyRow text={loading ? RESOLVING : "Nothing added by this folder."} />
          ) : (
            <>
              <SectionDivider label="added by this folder" />
              {instructionRows(own, env, render)}
            </>
          )}
          <SectionDivider label="inherited" />
          {inherited.length === 0 ? (
            <EmptyRow text={loading ? RESOLVING : empty} />
          ) : (
            instructionRows(inherited, env, render)
          )}
        </>
      )}
    </Panel>
  );
}

/**
 * The Memory panel: the memory folder as its note, then one row per memory
 * file, or the empty sentence. With `showEmpty` false it is left out while
 * there are no memory files.
 */
export function MemoryPanel({
  dir,
  entries,
  showEmpty = true,
  env,
}: {
  /** Short form of the folder the memory files sit in; null with none. */
  dir: string | null;
  entries: readonly InstructionItem[];
  /** Whether the panel shows, with its empty sentence, when there are no entries. */
  showEmpty?: boolean;
  env: RowEnv;
}) {
  if (!showEmpty && entries.length === 0) return null;
  return (
    <Panel
      icon={<MemoryIcon className="text-om-muted" />}
      title="Memory"
      note={dir !== null ? <span className="font-mono">{dir}/</span> : undefined}
    >
      {entries.length === 0 ? (
        <EmptyRow text="No memory files for this project." />
      ) : (
        entries.map((entry) => {
          const key = `memory:${entry.path}`;
          return <MemoryItemRow key={key} entry={entry} env={env} link={rowLink(env, key)} />;
        })
      )}
    </Panel>
  );
}
