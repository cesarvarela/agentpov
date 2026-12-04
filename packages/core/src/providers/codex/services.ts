import { codexKeyPath, record } from "./config.js";
import { mcpStartupIssue } from "./validation.js";
import type { CodexReader } from "./reader.js";
import type { CodexContext, CodexSource } from "./types.js";

export function collectConfiguredServices(context: CodexContext, reader: CodexReader) {
  const { settings, effective: config, codexHome } = context;
  const { p } = reader;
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
    const stdio = typeof server["command"] === "string";
    const issue = mcpStartupIssue(value);
    const fieldPrefix = `${codexKeyPath(["mcp_servers", name])}.`;
    const sources = Object.fromEntries(context.effectiveSettings
      .filter(entry => entry.key.startsWith(fieldPrefix))
      .map(entry => [entry.key.slice(fieldPrefix.length), { path: entry.path, layer: entry.layer }]));

    context.mcpServers.push({ ...sourceFor("mcp_servers", name), name, details: server, sources,
      state: issue ? "invalid" : disabled ? "disabled" : "configured",
      description: issue ? "Invalid configuration" : stdio ? "Local command (stdio)" : "Remote HTTP server",
      reason: issue ?? (disabled ? "Disabled in configuration." : "Configured on disk; connection, credentials and managed policy have not been verified.") });
  }
  for (const [name, value] of Object.entries(record(config["plugins"]))) {
    const plugin = record(value);
    if (typeof value !== "object" || value === null) continue;
    context.plugins.push({ ...sourceFor("plugins", name), name, details: plugin,
      state: plugin["enabled"] === false ? "disabled" : "configured",
      reason: "Plugin configuration only; installation and bundled capabilities are not verified." });
  }
}
