import type { BaseResolveOptions, ContextConclusions } from "../../kernel/types.js";
import type { ResolvedContext } from "../claude-code/types.js";

/**
 * What `resolveAgentContext` returns for Antigravity. It reuses Claude Code's
 * result and entry shapes for now: a known debt, counted in
 * `test/boundaries.test.ts`.
 */
export type AntigravityContext = ResolvedContext & {
  agent: "antigravity";
  /** What the context screen shows, decided by `conclusions.ts`. */
  conclusions: ContextConclusions;
};

export interface AntigravityResolveOptions extends BaseResolveOptions {
  /**
   * Replaces `~/.gemini/config` (and the CLI settings under it); relative to
   * the folder when not absolute.
   */
  configDir?: string;
  /**
   * OS username for `{user}` expansion in `.gemini/config.json`
   * `personal_customization_dir`.
   */
  user?: string;
}
