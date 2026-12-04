/**
 * How the source pane shows Grok Build's files: its settings files (the
 * `hooks.json` files it reads) with the keys Grok Build reads.
 */
import type { SourceViewer, ViewerProps } from "../../../viewers";
import { SettingsViewer, type SettingsKeys } from "../../../viewers/SettingsViewer";

/** The settings keys Grok Build's resolver reads (`packages/core/src/providers/grok-build/`). */
const SETTINGS_KEYS: SettingsKeys = {
  session: [],
  mcp: [],
  permissionFacts: [],
  sandbox: { key: "sandbox", label: "Bash sandbox" },
  projectDirVariables: [],
};

function GrokBuildSettingsViewer(props: ViewerProps) {
  return <SettingsViewer {...props} keys={SETTINGS_KEYS} />;
}

/** Grok Build's own views, by the kind its files are routed as. */
export const grokBuildViewers: Readonly<Record<string, SourceViewer>> = {
  settings: { Viewer: GrokBuildSettingsViewer },
};
