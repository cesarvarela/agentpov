/**
 * What Antigravity's screen decides about its entries before the kit draws
 * them: which instruction files count as files, an instruction's shape and
 * note, which MCP states keep a server out, a plugin's origin, and the order
 * skill sources are grouped in.
 */
import type {
  AntigravityMemoryEntry,
  AntigravityPluginEntry,
  AntigravitySkillSource,
} from "@agentpov/core";

import { InstructionItemRow, type RowLink } from "../../kit";
import type { ScreenEnv } from "../../lib/derive";

/**
 * One GEMINI.md, AGENTS.md, rule or `@[label](path)` include row. Every kind
 * of Antigravity memory entry is an instruction: it has no memory files. An
 * AGENTS.md row carries the conclusions' note (`agentsMdNote`), with the
 * reason as its tooltip.
 */
export function instructionRow(
  entry: AntigravityMemoryEntry,
  link: RowLink,
  env: ScreenEnv,
  agentsMdNote: string,
) {
  return (
    <InstructionItemRow
      entry={entry}
      shape={entry.kind === "import" ? "import" : entry.kind === "rule" ? "rule" : "file"}
      note={entry.kind === "agents-md" ? { text: agentsMdNote, title: entry.reason } : undefined}
      env={env}
      link={link}
    />
  );
}

/** Instruction files counted as files in panel notes; includes count inside their parent. */
export function isInstructionFile(entry: AntigravityMemoryEntry): boolean {
  return entry.kind !== "import";
}

/** Skill sources in the order they are grouped, highest precedence first. */
export const SKILL_SOURCE_ORDER: AntigravitySkillSource[] = ["personal", "project", "plugin"];

/** MCP states that keep a server from starting: turned off in its `mcp_config.json`. */
export const MCP_OFF_STATES = ["disabled"] as const;

/** A marketplace plugin by its marketplace; the rest are plugin folders. */
export function pluginOrigin(plugin: AntigravityPluginEntry): string {
  return plugin.origin === "marketplace" ? (plugin.marketplace ?? "marketplace") : "directory";
}
