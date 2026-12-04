/**
 * Grok Build's config files by name and place, for the file tree and the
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

const INSTRUCTION_FILES = new Set(["AGENTS.md", "hooks.json", "cli.json"]);

function marks(name: string, kind: "file" | "dir"): TreeMark[] {
  if (kind === "dir") return name === ".cursor" || name === ".grok" ? ["instructions"] : [];
  if (INSTRUCTION_FILES.has(name) || name.endsWith(".mdc")) return ["instructions"];
  if (name === "mcp.json") return ["mcp"];
  return [];
}

/** Directories holding the enterprise `hooks.json` (macOS, Windows, Linux). */
const ENTERPRISE_DIRS = new Set(["Cursor", "cursor"]);

/**
 * Whether the file is one Grok Build reads from `.cursor/`: directly in it
 * (the project's and `~/.cursor/`), or in a plugin (`~/.cursor/plugins/…`).
 * Judged from the nearest `.cursor`.
 */
function inCursorDir(segments: string[]): boolean {
  const at = segments.lastIndexOf(".cursor");
  if (at === -1) return false;
  return at === segments.length - 2 || segments[at + 1] === "plugins";
}

/**
 * - `hooks.json` and `mcp.json` in `.cursor/` (the project's and `~/.cursor/`)
 *   and in plugins under `~/.cursor/plugins/`;
 * - the enterprise `hooks.json` (`/Library/Application Support/Cursor/`,
 *   `/etc/cursor/`).
 */
function claim(path: string): ViewerKind | null {
  const segments = path.split("/");
  const name = (segments[segments.length - 1] ?? "").toLowerCase();
  const parent = segments[segments.length - 2] ?? "";
  if (name === "hooks.json" && (inCursorDir(segments) || ENTERPRISE_DIRS.has(parent))) {
    return "settings";
  }
  if (name === "mcp.json" && inCursorDir(segments)) return "mcp";
  return null;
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
 * `hooks` as events in file order. Grok Build lists handlers flat,
 * `{ command | prompt, matcher? }`; a `{ matcher, hooks: [...] }` group is
 * read too. Anything shaped unexpectedly is flagged, never guessed at.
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
 * Top-level named groups, `{ [group]: { enabled?, <Event>: [...] } }`, read
 * when the file has no `hooks` events. Kept verbatim from the shared viewer
 * this module replaced, which read the form for every agent; Grok Build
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
 * Servers under `mcpServers`; Grok Build skips one marked `"disabled": true`.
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

export const grokBuildFiles: ProviderFiles<"grok-build"> = {
  id: "grok-build",
  hint: "AGENTS.md · .cursor/",
  marks,
  claim,
  readHooks,
  readMcp,
};
