/**
 * Antigravity's config files by name and place, for the file tree and the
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

/** Customization dot-directories Antigravity recognizes, in priority order. */
export const AGY_DOT_DIRS = [".agents", ".agent", "_agents", "_agent"] as const;

const DOT_DIRS: ReadonlySet<string> = new Set(AGY_DOT_DIRS);

const INSTRUCTION_FILES = new Set(["GEMINI.md", "AGENTS.md", "hooks.json", "settings.json"]);

function marks(name: string, kind: "file" | "dir"): TreeMark[] {
  if (kind === "dir") return name === ".agents" || name === ".agent" ? ["instructions"] : [];
  if (INSTRUCTION_FILES.has(name)) return ["instructions"];
  if (name === "mcp_config.json") return ["mcp"];
  return [];
}

function nameAndParent(path: string): { name: string; parent: string; segments: string[] } {
  const segments = path.split("/");
  return {
    name: (segments[segments.length - 1] ?? "").toLowerCase(),
    parent: segments[segments.length - 2] ?? "",
    segments,
  };
}

/**
 * Whether a `hooks.json` is one Antigravity reads from a fixed place:
 * `~/.gemini/config/` and its plugins, or a workspace dot-dir
 * (`.agents/hooks.json`) and its plugins (`.agents/plugins/<p>/hooks.json`).
 * Judged from the nearest such directory.
 */
function inAgyConfig(segments: string[]): boolean {
  for (let at = segments.length - 2; at >= 0; at -= 1) {
    const segment = segments[at]!;
    if (DOT_DIRS.has(segment)) return at === segments.length - 2 || segments[at + 1] === "plugins";
    if (segment === ".gemini") return segments[at + 1] === "config";
  }
  return false;
}

/**
 * - `mcp_config.json`, wherever it sits (global, workspace dot-dirs, plugins);
 * - `antigravity-cli/settings.json`;
 * - `hooks.json` in `~/.gemini/config/` or a workspace dot-dir, and in their
 *   plugins.
 */
function claim(path: string): ViewerKind | null {
  const { name, parent, segments } = nameAndParent(path);
  if (name === "mcp_config.json") return "mcp";
  if (name === "settings.json" && parent === "antigravity-cli") return "settings";
  if (name === "hooks.json" && inAgyConfig(segments)) return "settings";
  return null;
}

/**
 * A config-directory override replaces `~/.gemini/config`, and a
 * `plugins.json` manifest can point at a plugin root anywhere; both keep a
 * `hooks.json` at their root.
 */
function claimWhenActive(path: string): ViewerKind | null {
  return nameAndParent(path).name === "hooks.json" ? "settings" : null;
}

// ---------------------------------------------------------------------------
// Hooks

/** What a hook card shows as the body: a command, a prompt or an agent. */
function hookBody(entry: Record<string, unknown>): string {
  for (const field of ["command", "prompt", "agent"]) {
    const value = entry[field];
    if (typeof value === "string" && value.length > 0) return value;
  }
  return "";
}

/**
 * A top-level `hooks` object as events in file order. A group may hold its
 * handlers under `hooks: [...]` or be a handler itself, flat: a `command`, a
 * `prompt` or an `agent`. Anything shaped unexpectedly is flagged, never
 * guessed at.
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
      const flat =
        !Array.isArray(rawEntries) &&
        (typeof rawGroup["command"] === "string" ||
          typeof rawGroup["prompt"] === "string" ||
          hookBody(rawGroup) !== "");
      const entries = flat ? [rawGroup] : Array.isArray(rawEntries) ? rawEntries.filter(isRecord) : [];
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
 * Antigravity's `hooks.json` shape: top-level named groups,
 * `{ [group]: { enabled?, PreToolUse?: [...], Stop?: [{ command }] } }`.
 * Each event shows as `<Event> · <group>`, `(disabled)` when the group is off.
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

/** A top-level `hooks` object when it has events, else the named groups. */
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

/** An explicit `type` wins, then a `serverUrl`/`url` means http, then a `command` means stdio. */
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
 * Servers under `mcpServers`; Antigravity skips one marked `"disabled": true`.
 * The `projects.<key>.mcpServers` sections are kept from the shared viewer
 * this module replaced, which read them for every agent.
 */
function readMcp(root: Record<string, unknown>): McpReading {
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
        disabled: config["disabled"] === true,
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

  return {
    servers,
    other: Object.fromEntries(Object.entries(root).filter(([key]) => key !== "mcpServers")),
    collapseOther: false,
  };
}

export const antigravityFiles: ProviderFiles<"antigravity"> = {
  id: "antigravity",
  hint: "GEMINI.md · .agents/",
  marks,
  claim,
  claimWhenActive,
  readHooks,
  readMcp,
};
