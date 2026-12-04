import type { SettingOrigin } from "@agentpov/core";

import type { SourceTarget } from "../../hooks/useSource";

/**
 * What a section needs from the screen around it: which row the source pane
 * shows, how to open another, and how the screen shortens paths. Built once
 * per screen from its folder and home directory.
 */
export interface RowEnv {
  /** Key of the row currently shown in the source pane, if any. */
  activeSourceKey: string | null;
  onOpenSource: (target: SourceTarget) => void;
  /** Short path for a row (project-relative, `~/…`, or its last segments). */
  rowPath: (path: string) => string;
  /** Path inside the project, or the path itself outside it. */
  projectPath: (path: string) => string;
  /** Last segment of a path. */
  fileName: (path: string) => string;
  /** A file size for a row (`12 B`, `3.4 KB`), or null when unknown. */
  size: (bytes: number | undefined) => string | null;
  /** Where a setting's value came from, for a tooltip. */
  provenance: (setting: SettingOrigin) => string;
}

/**
 * One row's link to the source pane: its key, whether it is the row on show,
 * and how to open its source (the key is added here).
 */
export interface RowLink {
  key: string;
  active: boolean;
  open: (target: Omit<SourceTarget, "key">) => void;
}

export function rowLink(env: RowEnv, key: string): RowLink {
  return {
    key,
    active: env.activeSourceKey === key,
    open: (target) => env.onOpenSource({ key, ...target }),
  };
}
