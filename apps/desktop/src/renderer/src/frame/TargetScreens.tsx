import type { ReactNode } from "react";
import type { TargetKind } from "@agentpov/core";

import { Diagnostics, LoadingLegend } from "../kit";
import {
  FileTitleButton,
  FolderTitle,
  NoTargetState,
  ScreenBody,
  ScreenHeader,
  ScreenIntro,
  ScreenScroll,
  TitleLine,
  TitleMeta,
} from "./ScreenFrame";

/**
 * Picks the file or the folder view for whatever the tree has selected, and
 * the empty state when nothing is.
 */
export function TargetViews({
  target,
  file,
  folder,
}: {
  target: { path: string; kind: TargetKind } | null;
  file: (path: string) => ReactNode;
  folder: (path: string) => ReactNode;
}) {
  if (!target) return <NoTargetState />;
  return target.kind === "directory" ? folder(target.path) : file(target.path);
}

/**
 * The file view's frame: the file's name as a button that opens its source,
 * its language and size, the session chips, then the panels.
 */
export function FileScreen({
  dir,
  name,
  nameTitle,
  active,
  onOpen,
  language,
  detail,
  chips,
  children,
}: {
  /** The muted directory before the name, e.g. `~/app/src/`. */
  dir: string;
  name: string;
  /** Tooltip of the name: the project-relative path. */
  nameTitle: string;
  /** The file's source is the one on show. */
  active: boolean;
  onOpen: () => void;
  language: string;
  /** Line count, when it has been read. */
  detail: { lines: number; truncated: boolean } | null;
  /** The session chips; null while there is no context. */
  chips: ReactNode;
  children: ReactNode;
}) {
  return (
    <ScreenScroll>
      <ScreenHeader>
        <TitleLine>
          <FileTitleButton dir={dir} onOpen={onOpen}>
            <span
              className={`font-mono text-[17px] font-medium underline-offset-4 group-hover:underline ${
                active ? "text-om-amber" : "group-hover:text-om-amber"
              }`}
              title={nameTitle}
            >
              {name}
            </span>
          </FileTitleButton>
          <TitleMeta>
            {language}
            {detail ? ` · ${detail.lines} lines` : ""}
            {detail?.truncated ? " (truncated)" : ""}
          </TitleMeta>
        </TitleLine>
        {chips}
      </ScreenHeader>

      <ScreenBody>{children}</ScreenBody>
    </ScreenScroll>
  );
}

/**
 * The folder view's frame: the folder's name, one sentence on what the view
 * shows, the session chips, then the panels.
 */
export function FolderScreen({
  isRoot,
  label,
  title,
  rootIntro,
  chips,
  children,
}: {
  /** The project root itself, rather than a folder inside it. */
  isRoot: boolean;
  label: string;
  /** Full path, as the tooltip. */
  title: string;
  /** The provider's sentence under the project root's name. */
  rootIntro: string;
  /** The session chips; null while there is no context. */
  chips: ReactNode;
  children: ReactNode;
}) {
  return (
    <ScreenScroll>
      <ScreenHeader tight>
        <TitleLine>
          <FolderTitle label={label} title={title} trailingSlash={!isRoot} />
        </TitleLine>
        <ScreenIntro>
          {isRoot ? rootIntro : "Inherits the project root, plus what is listed first."}
        </ScreenIntro>
        {chips}
      </ScreenHeader>

      <ScreenBody>{children}</ScreenBody>
    </ScreenScroll>
  );
}

/** What closes every view: the resolver's warnings, then the glyph legend. */
export function ScreenFooter({
  diagnostics,
  legend,
}: {
  diagnostics: string[];
  /** Shown once there is a context to read the glyphs in. */
  legend: boolean;
}) {
  return (
    <>
      <Diagnostics diagnostics={diagnostics} />
      {legend ? <LoadingLegend /> : null}
    </>
  );
}
