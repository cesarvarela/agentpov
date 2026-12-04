import { toAbsolute } from "../../kernel/paths.js";
import { createBaseRun } from "../../kernel/run.js";
import { type Provider } from "../provider.js";
import { claudeCodeConclusions, type ClaudeResolved } from "./conclusions.js";
import { claudeDefaultVerdicts } from "./default-verdicts.js";
import { collectAgents, collectSkills } from "./discovery.js";
import { collectEffective } from "./effective.js";
import { collectHooks } from "./hooks.js";
import { collectMcpServers } from "./mcp.js";
import { collectMemory } from "./memory.js";
import { collectOutputStyles } from "./output-styles.js";
import { collectPermissions } from "./permissions.js";
import { collectPlugins } from "./plugins.js";
import { managedDirFor, type ResolveRun } from "./run.js";
import { collectSandbox } from "./sandbox.js";
import { collectSettings, managedSettingsPathFor } from "./settings.js";
import type { ClaudeCodeContext, ResolveOptions } from "./types.js";
import { collectWorkflows } from "./workflows.js";

export * from "./types.js";

/**
 * Resolve everything Claude Code would see for `target` inside `folder`,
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
export async function resolveClaudeCodeContext(
  folder: string,
  target: string,
  options: ResolveOptions,
): Promise<ClaudeCodeContext> {
  const base = await createBaseRun(folder, target, options);
  const { p, platform, folder: absoluteFolder, file: absoluteTarget, targetKind } = base;
  const configDir = options.configDir
    ? { configDir: toAbsolute(p, absoluteFolder, options.configDir) }
    : {};

  const run: ResolveRun = {
    ...base,
    ...configDir,
    managedDir: managedDirFor(platform),
    managedSettingsPath:
      options.managedSettingsPath ?? managedSettingsPathFor(platform),
  };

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

  const resolved: ClaudeResolved = {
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
  return { ...resolved, conclusions: claudeCodeConclusions(resolved, run.homeDir) };
}

export const claudeCodeProvider: Provider<"claude-code", ResolveOptions, ClaudeCodeContext> = {
  id: "claude-code",
  resolve: resolveClaudeCodeContext,
  // CLAUDE_CONFIG_DIR moves ~/.claude. Only this machine's env is known; an
  // SSH host's would take a round trip, so remote uses the default.
  optionsFromEnv: (env, { remote }) => {
    const configDir = remote ? undefined : env["CLAUDE_CONFIG_DIR"];
    return configDir ? { configDir } : {};
  },
};
