/** Supported coding agents that `@agentpov/core` can resolve context for. */
export type AgentId = "claude-code" | "codex" | "antigravity" | "grok-build";

/**
 * Config layers, ordered from lowest to highest precedence.
 *
 * Managed → User → Project → Local → Directory
 */
export type ConfigLayer =
  | "managed"
  | "user"
  | "project"
  | "local"
  | "directory";

export const CONFIG_LAYER_PRECEDENCE: readonly ConfigLayer[] = [
  "managed",
  "user",
  "project",
  "local",
  "directory",
] as const;

/** A single file on disk that contributed something to the resolved context. */
export interface ConfigSource {
  /** Absolute path of the file this came from. */
  path: string;
  /** Which precedence layer the file belongs to. */
  layer: ConfigLayer;
}

/** Whether a resolution ran against a single file or a whole directory. */
export type TargetKind = "file" | "directory";

/** Minimal filesystem the resolver needs; injectable for tests and what-if runs. */
export interface FileSystemReader {
  /** Returns file contents as UTF-8, or null when the path does not exist or is not a file. */
  readFile(path: string): Promise<string | null>;
  /** Lists entry names of a directory, or null when it does not exist. */
  readDir(path: string): Promise<{ name: string; isDirectory: boolean }[] | null>;
  /** Byte size of a file, or null when it does not exist. */
  fileSize(path: string): Promise<number | null>;
}

/** What every provider's resolver needs to start a run. */
export interface BaseResolveOptions {
  fs: FileSystemReader;
  /** Absolute home directory, used for the user layer. */
  homeDir: string;
  /** Platform, defaults to process.platform. */
  platform?: NodeJS.Platform;
  /** Whether the target is a file or a directory; defaults to `"file"`. */
  targetKind?: TargetKind;
}
