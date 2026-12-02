import type { CodexContext } from "@agentpov/core";

/** Keep exports focused on sources and capabilities, without exporting config secrets. */
export function codexContextMarkdown(context: CodexContext): string {
  const lines = ["# Codex context", "", `Working directory: ${context.workingDirectory}`,
    `Selected target: ${context.file}`, `Codex home: ${context.codexHome}`,
    `Profile: ${context.profile ?? "Base configuration"}`, `Project trust: ${context.trust}${context.trustPreview ? " (preview override)" : ""}`,
    "", "## Startup instructions", ...context.instructions.map(item => `- ${item.path} — ${item.state}: ${item.reason}`),
    "", "## Configuration layers", ...context.settings.map(item => `- ${item.path} — ${item.active ? "active" : "inactive"}`)];
  for (const [name, items] of [["Skills", context.skills], ["MCP servers", context.mcpServers], ["Hooks", context.hooks],
    ["Custom agents", context.agents], ["Plugin configuration", context.plugins], ["Command rule files", context.ruleFiles]] as const) {
    lines.push("", `## ${name}`, ...items.map(item => `- ${item.name} — ${item.state} (${item.path})`));
  }
  lines.push("", "## Managed requirements", ...context.requirements.map(item => `- ${item.path}`),
    "", `Diagnostics: ${context.diagnostics.length} (see the inspector for details).`,
    "", "## Coverage", ...context.limitations.map(item => `- ${item}`));
  return lines.join("\n");
}

/** Display masks; raw values remain available in the explicit source viewer. */
export function codexDisplayValue(key: string, value: unknown): string {
  if (/(?:secret|password|token|api[_-]?key|authorization|http_headers|\.env\.)/i.test(key)
    && !/(?:_env_var|_env_key|token_limit|max_tokens|context_tokens)/i.test(key)) return "••••••";
  return typeof value === "string" ? value : JSON.stringify(value) ?? "—";
}
