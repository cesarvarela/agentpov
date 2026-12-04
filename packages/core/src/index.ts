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
  AntigravityConclusions,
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
  GrokBuildConclusions,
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

import type { AgentId, BaseResolveOptions } from "./kernel/types.js";
import type {
  AntigravityContext,
  AntigravityResolveOptions,
} from "./providers/antigravity/index.js";
import type { ClaudeCodeContext, ResolveOptions } from "./providers/claude-code/index.js";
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
 * predate `resolveAgentContext`; each agent takes its own options.
 */
export async function resolveContext(
  folder: string,
  target: string,
  options: ResolveOptions,
): Promise<ClaudeCodeContext>;
export async function resolveContext(
  folder: string,
  target: string,
  options: AntigravityResolveOptions & { agent: "antigravity" },
): Promise<AntigravityContext>;
export async function resolveContext(
  folder: string,
  target: string,
  options: BaseResolveOptions & { agent: "grok-build" },
): Promise<GrokBuildContext>;
export async function resolveContext(
  folder: string,
  target: string,
  options: ResolveOptions | (BaseResolveOptions & { agent: "antigravity" | "grok-build" }),
): Promise<ClaudeCodeContext | AntigravityContext | GrokBuildContext> {
  // The overloads pair each agent with its options; the registry's resolve
  // takes every provider's options at once.
  return providerFor(options.agent ?? "claude-code").resolve(
    folder,
    target,
    options as ResolveOptions & AntigravityResolveOptions,
  );
}
