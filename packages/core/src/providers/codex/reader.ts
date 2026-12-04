import { parseCodexToml, record } from "./config.js";
import { toAbsolute, type PathApi } from "../../kernel/paths.js";
import type { FileSystemReader } from "../claude-code/types.js";
import type { CodexLayer, CodexSettingsLayer } from "./types.js";

export function createCodexReader(fs: FileSystemReader, p: PathApi, homeDir: string, diagnostics: string[]) {
  async function readToml(path: string, layer: CodexLayer, active = true, reason?: string): Promise<CodexSettingsLayer | null> {
    const content = await fs.readFile(path);
    if (content === null) return null;
    try { return { path, layer, values: parseCodexToml(content), active, ...(reason ? { reason } : {}) }; }
    catch (error) {
      const { line, column } = record(error);
      const location = typeof line === "number" && typeof column === "number" ? ` at line ${line}, column ${column}` : "";
      const message = `Invalid TOML in ${path}${location}.`;
      diagnostics.push(message);
      return { path, layer, values: {}, active: false, reason: message, ...(active ? { parseError: message } : {}) };
    }
  }
  const list = async (path: string) => [...((await fs.readDir(path)) ?? [])].sort((a, b) => a.name.localeCompare(b.name));
  function resolvePath(base: string, value: string) {
    if (value === "~") return homeDir;
    if (value.startsWith("~/") || (p.sep === "\\" && value.startsWith("~\\"))) return p.join(homeDir, value.slice(2));
    return toAbsolute(p, base, value);
  }
  return { fs, p, list, readToml, resolvePath };
}

export type CodexReader = ReturnType<typeof createCodexReader>;
