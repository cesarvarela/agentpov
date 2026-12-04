/**
 * How the source pane shows Claude Code's files: its settings files
 * (`settings.json`, `settings.local.json`, managed settings, a plugin's
 * `hooks/hooks.json`) with the keys Claude Code reads.
 */
import type { SourceViewer, ViewerProps } from "../../../viewers";
import { SettingsViewer, type SettingsKeys } from "../../../viewers/SettingsViewer";

/** The settings keys Claude Code's resolver reads (`packages/core/src/providers/claude-code/`). */
const SETTINGS_KEYS: SettingsKeys = {
  session: [
    "outputStyle",
    "autoMemoryEnabled",
    "disableAllHooks",
    "allowManagedHooksOnly",
    "disableWorkflows",
    "strictPluginOnlyCustomization",
  ],
  mcp: [
    "enableAllProjectMcpServers",
    "enabledMcpjsonServers",
    "disabledMcpjsonServers",
    "allowedMcpServers",
    "deniedMcpServers",
  ],
  permissionFacts: ["defaultMode", "additionalDirectories", "disableBypassPermissionsMode"],
  instructions: {
    key: "claudeMd",
    label: "Managed instructions",
    caption: "loaded ahead of user and project CLAUDE.md",
  },
  sandbox: { key: "sandbox", label: "Bash sandbox" },
  plugins: { enabled: "enabledPlugins", configs: "pluginConfigs" },
  projectDirVariables: ["CLAUDE_PROJECT_DIR"],
};

function ClaudeCodeSettingsViewer(props: ViewerProps) {
  return <SettingsViewer {...props} keys={SETTINGS_KEYS} />;
}

/** Claude Code's own views, by the kind its files are routed as. */
export const claudeCodeViewers: Readonly<Record<string, SourceViewer>> = {
  settings: { Viewer: ClaudeCodeSettingsViewer },
};
