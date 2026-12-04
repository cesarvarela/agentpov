/**
 * Wording and ordering every screen's sections share: plurals, layer labels,
 * panel notes, the off-state of an entry, the note beside a rule, and where a
 * setting or rule opens in the source pane. Pure; no provider vocabulary.
 */
import type { ConfigLayer, ConfigSource, RuleNote, SettingOrigin, TargetKind } from "@agentpov/core";

import type { SourceTarget } from "../../hooks/useSource";
import type { OffState } from "../entryRows";

/** `Project` for `project`: a layer as the badges spell it. */
export function layerLabel(layer: ConfigLayer): string {
  return layer.charAt(0).toUpperCase() + layer.slice(1);
}

/** `3 skills` / `1 skill`. */
export function plural(total: number, noun: string): string {
  return `${total} ${noun}${total === 1 ? "" : "s"}`;
}

/**
 * Layers listed highest-precedence first. Kept as a local literal: a runtime
 * import from `@agentpov/core` would drag its Node file-system module into
 * the browser bundle.
 */
export const SETTINGS_LAYER_ORDER: ConfigLayer[] = [
  "managed",
  "directory",
  "local",
  "project",
  "user",
];

export function layerRank(layer: ConfigLayer): number {
  const index = SETTINGS_LAYER_ORDER.indexOf(layer);
  return index === -1 ? SETTINGS_LAYER_ORDER.length : index;
}

/** `12 skills · 2 shadowed · 1 disabled`: the total, then what is out of play. */
export function panelNote(total: number, noun: string, parts: [number, string][]): string {
  return [
    plural(total, noun),
    ...parts.filter(([n]) => n > 0).map(([n, label]) => `${n} ${label}`),
  ].join(" · ");
}

/** `[count, state]` for each of `states`, in that order: the parts of a panel note. */
export function stateCounts(
  entries: readonly { state: string }[],
  states: readonly string[],
): [number, string][] {
  return states.map((state) => [entries.filter((entry) => entry.state === state).length, state]);
}

/**
 * A folder panel's note: as is at the project root; below it, marked as
 * coming from the whole project rather than the folder.
 */
export function folderNote(isRoot: boolean, note: string): string {
  return isRoot ? note : `project-wide · ${note}`;
}

/** Last segment of a settings key path: `permissions.defaultMode` → `defaultMode`. */
export function settingKeyName(key: string): string {
  const match = key.match(/([^.[\]"]+)["\]]*$/);
  return match?.[1] ?? key;
}

/** Source-pane target for a setting: its key in the file that set it. */
export function settingSource(setting: SettingOrigin, key: string): SourceTarget | null {
  if (!setting.source) return null;
  return {
    key,
    path: setting.source.path,
    layer: setting.source.layer,
    matches: [`"${settingKeyName(setting.key)}"`],
  };
}

/** Source-pane target for a permission rule: its line in the settings file. */
export function ruleSourceMatches(rule: { rule: string }): string[] {
  return [`"${rule.rule}"`, rule.rule];
}

/** On disk but out of play: shadowed by a same-named entry, or turned off. */
export function isOff(entry: { shadowedBy?: unknown; disabled?: string }): boolean {
  return entry.shadowedBy !== undefined || entry.disabled !== undefined;
}

/**
 * Why an entry is on disk but out of play, for the row's right-hand note and
 * tooltip: turned off (`disabled`, with the resolver's reason) or shadowed by
 * a higher-precedence file of the same name. Same wording for every kind, and
 * the same faded, struck-through treatment an overridden permission rule gets.
 */
export function offState(
  kind: string,
  entry: { shadowedBy?: ConfigSource; disabled?: string },
): OffState | null {
  if (entry.disabled) {
    return { note: entry.disabled, title: `not offered: ${entry.disabled}` };
  }
  if (entry.shadowedBy) {
    return {
      note: `shadowed by ${entry.shadowedBy.layer}`,
      title: `shadowed by ${entry.shadowedBy.layer} ${kind} at ${entry.shadowedBy.path}`,
    };
  }
  return null;
}

/**
 * Right-hand annotation of a permission row: the provider's note as text and
 * tone. A bare "it matches" is worded here, for the target on screen.
 */
export function ruleNoteView(
  note: RuleNote,
  targetKind: TargetKind,
): { text: string; tone: RuleNote["tone"] } {
  return {
    text: note.text ?? (targetKind === "directory" ? "matches this folder" : "matches this file"),
    tone: note.tone,
  };
}

/** What an installed package brings into the session, by kind. */
export interface PluginContributions {
  rules: number;
  skills: number;
  agents: number;
  hooks: number;
  mcpServers: number;
  outputStyles: number;
  workflows: number;
}

/** The lists a package can contribute to; a kind with no list counts zero. */
export type PluginContributionLists = {
  [K in keyof PluginContributions]?: readonly { plugin?: string }[];
};

/**
 * The lists a package can contribute to, from a context's plain lists:
 * instruction entries count as its rules.
 */
export function pluginListsOf(lists: {
  memory: readonly { plugin?: string }[];
  skills: readonly { plugin?: string }[];
  agents: readonly { plugin?: string }[];
  hooks: readonly { plugin?: string }[];
  mcpServers: readonly { plugin?: string }[];
  outputStyles?: readonly { plugin?: string }[];
  workflows?: readonly { plugin?: string }[];
}): PluginContributionLists {
  return {
    rules: lists.memory,
    skills: lists.skills,
    agents: lists.agents,
    hooks: lists.hooks,
    mcpServers: lists.mcpServers,
    outputStyles: lists.outputStyles ?? [],
    workflows: lists.workflows ?? [],
  };
}

/**
 * Counts what a package contributes from the entries that name it in their
 * `plugin` field. A kind the screen has no list for counts zero.
 */
export function countContributions(
  plugin: string,
  lists: PluginContributionLists,
): PluginContributions {
  const mine = (entries: readonly { plugin?: string }[] | undefined) =>
    (entries ?? []).filter((entry) => entry.plugin === plugin).length;
  return {
    rules: mine(lists.rules),
    skills: mine(lists.skills),
    agents: mine(lists.agents),
    hooks: mine(lists.hooks),
    mcpServers: mine(lists.mcpServers),
    outputStyles: mine(lists.outputStyles),
    workflows: mine(lists.workflows),
  };
}

/** `2 skills · 1 subagent · 3 hooks`, or null when it brings nothing. */
export function contributionSummary(c: PluginContributions): string | null {
  const parts = [
    c.rules > 0 ? plural(c.rules, "rule") : null,
    c.skills > 0 ? plural(c.skills, "skill") : null,
    c.agents > 0 ? plural(c.agents, "subagent") : null,
    c.hooks > 0 ? plural(c.hooks, "hook") : null,
    c.mcpServers > 0 ? `${c.mcpServers} MCP` : null,
    c.outputStyles > 0 ? plural(c.outputStyles, "output style") : null,
    c.workflows > 0 ? plural(c.workflows, "workflow") : null,
  ].filter((part): part is string => part !== null);
  return parts.length > 0 ? parts.join(" · ") : null;
}
