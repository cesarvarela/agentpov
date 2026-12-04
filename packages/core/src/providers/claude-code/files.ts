/**
 * Claude Code's config files by name and place, for the file tree and the
 * source viewers. Pure and disk-free: bundled into the renderer through
 * `@agentpov/core/files`.
 */
import { isRecord } from "../../kernel/json.js";
import type {
  FileHookEvent,
  FileHookGroup,
  HooksReading,
  McpFileServer,
  McpReading,
  TreeMark,
  ViewerKind,
} from "../../kernel/types.js";
import type { ProviderFiles } from "../provider.js";

/** Settings files Claude Code reads from `.claude/` (user, project, local). */
const SETTINGS_NAMES = new Set(["settings.json", "settings.local.json"]);

function nameAndParent(path: string): { name: string; parent: string; segments: string[] } {
  const segments = path.split("/");
  return {
    name: (segments[segments.length - 1] ?? "").toLowerCase(),
    parent: segments[segments.length - 2] ?? "",
    segments,
  };
}

function marks(name: string, kind: "file" | "dir"): TreeMark[] {
  if (kind === "dir") return name === ".claude" ? ["instructions"] : [];
  if (name === "CLAUDE.md" || name === "CLAUDE.local.md" || name === "hooks.json") {
    return ["instructions"];
  }
  if (name.startsWith("settings") && name.endsWith(".json")) return ["instructions"];
  if (name === ".mcp.json") return ["mcp"];
  return [];
}

/**
 * Whether the path sits in a plugin under `.claude/`: the plugin cache and
 * marketplaces (`.claude/plugins/…`) or a skills-dir plugin
 * (`.claude/skills/<plugin>/…`). Judged from the nearest `.claude`, so a
 * project that merely lives under `~/.claude/worktrees/` is not a plugin.
 */
function inClaudePlugin(segments: string[]): boolean {
  const at = segments.lastIndexOf(".claude");
  if (at === -1) return false;
  const area = segments[at + 1];
  return area === "plugins" || area === "skills";
}

/**
 * - `managed-settings.json` (any platform's managed directory) and its
 *   `managed-settings.d/*.json` drop-ins;
 * - `.claude/settings.json` and `.claude/settings.local.json`;
 * - a plugin's `hooks/hooks.json` and a manifest-named `mcp.json` in a plugin
 *   under `.claude/`;
 * - `.mcp.json` (project, its parents, plugin roots) and `~/.claude.json`.
 */
function claim(path: string): ViewerKind | null {
  const { name, parent, segments } = nameAndParent(path);
  if (name === "managed-settings.json") return "settings";
  if (parent === "managed-settings.d" && name.endsWith(".json")) return "settings";
  if (SETTINGS_NAMES.has(name) && parent === ".claude") return "settings";
  if (name === "hooks.json" && parent === "hooks" && inClaudePlugin(segments)) return "settings";
  if (name === ".mcp.json" || name === ".claude.json") return "mcp";
  if (name === "mcp.json" && inClaudePlugin(segments)) return "mcp";
  return null;
}

/**
 * `CLAUDE_CONFIG_DIR` moves `~/.claude` anywhere, and a plugin (a directory
 * marketplace, a manifest's `hooks` path) can sit anywhere, so under Claude
 * Code's own view any settings or hooks file reads as Claude Code's.
 */
function claimWhenActive(path: string): ViewerKind | null {
  const { name } = nameAndParent(path);
  if (SETTINGS_NAMES.has(name) || name === "hooks.json") return "settings";
  return null;
}

// ---------------------------------------------------------------------------
// Hooks

/**
 * `hooks` as events in file order, each with its matcher groups. Claude Code
 * groups handlers under `{ matcher, hooks: [...] }`; a group without a
 * `hooks` array runs nothing, so it shows no handlers. Anything shaped
 * unexpectedly is flagged, never guessed at.
 */
function readHookEvents(value: unknown): FileHookEvent[] {
  if (!isRecord(value)) return [];
  const out: FileHookEvent[] = [];
  for (const [event, rawGroups] of Object.entries(value)) {
    if (!Array.isArray(rawGroups)) {
      out.push({ event, groups: [], malformed: true });
      continue;
    }
    const groups: FileHookGroup[] = [];
    for (const rawGroup of rawGroups) {
      if (!isRecord(rawGroup)) continue;
      const rawEntries = rawGroup["hooks"];
      const entries = Array.isArray(rawEntries) ? rawEntries.filter(isRecord) : [];
      const matcher = rawGroup["matcher"];
      groups.push(typeof matcher === "string" ? { matcher, entries } : { entries });
    }
    out.push({ event, groups });
  }
  return out;
}

const NAMED_GROUP_EVENTS = new Set([
  "SessionStart",
  "PreToolUse",
  "PostToolUse",
  "PreInvocation",
  "PostInvocation",
  "Stop",
]);

/**
 * Top-level named groups, `{ [group]: { enabled?, <Event>: [...] } }`, read
 * when the file has no `hooks` events. Kept verbatim from the shared viewer
 * this module replaced, which read the form for every agent; Claude Code
 * itself does not load it. Dropping it is a visible change, left to a
 * deliberate fix.
 */
function readNamedGroups(root: Record<string, unknown>): HooksReading {
  const events: FileHookEvent[] = [];
  const consumedKeys: string[] = [];
  for (const [groupName, rawGroup] of Object.entries(root)) {
    if (!isRecord(rawGroup)) continue;
    let found = false;
    for (const [event, rawItems] of Object.entries(rawGroup)) {
      if (!NAMED_GROUP_EVENTS.has(event) || !Array.isArray(rawItems)) continue;
      const groups: FileHookGroup[] = [];
      for (const item of rawItems) {
        if (!isRecord(item)) continue;
        if (Array.isArray(item["hooks"])) {
          const entries = item["hooks"].filter(isRecord);
          const matcher = item["matcher"];
          groups.push(typeof matcher === "string" ? { matcher, entries } : { entries });
        } else if (typeof item["command"] === "string") {
          groups.push({ entries: [item] });
        }
      }
      if (groups.length > 0) {
        found = true;
        const suffix = rawGroup["enabled"] === false ? " (disabled)" : "";
        events.push({ event: `${event} · ${groupName}${suffix}`, groups });
      }
    }
    if (found) consumedKeys.push(groupName);
  }
  return { events, consumedKeys };
}

function readHooks(root: Record<string, unknown>): HooksReading {
  const events = readHookEvents(root["hooks"]);
  if (events.length > 0) return { events, consumedKeys: [] };
  return readNamedGroups(root);
}

// ---------------------------------------------------------------------------
// MCP

/** Fields a server card spells out; the rest are listed as they are. */
const SERVER_FIELDS = new Set([
  "type",
  "url",
  "serverUrl",
  "command",
  "args",
  "env",
  "headers",
  "disabled",
]);

/** An explicit `type` wins, then a `url` means http, then a `command` means stdio. */
function transportOf(config: Record<string, unknown>): string | null {
  const type = config["type"];
  if (type === "http" || type === "sse" || type === "stdio") return type;
  if (typeof config["url"] === "string" || typeof config["serverUrl"] === "string") {
    return "http";
  }
  if (typeof config["command"] === "string") return "stdio";
  return null;
}

/** The command line or the endpoint, whichever the server is reached by. */
function targetOf(config: Record<string, unknown>): string | null {
  const url = config["serverUrl"] ?? config["url"];
  if (typeof url === "string") return url;
  const command = config["command"];
  if (typeof command !== "string") return null;
  const args = Array.isArray(config["args"])
    ? config["args"].filter((arg): arg is string => typeof arg === "string")
    : [];
  return [command, ...args].join(" ");
}

/**
 * Servers under `mcpServers`, then under each `projects.<folder>.mcpServers`
 * (`~/.claude.json` keeps per-project servers there). Claude Code does not
 * read a `disabled` key, so no server shows as disabled. `~/.claude.json`
 * also holds history and caches, so its other keys start collapsed.
 */
function readMcp(root: Record<string, unknown>, path: string): McpReading {
  const servers: McpFileServer[] = [];
  const push = (map: unknown, scope: string | null) => {
    if (!isRecord(map)) return;
    for (const [name, raw] of Object.entries(map)) {
      const config = isRecord(raw) ? raw : {};
      servers.push({
        id: `${servers.length}:${name}`,
        name,
        scope,
        transport: transportOf(config),
        target: targetOf(config),
        ...(isRecord(config["env"]) ? { env: config["env"] } : {}),
        ...(isRecord(config["headers"]) ? { headers: config["headers"] } : {}),
        other: Object.fromEntries(Object.entries(config).filter(([key]) => !SERVER_FIELDS.has(key))),
        disabled: false,
      });
    }
  };

  push(root["mcpServers"], null);
  const projects = root["projects"];
  if (isRecord(projects)) {
    for (const [key, value] of Object.entries(projects)) {
      if (isRecord(value)) push(value["mcpServers"], key);
    }
  }

  const segments = path.split("/");
  return {
    servers,
    other: Object.fromEntries(Object.entries(root).filter(([key]) => key !== "mcpServers")),
    collapseOther: segments[segments.length - 1] === ".claude.json",
  };
}

export const claudeCodeFiles: ProviderFiles<"claude-code"> = {
  id: "claude-code",
  hint: "CLAUDE.md · .claude/",
  marks,
  claim,
  claimWhenActive,
  readHooks,
  readMcp,
};
