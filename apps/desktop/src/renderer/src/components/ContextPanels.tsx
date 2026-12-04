/**
 * What the shared screen decides about Claude Code's entries (which
 * Antigravity and Grok Build reuse) before the kit draws them: an
 * instruction's shape and note, a hook's badge, a server's pill, a plugin's
 * origin, a skill source's label, and the output style and workflow rows.
 */
import type {
  HookEntry,
  McpServerEntry,
  MemoryEntry,
  OutputStyleEntry,
  PluginEntry,
  SkillSource,
  WorkflowEntry,
} from "@agentpov/core";

import {
  GlyphEntryRow,
  InlineTextRow,
  InstructionItemRow,
  layerLabel,
  NamedEntryRow,
  offState,
  type HookView,
  type McpServerStatus,
  type RowLink,
} from "../kit";
import { hookOrigin, hookScope, isMcpOff, type ScreenEnv } from "../lib/derive";
import { basename, formatBytes } from "../lib/paths";

/** One CLAUDE.md, `.claude/rules` file, `@import` or managed `claudeMd` row. */
export function instructionRow(entry: MemoryEntry, link: RowLink, env: ScreenEnv) {
  // The managed `claudeMd` setting has no file of its own: the row names the
  // setting and opens the managed settings file that holds it.
  if (entry.kind === "inline") {
    return (
      <InlineTextRow
        badge={layerLabel(entry.layer)}
        name="claudeMd"
        summary={entry.summary ?? `in ${basename(entry.path)}`}
        size={formatBytes(entry.bytes)}
        title={`${entry.reason}\n${entry.path}`}
        loading={entry.loading}
        reason={entry.reason}
        active={link.active}
        onOpen={() => link.open({ path: entry.path, layer: entry.layer, matches: [`"claudeMd"`] })}
      />
    );
  }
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
 * Why an AGENTS.md is in context, in a few words: Claude Code reads it
 * directly (not through an `@import`), either in place of a missing CLAUDE.md
 * or next to it, depending on `instructionFiles`.
 */
function agentsMdNote(reason: string): string {
  if (/instead of CLAUDE\.md/i.test(reason)) return "AGENTS.md, no CLAUDE.md here";
  if (/after|alongside/i.test(reason)) return "AGENTS.md, after CLAUDE.md";
  return "AGENTS.md";
}

/**
 * Where a skill comes from, in the square layer-badge family: it is structure,
 * like USER or PROJECT, so it stays colourless.
 */
export const SKILL_SOURCE_LABEL = {
  managed: "managed",
  personal: "personal",
  synced: "synced",
  project: "project",
  nested: "nested",
  plugin: "plugin",
  command: "command",
} as const satisfies Record<SkillSource, string>;

/** Sources in the order they are listed, highest precedence first. */
export const SKILL_SOURCE_ORDER: SkillSource[] = [
  "managed",
  "personal",
  "synced",
  "project",
  "nested",
  "plugin",
  "command",
];

/**
 * A deny pill for a server Claude Code would not load — `disabled` by a
 * settings list, or `blocked` by managed policy whatever the approval says —
 * and a plain badge for one it would have to ask about first.
 */
export function mcpStatus(server: McpServerEntry): McpServerStatus {
  return {
    off: isMcpOff(server),
    pill:
      server.state === "disabled" || server.state === "blocked"
        ? { tone: "deny", text: server.state, title: server.reason }
        : server.state === "unapproved"
          ? { tone: "plain", text: "needs approval" }
          : null,
  };
}

/** `[count, label]` per MCP state that keeps a server out, in note order. */
export function mcpOffParts(servers: McpServerEntry[]): [number, string][] {
  return [
    [servers.filter((server) => server.state === "disabled").length, "disabled"],
    [servers.filter((server) => server.state === "blocked").length, "blocked"],
    [servers.filter((server) => server.state === "unapproved").length, "unapproved"],
  ];
}

/** Badge text for where a hook was declared: its layer, or what declares it. */
const HOOK_SOURCE_BADGE = {
  plugin: "plugin",
  skill: "skill",
  agent: "subagent",
} as const;

/**
 * Where a hook comes from: a settings hook reads as its layer, the others by
 * what declares them (plugin, skill or subagent), with when it is registered.
 */
export function hookView(hook: HookEntry): HookView {
  const source = hook.source ?? "settings";
  return {
    badge: source === "settings" ? layerLabel(hook.layer) : HOOK_SOURCE_BADGE[source],
    origin: source === "settings" ? null : hookOrigin(hook),
    scope: hookScope(hook),
  };
}

/** Where a plugin was found, in a word or two. */
export function pluginOrigin(plugin: PluginEntry): string {
  return plugin.origin === "marketplace"
    ? (plugin.marketplace ?? "marketplace")
    : plugin.origin === "skills-dir"
      ? "skills dir"
      : plugin.origin === "directory"
        ? "directory"
        : "synced";
}

/**
 * `PROJECT  ●  terse  Short answers`. The active style carries the teal
 * always-loaded glyph: it is in the system prompt from the first turn, which
 * is exactly what teal means. Inactive styles get an empty glyph slot.
 */
export function outputStyleRow(style: OutputStyleEntry, link: RowLink) {
  const off = offState("output style", style);
  const facts = [
    style.forceForPlugin ? "forced by plugin" : null,
    style.keepCodingInstructions ? "keeps coding instructions" : null,
  ].filter((fact): fact is string => fact !== null);
  return (
    <GlyphEntryRow
      badge={style.plugin ? "plugin" : layerLabel(style.layer)}
      glyph={style.active ? { loading: "always", reason: "the session's output style" } : null}
      name={style.name}
      description={style.description ?? ""}
      facts={facts}
      off={off}
      title={off ? off.title : style.path}
      active={link.active}
      onOpen={() => link.open({ path: style.path, layer: style.layer })}
    />
  );
}

/** `PROJECT  release  Cut a release branch`, faded when workflows are off. */
export function workflowRow(workflow: WorkflowEntry, link: RowLink, env: ScreenEnv) {
  const off = offState("workflow", workflow);
  return (
    <NamedEntryRow
      badge={workflow.plugin ? "plugin" : layerLabel(workflow.layer)}
      name={workflow.name}
      description={workflow.description ?? env.rowPath(workflow.path)}
      off={off}
      title={off ? off.title : workflow.path}
      active={link.active}
      onOpen={() => link.open({ path: workflow.path, layer: workflow.layer })}
    />
  );
}
