/**
 * How the source pane shows Grok Build's files: its settings files (the
 * `hooks.json` files it reads) with the keys Grok Build reads.
 */
import type { SourceViewer, ViewerProps } from "../../../viewers";
import { SettingsViewer, type SettingsKeys } from "../../../viewers/SettingsViewer";

/**
 * The settings keys Grok Build's resolver reads from the files routed here
 * (`settings` kind: its `hooks.json` files, `grok-build/files.ts`), which hold
 * only `hooks`.
 */
const SETTINGS_KEYS: SettingsKeys = {
  session: [],
  mcp: [],
  permissionFacts: [],
  // No sandbox section: Grok Build reads `sandbox` from `cli-config.json` and
  // `.cursor/cli.json` (`grok-build/settings.ts`), files routed as plain JSON.
  projectDirVariables: [],
};

function GrokBuildSettingsViewer(props: ViewerProps) {
  return <SettingsViewer {...props} keys={SETTINGS_KEYS} />;
}

/** Grok Build's own views, by the kind its files are routed as. */
export const grokBuildViewers: Readonly<Record<string, SourceViewer>> = {
  settings: { Viewer: GrokBuildSettingsViewer },
};
