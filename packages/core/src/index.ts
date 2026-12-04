// Public API of @agentpov/core. No provider logic lives here: each agent's
// resolver is in providers/<id>/, reached through the registry.
export * from "./kernel/types.js";
export { createNodeFileSystem } from "./kernel/node-fs.js";
export type { Provider, ProviderEnv, ProviderHost } from "./providers/provider.js";
export { providers, providerFor, type Providers } from "./providers/registry.js";
export * from "./providers/claude-code/index.js";
export * from "./providers/codex/index.js";
export type {
  AntigravityAgentEntry,
  AntigravityContext,
  AntigravityEffectiveSettings,
  AntigravityEffectiveValue,
  AntigravityHookEntry,
  AntigravityHookSource,
  AntigravityInstructionFilesMode,
  AntigravityMcpServerEntry,
  AntigravityMcpServerState,
  AntigravityMemoryEntry,
  AntigravityMemoryKind,
  AntigravityMemoryLoading,
  AntigravityPermissionDecision,
  AntigravityPermissionRule,
  AntigravityPluginEntry,
  AntigravityPluginOrigin,
  AntigravityResolveOptions,
  AntigravitySandboxListItem,
  AntigravitySandboxPathKind,
  AntigravitySandboxPathRule,
  AntigravitySandboxSummary,
  AntigravitySettingsEntry,
  AntigravitySkillEntry,
  AntigravitySkillSource,
} from "./providers/antigravity/index.js";
export type {
  GrokBuildAgentEntry,
  GrokBuildContext,
  GrokBuildEffectiveSettings,
  GrokBuildEffectiveValue,
  GrokBuildHookEntry,
  GrokBuildHookSource,
  GrokBuildInstructionFilesMode,
  GrokBuildMcpServerEntry,
  GrokBuildMcpServerState,
  GrokBuildMemoryEntry,
  GrokBuildMemoryKind,
  GrokBuildMemoryLoading,
  GrokBuildPermissionDecision,
  GrokBuildPermissionRule,
  GrokBuildPluginEntry,
  GrokBuildPluginOrigin,
  GrokBuildSandboxSummary,
  GrokBuildSettingsEntry,
  GrokBuildSkillEntry,
  GrokBuildSkillSource,
} from "./providers/grok-build/index.js";

import type { AgentId } from "./kernel/types.js";
import type { AntigravityContext } from "./providers/antigravity/index.js";
import type {
  ClaudeCodeContext,
  ResolvedContext,
  ResolveOptions,
} from "./providers/claude-code/index.js";
import type { CodexContext, CodexResolveOptions } from "./providers/codex/index.js";
import type { GrokBuildContext } from "./providers/grok-build/index.js";
import { providerFor } from "./providers/registry.js";

/** What `resolveAgentContext` returns, told apart by `agent`. */
export type AgentContext =
  | ClaudeCodeContext
  | CodexContext
  | AntigravityContext
  | GrokBuildContext;

/** Resolve what `agent` loads for `target` inside `folder`. */
export async function resolveAgentContext(
  agent: AgentId, folder: string, target: string,
  options: ResolveOptions & CodexResolveOptions,
): Promise<AgentContext> {
  const provider = providerFor(agent as string);
  if (!provider) throw new Error(`Unsupported agent: ${String(agent)}`);
  return provider.resolve(folder, target, options);
}

/**
 * Resolve what Claude Code — or, with `options.agent`, Antigravity or Grok
 * Build — would see for `target` inside `folder`. Kept for callers that
 * predate `resolveAgentContext`.
 */
export async function resolveContext(
  folder: string,
  target: string,
  options: ResolveOptions,
): Promise<ResolvedContext> {
  return providerFor(options.agent ?? "claude-code").resolve(folder, target, options);
}
