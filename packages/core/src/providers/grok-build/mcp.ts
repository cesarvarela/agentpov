import { readText } from "../../kernel/run.js";
import { isRecord, parseLenientJson } from "../../kernel/json.js";
import { tidy } from "../../kernel/paths.js";
import { type ConfigLayer } from "../../kernel/types.js";
import type { GrokBuildMcpServerEntry } from "./types.js";
import { type LoadedGrokPlugin } from "./plugins.js";
import { type GrokRun } from "./paths.js";

/**
 * MCP servers from `~/.cursor/mcp.json`, `<project>/.cursor/mcp.json`, and
 * local plugins. The same name in more than one file is reported twice and
 * called out in diagnostics; Grok Build's on/off toggle for a server is not
 * stored in these files.
 */
export async function collectGrokMcp(
  run: GrokRun,
  plugins: LoadedGrokPlugin[],
): Promise<GrokBuildMcpServerEntry[]> {
  const out: GrokBuildMcpServerEntry[] = [];
  await readMcpFile(run, run.p.join(run.cursorHome, "mcp.json"), "user", out);
  await readMcpFile(run, run.p.join(run.projectRoot, ".cursor", "mcp.json"), "project", out);
  for (const plugin of plugins) {
    for (const file of plugin.mcpFiles) {
      await readMcpFile(run, file, "user", out, plugin.entry.name);
    }
    if (plugin.inlineMcp !== undefined) {
      parseMcpBody(run, plugin.inlineMcp, plugin.entry.path, "user", out, plugin.entry.name);
    }
  }
  noteDuplicates(run, out);
  return out;
}

async function readMcpFile(
  run: GrokRun,
  path: string,
  layer: ConfigLayer,
  out: GrokBuildMcpServerEntry[],
  plugin?: string,
): Promise<void> {
  const raw = await readText(run, path);
  if (raw === null) return;
  const parsed = parseLenientJson(raw);
  if (parsed === undefined) {
    run.diagnostics.push(`${path}: invalid JSON in mcp.json`);
    return;
  }
  parseMcpBody(run, parsed, path, layer, out, plugin);
}

function parseMcpBody(
  run: GrokRun,
  parsed: unknown,
  path: string,
  layer: ConfigLayer,
  out: GrokBuildMcpServerEntry[],
  plugin?: string,
): void {
  const servers = serversOf(parsed);
  if (!servers) {
    run.diagnostics.push(`${path}: mcp.json has no mcpServers object`);
    return;
  }
  for (const [name, value] of Object.entries(servers)) {
    if (!isRecord(value)) {
      run.diagnostics.push(`${path}: MCP server ${name} is not an object`);
      continue;
    }
    out.push(serverEntry(tidy(run.p, path), layer, name, value, plugin));
  }
}

function serversOf(parsed: unknown): Record<string, unknown> | null {
  if (!isRecord(parsed)) return null;
  if (isRecord(parsed["mcpServers"])) return parsed["mcpServers"];
  // An inline manifest `mcpServers` object is the server map itself when it
  // has no nested mcpServers key and its values look like server configs.
  const values = Object.values(parsed);
  if (values.length > 0 && values.every((value) => isRecord(value) && ("command" in value || "url" in value))) {
    return parsed;
  }
  return null;
}

function serverEntry(
  path: string,
  layer: ConfigLayer,
  name: string,
  config: Record<string, unknown>,
  plugin?: string,
): GrokBuildMcpServerEntry {
  const declared = typeof config["type"] === "string" ? config["type"].toLowerCase() : undefined;
  const command = typeof config["command"] === "string" ? config["command"] : undefined;
  const url = typeof config["url"] === "string" ? config["url"] : undefined;
  const args = Array.isArray(config["args"])
    ? config["args"].filter((arg): arg is string => typeof arg === "string")
    : [];
  const type = declared === "sse" || declared === "http" || declared === "stdio"
    ? declared
    : url
      ? url.includes("/sse") ? "sse" : "http"
      : command
        ? "stdio"
        : undefined;
  const transport = type ?? "unknown";
  const target = command ? [command, ...args].join(" ") : url;
  const env = stringRecord(config["env"]);
  const headers = stringRecord(config["headers"]);
  const disabled = config["disabled"] === true;
  return {
    name,
    transport,
    ...(target ? { target } : {}),
    ...(type ? { type } : {}),
    ...(env ? { env } : {}),
    ...(headers ? { headers } : {}),
    state: disabled ? "disabled" : "enabled",
    reason: disabled ? "disabled in mcp.json" : "listed in mcp.json",
    path,
    layer,
    ...(plugin ? { plugin } : {}),
  };
}

function stringRecord(value: unknown): Record<string, string> | undefined {
  if (!isRecord(value)) return undefined;
  const out: Record<string, string> = {};
  for (const [key, item] of Object.entries(value)) {
    if (typeof item === "string") out[key] = item;
  }
  return Object.keys(out).length > 0 ? out : undefined;
}

function noteDuplicates(run: GrokRun, servers: GrokBuildMcpServerEntry[]): void {
  const seen = new Map<string, string>();
  for (const server of servers) {
    const previous = seen.get(server.name);
    if (previous && previous !== server.path) {
      run.diagnostics.push(
        `MCP server ${server.name} is declared in both ${previous} and ${server.path}`,
      );
    }
    if (!previous) seen.set(server.name, server.path);
  }
}
