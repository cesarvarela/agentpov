import { codexKeyPath } from "@agentpov/core/codex-config";

/** The same canonical quoted path syntax produced by the resolver. */
export function codexKey(parent: string, part: string): string {
  const key = codexKeyPath([part]);
  return parent ? parent + "." + key : key;
}

export function codexKeyParts(key: string): string[] {
  return (key.match(/"(?:\\.|[^"\\])*"|[\w-]+/g) ?? [])
    .map(part => part.startsWith('"') ? String(JSON.parse(part)) : part);
}

/**
 * Keep configuration payloads behind the explicitly selected raw Source view.
 * Every value under `shell_environment_policy.set` is hidden by its path, as
 * `env` tables are: the variable's name says nothing about what it holds.
 */
export function isHiddenCodexValue(key: string): boolean {
  const parts = codexKeyParts(key);
  if (parts.some((part, index) => part === "shell_environment_policy" && parts[index + 1] === "set")) return true;
  return parts.some(part => {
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
