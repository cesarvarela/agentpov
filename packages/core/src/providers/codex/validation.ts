import { codexKeyPath, isTable, record } from "./config.js";
import type { CodexContext } from "./types.js";

const APPROVAL_POLICIES = ["on-request", "on-failure", "never"];
const SANDBOX_MODES = ["read-only", "workspace-write", "danger-full-access"];

function validApprovalPolicy(value: unknown): boolean {
  if (typeof value === "string") return APPROVAL_POLICIES.includes(value);
  if (!isTable(value) || Object.keys(value).length !== 1 || !isTable(value.granular)) return false;
  const granular = value.granular;
  return ["sandbox_approval", "rules", "mcp_elicitations"].every(key => typeof granular[key] === "boolean")
    && ["request_permissions", "skill_approval"].every(key => !(key in granular) || typeof granular[key] === "boolean");
}

/** Transport shape checked by the 0.171.0 config loader, including disabled servers. */
export function mcpStartupIssue(value: unknown): string | undefined {
  if (!isTable(value)) return "Expected a table containing a command or URL.";
  const hasCommand = Object.hasOwn(value, "command");
  const hasUrl = Object.hasOwn(value, "url");
  if (hasCommand === hasUrl) return "Specify exactly one transport: command or url.";
  const transportKey = hasCommand ? "command" : "url";
  if (typeof value[transportKey] !== "string") return `Expected a string for ${transportKey}.`;

  const incompatible = hasCommand
    ? ["http_headers", "env_http_headers", "bearer_token_env_var"]
    : ["args", "cwd", "env", "env_vars"];
  const conflict = incompatible.find(key => Object.hasOwn(value, key));
  if (conflict) return `${conflict} is incompatible with the ${transportKey} transport.`;
  return undefined;
}

/** Static checks for known failures. The input is the merged config, since a
 * more specific layer can repair an invalid value from a lower layer. */
export function validateCodexStartup(context: CodexContext): void {
  for (const layer of [...context.settings, ...context.requirements]) {
    if (layer.parseError) context.startupErrors.push(layer.parseError);
  }
  const config = context.effective;
  function report(parts: string[], reason: string): void {
    // Include every contributor to a bad merged table, including empty tables
    // which have no flattened leaf setting. Never put the raw value in an error.
    const key = codexKeyPath(parts);
    const sources = new Set(context.effectiveSettings
      .filter(entry => entry.key === key || entry.key.startsWith(key + "."))
      .map(entry => entry.path));
    if (!sources.size) {
      const source = context.settings.findLast(layer => layer.active &&
        parts.reduce<unknown>((value, part) => record(value)[part], layer.values) !== undefined);
      if (source) sources.add(source.path);
    }
    context.startupErrors.push(`${key}: ${reason}${sources.size ? " (" + [...sources].join(", ") + ")" : ""}`);
  }

  if ("model" in config && typeof config.model !== "string") report(["model"], "Expected a model name string.");
  if ("model_context_window" in config && typeof config.model_context_window !== "bigint" &&
      !Number.isSafeInteger(config.model_context_window)) report(["model_context_window"], "Expected a signed integer.");
  if ("approval_policy" in config && !validApprovalPolicy(config.approval_policy)) {
    report(["approval_policy"], "Expected on-request, on-failure, never, or a valid granular policy.");
  }
  if ("sandbox_mode" in config && (typeof config.sandbox_mode !== "string" || !SANDBOX_MODES.includes(config.sandbox_mode))) {
    report(["sandbox_mode"], "Expected read-only, workspace-write, or danger-full-access.");
  }
  const skillRules = record(config.skills).config;
  if (skillRules !== undefined && (!Array.isArray(skillRules) || skillRules.some(rule =>
    !isTable(rule) || typeof rule.enabled !== "boolean" ||
    ("name" in rule && typeof rule.name !== "string") || ("path" in rule && typeof rule.path !== "string")
  ))) {
    report(["skills", "config"], "Expected a list of skill selectors with a boolean enabled flag and string names or paths.");
  }
  if ("mcp_servers" in config && !isTable(config.mcp_servers)) report(["mcp_servers"], "Expected a table of servers.");
  for (const [name, definition] of Object.entries(record(config.mcp_servers))) {
    const reason = mcpStartupIssue(definition);
    if (reason) report(["mcp_servers", name], reason);
  }
  if (context.startupErrors.length) {
    for (const item of context.instructions) {
      if (item.state === "loaded" || item.state === "truncated") {
        item.state = "blocked";
        item.includedBytes = 0;
        item.reason = "Configuration prevents the session from starting.";
      }
    }
  }
}
