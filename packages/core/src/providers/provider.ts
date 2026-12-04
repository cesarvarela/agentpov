import type { AgentId, BaseResolveOptions } from "../kernel/types.js";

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
}
