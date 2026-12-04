import { type BaseRun } from "../../kernel/run.js";

/**
 * Everything Claude Code's collectors share while one `resolveContext` call
 * runs. `repoRoot` (from the base run) is where Claude Code keys auto-memory
 * and reads a second `settings.local.json`. `projectDirsUpToGitRoot` is where
 * it looks for project skills, subagents and legacy commands (checked against
 * Claude Code 2.1.280).
 */
export interface ResolveRun extends BaseRun {
  /** `CLAUDE_CONFIG_DIR` when set; `undefined` means `<homeDir>/.claude`. */
  configDir?: string;
  /** Absolute path of the managed config directory for this platform. */
  managedDir: string;
  /** Absolute path of the managed settings file. */
  managedSettingsPath: string;
}

const MANAGED_DIRS: Record<string, string> = {
  darwin: "/Library/Application Support/ClaudeCode",
  // Docs (/managed-settings): the legacy C:\\ProgramData path is no longer read.
  win32: "C:\\Program Files\\ClaudeCode",
};

export function managedDirFor(platform: NodeJS.Platform): string {
  return MANAGED_DIRS[platform] ?? "/etc/claude-code";
}

/** `~/.claude`, or `CLAUDE_CONFIG_DIR` when set. */
export function userClaudeDir(run: ResolveRun): string {
  return run.configDir ?? run.p.join(run.homeDir, ".claude");
}

/** `~/.claude.json`, or `$CLAUDE_CONFIG_DIR/.claude.json` when set. */
export function userConfigJsonPath(run: ResolveRun): string {
  return run.configDir
    ? run.p.join(run.configDir, ".claude.json")
    : run.p.join(run.homeDir, ".claude.json");
}

export function projectClaudeDir(run: ResolveRun): string {
  return run.p.join(run.folder, ".claude");
}
