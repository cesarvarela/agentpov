export * from "./providers/claude-code/types.js";
export { createNodeFileSystem } from "./kernel/node-fs.js";
export { resolveCodexContext } from "./providers/codex/index.js";
export * from "./providers/codex/types.js";

import { resolveCodexContext } from "./providers/codex/index.js";
import type { AgentId, CodexContext, CodexResolveOptions } from "./providers/codex/types.js";

export type AgentContext = ResolvedContext | CodexContext;

export async function resolveAgentContext(
  agent: AgentId, folder: string, target: string,
  options: ResolveOptions & CodexResolveOptions,
): Promise<AgentContext> {
  if (agent === "codex") return resolveCodexContext(folder, target, options);
  if (agent === "antigravity") {
    return resolveContext(folder, target, { ...options, agent: "antigravity" });
  }
  if (agent === "grok-build") {
    return resolveContext(folder, target, { ...options, agent: "grok-build" });
  }
  if (agent !== "claude-code") throw new Error(`Unsupported agent: ${String(agent)}`);
  return { ...await resolveContext(folder, target, options), agent: "claude-code" };
}

import { resolveAntigravityContext } from "./providers/antigravity/index.js";
import { resolveGrokContext } from "./providers/grok-build/index.js";
import { locateRepository, managedDirFor, type ResolveRun } from "./kernel/run.js";
import { claudeDefaultVerdicts } from "./providers/claude-code/default-verdicts.js";
import { collectAgents, collectSkills } from "./providers/claude-code/discovery.js";
import { collectEffective } from "./providers/claude-code/effective.js";
import { collectHooks } from "./providers/claude-code/hooks.js";
import { collectMcpServers } from "./providers/claude-code/mcp.js";
import { collectMemory } from "./providers/claude-code/memory.js";
import { collectOutputStyles } from "./providers/claude-code/output-styles.js";
import { pathFor, tidy, toAbsolute } from "./kernel/paths.js";
import { collectPermissions } from "./providers/claude-code/permissions.js";
import { collectPlugins } from "./providers/claude-code/plugins.js";
import { collectSandbox } from "./providers/claude-code/sandbox.js";
import { collectSettings, managedSettingsPathFor } from "./providers/claude-code/settings.js";
import { collectWorkflows } from "./providers/claude-code/workflows.js";
import { type ResolvedContext, type ResolveOptions } from "./providers/claude-code/types.js";

/**
 * Resolve everything a coding agent would see for `target` inside `folder`,
 * where `target` is a single file or a whole directory.
 *
 * Walks the Managed → User → Project → Local → Directory layers: reads every
 * applicable `CLAUDE.md` (following `@path` imports), the user's memory
 * directory, `settings.json` at each layer, the permission rules and hooks
 * those settings register, and the skills, subagents and MCP servers available
 * here. Everything carries the absolute path and layer it came from.
 *
 * All filesystem access goes through `options.fs`; missing files are not
 * errors, they are simply absent (or a `diagnostics` string when something was
 * present but unusable).
 *
 * `target` may be absolute or relative to `folder`; the result always reports
 * it as an absolute path. It is a file by default, or a directory when
 * `options.targetKind` is `"directory"` — then the folder's own `CLAUDE.md`
 * counts and permission rules match when they could cover anything inside it.
 */
export async function resolveContext(
  folder: string,
  target: string,
  options: ResolveOptions,
): Promise<ResolvedContext> {
  const platform = options.platform ?? process.platform;
  const p = pathFor(platform);
  const absoluteFolder = tidy(p, folder);
  const absoluteTarget = toAbsolute(p, absoluteFolder, target);
  const targetKind = options.targetKind ?? "file";

  const repository = await locateRepository(options.fs, p, absoluteFolder);

  const run: ResolveRun = {
    fs: options.fs,
    p,
    platform,
    homeDir: tidy(p, options.homeDir),
    ...(options.configDir ? { configDir: toAbsolute(p, absoluteFolder, options.configDir) } : {}),
    folder: absoluteFolder,
    file: absoluteTarget,
    targetKind,
    managedDir: managedDirFor(platform),
    managedSettingsPath:
      options.managedSettingsPath ?? managedSettingsPathFor(platform),
    gitRoot: repository.gitRoot,
    repoRoot: repository.repoRoot,
    diagnostics: [],
  };

  const agent = options.agent ?? "claude-code";
  if (agent === "antigravity") {
    return resolveAntigravityContext(run, options.user);
  }
  if (agent === "grok-build") {
    return resolveGrokContext(run);
  }

  const settings = await collectSettings(run);
  const effective = collectEffective(settings);
  const plugins = await collectPlugins(run, settings);
  const memory = await collectMemory(run, settings, effective);
  const permissions = collectPermissions(run, settings);
  const skills = await collectSkills(run, plugins, settings);
  const agents = await collectAgents(run, plugins, settings);
  const hooks = await collectHooks(run, settings, plugins, skills, agents, effective);
  const mcpServers = await collectMcpServers(run, settings, plugins);
  const outputStyles = await collectOutputStyles(run, plugins, effective);
  const workflows = await collectWorkflows(run, plugins, effective);
  const sandbox = collectSandbox(run, settings, permissions);
  const defaultVerdicts = claudeDefaultVerdicts(run, settings, effective);

  return {
    agent: "claude-code",
    folder: absoluteFolder,
    file: absoluteTarget,
    targetKind,
    memory,
    settings,
    permissions,
    hooks,
    skills,
    agents,
    mcpServers,
    plugins: plugins.map((plugin) => plugin.entry),
    outputStyles,
    workflows,
    sandbox,
    effective,
    defaultVerdicts,
    diagnostics: run.diagnostics,
  };
}
