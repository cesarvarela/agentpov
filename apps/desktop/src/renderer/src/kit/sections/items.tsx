/**
 * Rows drawn straight from an entry's plain fields. Each declares the few
 * fields it reads, so any provider's entries fit without the kit naming
 * them; what only the provider knows (a badge for a source, an MCP state's
 * pill, why a hook is scoped) comes in as a prop.
 */
import type { ConfigSource } from "@agentpov/core";

import {
  DescribedEntryRow,
  HookEventRow,
  NamedEntryRow,
  PackageRow,
  ServerRow,
} from "../entryRows";
import { ImportRow, InstructionFileRow, MemoryFileRow, ScopedFileRow } from "../instructionRows";
import { maskText } from "../secrets";
import type { LoadingMode } from "../Loading";
import type { RowEnv, RowLink } from "./env";
import {
  contributionSummary,
  layerLabel,
  offState,
  type PluginContributions,
} from "./labels";

/** What an instruction or memory row reads from its file. */
export interface InstructionItem extends ConfigSource {
  bytes?: number;
  summary?: string;
  /** For a scoped rule: the globs it declares, as written. */
  appliesToGlobs?: string[];
  /** For an import: the file that pulled it in, and where. */
  importedBy?: string;
  importedAtLine?: number;
  reason: string;
  loading: LoadingMode;
}

/**
 * How an instruction row is drawn: an inlined import, a rule scoped by
 * globs, or a plain instruction file.
 */
export type InstructionShape = "import" | "rule" | "file";

/**
 * One instruction row. Directory-layer files get no colour of their own: the
 * DIRECTORY badge and the loading glyph already say what they are, and the
 * folder view groups them under "added by this folder". They only show a
 * shorter, project-relative path.
 */
export function InstructionItemRow({
  entry,
  shape,
  note,
  env,
  link,
}: {
  entry: InstructionItem;
  shape: InstructionShape;
  /** A short second word on a plain file, with the reason as its tooltip. */
  note?: { text: string; title: string };
  env: RowEnv;
  link: RowLink;
}) {
  const size = env.size(entry.bytes);
  const loaded = {
    loading: entry.loading,
    reason: entry.reason,
    active: link.active,
    onOpen: () =>
      link.open({
        path: entry.path,
        layer: entry.layer,
        ...(shape === "import" && entry.importedAtLine && entry.importedBy
          ? { importedAt: { line: entry.importedAtLine, parent: entry.importedBy } }
          : {}),
      }),
  };

  if (shape === "import") {
    return (
      <ImportRow
        path={env.rowPath(entry.path)}
        title={entry.path}
        note={
          entry.importedAtLine
            ? `inlined at line ${entry.importedAtLine}${
                entry.importedBy ? ` of ${env.fileName(entry.importedBy)}` : ""
              }`
            : "inlined"
        }
        {...loaded}
      />
    );
  }

  const path = entry.layer === "directory" ? env.projectPath(entry.path) : env.rowPath(entry.path);

  // A rule with globs only loads when the agent reads a file it covers. The
  // glyph already says "on read"; the second line says what for.
  if (shape === "rule") {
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
      note={note}
      size={size}
      title={entry.path}
      {...loaded}
    />
  );
}

/** One memory file row: layer, glyph, file name, summary. */
export function MemoryItemRow({
  entry,
  env,
  link,
}: {
  entry: InstructionItem;
  env: RowEnv;
  link: RowLink;
}) {
  return (
    <MemoryFileRow
      badge={layerLabel(entry.layer)}
      name={env.fileName(entry.path)}
      summary={entry.summary}
      title={entry.path}
      loading={entry.loading}
      reason={entry.reason}
      active={link.active}
      onOpen={() => link.open({ path: entry.path, layer: entry.layer })}
    />
  );
}

/** An entry that can be on disk but out of play. */
interface OffItem extends ConfigSource {
  shadowedBy?: ConfigSource;
  disabled?: string;
}

export interface SkillItem extends OffItem {
  name: string;
  description?: string;
  /** Where it came from, in the provider's words. */
  source: string;
}

/** `PROJECT  deploy  Ship the app to staging`, struck through when shadowed. */
export function SkillItemRow({
  skill,
  badge,
  env,
  link,
}: {
  skill: SkillItem;
  badge: string;
  env: RowEnv;
  link: RowLink;
}) {
  const off = offState("skill", skill);
  return (
    <NamedEntryRow
      badge={badge}
      name={skill.name}
      description={skill.description ?? env.rowPath(skill.path)}
      off={off}
      title={off ? off.title : skill.path}
      active={link.active}
      onOpen={() => link.open({ path: skill.path, layer: skill.layer })}
    />
  );
}

export interface SubagentItem extends OffItem {
  name: string;
  description?: string;
  model?: string;
  tools?: string[];
  plugin?: string;
}

/** `PROJECT  reviewer  sonnet · 3 tools`, struck through when shadowed. */
export function SubagentItemRow({
  agent,
  env,
  link,
}: {
  agent: SubagentItem;
  env: RowEnv;
  link: RowLink;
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
      description={agent.description ?? env.rowPath(agent.path)}
      facts={facts}
      off={off}
      title={off ? off.title : agent.path}
      active={link.active}
      onOpen={() => link.open({ path: agent.path, layer: agent.layer })}
    />
  );
}

export interface McpServerItem extends ConfigSource {
  name: string;
  /** `unknown` leaves the transport column out. */
  transport: string;
  type?: string;
  target?: string;
  env?: Record<string, string>;
  headers?: Record<string, string>;
  /** Why the server is in the state it is. */
  reason: string;
  plugin?: string;
}

/** What the provider says about a server's state. */
export interface McpServerStatus {
  /** It will not start: faded, with its reason. */
  off: boolean;
  pill: { tone: "deny"; text: string; title: string } | { tone: "plain"; text: string } | null;
}

/**
 * A server's status from its `state`, given which states keep it from
 * starting (`off`: a deny pill naming the state, with the server's reason)
 * and the plain words, if any, for states that only need a mention.
 */
export function serverStatus(
  server: { state: string; reason: string },
  off: readonly string[],
  plain: Readonly<Record<string, string>> = {},
): McpServerStatus {
  if (off.includes(server.state)) {
    return { off: true, pill: { tone: "deny", text: server.state, title: server.reason } };
  }
  const text = Object.hasOwn(plain, server.state) ? plain[server.state] : undefined;
  return { off: false, pill: text !== undefined ? { tone: "plain", text } : null };
}

/**
 * `PROJECT  fixture-http  http  https://…  env FIXTURE  DISABLED`.
 *
 * Never renders an env value or a header value — they hold secrets. Only the
 * key names show.
 */
export function McpServerItemRow({
  server,
  status,
  env,
  link,
}: {
  server: McpServerItem;
  status: McpServerStatus;
  env: RowEnv;
  link: RowLink;
}) {
  const transport = server.type ?? server.transport;
  // An address or an argument can carry a credential too.
  const target = server.target === undefined ? undefined : maskText(server.target);
  const keys = [
    ...Object.keys(server.env ?? {}).map((key) => `env ${key}`),
    ...Object.keys(server.headers ?? {}).map((key) => `header ${key}`),
  ];

  return (
    <ServerRow
      badge={server.plugin ? "plugin" : layerLabel(server.layer)}
      name={server.name}
      transport={transport === "unknown" ? null : transport}
      location={target ?? env.rowPath(server.path)}
      locationTitle={target}
      keys={keys}
      offNote={status.off ? server.reason : null}
      pill={status.pill}
      dim={status.off}
      title={server.reason}
      active={link.active}
      onOpen={() =>
        link.open({ path: server.path, layer: server.layer, matches: [`"${server.name}"`] })
      }
    />
  );
}

export interface HookItem extends ConfigSource {
  event: string;
  matcher?: string;
  command: string;
  type?: string;
  timeoutSeconds?: number;
  /** Set when the hook is turned off. Says why. */
  disabled?: string;
}

/** What the provider says about where a hook comes from and when it runs. */
export interface HookView {
  /** Its layer, or what declares it. */
  badge: string;
  /** Who declares it, when that is not a settings file. */
  origin: string | null;
  /** When it is registered, for one that is not always on. */
  scope: string | null;
}

/**
 * A hook a plugin brings reads as `plugin`, named by its plugin; any other
 * reads as its layer. `note` says when it is registered, if anything.
 */
export function layerOrPluginHookView(hook: {
  source?: string;
  layer: ConfigSource["layer"];
  plugin?: string;
  note?: string;
}): HookView {
  const fromPlugin = hook.source === "plugin";
  return {
    badge: fromPlugin ? "plugin" : layerLabel(hook.layer),
    origin: fromPlugin ? (hook.plugin ? `plugin ${hook.plugin}` : "plugin") : null,
    scope: hook.note ?? null,
  };
}

/**
 * `PreToolUse  Edit|Write  lint.sh  PROJECT`, with a second line when the hook
 * is not simply a settings hook: who declares it, when it is registered, and
 * why it would not run. A disabled hook gets the same faded, struck-through
 * treatment as a shadowed skill.
 */
export function HookItemRow({
  hook,
  view,
  showTimeout,
  link,
}: {
  hook: HookItem;
  view: HookView;
  showTimeout: boolean;
  link: RowLink;
}) {
  const details = [
    view.origin,
    view.scope,
    hook.disabled ? `disabled: ${hook.disabled}` : null,
  ].filter((part): part is string => part !== null);
  const type = hook.type && hook.type !== "command" ? hook.type : null;

  return (
    <HookEventRow
      event={hook.event}
      matcher={hook.matcher ?? "*"}
      command={maskText(hook.command)}
      type={type}
      details={details}
      badge={view.badge}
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
      active={link.active}
      onOpen={() =>
        link.open({ path: hook.path, layer: hook.layer, matches: [`"${hook.command}"`, hook.command] })
      }
    />
  );
}

export interface PluginItem extends ConfigSource {
  id: string;
  name: string;
  version?: string;
  description?: string;
  enabled: boolean;
  /** The on/off switch is not in the files this row was read from. */
  uncertain?: boolean;
  reason: string;
  /** The file that decided `enabled`, when one did. */
  stateSource?: string;
}

/**
 * `USER  superpowers@official  4.1.0  Core skills…  3 skills · 2 hooks`.
 * A disabled plugin is faded with the provider's reason; it contributes
 * nothing, so its counts are left off.
 */
export function PluginItemRow({
  plugin,
  origin,
  contributions,
  link,
}: {
  plugin: PluginItem;
  /** Where it was found, in a word or two. */
  origin: string;
  contributions: PluginContributions;
  link: RowLink;
}) {
  return (
    <PackageRow
      badge={layerLabel(plugin.layer)}
      name={plugin.name}
      nameTitle={plugin.id}
      origin={origin}
      version={plugin.version}
      description={plugin.description}
      brings={plugin.enabled ? contributionSummary(contributions) : null}
      off={!plugin.enabled && !plugin.uncertain}
      offNote={
        plugin.uncertain ? "activation unknown" : plugin.enabled ? null : plugin.reason
      }
      title={plugin.reason}
      active={link.active}
      onOpen={() =>
        link.open({
          path: plugin.stateSource ?? plugin.path,
          layer: plugin.layer,
          matches: [`"${plugin.id}"`, `"${plugin.name}"`],
        })
      }
    />
  );
}
