import { ancestorsOf, locateRepository } from "../../kernel/run.js";
import { isRecord } from "../../kernel/json.js";
import { pathFor, toAbsolute, tidy } from "../../kernel/paths.js";
import { type Provider } from "../provider.js";
import { mergeCodexSettings, PROJECT_IGNORED_KEYS, record, string, strings } from "./config.js";
import { collectDirectoryCapabilities, type ConfigDirectory } from "./directory-capabilities.js";
import { collectInstructions } from "./instructions.js";
import { createCodexReader } from "./reader.js";
import { collectConfiguredServices } from "./services.js";
import { collectSkills } from "./skills.js";
import { validateCodexStartup } from "./validation.js";
import type {
  CodexContext,
  CodexResolveOptions,
  CodexSessionOptions,
  CodexSettingsLayer,
} from "./types.js";

export * from "./types.js";

/** Resolve local Codex configuration without starting Codex or any configured tool. */
export async function resolveCodexContext(folder: string, target: string, options: CodexResolveOptions): Promise<CodexContext> {
  const platform = options.platform ?? process.platform;
  const p = pathFor(platform);
  const fs = options.fs;
  folder = tidy(p, folder);
  const workingDirectory = toAbsolute(p, folder, options.workingDirectory ?? folder);
  const codexHome = toAbsolute(p, folder, options.codexHome ?? p.join(options.homeDir, ".codex"));
  const systemDir = options.systemConfigDir ?? (platform === "win32" ? undefined : "/etc/codex");
  const diagnostics: string[] = [];
  const settings: CodexSettingsLayer[] = [];
  const requirements: CodexSettingsLayer[] = [];
  const context: CodexContext = {
    agent: "codex", folder, file: toAbsolute(p, folder, target), targetKind: options.targetKind ?? "file",
    workingDirectory, projectRoot: workingDirectory, codexHome, profiles: [],
    trust: "unknown", trustPreview: options.trustOverride !== undefined,
    instructions: [], settings, effective: {}, effectiveSettings: [], requirements,
    skills: [], agents: [], mcpServers: [], hooks: [], plugins: [], ruleFiles: [], diagnostics, startupErrors: [],
    limitations: [
      "Disk configuration preview. Running chats may have CLI overrides, cloud/MDM policies, built-in defaults and session permissions that are not available here.",
      "Startup checks cover known configuration errors. The installed runtime can reject additional settings.",
      "Command rules and managed requirements are shown for inspection, not executed. This view does not predict whether a particular tool call will be approved.",
      "Plugin entries reflect local configuration; plugin-bundled capabilities, account connectors and runtime memory are not expanded. MCP connectivity and hook trust are not checked.",
    ],
  };

  const reader = createCodexReader(fs, p, options.homeDir, diagnostics);
  const { list, readToml } = reader;
  const exists = async (path: string) => (await fs.fileSize(path)) !== null || (await fs.readDir(path)) !== null;

  if (systemDir) {
    const system = await readToml(p.join(systemDir, "config.toml"), "system");
    if (system) settings.push(system);
    const policy = await readToml(p.join(systemDir, "requirements.toml"), "requirements");
    if (policy) requirements.push(policy);
  }
  const user = await readToml(p.join(codexHome, "config.toml"), "user");
  if (user) settings.push(user);
  context.profiles = (await list(codexHome)).filter(entry => !entry.isDirectory && /^[\w-]+\.config\.toml$/.test(entry.name))
    .map(entry => entry.name.slice(0, -".config.toml".length));
  if (options.profile !== undefined) {
    if (!/^[\w-]+$/.test(options.profile)) {
      const reason = "Invalid profile name. Use letters, numbers, hyphens or underscores.";
      diagnostics.push(reason);
      context.startupErrors.push(reason);
    } else {
      context.profile = options.profile;
      const profile = await readToml(p.join(codexHome, `${options.profile}.config.toml`), "profile");
      if (profile) settings.push(profile);
      else diagnostics.push(`Profile not found: ${options.profile}.config.toml`);
    }
  }
  const managed = await readToml(p.join(systemDir ?? codexHome, "managed_config.toml"), "managed");
  const base = mergeCodexSettings(managed ? [...settings, managed] : settings).values;
  if (base["profiles"] || base["profile"]) diagnostics.push("Legacy inline profiles are not used by current Codex. Select a separate <name>.config.toml profile file.");
  const markers = Array.isArray(base["project_root_markers"]) ? strings(base["project_root_markers"]) : [".git"];
  let projectRoot = workingDirectory;
  outer: for (const dir of ancestorsOf(p, workingDirectory)) {
    for (const marker of markers) {
      if (p.basename(marker) !== marker || marker === "." || marker === "..") continue;
      if (await exists(p.join(dir, marker))) { projectRoot = dir; break outer; }
    }
  }
  context.projectRoot = projectRoot;
  const dirs: string[] = [];
  for (const dir of ancestorsOf(p, workingDirectory)) { dirs.push(dir); if (dir === projectRoot) break; }
  dirs.reverse();
  const repository = await locateRepository(fs, p, workingDirectory);
  const projectTrust = record(base["projects"]);
  function trustFor(dir: string): CodexContext["trust"] {
    if (options.trustOverride !== undefined) return options.trustOverride ? "trusted" : "untrusted";
    const candidates = repository.gitRoot ? [dir, repository.gitRoot, repository.repoRoot] : [dir];
    for (const path of candidates) {
      const level = record(projectTrust[path])["trust_level"];
      if (level === "trusted" || level === "untrusted") return level;
    }
    return "unknown";
  }
  function trustReason(dir: string): string | undefined {
    let level = trustFor(dir);
    // A trusted non-Git project root enables nested config layers. Startup AGENTS.md
    // discovery uses its own trust check, including when a custom root is untrusted.
    if (level === "unknown" && !repository.gitRoot) level = trustFor(projectRoot);
    if (level === "trusted") return undefined;
    return level === "unknown" ? `No recorded trust for ${dir}. Project configuration is excluded.`
      : `Project configuration in ${dir} is excluded by its trust setting.`;
  }
  context.trust = trustFor(workingDirectory);
  for (const dir of dirs) {
    const path = p.join(dir, ".codex", "config.toml");
    // CODEX_HOME can itself be a project .codex directory: never merge it twice.
    if (settings.some(layer => layer.path === path)) continue;
    const reason = trustReason(dir);
    const layer = await readToml(path, "project", !reason, reason);
    if (layer) {
      settings.push(layer);
      if (layer.active) for (const key of Object.keys(layer.values)) {
        if (PROJECT_IGNORED_KEYS.has(key)) diagnostics.push(`${path}: project config cannot override ${key}; ignored.`);
      }
    }
  }
  if (managed) settings.push(managed);
  const merged = mergeCodexSettings(settings);
  context.effective = merged.values;
  context.effectiveSettings = merged.entries;
  const config = merged.values;

  await collectInstructions(context, reader, dirs);
  await collectSkills(context, reader, dirs, options.homeDir, systemDir);
  collectConfiguredServices(context, reader);

  const configDirs = new Map<string, ConfigDirectory>();
  if (systemDir) configDirs.set(systemDir, { layer: "system", active: true });
  configDirs.set(codexHome, { layer: "user", active: true });
  for (const dir of dirs) {
    const configDir = p.join(dir, ".codex");
    if (!configDirs.has(configDir)) {
      const reason = trustReason(dir);
      configDirs.set(configDir, { layer: "project", active: !reason, reason });
    }
  }
  await collectDirectoryCapabilities(context, reader, configDirs, platform);
  for (const policy of requirements) {
    for (const [requirement, key] of [["allowed_approval_policies", "approval_policy"], ["allowed_sandbox_modes", "sandbox_mode"]] as const) {
      const allowed = strings(policy.values[requirement]);
      const value = string(config[key]);
      if (policy.active && allowed.length && value && !allowed.includes(value)) diagnostics.push(`${key} = ${value} conflicts with ${policy.path} (${requirement}); the requested setting is not an effective permission grant.`);
    }
  }
  if (platform === "win32" && !systemDir) context.limitations.push("The legacy Codex-home managed file is inspected. ProgramData and registry policy are outside this preview.");
  validateCodexStartup(context);
  return context;
}

export const codexProvider: Provider<"codex", CodexResolveOptions, CodexContext> = {
  id: "codex",
  resolve: resolveCodexContext,
  // CODEX_HOME moves ~/.codex. Only this machine's env is known, so remote
  // uses the default.
  optionsFromEnv: (env, { remote }) => {
    const codexHome = remote ? undefined : env["CODEX_HOME"];
    return codexHome ? { codexHome } : {};
  },
  // The screen's session preview: startup directory, profile, trust.
  optionsFromSession: (session) => codexSessionOptions(session),
};

/** The session preview fields `session` carries, each only when well-typed. */
export function codexSessionOptions(session: unknown): CodexSessionOptions {
  if (!isRecord(session)) return {};
  const { workingDirectory, profile, trustOverride } = session;
  return {
    ...(typeof workingDirectory === "string" ? { workingDirectory } : {}),
    ...(typeof profile === "string" ? { profile } : {}),
    ...(typeof trustOverride === "boolean" ? { trustOverride } : {}),
  };
}
