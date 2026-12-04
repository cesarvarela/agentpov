/**
 * What Antigravity's screen decides about its entries before the kit draws
 * them: which instruction files count as files, an instruction's shape and
 * note, a hook's badge, an MCP state's pill, a plugin's origin, and the
 * order skill sources are grouped in.
 */
import type {
  AntigravityContext,
  AntigravityHookEntry,
  AntigravityMcpServerEntry,
  AntigravityMemoryEntry,
  AntigravityPluginEntry,
  AntigravitySkillSource,
} from "@agentpov/core";

import {
  InstructionItemRow,
  layerLabel,
  type HookView,
  type McpServerStatus,
  type PluginContributionLists,
  type RowLink,
} from "../../kit";
import type { ScreenEnv } from "../../lib/derive";

/**
 * One GEMINI.md, AGENTS.md, rule or `@[label](path)` include row. Every kind
 * of Antigravity memory entry is an instruction: it has no memory files.
 */
export function instructionRow(entry: AntigravityMemoryEntry, link: RowLink, env: ScreenEnv) {
  return (
    <InstructionItemRow
      entry={entry}
      shape={entry.kind === "import" ? "import" : entry.kind === "rule" ? "rule" : "file"}
      note={
        entry.kind === "agents-md"
          ? { text: agentsMdNote(entry.reason), title: entry.reason }
          : undefined
      }
      env={env}
      link={link}
    />
  );
}

/**
 * The AGENTS.md note, worded as the shared screen worded it (from the
 * reason's phrasing), so the screen reads as it did.
 */
function agentsMdNote(reason: string): string {
  if (/instead of CLAUDE\.md/i.test(reason)) return "AGENTS.md, no CLAUDE.md here";
  if (/after|alongside/i.test(reason)) return "AGENTS.md, after CLAUDE.md";
  return "AGENTS.md";
}

/** Instruction files counted as files in panel notes; includes count inside their parent. */
export function isInstructionFile(entry: AntigravityMemoryEntry): boolean {
  return entry.kind !== "import";
}

/** Skill sources in the order they are grouped, highest precedence first. */
export const SKILL_SOURCE_ORDER: AntigravitySkillSource[] = ["personal", "project", "plugin"];

/** A deny pill for a server turned off in its `mcp_config.json`. */
export function mcpStatus(server: AntigravityMcpServerEntry): McpServerStatus {
  const off = server.state === "disabled";
  return {
    off,
    pill: off ? { tone: "deny", text: server.state, title: server.reason } : null,
  };
}

/** `[count, label]` for the servers that will not start. */
export function mcpOffParts(servers: AntigravityMcpServerEntry[]): [number, string][] {
  return [[servers.filter((server) => server.state === "disabled").length, "disabled"]];
}

/**
 * A config folder's hook reads as its layer; a plugin's by its plugin, with
 * core's note on when it is registered.
 */
export function hookView(hook: AntigravityHookEntry): HookView {
  return {
    badge: hook.source === "plugin" ? "plugin" : layerLabel(hook.layer),
    origin: hook.source === "plugin" ? (hook.plugin ? `plugin ${hook.plugin}` : "plugin") : null,
    scope: hook.note ?? null,
  };
}

/** A marketplace plugin by its marketplace; the rest are plugin folders. */
export function pluginOrigin(plugin: AntigravityPluginEntry): string {
  return plugin.origin === "marketplace" ? (plugin.marketplace ?? "marketplace") : "directory";
}

/** Every list a plugin can contribute to. */
export function pluginLists(context: AntigravityContext): PluginContributionLists {
  return {
    rules: context.memory,
    skills: context.skills,
    agents: context.agents,
    hooks: context.hooks,
    mcpServers: context.mcpServers,
  };
}
