import type { ComponentType } from "react";
import type { FileRoute } from "@agentpov/core/files";

/**
 * Which rendered view a file gets in the source pane, as the file's owner
 * decides it (`routeFile` in `@agentpov/core/files`).
 */
export type { RouteKind as ViewerKind } from "@agentpov/core/files";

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
  tomlKey?: string;
  codex?: boolean;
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
