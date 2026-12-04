import type {
  AgentId,
  BaseResolveOptions,
  HooksReading,
  McpReading,
  TreeMark,
  ViewerKind,
} from "../kernel/types.js";

/** Environment variables, as `process.env` holds them. */
export type ProviderEnv = Readonly<Record<string, string | undefined>>;

/** Where the inspected files live, for `Provider.optionsFromEnv`. */
export interface ProviderHost {
  /**
   * True when the files are on another machine (SSH). Its environment is not
   * known here, so a provider should not apply this machine's variables.
   */
  remote: boolean;
}

/**
 * One coding agent agentpov can show context for. Everything about the agent
 * lives in its own folder under `providers/<id>/`; shared code reaches it
 * only through this interface and the registry.
 */
export interface Provider<
  Id extends AgentId = AgentId,
  Options extends BaseResolveOptions = BaseResolveOptions,
  Context = unknown,
> {
  readonly id: Id;
  /**
   * Resolves what the agent loads for `target` (absolute, or relative to
   * `folder`) inside `folder`. Reads only through `options.fs`.
   */
  resolve(folder: string, target: string, options: Options): Promise<Context>;
  /**
   * The options this agent takes from the host's environment (e.g. a config
   * directory override), to merge into the options passed to `resolve`.
   */
  optionsFromEnv(env: ProviderEnv, host: ProviderHost): Partial<Options>;
  /**
   * The options this agent takes from its screen's session (state the user
   * set on the provider's own screen, e.g. a profile to preview), to merge
   * into the options passed to `resolve`. The session reaches the resolver
   * opaque, so the provider checks its shape. Absent when the screen keeps
   * no session.
   */
  optionsFromSession?(session: unknown): Partial<Options>;
}

/**
 * What a provider knows about its own config files by name and place, for the
 * app's file tree and source viewers. Lives in `providers/<id>/files.ts`, is
 * pure, and imports nothing that reads a disk: the renderer bundles it through
 * `@agentpov/core/files`.
 */
export interface ProviderFiles<Id extends AgentId = AgentId, OwnKind extends string = never> {
  readonly id: Id;
  /** The files it reads, in a few words, for the agent picker (`CLAUDE.md · .claude/`). */
  readonly hint: string;
  /** Marks a file-tree node with this name gets from this provider. */
  marks(name: string, kind: "file" | "dir"): TreeMark[];
  /**
   * The viewer for a path this provider owns wherever it is opened: a name only
   * it uses, or a name under a directory only it uses. `null` when it does not
   * own the path. Only claim kinds a name alone would not get (`settings`,
   * `mcp`, or a view of the provider's own, `OwnKind`, which its screen
   * draws); everything else falls back to its extension.
   */
  claim(path: string): ViewerKind | OwnKind | null;
  /**
   * The viewer for a path this provider reads only from places the user can
   * move (a config-directory override, a plugin root anywhere). Asked only
   * while its own view is open, and only after every provider's `claim`.
   */
  claimWhenActive?(path: string): ViewerKind | OwnKind | null;
  /** Reads a parsed file it claims as `settings` into hook events. */
  readHooks?(root: Record<string, unknown>): HooksReading;
  /** Reads a parsed file it claims as `mcp` into server cards. */
  readMcp?(root: Record<string, unknown>, path: string): McpReading;
}
