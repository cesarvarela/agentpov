/**
 * What Grok Build's screen decides about its entries before the kit draws
 * them: an instruction's shape and note, which MCP states keep a server out,
 * and the order skill sources are grouped in.
 */
import type { GrokBuildMemoryEntry, GrokBuildSkillSource } from "@agentpov/core";

import { InstructionItemRow, type RowLink } from "../../kit";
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

/** MCP states that keep a server from starting: turned off. */
export const MCP_OFF_STATES = ["disabled"] as const;
