import { codexKeyParts } from "./codex";
import { parseCodexToml } from "@agentpov/core/codex-config";

/** Boundaries at which a valid document can be parsed as a complete prefix. */
function statementEnds(text: string): { end: number; line: number }[] {
  const ends: { end: number; line: number }[] = [];
  let quote = "";
  let multiline = false;
  let nesting = 0;
  let line = 1;
  let start = 0;
  for (let i = 0; i <= text.length; i++) {
    const c = text[i];
    if (c === "\n" || c === undefined) {
      if (!quote && nesting === 0 && start) {
        ends.push({ end: i, line: start });
        start = 0;
      }
      line++;
    } else if (quote) {
      if (quote === '"' && c === "\\") {
        if (text[++i] === "\n") line++;
      } else if (c === quote) {
        if (!multiline) quote = "";
        else if (text.startsWith(quote.repeat(3), i)) {
          while (text[i + 1] === quote) i++;
          quote = "";
        }
      }
    } else if (c === "#") {
      const next = text.indexOf("\n", i);
      i = (next < 0 ? text.length : next) - 1;
    } else if (!/\s/.test(c)) {
      if (!start) start = line;
      if (c === "'" || c === '"') {
        quote = c;
        multiline = text.startsWith(quote.repeat(3), i);
        if (multiline) i += 2;
      } else if (c === "[" || c === "{") nesting++;
      else if (c === "]" || c === "}") nesting--;
    }
  }
  return ends;
}

/** Find the statement that first defines this exact path. The TOML parser
 * resolves quoted keys, inline tables and repeated leaf names across tables. */
export function tomlKeyLine(text: string, key: string): number | null {
  const parts = codexKeyParts(key);
  if (!parts.length) return null;
  const statements = statementEnds(text);
  let low = 0, high = statements.length - 1;
  let line: number | null = null;
  try {
    while (low <= high) {
      const middle = Math.floor((low + high) / 2);
      const statement = statements[middle]!;
      let value: unknown = parseCodexToml(text.slice(0, statement.end));
      const found = parts.every(part => {
        if (!value || typeof value !== "object" || !Object.hasOwn(value, part)) return false;
        value = (value as Record<string, unknown>)[part];
        return true;
      });
      if (found) {
        line = statement.line;
        high = middle - 1;
      } else low = middle + 1;
    }
  } catch { return null; }
  return line;
}
