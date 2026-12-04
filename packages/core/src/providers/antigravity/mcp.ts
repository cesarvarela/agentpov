import { readText } from "../../kernel/run.js";
import { isRecord, parseLenientJson } from "../../kernel/json.js";
import { tidy } from "../../kernel/paths.js";
import { type ConfigLayer } from "../../kernel/types.js";
import type { AntigravityMcpServerEntry } from "./types.js";
import { dotDirsIn, type AgyRun } from "./paths.js";
import { expandAgyPluginRoot, type LoadedAgyPlugin } from "./plugins.js";

function stringRecord(
  value: unknown,
  expand: (text: string) => string,
): Record<string, string> | undefined {
  if (!isRecord(value)) return undefined;
  const out: Record<string, string> = {};
  for (const [k, v] of Object.entries(value)) {
    if (typeof v === "string") out[k] = expand(v);
    else if (typeof v === "number" || typeof v === "boolean") out[k] = String(v);
  }
  return Object.keys(out).length > 0 ? out : undefined;
}

async function readMcpConfigFile(
  run: AgyRun,
  filePath: string,
  layer: ConfigLayer,
  plugin?: { name: string; root: string },
): Promise<AntigravityMcpServerEntry[]> {
  const clean = tidy(run.p, filePath);
  const raw = await readText(run, clean);
  if (raw === null) return [];

  const parsed = parseLenientJson(raw);
  if (!isRecord(parsed)) {
    run.diagnostics.push(`${clean}: invalid JSON in mcp_config.json`);
    return [];
  }
  const servers = parsed["mcpServers"];
  if (!isRecord(servers)) {
    run.diagnostics.push(`${clean}: mcp_config.json has no mcpServers object`);
    return [];
  }

  const expand = plugin
    ? (text: string) => expandAgyPluginRoot(text, plugin.root)
    : (text: string) => text;

  const out: AntigravityMcpServerEntry[] = [];
  for (const [rawName, rawServer] of Object.entries(servers)) {
    if (!isRecord(rawServer)) {
      run.diagnostics.push(`${clean}: mcpServers.${rawName} is not an object`);
      continue;
    }
    const name = plugin ? `${plugin.name}_${rawName}` : rawName;
    const command =
      typeof rawServer["command"] === "string" ? expand(rawServer["command"]) : undefined;
    const args = Array.isArray(rawServer["args"])
      ? rawServer["args"]
          .filter((a): a is string => typeof a === "string")
          .map(expand)
      : [];
    const remoteUrl =
      typeof rawServer["serverUrl"] === "string"
        ? expand(rawServer["serverUrl"])
        : typeof rawServer["url"] === "string"
          ? expand(rawServer["url"])
          : undefined;

    let transport: AntigravityMcpServerEntry["transport"] = "unknown";
    let target: string | undefined;
    if (remoteUrl) {
      transport = "http";
      target = remoteUrl;
    } else if (command) {
      transport = "stdio";
      target = [command, ...args].join(" ");
    }

    const env = stringRecord(rawServer["env"], expand);
    const headers = stringRecord(rawServer["headers"], expand);
    const disabled = rawServer["disabled"] === true;

    out.push({
      name,
      transport,
      ...(target ? { target } : {}),
      ...(transport !== "unknown" ? { type: transport } : {}),
      ...(env ? { env } : {}),
      ...(headers ? { headers } : {}),
      state: disabled ? "disabled" : "enabled",
      reason: disabled
        ? `disabled in ${run.p.basename(clean)} ("disabled": true)`
        : plugin
          ? `bundled in enabled plugin ${plugin.name}`
          : `configured in ${run.p.basename(clean)}`,
      ...(disabled ? { stateSource: clean, stateKey: `mcpServers.${rawName}.disabled` } : {}),
      ...(plugin ? { plugin: plugin.name } : {}),
      path: clean,
      layer,
    });
  }
  return out;
}

/**
 * Collects Antigravity MCP servers from:
 * - Global `~/.gemini/config/mcp_config.json`
 * - Workspace and parent `.agents/mcp_config.json` up to `gitRoot`
 * - Personal repo dir `.agents/mcp_config.json`
 * - Enabled plugin `<plugin>/mcp_config.json` (namespaced `<plugin>_<server>`)
 */
export async function collectAgyMcpServers(
  run: AgyRun,
  plugins: LoadedAgyPlugin[],
): Promise<AntigravityMcpServerEntry[]> {
  const out: AntigravityMcpServerEntry[] = [];
  const seenFiles = new Set<string>();

  const load = async (
    filePath: string,
    layer: ConfigLayer,
    plugin?: { name: string; root: string },
  ): Promise<void> => {
    const key = tidy(run.p, filePath);
    if (seenFiles.has(key)) return;
    seenFiles.add(key);
    out.push(...(await readMcpConfigFile(run, key, layer, plugin)));
  };

  await load(run.p.join(run.globalConfigDir, "mcp_config.json"), "user");

  for (const dir of [...run.workspaceDirs].reverse()) {
    for (const dotDir of await dotDirsIn(run, dir)) {
      await load(run.p.join(dotDir, "mcp_config.json"), "project");
    }
  }

  if (run.personalRepoDir) {
    for (const dotDir of await dotDirsIn(run, run.personalRepoDir)) {
      await load(run.p.join(dotDir, "mcp_config.json"), "local");
    }
  }

  for (const plugin of plugins) {
    if (!plugin.entry.enabled) continue;
    await load(run.p.join(plugin.root, "mcp_config.json"), plugin.entry.layer, {
      name: plugin.entry.name,
      root: plugin.root,
    });
  }

  return out;
}
