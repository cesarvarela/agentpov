/**
 * The panels that list what a session can use: hooks, packages, skills,
 * subagents, MCP servers, output styles and workflows. Each owns its icon,
 * title, note, empty sentence, order and row keys; the screen draws each row.
 */
import { Fragment, type ReactNode } from "react";
import type { ConfigSource, SettingOrigin } from "@agentpov/core";

import {
  CubeIcon,
  ExternalLinkIcon,
  FlowIcon,
  HookIcon,
  PlayIcon,
  PluginIcon,
  StyleIcon,
} from "../../components/Icons";
import { SKILL_GROUP_THRESHOLD } from "../grouping";
import { EmptyRow, Panel, SectionDivider } from "../Panel";
import { rowLink, type RowEnv, type RowLink } from "./env";
import {
  HookItemRow,
  McpServerItemRow,
  PluginItemRow,
  SkillItemRow,
  SubagentItemRow,
  type HookItem,
  type HookView,
  type McpServerItem,
  type McpServerStatus,
  type PluginItem,
  type SkillItem,
  type SubagentItem,
} from "./items";
import {
  countContributions,
  folderNote,
  isOff,
  panelNote,
  plural,
  type PluginContributionLists,
} from "./labels";
import { SettingOriginRow } from "./settings";

type Render<E> = (entry: E, link: RowLink) => ReactNode;

function keyedRows<E>(
  entries: readonly E[],
  keyOf: (entry: E, index: number) => string,
  env: RowEnv,
  render: Render<E>,
): ReactNode[] {
  return entries.map((entry, index) => {
    const key = keyOf(entry, index);
    return <Fragment key={key}>{render(entry, rowLink(env, key))}</Fragment>;
  });
}

/** An entry that can be on disk but out of play. */
interface OffFields {
  shadowedBy?: unknown;
  disabled?: string;
}

/** `[shadowed, disabled]` counts for a panel note. */
function offParts(entries: readonly OffFields[]): [number, string][] {
  return [
    [entries.filter((entry) => entry.shadowedBy).length, "shadowed"],
    [entries.filter((entry) => entry.disabled).length, "disabled"],
  ];
}

function hookRows<H extends HookItem>(
  hooks: readonly H[],
  describe: (hook: H) => HookView,
  showTimeout: boolean,
  env: RowEnv,
): ReactNode[] {
  return hooks.map((hook, index) => {
    const key = `hook:${hook.path}:${hook.event}:${index}`;
    return (
      <HookItemRow
        key={key}
        hook={hook}
        view={describe(hook)}
        showTimeout={showTimeout}
        link={rowLink(env, key)}
      />
    );
  });
}

/**
 * The file view's Hooks panel: the hooks that fire on an edit of the target
 * (`firesOnEdit`), with the provider's words for which hooks those are and
 * for none.
 */
export function FileHooksPanel<H extends HookItem & { firesOnEdit: boolean }>({
  scope,
  empty,
  hooks: all,
  describe,
  env,
}: {
  /** Which hooks are listed, e.g. `on Edit of this path`. */
  scope: string;
  empty: string;
  /** Every hook; only those that fire on an edit of the target are listed. */
  hooks: readonly H[];
  describe: (hook: H) => HookView;
  env: RowEnv;
}) {
  const hooks = all.filter((hook) => hook.firesOnEdit);
  const disabled = hooks.filter((hook) => hook.disabled).length;
  return (
    <Panel
      icon={<HookIcon className="text-om-muted" />}
      title="Hooks"
      note={`${scope}${disabled > 0 ? ` · ${disabled} disabled` : ""}`}
    >
      {hooks.length === 0 ? <EmptyRow text={empty} /> : hookRows(hooks, describe, true, env)}
    </Panel>
  );
}

/** The folder view's Hooks panel: every hook registered for the session. */
export function FolderHooksPanel<H extends HookItem>({
  isRoot,
  hooks,
  describe,
  env,
}: {
  isRoot: boolean;
  hooks: readonly H[];
  describe: (hook: H) => HookView;
  env: RowEnv;
}) {
  const note = panelNote(hooks.length, "hook", [
    [hooks.filter((hook) => hook.disabled).length, "disabled"],
  ]);
  return (
    <Panel icon={<HookIcon className="text-om-muted" />} title="Hooks" note={folderNote(isRoot, note)}>
      {hooks.length === 0 ? (
        <EmptyRow text="No hooks are registered." />
      ) : (
        hookRows(hooks, describe, false, env)
      )}
    </Panel>
  );
}

/** Installed packages (plugins), enabled first. */
export function PluginsPanel<P extends PluginItem>({
  isRoot,
  plugins,
  origin,
  lists,
  env,
}: {
  isRoot: boolean;
  plugins: readonly P[];
  /** Where a plugin was found, in a word or two. */
  origin: (plugin: P) => string;
  /** Every list a plugin can contribute to, for its counts. */
  lists: PluginContributionLists;
  env: RowEnv;
}) {
  const sorted = [...plugins].sort((a, b) => Number(b.enabled) - Number(a.enabled));
  const note = panelNote(sorted.length, "plugin", [
    [sorted.filter((plugin) => !plugin.enabled).length, "off"],
  ]);
  return (
    <Panel icon={<PluginIcon className="text-om-muted" />} title="Plugins" note={folderNote(isRoot, note)}>
      {sorted.length === 0 ? (
        <EmptyRow text="No plugins are installed." />
      ) : (
        sorted.map((plugin) => {
          const key = `plugin:${plugin.id}`;
          return (
            <PluginItemRow
              key={key}
              plugin={plugin}
              origin={origin(plugin)}
              contributions={countContributions(plugin.name, lists)}
              link={rowLink(env, key)}
            />
          );
        })
      )}
    </Panel>
  );
}

/**
 * Skills, listed in the order given. Past `SKILL_GROUP_THRESHOLD` they are
 * grouped by where they come from (`order`, highest precedence first): plugins
 * alone can bring dozens, and grouped the list stays readable.
 */
export function SkillsPanel<S extends SkillItem>({
  isRoot,
  skills,
  order,
  label,
  env,
}: {
  isRoot: boolean;
  skills: readonly S[];
  /** Every source, in the order groups are listed. */
  order: readonly S["source"][];
  /** A source's badge and group label. */
  label: (source: S["source"]) => string;
  env: RowEnv;
}) {
  const note = panelNote(skills.length, "skill", offParts(skills));
  const rows = (list: readonly S[]) =>
    list.map((skill) => {
      const key = `skill:${skill.path}`;
      return (
        <SkillItemRow key={key} skill={skill} badge={label(skill.source)} env={env} link={rowLink(env, key)} />
      );
    });
  const groups = order
    .map((source) => ({ source, skills: skills.filter((skill) => skill.source === source) }))
    .filter((group) => group.skills.length > 0);
  return (
    <Panel icon={<PlayIcon className="text-om-muted" />} title="Skills" note={folderNote(isRoot, note)}>
      {skills.length === 0 ? (
        <EmptyRow text="No skills are available here." />
      ) : skills.length > SKILL_GROUP_THRESHOLD ? (
        groups.map((group) => (
          <div key={group.source} className="flex flex-col">
            <SectionDivider label={`${label(group.source)} · ${plural(group.skills.length, "skill")}`} />
            {rows(group.skills)}
          </div>
        ))
      ) : (
        rows(skills)
      )}
    </Panel>
  );
}

/** Subagents the session can start. */
export function SubagentsPanel({
  isRoot,
  agents,
  env,
}: {
  isRoot: boolean;
  agents: readonly SubagentItem[];
  env: RowEnv;
}) {
  const note = panelNote(agents.length, "subagent", offParts(agents));
  return (
    <Panel icon={<CubeIcon className="text-om-muted" />} title="Subagents" note={folderNote(isRoot, note)}>
      {agents.length === 0 ? (
        <EmptyRow text="No subagents are defined." />
      ) : (
        agents.map((agent) => {
          const key = `agent:${agent.path}`;
          return <SubagentItemRow key={key} agent={agent} env={env} link={rowLink(env, key)} />;
        })
      )}
    </Panel>
  );
}

/** Configured MCP servers, with the provider's counts of what will not start. */
export function McpServersPanel<M extends McpServerItem>({
  isRoot,
  servers,
  off,
  status,
  env,
}: {
  isRoot: boolean;
  servers: readonly M[];
  /** `[count, label]` per state that keeps a server out, in note order. */
  off: [number, string][];
  /** What the provider says about a server's state. */
  status: (server: M) => McpServerStatus;
  env: RowEnv;
}) {
  const note = panelNote(servers.length, "server", off);
  return (
    <Panel
      icon={<ExternalLinkIcon className="text-om-muted" />}
      title="MCP servers"
      note={folderNote(isRoot, note)}
    >
      {servers.length === 0 ? (
        <EmptyRow text="No MCP servers are configured." />
      ) : (
        servers.map((server) => {
          const key = `mcp:${server.path}:${server.name}`;
          return (
            <McpServerItemRow
              key={key}
              server={server}
              status={status(server)}
              env={env}
              link={rowLink(env, key)}
            />
          );
        })
      )}
    </Panel>
  );
}

/**
 * Output styles: the style setting when a file set it, then the style files.
 * Shown when there are style files, or when a file picked a built-in style
 * (one with no file to list).
 */
export function OutputStylesPanel<S extends { path: string; name: string; active: boolean }>({
  setting,
  styles = [],
  env,
  render,
}: {
  /** The session's style setting, absent while there is no context. */
  setting: (SettingOrigin & { value: string }) | undefined;
  /** Style files, with how to draw one; none when the provider has no style files. */
  styles?: readonly S[];
  env: RowEnv;
  render?: Render<S>;
}) {
  const builtInStyle =
    setting && !styles.some((style) => style.active) ? setting.value : null;
  if (!(styles.length > 0 || (builtInStyle && setting?.source))) return null;
  const active = styles.find((style) => style.active)?.name ?? builtInStyle ?? "Default";
  return (
    <Panel icon={<StyleIcon className="text-om-muted" />} title="Output styles" note={`active: ${active}`}>
      {setting?.source ? (
        <SettingOriginRow
          setting={setting}
          value={setting.value}
          sourceKey="setting:outputStyle"
          env={env}
        />
      ) : null}
      {render ? keyedRows(styles, (style) => `style:${style.path}`, env, render) : null}
    </Panel>
  );
}

/** Saved workflows; the panel shows only when there are some. */
export function WorkflowsPanel<W extends OffFields & ConfigSource>({
  isRoot,
  workflows,
  env,
  render,
}: {
  isRoot: boolean;
  workflows: readonly W[];
  env: RowEnv;
  render: Render<W>;
}) {
  if (workflows.length === 0) return null;
  const note = panelNote(workflows.length, "workflow", [[workflows.filter(isOff).length, "off"]]);
  return (
    <Panel icon={<FlowIcon className="text-om-muted" />} title="Workflows" note={folderNote(isRoot, note)}>
      {keyedRows(workflows, (workflow) => `workflow:${workflow.path}`, env, render)}
    </Panel>
  );
}
