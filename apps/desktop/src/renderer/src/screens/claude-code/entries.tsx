/**
 * What Claude Code's screen decides about its entries before the kit draws
 * them: which memory entries are instructions and which are memory, an
 * instruction's shape and note, a hook's badge and scope, an MCP state's
 * pill, a plugin's origin, skill source labels, and the output style and
 * workflow rows.
 */
import type {
  ContextConclusions,
  HookEntry,
  McpServerEntry,
  MemoryEntry,
  OutputStyleEntry,
  PluginEntry,
  ResolvedContext,
  SkillSource,
  WorkflowEntry,
} from "@agentpov/core";

import {
  countContributions,
  GlyphEntryRow,
  InlineTextRow,
  InstructionItemRow,
  layerLabel,
  NamedEntryRow,
  offState,
  type HookView,
  type McpServerStatus,
  type PluginContributionLists,
  type PluginContributions,
  type RowLink,
} from "../../kit";
import type { ScreenEnv } from "../../lib/derive";
import { basename, formatBytes } from "../../lib/paths";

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

/**
 * What the screen says while there is no context at all (a failed
 * resolution), where no provider has spoken. The registry shows this screen
 * then, whichever provider was picked; kept as the screens worded it before
 * the provider sentences moved into core.
 */
export const NO_CONTEXT_TEXT = {
  noInstructions: {
    file: "No CLAUDE.md or AGENTS.md applies to this file.",
    folder: "No CLAUDE.md or AGENTS.md applies to this folder.",
  },
  folderIntro: "What Claude Code sees before it touches any file here.",
  editHooks: "on Edit of this path",
  noEditHooks: "No hooks fire on an Edit of this file.",
  showEmptyMemory: true,
} as const satisfies Omit<ContextConclusions["text"], "trust"> & { showEmptyMemory: boolean };

/**
 * Instruction files: every CLAUDE.md and AGENTS.md, every `.claude/rules`
 * file, the `@imports` they pull in, and the managed `claudeMd` text. Rules sit
 * here rather than in the Memory panel — they are authored instructions that
 * load at launch (or on read, when they declare `paths:`), not recalled memory.
 */
export function instructionEntries(ctx: ResolvedContext): MemoryEntry[] {
  return ctx.memory.filter(
    (entry) =>
      entry.kind === "claude-md" ||
      entry.kind === "gemini-md" ||
      entry.kind === "agents-md" ||
      entry.kind === "inline" ||
      entry.kind === "rule" ||
      entry.kind === "import",
  );
}

/**
 * Instruction files counted as files in panel notes: CLAUDE.md, GEMINI.md,
 * AGENTS.md, rules and the managed `claudeMd` text. Imports are counted inside
 * the file that pulls them in.
 */
export function isInstructionFile(entry: MemoryEntry): boolean {
  return (
    entry.kind === "claude-md" ||
    entry.kind === "gemini-md" ||
    entry.kind === "agents-md" ||
    entry.kind === "inline" ||
    entry.kind === "rule"
  );
}

export function memoryEntries(ctx: ResolvedContext): MemoryEntry[] {
  return ctx.memory.filter(
    (entry) => entry.kind === "memory-index" || entry.kind === "memory-file",
  );
}

export function editHooks(ctx: ResolvedContext): HookEntry[] {
  return ctx.hooks.filter((hook) => hook.firesOnEdit);
}

/**
 * What an enabled plugin brings into the session, counted from the entries
 * that name it in their `plugin` field.
 */
export function pluginContributions(ctx: ResolvedContext, plugin: string): PluginContributions {
  return countContributions(plugin, pluginLists(ctx));
}

/** Every list a plugin can contribute to. */
export function pluginLists(ctx: ResolvedContext): PluginContributionLists {
  return {
    rules: ctx.memory,
    skills: ctx.skills,
    agents: ctx.agents,
    hooks: ctx.hooks,
    mcpServers: ctx.mcpServers,
    outputStyles: ctx.outputStyles ?? [],
    workflows: ctx.workflows ?? [],
  };
}

/** An MCP server Claude Code will not start: disabled or blocked by policy. */
export function isMcpOff(server: { state: string }): boolean {
  return server.state === "disabled" || server.state === "blocked";
}

/**
 * When a hook is registered, for the ones that aren't always on. Core's `note`
 * wins; otherwise it is worded from the hook's source.
 */
export function hookScope(hook: HookEntry): string | null {
  if (hook.note) return hook.note;
  if (hook.source === "skill" && hook.owner) {
    return `while skill ${hook.owner} is running`;
  }
  if (hook.source === "agent" && hook.owner) {
    return `while subagent ${hook.owner} runs`;
  }
  return null;
}

/** `settings` hooks read as their layer; the others by what declares them. */
export function hookOrigin(hook: HookEntry): string {
  switch (hook.source) {
    case "plugin":
      return hook.plugin ? `plugin ${hook.plugin}` : "plugin";
    case "skill":
      return hook.owner ? `skill ${hook.owner}` : "skill";
    case "agent":
      return hook.owner ? `subagent ${hook.owner}` : "subagent";
    default:
      return `${layerLabel(hook.layer)} settings`;
  }
}
