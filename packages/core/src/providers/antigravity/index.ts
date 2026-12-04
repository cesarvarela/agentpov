import { type ResolveRun } from "../../kernel/run.js";
import { type ResolvedContext } from "../claude-code/types.js";
import { collectAgyAgents, collectAgySkills } from "./discovery.js";
import { collectAgyHooks } from "./hooks.js";
import { collectAgyMcpServers } from "./mcp.js";
import { createAgyRun } from "./paths.js";
import { collectAgyPermissions, collectAgySandbox } from "./permissions.js";
import { collectAgyPlugins } from "./plugins.js";
import { collectAgyRules } from "./rules.js";
import { collectAgySettings } from "./settings.js";

/**
 * Resolves everything Google Antigravity (`agy` CLI / Antigravity App) sees
 * for `base.file` inside `base.folder`.
 */
export async function resolveAntigravityContext(
  base: ResolveRun,
  user?: string,
): Promise<ResolvedContext> {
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

  return {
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
}
