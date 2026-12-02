import { codexKeyPath } from "@agentpov/core/toml";
import type { CodexContext, CodexCapability } from "@agentpov/core";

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

/** The same canonical quoted path syntax produced by the resolver. */
export function codexKey(parent: string, part: string): string {
  const key = codexKeyPath([part]);
  return parent ? parent + "." + key : key;
}

export function codexKeyParts(key: string): string[] {
  return (key.match(/"(?:\\.|[^"\\])*"|[\w-]+/g) ?? [])
    .map(part => part.startsWith('"') ? String(JSON.parse(part)) : part);
}

/** Keep configuration payloads behind the explicitly selected raw Source view. */
export function isHiddenCodexValue(key: string): boolean {
  return codexKeyParts(key).some(part => {
    if (/(?:_env_var|_env_key|token_limit|max_tokens|context_tokens|max_output_tokens)$/.test(part)) return false;
    return /(?:secret|password|token|api[_-]?key|authorization|credentials)/i.test(part)
      || /^(?:env|(?:http_)?headers|env_http_headers|args|argv|arguments|command(?:_?windows)?|url|.*_url|prompt|notify)$/i.test(part);
  });
}

export function codexDisplayValue(key: string, value: unknown): string {
  if (isHiddenCodexValue(key)) return "••••••";
  if (Array.isArray(value)) {
    return "[" + value.map((item, index) => codexDisplayValue(codexKey(key, String(index)), item)).join(", ") + "]";
  }
  if (value && typeof value === "object") {
    return "{" + Object.entries(value).map(([name, item]) =>
      JSON.stringify(name) + ": " + codexDisplayValue(codexKey(key, name), item)).join(", ") + "}";
  }
  return value === undefined ? "—" : String(value);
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
