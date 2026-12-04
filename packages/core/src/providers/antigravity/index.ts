import { toAbsolute } from "../../kernel/paths.js";
import { createBaseRun } from "../../kernel/run.js";
import { type Provider } from "../provider.js";
import { antigravityConclusions, type AgyResolved } from "./conclusions.js";
import { collectAgyAgents, collectAgySkills } from "./discovery.js";
import { collectAgyHooks } from "./hooks.js";
import { collectAgyMcpServers } from "./mcp.js";
import { createAgyRun, type AgyBaseRun } from "./paths.js";
import { collectAgyPermissions, collectAgySandbox } from "./permissions.js";
import { collectAgyPlugins } from "./plugins.js";
import { collectAgyRules } from "./rules.js";
import { collectAgySettings } from "./settings.js";
import type { AntigravityContext, AntigravityResolveOptions } from "./types.js";

export type * from "./types.js";

/**
 * Resolves everything Google Antigravity (`agy` CLI / Antigravity App) sees
 * for `base.file` inside `base.folder`.
 */
export async function resolveAntigravityContext(
  base: AgyBaseRun,
  user?: string,
): Promise<AntigravityContext> {
  const run = await createAgyRun(base, user);
  const settingsBundle = await collectAgySettings(run);
  const plugins = await collectAgyPlugins(run, settingsBundle);
  const memory = await collectAgyRules(run, plugins);
  const skills = await collectAgySkills(run, plugins);
  const agents = await collectAgyAgents(run, plugins);
  const hooks = await collectAgyHooks(run, plugins);
  const mcpServers = await collectAgyMcpServers(run, plugins);
  const permissions = collectAgyPermissions(run, settingsBundle);
  const sandbox = collectAgySandbox(run, settingsBundle, permissions);

  const resolved: AgyResolved = {
    agent: "antigravity",
    folder: run.folder,
    file: run.file,
    targetKind: run.targetKind,
    memory,
    settings: settingsBundle.entries,
    permissions,
    hooks,
    skills,
    agents,
    mcpServers,
    plugins: plugins.map((p) => p.entry),
    outputStyles: [],
    workflows: [],
    sandbox,
    effective: settingsBundle.effective,
    diagnostics: run.diagnostics,
  };
  return { ...resolved, conclusions: antigravityConclusions(resolved, run.homeDir) };
}

export const antigravityProvider: Provider<
  "antigravity",
  AntigravityResolveOptions,
  AntigravityContext
> = {
  id: "antigravity",
  async resolve(folder, target, options) {
    const base = await createBaseRun(folder, target, options);
    const configDir = options.configDir
      ? { configDir: toAbsolute(base.p, base.folder, options.configDir) }
      : {};
    return resolveAntigravityContext({ ...base, ...configDir }, options.user);
  },
  optionsFromEnv: () => ({}),
};
