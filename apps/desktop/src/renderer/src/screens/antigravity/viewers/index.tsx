/**
 * How the source pane shows Antigravity's files: its settings files (the
 * CLI's `settings.json`, `hooks.json` files) with the keys Antigravity reads.
 */
import type { SourceViewer, ViewerProps } from "../../../viewers";
import { SettingsViewer, type SettingsKeys } from "../../../viewers/SettingsViewer";

/** The settings keys Antigravity's resolver reads (`packages/core/src/providers/antigravity/`). */
const SETTINGS_KEYS: SettingsKeys = {
  session: ["agentMode", "toolPermission", "enableTerminalSandbox", "personal_customization_dir"],
  mcp: [],
  permissionFacts: [],
  projectDirVariables: [],
};

function AntigravitySettingsViewer(props: ViewerProps) {
  return <SettingsViewer {...props} keys={SETTINGS_KEYS} />;
}

/** Antigravity's own views, by the kind its files are routed as. */
export const antigravityViewers: Readonly<Record<string, SourceViewer>> = {
  settings: { Viewer: AntigravitySettingsViewer },
};
