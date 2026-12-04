import type { AgentId, BaseResolveOptions } from "../kernel/types.js";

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
}
