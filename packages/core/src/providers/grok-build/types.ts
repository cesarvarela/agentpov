import type { ResolvedContext } from "../claude-code/types.js";

/**
 * What `resolveAgentContext` returns for Grok Build. It reuses Claude Code's
 * result and entry shapes for now: a known debt, counted in
 * `test/boundaries.test.ts`.
 */
export type GrokBuildContext = ResolvedContext & { agent: "grok-build" };
