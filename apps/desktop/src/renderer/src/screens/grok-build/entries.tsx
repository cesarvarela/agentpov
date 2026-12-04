/**
 * What Grok Build's screen decides about its entries before the kit draws
 * them: an instruction's shape and note, a hook's badge, an MCP state's
 * pill, and the order skill sources are grouped in.
 */
import type {
  GrokBuildContext,
  GrokBuildHookEntry,
  GrokBuildMcpServerEntry,
  GrokBuildMemoryEntry,
  GrokBuildSkillSource,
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
 * One AGENTS.md or rule row. Every kind of Grok Build memory entry is an
 * instruction file: it has no memory files and no imports.
 */
export function instructionRow(entry: GrokBuildMemoryEntry, link: RowLink, env: ScreenEnv) {
  return (
    <InstructionItemRow
      entry={entry}
      shape={entry.kind === "rule" ? "rule" : "file"}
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

/** Skill sources in the order they are grouped, highest precedence first. */
export const SKILL_SOURCE_ORDER: GrokBuildSkillSource[] = [
  "managed",
  "personal",
  "project",
  "nested",
  "plugin",
  "command",
];

/** A deny pill for a server that is turned off. */
export function mcpStatus(server: GrokBuildMcpServerEntry): McpServerStatus {
  const off = server.state === "disabled";
  return {
    off,
    pill: off ? { tone: "deny", text: server.state, title: server.reason } : null,
  };
}

/** `[count, label]` for the servers that will not start. */
export function mcpOffParts(servers: GrokBuildMcpServerEntry[]): [number, string][] {
  return [[servers.filter((server) => server.state === "disabled").length, "disabled"]];
}

/**
 * A settings hook reads as its layer; a plugin's by its plugin, with core's
 * note on when it is registered.
 */
export function hookView(hook: GrokBuildHookEntry): HookView {
  return {
    badge: hook.source === "plugin" ? "plugin" : layerLabel(hook.layer),
    origin: hook.source === "plugin" ? (hook.plugin ? `plugin ${hook.plugin}` : "plugin") : null,
    scope: hook.note ?? null,
  };
}

/** Every list a plugin can contribute to. */
export function pluginLists(context: GrokBuildContext): PluginContributionLists {
  return {
    rules: context.memory,
    skills: context.skills,
    agents: context.agents,
    hooks: context.hooks,
    mcpServers: context.mcpServers,
  };
}
