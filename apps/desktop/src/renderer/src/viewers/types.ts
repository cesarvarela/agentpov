import type { ComponentType } from "react";
import type { FileRoute } from "@agentpov/core/files";

import type { SourceTarget } from "../hooks/useSource";

/**
 * Which rendered view a file gets in the source pane, as the file's owner
 * decides it (`routeFile` in `@agentpov/core/files`): one every provider
 * shares, or one its owner declares as its own.
 */
export type { RouteKind, ViewerKind } from "@agentpov/core/files";

/** Props every rendered viewer receives from the source pane. */
export interface ViewerProps {
  /** Absolute path of the file being shown. */
  path: string;
  /** Full file contents (possibly truncated at 200 KB upstream). */
  content: string;
  /** Project folder, for printing project-relative paths. */
  folder: string;
  /** Home directory, for printing `~/...` paths. */
  homeDir: string;
  /**
   * Substrings identifying the row that opened this file (a hook command, a
   * permission rule). A viewer that can locate the matching element should
   * highlight it and scroll it into view; otherwise ignore.
   */
  matches?: string[];
  /** Full canonical TOML key the opener asked to reveal. */
  tomlKey?: string;
  /** The file owner's hooks reader, for a `settings` file. */
  readHooks?: FileRoute["readHooks"];
  /** The file owner's MCP reader, for an `mcp` file. */
  readMcp?: FileRoute["readMcp"];
  /** 1-based line the opener asked for, when known. */
  line?: number;
  /** Open another file in the pane, e.g. an `@import` or a hook script. */
  onOpenPath: (path: string, line?: number) => void;
}

export type Viewer = ComponentType<ViewerProps>;

/** How the source pane shows one kind of file. */
export interface SourceViewer {
  /** The rendered view. */
  Viewer: Viewer;
  /**
   * The viewer scrolls to the target itself, so the pane must not reset its
   * scroll to the top. Absent: never.
   */
  holdsScroll?(target: SourceTarget): boolean;
  /**
   * The line to highlight in the numbered-line view, when the viewer knows
   * better than the pane's search for `target.matches`: a number, or `null`
   * for none. `undefined` leaves it to the pane.
   */
  sourceLine?(content: string, target: SourceTarget): number | null | undefined;
  /**
   * Start on the rendered view whichever view the user last picked, because
   * it masks values the numbered lines show. An opener that names a line
   * still starts on the lines.
   */
  startsRendered?: boolean;
}
