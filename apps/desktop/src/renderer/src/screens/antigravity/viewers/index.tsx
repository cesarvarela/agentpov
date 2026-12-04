/**
 * How the source pane shows Antigravity's files: its settings files (the
 * CLI's `settings.json`, `hooks.json` files) with the keys Antigravity reads.
 */
import type { SourceViewer, ViewerProps } from "../../../viewers";
import { SettingsViewer, type SettingsKeys } from "../../../viewers/SettingsViewer";

/**
 * The settings keys Antigravity's resolver reads from the files routed here
 * (`settings` kind: the CLI's `settings.json` and `hooks.json`,
 * `antigravity/files.ts`). `personal_customization_dir` is read from
 * `.gemini/config.json` (`antigravity/paths.ts`), routed as plain JSON, so it
 * has no place here.
 */
const SETTINGS_KEYS: SettingsKeys = {
  session: ["agentMode", "toolPermission", "enableTerminalSandbox"],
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
