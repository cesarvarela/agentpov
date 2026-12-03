import { record, string } from "./config.js";
import type { CodexReader } from "./reader.js";
import type { CodexCapability, CodexContext, CodexLayer, CodexSource } from "./types.js";

export type ConfigDirectory = { layer: CodexLayer; active: boolean; reason?: string };

export async function collectDirectoryCapabilities(
  context: CodexContext, reader: CodexReader, configDirs: Map<string, ConfigDirectory>, platform: NodeJS.Platform,
) {
  const { settings, requirements, effective: config, diagnostics } = context;
  const { p, fs, list, readToml } = reader;
  const policy = requirements.find(layer => layer.active);
  const pinnedHooks = record(policy?.values["features"])["hooks"];
  const hooksEnabled = typeof pinnedHooks === "boolean" ? pinnedHooks : record(config["features"])["hooks"] !== false;
  const managedOnly = policy?.values["allow_managed_hooks_only"] === true;
  function collectHooks(value: unknown, source: CodexSource, active: boolean, inactiveReason?: string) {
    const managed = source.layer === "system" || source.layer === "managed" || source.layer === "requirements";
    const excluded = managedOnly && !managed;
    const policyReason = !active ? inactiveReason
      : !hooksEnabled ? (pinnedHooks === false ? `Hooks disabled by ${policy!.path}.` : "Hooks feature is disabled.")
      : excluded ? `Only managed hooks are allowed by ${policy!.path}.` : undefined;
    for (const [event, groups] of Object.entries(record(value))) {
      if (event === "managed_dir" || event === "windows_managed_dir" || event === "state") continue;
      if (!Array.isArray(groups)) { diagnostics.push(`${source.path}: hooks.${event} must be an array.`); continue; }
      for (const groupValue of groups) {
        const group = record(groupValue);
        const handlers = group["hooks"];
        if (!Array.isArray(handlers)) { diagnostics.push(`${source.path}: invalid ${event} hook group.`); continue; }
        for (const handlerValue of handlers) {
          const handler = record(handlerValue);
          const type = string(handler["type"]) ?? "command";
          const supported = type === "command" || type === "mcp_tool";
          const disabled = !active || !hooksEnabled || excluded || handler["enabled"] === false || !supported;
          const command = platform === "win32" ? string(handler["command_windows"]) ?? string(handler["commandWindows"]) ?? string(handler["command"]) : string(handler["command"]);
          context.hooks.push({ path: source.path, layer: source.layer, name: event, description: command ?? string(handler["tool"]) ?? type,
            state: disabled ? "disabled" : managed ? "configured" : "needs-review",
            reason: policyReason ?? (!supported ? `${type} handlers are skipped by Codex.`
              : handler["enabled"] === false ? "Disabled in configuration." : "Hook definition found; runtime trust and matching are not evaluated."),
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
        reason: source.reason ?? (!valid ? "Custom agents require name, description and developer_instructions." : !info.active ? info.reason : !agentEnabled ? "Subagents are disabled." : "Custom agent; permissions and MCP servers inherit from the parent chat.") });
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
}
