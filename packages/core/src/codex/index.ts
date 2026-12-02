import { parse as parseYaml } from "yaml";
import { ancestorsOf, locateRepository } from "../context.js";
import { pathFor, toAbsolute, tidy } from "../paths.js";
import { mergeCodexSettings, parseCodexToml, PROJECT_IGNORED_KEYS, record, string, strings } from "./config.js";
import type {
  CodexCapability, CodexContext, CodexInstruction, CodexLayer, CodexResolveOptions,
  CodexSettingsLayer, CodexSource,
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
    skills: [], agents: [], mcpServers: [], hooks: [], plugins: [], ruleFiles: [], diagnostics,
    limitations: [
      "Disk configuration preview. Running chats may have CLI overrides, cloud/MDM policies, built-in defaults and session permissions that are not available here.",
      "Command rules and managed requirements are shown for inspection, not executed. This view does not predict whether a particular tool call will be approved.",
      "Plugin entries reflect local configuration; plugin-bundled capabilities, account connectors and runtime memory are not expanded. MCP connectivity and hook trust are not checked.",
    ],
  };

  async function readToml(path: string, layer: CodexLayer, active = true, reason?: string): Promise<CodexSettingsLayer | null> {
    const content = await fs.readFile(path);
    if (content === null) return null;
    try { return { path, layer, values: parseCodexToml(content), active, ...(reason ? { reason } : {}) }; }
    catch (error) {
      const message = `Invalid TOML in ${path}: ${error instanceof Error ? error.message : String(error)}`;
      diagnostics.push(message);
      return { path, layer, values: {}, active: false, reason: message };
    }
  }
  const list = async (path: string) => [...((await fs.readDir(path)) ?? [])].sort((a, b) => a.name.localeCompare(b.name));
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
  if (options.profile) {
    if (!/^[\w-]+$/.test(options.profile)) diagnostics.push("Invalid profile name. Use letters, numbers, hyphens or underscores.");
    else {
      context.profile = options.profile;
      const profile = await readToml(p.join(codexHome, `${options.profile}.config.toml`), "profile");
      if (profile) settings.push(profile);
      else diagnostics.push(`Profile not found: ${options.profile}.config.toml`);
    }
  }
  const base = mergeCodexSettings(settings).values;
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
    const level = trustFor(dir);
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
  const merged = mergeCodexSettings(settings);
  context.effective = merged.values;
  context.effectiveSettings = merged.entries;
  const config = merged.values;

  // Startup instruction discovery is based on cwd, never on the selected file.
  const maxBytes = config["project_doc_max_bytes"];
  let budget = typeof maxBytes === "number" && Number.isSafeInteger(maxBytes) && maxBytes >= 0 ? maxBytes : 32768;
  const fallback = strings(config["project_doc_fallback_filenames"]).filter(name => {
    const valid = p.basename(name) === name && name !== "." && name !== "..";
    if (!valid) diagnostics.push(`Ignoring instruction fallback that is not a filename: ${name}`);
    return valid;
  });
  async function instructionsIn(dir: string, layer: CodexLayer, names: string[]) {
    let chosen: string | undefined;
    for (const name of [...new Set(names)]) {
      const path = p.join(dir, name);
      const content = await fs.readFile(path);
      if (content === null) continue;
      const bytes = new TextEncoder().encode(content).length;
      let state: CodexInstruction["state"];
      let reason: string;
      let includedBytes = 0;
      if (chosen) { state = "shadowed"; reason = `${chosen} takes precedence in this directory.`; }
      else if (!content.trim()) {
        // Project discovery picks the first existing filename, even if it is empty.
        // Global discovery continues until it finds non-empty guidance.
        if (layer === "project") chosen = name;
        state = "empty"; reason = "This instruction file contains no guidance.";
      } else if (layer === "project" && context.trust === "untrusted") {
        chosen = name;
        state = "omitted"; reason = "Codex skips project instructions for an untrusted startup directory.";
      } else {
        chosen = name;
        includedBytes = layer === "project" ? Math.min(bytes, budget) : bytes;
        if (layer === "project") budget -= includedBytes;
        state = includedBytes === 0 ? "omitted" : includedBytes < bytes ? "truncated" : "loaded";
        reason = state === "loaded" ? "Included in the startup instruction chain."
          : `Instruction byte limit reached (${includedBytes} of ${bytes} bytes included).`;
        if (state !== "loaded") diagnostics.push(`${path}: ${reason}`);
      }
      context.instructions.push({ path, layer, content, bytes, includedBytes, state, reason });
    }
  }
  await instructionsIn(codexHome, "user", ["AGENTS.override.md", "AGENTS.md"]);
  for (const dir of dirs) await instructionsIn(dir, "project", ["AGENTS.override.md", "AGENTS.md", ...fallback]);
  const customInstructions = string(config["model_instructions_file"]);
  if (customInstructions) {
    const source = merged.entries.find(entry => entry.key === "model_instructions_file");
    if (source) {
      const path = toAbsolute(p, p.dirname(source.path), customInstructions);
      const content = await fs.readFile(path);
      if (content === null) diagnostics.push(`Missing model instructions file: ${path}`);
      else {
        const bytes = new TextEncoder().encode(content).length;
        context.instructions.unshift({ path, layer: source.layer, content, bytes, includedBytes: bytes, state: "loaded",
          reason: `Custom base instructions from ${source.path}; separate from AGENTS.md guidance.` });
      }
    }
  }
  const developerInstructions = string(config["developer_instructions"]);
  const developerSource = merged.entries.find(entry => entry.key === "developer_instructions");
  if (developerInstructions?.trim() && developerSource) {
    const bytes = new TextEncoder().encode(developerInstructions).length;
    context.instructions.unshift({ path: developerSource.path, layer: developerSource.layer,
      content: developerInstructions, bytes, includedBytes: bytes, state: "loaded",
      reason: "Inline developer_instructions from configuration; separate from AGENTS.md guidance." });
  }

  // Keep disabled skills visible and preserve duplicates with the same name.
  const disabledSkills = new Set((Array.isArray(record(config["skills"])["config"]) ? record(config["skills"])["config"] as unknown[] : [])
    .filter(item => record(item)["enabled"] === false).map(item => string(record(item)["path"])).filter((path): path is string => !!path));
  const scanned = new Set<string>();
  let scanCount = 0;
  async function scanSkills(dir: string, layer: CodexLayer, depth = 0) {
    if (scanned.has(dir)) return;
    scanned.add(dir);
    if (depth > 8 || ++scanCount > 3000) { diagnostics.push(`Skill discovery limit reached at ${dir}.`); return; }
    const path = p.join(dir, "SKILL.md");
    const content = await fs.readFile(path);
    if (content !== null) {
      try {
        const front = /^---\r?\n([\s\S]*?)\r?\n---(?:\r?\n|$)/.exec(content);
        const fields = record(front ? parseYaml(front[1]!) : null);
        const name = string(fields["name"]);
        const description = string(fields["description"]);
        if (!name?.trim() || !description?.trim()) throw new Error("SKILL.md needs a name and description.");
        const disabled = disabledSkills.has(path) || disabledSkills.has(dir);
        const entry: CodexCapability = { path, layer, name, description, state: disabled ? "disabled" : "configured",
          reason: disabled ? "Disabled by skills.config." : "Metadata is discoverable; full instructions load when the skill is invoked." };
        const metadata = await fs.readFile(p.join(dir, "agents", "openai.yaml"));
        if (metadata !== null) {
          try { entry.details = record(parseYaml(metadata)); }
          catch { diagnostics.push(`Invalid skill metadata: ${p.join(dir, "agents", "openai.yaml")}`); }
        }
        context.skills.push(entry);
      } catch (error) { diagnostics.push(`${path}: ${error instanceof Error ? error.message : String(error)}`); }
      return;
    }
    for (const child of await list(dir)) {
      if (child.isDirectory && ![".git", "node_modules"].includes(child.name)) await scanSkills(p.join(dir, child.name), layer, depth + 1);
    }
  }
  if (systemDir) await scanSkills(p.join(systemDir, "skills"), "system");
  await scanSkills(p.join(options.homeDir, ".agents", "skills"), "user");
  await scanSkills(p.join(codexHome, "skills"), "user");
  for (const dir of dirs) await scanSkills(p.join(dir, ".agents", "skills"), "project");

  // Use per-leaf settings provenance for merged MCP definitions.
  function sourceFor(section: string, name: string): CodexSource {
    for (const layer of [...settings].reverse()) {
      if (layer.active && Object.hasOwn(record(layer.values[section]), name)) return { path: layer.path, layer: layer.layer };
    }
    return { path: p.join(codexHome, "config.toml"), layer: "user" };
  }
  for (const [name, value] of Object.entries(record(config["mcp_servers"]))) {
    const server = record(value);
    const disabled = server["enabled"] === false;
    const valid = typeof server["command"] === "string" || typeof server["url"] === "string";
    context.mcpServers.push({ ...sourceFor("mcp_servers", name), name, details: server,
      state: disabled ? "disabled" : valid ? "configured" : "invalid",
      description: string(server["url"]) ?? [string(server["command"]), ...strings(server["args"])].filter(Boolean).join(" "),
      reason: disabled ? "Disabled in configuration." : valid ? "Configured on disk; connection, credentials and managed policy have not been verified." : "MCP server requires a command or URL." });
  }
  for (const [name, value] of Object.entries(record(config["plugins"]))) {
    const plugin = record(value);
    if (typeof value !== "object" || value === null) continue;
    context.plugins.push({ ...sourceFor("plugins", name), name, details: plugin,
      state: plugin["enabled"] === false ? "disabled" : "configured",
      reason: "Plugin configuration only; installation and bundled capabilities are not verified." });
  }

  const configDirs = new Map<string, { layer: CodexLayer; active: boolean; reason?: string }>();
  if (systemDir) configDirs.set(systemDir, { layer: "system", active: true });
  configDirs.set(codexHome, { layer: "user", active: true });
  for (const dir of dirs) {
    const configDir = p.join(dir, ".codex");
    if (!configDirs.has(configDir)) {
      const reason = trustReason(dir);
      configDirs.set(configDir, { layer: "project", active: !reason, reason });
    }
  }
  const hooksEnabled = record(config["features"])["hooks"] !== false;
  function collectHooks(value: unknown, source: CodexSource, active: boolean, inactiveReason?: string) {
    for (const [event, groups] of Object.entries(record(value))) {
      if (!Array.isArray(groups)) { diagnostics.push(`${source.path}: hooks.${event} must be an array.`); continue; }
      for (const groupValue of groups) {
        const group = record(groupValue);
        const handlers = group["hooks"];
        if (!Array.isArray(handlers)) { diagnostics.push(`${source.path}: invalid ${event} hook group.`); continue; }
        for (const handlerValue of handlers) {
          const handler = record(handlerValue);
          const type = string(handler["type"]) ?? "command";
          const supported = type === "command" || type === "mcp_tool";
          const disabled = !active || !hooksEnabled || handler["enabled"] === false || !supported;
          const command = platform === "win32" ? string(handler["command_windows"]) ?? string(handler["commandWindows"]) ?? string(handler["command"]) : string(handler["command"]);
          context.hooks.push({ path: source.path, layer: source.layer, name: event, description: command ?? string(handler["tool"]) ?? type,
            state: disabled ? "disabled" : source.layer === "system" || source.layer === "requirements" ? "configured" : "needs-review",
            reason: !active ? inactiveReason : !hooksEnabled ? "Hooks feature is disabled." : !supported ? `${type} handlers are skipped by Codex.`
              : handler["enabled"] === false ? "Disabled in configuration." : "Hook definition found; runtime trust and matching are not evaluated.",
            details: { ...handler, ...(group["matcher"] !== undefined ? { matcher: group["matcher"] } : {}) } });
        }
      }
    }
  }
  for (const layer of settings) collectHooks(layer.values["hooks"], layer, layer.active, layer.reason);
  for (const layer of requirements) collectHooks(layer.values["hooks"], layer, layer.active, layer.reason);
  const agentEnabled = record(config["features"])["multi_agent"] !== false && record(config["agents"])["enabled"] !== false;
  for (const [dir, info] of configDirs) {
    const hookPath = p.join(dir, "hooks.json");
    const hookText = await fs.readFile(hookPath);
    if (hookText !== null) {
      try {
        collectHooks(record(JSON.parse(hookText))["hooks"], { path: hookPath, layer: info.layer }, info.active, info.reason);
        if (settings.some(layer => p.dirname(layer.path) === dir && Object.keys(record(layer.values["hooks"])).length)) diagnostics.push(`${dir}: hooks.json and inline hooks are both present; both sources are collected.`);
      } catch { diagnostics.push(`Invalid JSON in ${hookPath}`); }
    }
    for (const file of await list(p.join(dir, "rules"))) {
      if (file.isDirectory || !file.name.endsWith(".rules")) continue;
      context.ruleFiles.push({ path: p.join(dir, "rules", file.name), layer: info.layer, name: file.name,
        state: info.active ? "configured" : "disabled", reason: info.active ? "Starlark command rules; open source to inspect. No command verdict is inferred." : info.reason });
    }
    for (const file of await list(p.join(dir, "agents"))) {
      if (file.isDirectory || !file.name.endsWith(".toml")) continue;
      const source = await readToml(p.join(dir, "agents", file.name), info.layer, info.active);
      if (!source) continue;
      const values = source.values;
      const name = string(values["name"]);
      const description = string(values["description"]);
      const valid = !!name?.trim() && !!description?.trim() && !!string(values["developer_instructions"])?.trim();
      context.agents.push({ path: source.path, layer: source.layer, name: name ?? file.name, ...(description ? { description } : {}), details: values,
        state: !valid ? "invalid" : !info.active || !agentEnabled ? "disabled" : "configured",
        reason: !valid ? "Custom agents require name, description and developer_instructions." : !info.active ? info.reason : !agentEnabled ? "Subagents are disabled." : "Custom agent; permissions and MCP servers inherit from the parent chat." });
    }
  }
  // More-specific custom agents override an earlier agent with the same name.
  const agentNames = new Map<string, CodexCapability>();
  for (const agent of context.agents) {
    if (agent.state !== "configured") continue;
    const prior = agentNames.get(agent.name);
    if (prior) { prior.state = "shadowed"; prior.reason = `Replaced by ${agent.path}`; }
    agentNames.set(agent.name, agent);
  }
  for (const policy of requirements) {
    for (const [requirement, key] of [["allowed_approval_policies", "approval_policy"], ["allowed_sandbox_modes", "sandbox_mode"]] as const) {
      const allowed = strings(policy.values[requirement]);
      const value = string(config[key]);
      if (policy.active && allowed.length && value && !allowed.includes(value)) diagnostics.push(`${key} = ${value} conflicts with ${policy.path} (${requirement}); the requested setting is not an effective permission grant.`);
    }
  }
  if (platform === "win32" && !systemDir) context.limitations.push("Windows managed settings and registry policies are not inspected.");
  return context;
}
