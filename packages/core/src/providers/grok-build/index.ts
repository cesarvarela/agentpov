import { createBaseRun, type BaseRun } from "../../kernel/run.js";
import { type BaseResolveOptions } from "../../kernel/types.js";
import { type Provider } from "../provider.js";
import { grokBuildConclusions, type GrokResolved } from "./conclusions.js";
import { collectGrokDiscovery } from "./discovery.js";
import { collectGrokHooks } from "./hooks.js";
import { collectGrokMcp } from "./mcp.js";
import { createGrokRun } from "./paths.js";
import { collectGrokPlugins } from "./plugins.js";
import { collectGrokRules } from "./rules.js";
import { collectGrokPermissions, collectGrokSettings } from "./settings.js";
import type { GrokBuildContext } from "./types.js";

export type * from "./types.js";

/**
 * Resolves what Grok Build's Agents Window loads for `base.file` inside
 * `base.folder`: project rules, AGENTS.md, skills, subagents, hooks, MCP
 * servers, local plugins, and the CLI's permission and sandbox config.
 *
 * Nothing is executed. User Rules and team rules live in the dashboard, not
 * in files, so they are absent here. See `packages/core/GROK.md`.
 */
export async function resolveGrokContext(base: BaseRun): Promise<GrokBuildContext> {
  const run = await createGrokRun(base);
  const plugins = await collectGrokPlugins(run);
  const settings = await collectGrokSettings(run);
  const memory = await collectGrokRules(run, plugins);
  const discovered = await collectGrokDiscovery(run, plugins);
  const hooks = await collectGrokHooks(run, plugins);
  const mcpServers = await collectGrokMcp(run, plugins);
  const permissions = collectGrokPermissions(run, settings);

  const resolved: GrokResolved = {
    agent: "grok-build",
    folder: run.folder,
    file: run.file,
    targetKind: run.targetKind,
    memory,
    settings: settings.entries,
    permissions,
    hooks,
    skills: discovered.skills,
    agents: discovered.agents,
    mcpServers,
    plugins: plugins.map((plugin) => plugin.entry),
    outputStyles: [],
    workflows: [],
    sandbox: settings.sandbox,
    effective: settings.effective,
    diagnostics: run.diagnostics,
  };
  return { ...resolved, conclusions: grokBuildConclusions(resolved, run.homeDir) };
}

export const grokBuildProvider: Provider<"grok-build", BaseResolveOptions, GrokBuildContext> = {
  id: "grok-build",
  resolve: async (folder, target, options) =>
    resolveGrokContext(await createBaseRun(folder, target, options)),
  optionsFromEnv: () => ({}),
};
