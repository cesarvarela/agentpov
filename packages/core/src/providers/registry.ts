import type { AgentId } from "../kernel/types.js";
import { antigravityProvider } from "./antigravity/index.js";
import { claudeCodeProvider } from "./claude-code/index.js";
import { codexProvider } from "./codex/index.js";
import { grokBuildProvider } from "./grok-build/index.js";
import type { Provider } from "./provider.js";

/**
 * Every provider, by id. The only place that knows the full list of
 * resolvers; `files.ts` (`@agentpov/core/files`) keeps the same list of the
 * providers' renderer-safe file knowledge, in the same order.
 */
export const providers = {
  "claude-code": claudeCodeProvider,
  codex: codexProvider,
  antigravity: antigravityProvider,
  "grok-build": grokBuildProvider,
} as const satisfies { readonly [Id in AgentId]: Provider<Id> };

export type Providers = typeof providers;

/** The provider for `agent`, or `undefined` for an id no provider has. */
export function providerFor<Id extends AgentId>(agent: Id): Providers[Id];
export function providerFor(agent: string): Providers[AgentId] | undefined;
export function providerFor(agent: string): Providers[AgentId] | undefined {
  return Object.hasOwn(providers, agent) ? providers[agent as AgentId] : undefined;
}
