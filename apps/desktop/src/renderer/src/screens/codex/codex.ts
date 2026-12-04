import type { CodexCapability, CodexContext } from "@agentpov/core";

/** Keep exports focused on sources and capabilities, without exporting config secrets. */
export function codexContextMarkdown(context: CodexContext): string {
  const blocked = context.startupErrors.length > 0;
  const lines = ["# Codex context", "",
    ...(blocked ? ["Startup blocked. Entries below are a disk inventory.", ""] : []), `Working directory: ${context.workingDirectory}`,
    `Selected target: ${context.file}`, `Codex home: ${context.codexHome}`,
    `Profile: ${context.profile ?? "Base configuration"}`, `Project trust: ${context.trust}${context.trustPreview ? " (preview override)" : ""}`,
    "", "## Startup instructions", ...context.instructions.map(item => blocked ? `- ${item.path} — found on disk` : `- ${item.path} — ${item.state}: ${item.reason}`),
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

export function codexCapabilityDetail(group: string, item: CodexCapability): string {
  const details = item.details ?? {};
  if (group === "MCP servers") {
    if (typeof details.url === "string") return "Streamable HTTP";
    if (typeof details.command === "string") return "stdio";
    return "Transport unspecified";
  }
  if (group === "Hooks") {
    const type = typeof details.type === "string" ? details.type : "command";
    const matcher = typeof details.matcher === "string" ? details.matcher : "all";
    return type + " · matcher " + matcher;
  }
  return item.description ?? "";
}

/** TOML parser errors can quote the source line, including a credential. */
export function codexDiagnosticText(message: string): string {
  return message.replace(/^(Invalid TOML in .*?\.toml):[\s\S]*$/i, "$1. Open Source to inspect the file.");
}
