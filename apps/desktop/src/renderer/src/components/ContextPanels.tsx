/**
 * Adapters from the shared screen's entries (Claude Code's entry types, which
 * Antigravity and Grok Build reuse) onto the kit's plain-prop rows, plus the
 * helpers that key and target those rows. The markup lives in `../kit`; these
 * only decide what each row says.
 */
import type {
  AgentEntry,
  ConfigLayer,
  HookEntry,
  McpServerEntry,
  MemoryEntry,
  OutputStyleEntry,
  PermissionRule,
  PluginEntry,
  ResolvedContext,
  RuleNote,
  SettingOrigin,
  SkillEntry,
  SkillSource,
  TargetKind,
  WorkflowEntry,
} from "@agentpov/core";

import type { SourceTarget } from "../hooks/useSource";
import {
  ChipRow,
  DescribedEntryRow,
  GlyphEntryRow,
  HookEventRow,
  ImportRow,
  InlineTextRow,
  InstructionFileRow,
  MemoryFileRow,
  NamedEntryRow,
  PackageRow,
  RuleRow,
  ScopedFileRow,
  ServerRow,
  SettingChip,
  SettingValueRow,
  type OffState,
} from "../kit";
import {
  contributionSummary,
  hookOrigin,
  hookScope,
  isMcpOff,
  layerLabel,
  pluginContributions,
  settingKeyName,
  settingProvenance,
  type ScreenContext,
} from "../lib/derive";
import { basename, formatBytes, relativeTo, rowPath } from "../lib/paths";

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

/** One CLAUDE.md, `.claude/rules` file, `@import` or memory file row. */
export function InstructionRow({
  entry,
  folder,
  homeDir,
  active,
  onOpen,
}: {
  entry: MemoryEntry;
  folder: string;
  homeDir: string;
  active: boolean;
  onOpen: () => void;
}) {
  // Directory-layer files get no colour of their own: the DIRECTORY badge and
  // the loading glyph already say what they are, and the folder view groups
  // them under "added by this folder". They only show a shorter, project-
  // relative path.
  const isDirectory = entry.layer === "directory";
  const size = formatBytes(entry.bytes);
  const loaded = { loading: entry.loading, reason: entry.reason, active, onOpen };

  if (entry.kind === "import") {
    return (
      <ImportRow
        path={rowPath(entry.path, folder, homeDir)}
        title={entry.path}
        note={
          entry.importedAtLine
            ? `inlined at line ${entry.importedAtLine}${
                entry.importedBy ? ` of ${basename(entry.importedBy)}` : ""
              }`
            : "inlined"
        }
        {...loaded}
      />
    );
  }

  // The managed `claudeMd` setting has no file of its own: the row names the
  // setting and opens the managed settings file that holds it.
  if (entry.kind === "inline") {
    return (
      <InlineTextRow
        badge={layerLabel(entry.layer)}
        name="claudeMd"
        summary={entry.summary ?? `in ${basename(entry.path)}`}
        size={size}
        title={`${entry.reason}\n${entry.path}`}
        {...loaded}
      />
    );
  }

  const path = isDirectory
    ? (relativeTo(entry.path, folder) ?? entry.path)
    : rowPath(entry.path, folder, homeDir);

  // A `.claude/rules` file with `paths:` only loads when Claude reads a file it
  // covers. The glyph already says "on read"; the second line says what for.
  if (entry.kind === "rule") {
    const globs = entry.appliesToGlobs;
    return (
      <ScopedFileRow
        badge={layerLabel(entry.layer)}
        path={path}
        globs={globs ? globs.join(", ") : undefined}
        size={size}
        title={entry.path}
        {...loaded}
      />
    );
  }

  return (
    <InstructionFileRow
      badge={layerLabel(entry.layer)}
      path={path}
      note={
        entry.kind === "agents-md"
          ? { text: agentsMdNote(entry.reason), title: entry.reason }
          : undefined
      }
      size={size}
      title={entry.path}
      {...loaded}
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

/** One memory file row: layer, glyph, file name, summary. */
export function MemoryRow({
  entry,
  active,
  onOpen,
}: {
  entry: MemoryEntry;
  active: boolean;
  onOpen: () => void;
}) {
  return (
    <MemoryFileRow
      badge={layerLabel(entry.layer)}
      name={basename(entry.path)}
      summary={entry.summary}
      title={entry.path}
      loading={entry.loading}
      reason={entry.reason}
      active={active}
      onOpen={onOpen}
    />
  );
}

/**
 * Right-hand annotation of a permission row: the provider's note as text and
 * tone. A bare "it matches" is worded here, for the target on screen.
 */
function noteView(note: RuleNote, targetKind: TargetKind): { text: string; tone: RuleNote["tone"] } {
  return {
    text: note.text ?? (targetKind === "directory" ? "matches this folder" : "matches this file"),
    tone: note.tone,
  };
}

/** `ALLOW  Edit(src/**)  Project  .claude/settings.json  matches this folder`. */
export function PermissionRow({
  rule,
  note: conclusion,
  targetKind,
  folder,
  homeDir,
  active,
  onOpen,
}: {
  rule: PermissionRule;
  /** The provider's note on this rule. */
  note: RuleNote | undefined;
  targetKind: TargetKind;
  folder: string;
  homeDir: string;
  active: boolean;
  onOpen: () => void;
}) {
  const note = conclusion ? noteView(conclusion, targetKind) : { text: "" };
  const outOfPlay = rule.overridden || rule.ignored !== undefined;

  return (
    <RuleRow
      decision={rule.decision}
      rule={rule.rule}
      faded={Boolean(rule.overridden && !rule.ignored)}
      struck={outOfPlay}
      dim={rule.ignored !== undefined}
      badge={layerLabel(rule.layer)}
      path={rowPath(rule.path, folder, homeDir)}
      pathTitle={rule.path}
      note={note}
      title={rule.ignored ? `ignored: ${rule.ignored}` : rule.path}
      active={active}
      onOpen={onOpen}
    />
  );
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

export function groupSkillsBySource(
  skills: SkillEntry[],
): { source: SkillSource; skills: SkillEntry[] }[] {
  return SKILL_SOURCE_ORDER.map((source) => ({
    source,
    skills: skills.filter((skill) => skill.source === source),
  })).filter((group) => group.skills.length > 0);
}

/**
 * Why a skill or subagent is on disk but never used: a higher-precedence file
 * of the same name won. Same wording for both, and the same faded, struck-
 * through treatment an overridden permission rule gets.
 */
function shadowTitle(
  kind: string,
  shadowedBy: ConfigLayer,
  path: string,
): string {
  return `shadowed by ${shadowedBy} ${kind} at ${path}`;
}

/**
 * Why an entry is on disk but out of play, for the row's right-hand note and
 * tooltip: turned off (`disabled`, with core's reason) or shadowed.
 */
function offState(
  kind: string,
  entry: { shadowedBy?: { layer: ConfigLayer; path: string }; disabled?: string },
): OffState | null {
  if (entry.disabled) {
    return { note: entry.disabled, title: `not offered: ${entry.disabled}` };
  }
  if (entry.shadowedBy) {
    return {
      note: `shadowed by ${entry.shadowedBy.layer}`,
      title: shadowTitle(kind, entry.shadowedBy.layer, entry.shadowedBy.path),
    };
  }
  return null;
}

/** `PROJECT  deploy  Ship the app to staging`, struck through when shadowed. */
export function SkillRow({
  skill,
  folder,
  homeDir,
  active,
  onOpen,
}: {
  skill: SkillEntry;
  folder: string;
  homeDir: string;
  active: boolean;
  onOpen: () => void;
}) {
  const off = offState("skill", skill);
  return (
    <NamedEntryRow
      badge={SKILL_SOURCE_LABEL[skill.source]}
      name={skill.name}
      description={skill.description ?? rowPath(skill.path, folder, homeDir)}
      off={off}
      title={off ? off.title : skill.path}
      active={active}
      onOpen={onOpen}
    />
  );
}

/** `PROJECT  reviewer  sonnet · 3 tools`, struck through when shadowed. */
export function AgentRow({
  agent,
  folder,
  homeDir,
  active,
  onOpen,
}: {
  agent: AgentEntry;
  folder: string;
  homeDir: string;
  active: boolean;
  onOpen: () => void;
}) {
  const off = offState("subagent", agent);
  // Model and tool count only; the source pane shows the whole frontmatter.
  const facts = [
    agent.model,
    agent.tools
      ? `${agent.tools.length} tool${agent.tools.length === 1 ? "" : "s"}`
      : undefined,
  ].filter((fact): fact is string => fact !== undefined);

  return (
    <DescribedEntryRow
      badge={agent.plugin ? "plugin" : layerLabel(agent.layer)}
      name={agent.name}
      description={agent.description ?? rowPath(agent.path, folder, homeDir)}
      facts={facts}
      off={off}
      title={off ? off.title : agent.path}
      active={active}
      onOpen={onOpen}
    />
  );
}

/**
 * `PROJECT  fixture-http  http  https://…  env FIXTURE  DISABLED`.
 *
 * A deny pill for a server Claude Code would not load — `disabled` by a
 * settings list, or `blocked` by managed policy whatever the approval says —
 * and a plain badge for one it would have to ask about first.
 *
 * Never renders an env value or a header value — they hold secrets. Only the
 * key names show.
 */
export function McpServerRow({
  server,
  folder,
  homeDir,
  active,
  onOpen,
}: {
  server: McpServerEntry;
  folder: string;
  homeDir: string;
  active: boolean;
  onOpen: () => void;
}) {
  const transport = server.type ?? server.transport;
  const keys = [
    ...Object.keys(server.env ?? {}).map((key) => `env ${key}`),
    ...Object.keys(server.headers ?? {}).map((key) => `header ${key}`),
  ];

  return (
    <ServerRow
      badge={server.plugin ? "plugin" : layerLabel(server.layer)}
      name={server.name}
      transport={transport === "unknown" ? null : transport}
      location={server.target ?? rowPath(server.path, folder, homeDir)}
      locationTitle={server.target}
      keys={keys}
      offNote={isMcpOff(server) ? server.reason : null}
      pill={
        server.state === "disabled" || server.state === "blocked"
          ? { tone: "deny", text: server.state, title: server.reason }
          : server.state === "unapproved"
            ? { tone: "plain", text: "needs approval" }
            : null
      }
      dim={isMcpOff(server)}
      title={server.reason}
      active={active}
      onOpen={onOpen}
    />
  );
}

/** Source-pane target for a permission rule: its line in the settings file. */
export function ruleSourceMatches(rule: { rule: string }): string[] {
  return [`"${rule.rule}"`, rule.rule];
}

/** Badge text for where a hook was declared: its layer, or what declares it. */
const HOOK_SOURCE_BADGE = {
  plugin: "plugin",
  skill: "skill",
  agent: "subagent",
} as const;

/**
 * `PreToolUse  Edit|Write  lint.sh  PROJECT`, with a second line when the hook
 * is not simply a settings hook: which plugin, skill or subagent declares it,
 * when it is registered, and why it would not run. A disabled hook gets the
 * same faded, struck-through treatment as a shadowed skill.
 */
export function HookRow({
  hook,
  showTimeout = false,
  active,
  onOpen,
}: {
  hook: HookEntry;
  showTimeout?: boolean;
  active: boolean;
  onOpen: () => void;
}) {
  const source = hook.source ?? "settings";
  const details = [
    source === "settings" ? null : hookOrigin(hook),
    hookScope(hook),
    hook.disabled ? `disabled: ${hook.disabled}` : null,
  ].filter((part): part is string => part !== null);
  const type = hook.type && hook.type !== "command" ? hook.type : null;

  return (
    <HookEventRow
      event={hook.event}
      matcher={hook.matcher ?? "*"}
      command={hook.command}
      type={type}
      details={details}
      badge={source === "settings" ? layerLabel(hook.layer) : HOOK_SOURCE_BADGE[source]}
      timeout={
        showTimeout
          ? hook.timeoutSeconds
            ? `timeout ${hook.timeoutSeconds}s`
            : "no timeout"
          : undefined
      }
      struck={Boolean(hook.disabled)}
      dim={hook.disabled !== undefined}
      title={hook.disabled ? `disabled: ${hook.disabled}` : hook.path}
      active={active}
      onOpen={onOpen}
    />
  );
}

/** Source-pane target for a hook row: its command in the declaring file. */
export function hookSource(hook: HookEntry, key: string): SourceTarget {
  return {
    key,
    path: hook.path,
    layer: hook.layer,
    matches: [`"${hook.command}"`, hook.command],
  };
}

/** Source-pane target for an effective setting: its key in the file that set it. */
export function settingSource(
  setting: SettingOrigin,
  key: string,
): SourceTarget | null {
  if (!setting.source) return null;
  return {
    key,
    path: setting.source.path,
    layer: setting.source.layer,
    matches: [`"${settingKeyName(setting.key)}"`],
  };
}

/**
 * The session-wide switches that change what the panels below mean, as the
 * provider chose them (`conclusions.sessionChips`), then the trust chip.
 */
export function SessionSettingsRow({
  context,
  folder,
  homeDir,
  activeSourceKey,
  onOpenSource,
}: {
  context: ScreenContext;
  folder: string;
  homeDir: string;
  activeSourceKey: string | null;
  onOpenSource: (target: SourceTarget) => void;
}) {
  const items = context.conclusions.sessionChips;
  const modeNote = context.effective?.permissionMode.note;

  return (
    <ChipRow note={modeNote}>
      {items.map((item) => {
        const key = `session:${item.id}`;
        const target = settingSource(item.setting, key);
        return (
          <SettingChip
            key={item.id}
            label={item.label}
            value={item.value}
            title={settingProvenance(item.setting, folder, homeDir)}
            active={activeSourceKey === key}
            onOpen={target ? () => onOpenSource(target) : undefined}
          />
        );
      })}
      <SettingChip
        label="trust"
        value="assumed trusted"
        title={context.conclusions.text.trust}
        active={false}
      />
    </ChipRow>
  );
}

/**
 * `instructionFiles  CLAUDE.md and AGENTS.md  PROJECT  .claude/settings.json`:
 * a non-default setting shown at the top of the panel it changes.
 */
export function SettingRow({
  setting,
  value,
  folder,
  homeDir,
  active,
  onOpen,
}: {
  setting: SettingOrigin;
  value: string;
  folder: string;
  homeDir: string;
  active: boolean;
  onOpen?: () => void;
}) {
  return (
    <SettingValueRow
      badge={setting.source ? layerLabel(setting.source.layer) : "default"}
      keyName={settingKeyName(setting.key)}
      value={value}
      note={
        setting.note ??
        (setting.source ? rowPath(setting.source.path, folder, homeDir) : "")
      }
      noteTitle={settingProvenance(setting, folder, homeDir)}
      title={setting.key}
      active={active}
      onOpen={onOpen}
    />
  );
}

/**
 * `USER  superpowers@official  4.1.0  Core skills…  3 skills · 2 hooks`.
 * A disabled plugin is faded with core's reason; it contributes nothing, so
 * its counts are left off.
 */
export function PluginRow({
  plugin,
  context,
  active,
  onOpen,
}: {
  plugin: PluginEntry;
  context: ResolvedContext;
  active: boolean;
  onOpen: () => void;
}) {
  const brings = plugin.enabled
    ? contributionSummary(pluginContributions(context, plugin.name))
    : null;
  const origin =
    plugin.origin === "marketplace"
      ? (plugin.marketplace ?? "marketplace")
      : plugin.origin === "skills-dir"
        ? "skills dir"
        : plugin.origin === "directory"
          ? "directory"
          : "synced";

  return (
    <PackageRow
      badge={layerLabel(plugin.layer)}
      name={plugin.name}
      nameTitle={plugin.id}
      origin={origin}
      version={plugin.version}
      description={plugin.description}
      brings={brings}
      off={!plugin.enabled && !plugin.uncertain}
      offNote={
        plugin.uncertain ? "activation unknown" : plugin.enabled ? null : plugin.reason
      }
      title={plugin.reason}
      active={active}
      onOpen={onOpen}
    />
  );
}

/**
 * `PROJECT  ●  terse  Short answers`. The active style carries the teal
 * always-loaded glyph: it is in the system prompt from the first turn, which
 * is exactly what teal means. Inactive styles get an empty glyph slot.
 */
export function OutputStyleRow({
  style,
  active,
  onOpen,
}: {
  style: OutputStyleEntry;
  active: boolean;
  onOpen: () => void;
}) {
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
      active={active}
      onOpen={onOpen}
    />
  );
}

/** `PROJECT  release  Cut a release branch`, faded when workflows are off. */
export function WorkflowRow({
  workflow,
  folder,
  homeDir,
  active,
  onOpen,
}: {
  workflow: WorkflowEntry;
  folder: string;
  homeDir: string;
  active: boolean;
  onOpen: () => void;
}) {
  const off = offState("workflow", workflow);
  return (
    <NamedEntryRow
      badge={workflow.plugin ? "plugin" : layerLabel(workflow.layer)}
      name={workflow.name}
      description={workflow.description ?? rowPath(workflow.path, folder, homeDir)}
      off={off}
      title={off ? off.title : workflow.path}
      active={active}
      onOpen={onOpen}
    />
  );
}

/**
 * Source-pane target for an instruction row. The managed `claudeMd` text has
 * no file of its own, so it opens the managed settings file at that key.
 */
export function instructionSource(entry: MemoryEntry, key: string): SourceTarget {
  if (entry.kind === "inline") {
    return { key, path: entry.path, layer: entry.layer, matches: [`"claudeMd"`] };
  }
  return {
    key,
    path: entry.path,
    layer: entry.layer,
    ...(entry.kind === "import" && entry.importedAtLine && entry.importedBy
      ? { importedAt: { line: entry.importedAtLine, parent: entry.importedBy } }
      : {}),
  };
}

/** Key identifying an instruction row, shared by the file and folder views. */
export function instructionKey(entry: MemoryEntry): string {
  return `${entry.kind}:${entry.path}:${entry.importedAtLine ?? 0}`;
}

/**
 * The instruction-files setting at the top of the Instructions panel, when
 * the provider reports one that is not the default: it decides which
 * instruction files load at all.
 */
export function InstructionFilesRow({
  context,
  folder,
  homeDir,
  activeSourceKey,
  onOpenSource,
}: {
  context: ScreenContext;
  folder: string;
  homeDir: string;
  activeSourceKey: string | null;
  onOpenSource: (target: SourceTarget) => void;
}) {
  const row = context.conclusions.instructionFiles;
  if (!row) return null;
  const setting = row.setting;
  const target = settingSource(setting, "setting:instructionFiles");
  return (
    <SettingRow
      setting={setting}
      value={row.value}
      folder={folder}
      homeDir={homeDir}
      active={activeSourceKey === "setting:instructionFiles"}
      onOpen={target ? () => onOpenSource(target) : undefined}
    />
  );
}
