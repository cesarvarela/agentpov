import { useEffect, useRef } from "react";
import type { HooksReading } from "@agentpov/core/files";
import { Badge } from "@agentpov/ui";

import { maskText } from "../kit/secrets";
import { JsonTree } from "./JsonViewer";
import {
  Card,
  KeyValue,
  MaskedValue,
  MonoChip,
  OpenLink,
  ParseFailure,
  Section,
  SubHeading,
  HIGHLIGHT,
  hits,
  hitsExactly,
  hookScriptPath,
  isRecord,
  parseJson,
  scalarText,
} from "./shared";
import type { ViewerProps } from "./types";

/**
 * Rendered view of one settings file: the provider-blind drawing, given which
 * keys the file's owner reads (`SettingsKeys`). The point of it is the hooks
 * section: the raw JSON buries what actually runs under two levels of array,
 * so here each event gets its matcher groups and one card per command.
 *
 * Read-only throughout, and nothing is inferred about precedence — this is one
 * file, not the merged picture the context panels show.
 *
 * `hooks`, `permissions` (`allow`, `ask` and `deny` rule lists) and `env` are
 * drawn for every owner; the rest of a section's keys come from `keys`, and
 * a key no section takes falls through to `Other`.
 */

/** Which keys of a settings file get a place of their own, as the file's owner reads them. */
export interface SettingsKeys {
  /** Top-level session-wide switches, listed under Session in this order. */
  session: readonly string[];
  /** Top-level MCP approval keys, listed under MCP in this order. */
  mcp: readonly string[];
  /** Keys under `permissions` shown as key/value lines below the rule lists, in this order. */
  permissionFacts: readonly string[];
  /** A top-level string the agent loads as instructions, shown as one card in its own section. */
  instructions?: {
    key: string;
    /** The section heading. */
    label: string;
    /** What the card says about it, after the key. */
    caption: string;
  };
  /** A top-level object flattened into dotted key/value lines in its own section. */
  sandbox?: { key: string; label: string };
  /** Top-level plugin keys: an object of plugin ids to on/off, and per-plugin configuration. */
  plugins?: { enabled: string; configs: string };
  /**
   * Environment variables that hold the project folder in a hook command
   * (`$NAME/x.sh`, `${NAME}/x.sh`), so the command's script can be opened.
   */
  projectDirVariables: readonly string[];
}

/** One line per list item; `{serverName: "x"}` reads as `serverName x`. */
function itemText(value: unknown): string {
  if (isRecord(value)) {
    return Object.entries(value)
      .map(([key, inner]) => `${key} ${scalarText(inner)}`)
      .join(", ");
  }
  return scalarText(value);
}

/** Nested objects as dotted keys, so `sandbox.filesystem.allowWrite` is one row. */
function flatten(
  value: Record<string, unknown>,
  prefix = "",
): [string, unknown][] {
  const out: [string, unknown][] = [];
  for (const [key, inner] of Object.entries(value)) {
    const path = prefix ? `${prefix}.${key}` : key;
    if (isRecord(inner) && Object.keys(inner).length > 0) {
      out.push(...flatten(inner, path));
    } else {
      out.push([path, inner]);
    }
  }
  return out;
}

/** Fields a hook card spells out; anything else is listed as key/value. */
const HOOK_FIELDS = new Set(["type", "command", "prompt", "agent", "timeout"]);

const DECISIONS = ["allow", "ask", "deny"] as const;

const NO_HOOKS: HooksReading = { events: [], consumedKeys: [] };

type Decision = (typeof DECISIONS)[number];

/** What the card shows as the hook's body: a command, a prompt or an agent. */
function hookBody(entry: Record<string, unknown>): string {
  for (const field of ["command", "prompt", "agent"]) {
    const value = entry[field];
    if (typeof value === "string" && value.length > 0) return value;
  }
  return "";
}

function stringList(value: unknown): string[] {
  return Array.isArray(value)
    ? value.filter((item): item is string => typeof item === "string")
    : [];
}

export function SettingsViewer({
  content,
  folder,
  homeDir,
  matches,
  readHooks,
  onOpenPath,
  keys,
}: ViewerProps & { keys: SettingsKeys }) {
  const highlightRef = useRef<HTMLDivElement | null>(null);
  const matchKey = matches?.join("\n") ?? "";

  // Same behaviour as the numbered-line view: whatever the clicked row pointed
  // at is centred when the file opens and whenever the target changes.
  useEffect(() => {
    highlightRef.current?.scrollIntoView({ block: "center" });
  }, [matchKey, content]);

  const parsed = parseJson(content);
  if (!parsed.ok) return <ParseFailure error={parsed.error} content={content} />;
  if (!isRecord(parsed.value)) {
    return (
      <div className="px-3 py-2">
        <JsonTree value={parsed.value} />
      </div>
    );
  }

  const root = parsed.value;
  if (Object.keys(root).length === 0) {
    return (
      <p className="text-om-muted px-3 py-2 text-xs">
        No settings in this file.
      </p>
    );
  }

  // The first matching card claims the scroll target; later ones are still
  // tinted but do not move the pane.
  let claimed = false;
  const claim = (highlighted: boolean) => {
    if (!highlighted || claimed) return undefined;
    claimed = true;
    return (node: HTMLDivElement | null) => {
      highlightRef.current = node;
    };
  };

  // The file's owner reads its hooks; the cards below only draw them.
  const hooks: HooksReading = readHooks ? readHooks(root) : NO_HOOKS;
  const { events } = hooks;
  const consumed = new Set(hooks.consumedKeys);

  const permissions = isRecord(root["permissions"]) ? root["permissions"] : {};
  const ruleLists = DECISIONS.map((decision) => ({
    decision,
    rules: stringList(permissions[decision]),
  })).filter((list) => list.rules.length > 0);
  const permissionFacts = keys.permissionFacts
    .map((key): [string, unknown] => [key, permissions[key]])
    .filter(([, value]) => value !== undefined);
  const permissionRest = Object.fromEntries(
    Object.entries(permissions).filter(
      ([key]) =>
        !DECISIONS.includes(key as Decision) &&
        !keys.permissionFacts.includes(key),
    ),
  );

  const mcpFacts = keys.mcp
    .map((key): [string, unknown] => [key, root[key]])
    .filter(([, value]) => value !== undefined);

  const env = isRecord(root["env"]) ? root["env"] : undefined;

  /**
   * A key/value line that lights up when the opener named its key (a session
   * chip passes `"outputStyle"`, a plugin row its id). Keys match on their
   * last dotted segment.
   */
  const fact = (label: string, value: unknown, keyName = label) => {
    const last = keyName.slice(keyName.lastIndexOf(".") + 1);
    const highlighted = hitsExactly(last, matches) || hitsExactly(keyName, matches);
    return (
      <div
        key={label}
        ref={claim(highlighted)}
        className={`rounded-[4px] border px-1.5 ${highlighted ? HIGHLIGHT : "border-transparent"}`}
      >
        <KeyValue label={label}>
          {Array.isArray(value)
            ? value.map((item) => maskText(itemText(item))).join(" · ")
            : maskText(scalarText(value))}
        </KeyValue>
      </div>
    );
  };

  const sessionFacts = keys.session.filter((key) => root[key] !== undefined);
  const instructionsValue = keys.instructions ? root[keys.instructions.key] : undefined;
  const instructions = typeof instructionsValue === "string" ? instructionsValue : undefined;
  const instructionsHit =
    instructions !== undefined && keys.instructions !== undefined && hitsExactly(keys.instructions.key, matches);
  const enabledPluginsValue = keys.plugins ? root[keys.plugins.enabled] : undefined;
  const enabledPlugins = isRecord(enabledPluginsValue) ? enabledPluginsValue : undefined;
  const pluginConfigs = keys.plugins ? root[keys.plugins.configs] : undefined;
  const sandboxValue = keys.sandbox ? root[keys.sandbox.key] : undefined;
  const sandbox = isRecord(sandboxValue) ? flatten(sandboxValue) : [];

  /** Keys this viewer renders itself; the rest fall through to `Other`. */
  const handled = new Set<string>([
    "hooks",
    "permissions",
    "env",
    ...(keys.instructions ? [keys.instructions.key] : []),
    ...(keys.sandbox ? [keys.sandbox.key] : []),
    ...(keys.plugins ? [keys.plugins.enabled, keys.plugins.configs] : []),
    ...keys.mcp,
    ...keys.session,
  ]);

  // A handled key whose value is not the shape it should be still has to be
  // visible somewhere, so it falls through to the generic tree.
  const unusable = new Set<string>(
    [
      "hooks",
      "permissions",
      "env",
      ...(keys.sandbox ? [keys.sandbox.key] : []),
      ...(keys.plugins ? [keys.plugins.enabled] : []),
    ].filter((key) => root[key] !== undefined && !isRecord(root[key])),
  );
  if (instructionsValue !== undefined && instructions === undefined && keys.instructions) {
    unusable.add(keys.instructions.key);
  }
  const rest = Object.fromEntries(
    Object.entries(root).filter(
      ([key]) =>
        (!handled.has(key) && !consumed.has(key)) || unusable.has(key),
    ),
  );

  return (
    <div className="divide-om-border/60 flex flex-col divide-y">
      {events.length > 0 ? (
        <Section label="Hooks">
          <div className="flex flex-col gap-2.5">
            {events.map(({ event, groups, malformed }) => (
              <div key={event} className="flex flex-col gap-1.5">
                <SubHeading>{event}</SubHeading>
                {malformed ? (
                  <span className="text-om-amber pl-2 text-[11px]">
                    not a list of matcher groups — see the raw file
                  </span>
                ) : null}
                {groups.map((group, groupIndex) => (
                  <div
                    // Matchers repeat across groups, so the index is the only
                    // stable identity a group has.
                    key={`${group.matcher ?? ""}-${groupIndex}`}
                    className="flex flex-col gap-1 pl-2"
                  >
                    <div className="flex items-center gap-1.5">
                      <span className="text-om-muted text-[11px]">matcher</span>
                      {group.matcher === undefined ||
                      group.matcher === "" ||
                      group.matcher === "*" ? (
                        <MonoChip muted>any tool</MonoChip>
                      ) : (
                        <MonoChip>{group.matcher}</MonoChip>
                      )}
                    </div>
                    {group.entries.length === 0 ? (
                      <span className="text-om-muted text-[11px]">
                        no hooks
                      </span>
                    ) : null}
                    {group.entries.map((entry, entryIndex) => {
                      const body = hookBody(entry);
                      const type =
                        typeof entry["type"] === "string"
                          ? entry["type"]
                          : "command";
                      const timeout = entry["timeout"];
                      const script =
                        type === "command" && body.length > 0
                          ? hookScriptPath(body, folder, homeDir, keys.projectDirVariables)
                          : null;
                      const extras = Object.entries(entry).filter(
                        ([key]) => !HOOK_FIELDS.has(key),
                      );
                      const highlighted = hits(body, matches);

                      return (
                        <Card
                          key={`${type}-${entryIndex}-${body.slice(0, 32)}`}
                          highlighted={highlighted}
                          innerRef={claim(highlighted)}
                        >
                          {type === "command" ? null : (
                            <span className="text-om-muted text-[11px]">
                              {type}
                            </span>
                          )}
                          <div className="flex items-start gap-2">
                            <code className="text-om-text min-w-0 flex-1 font-mono text-[11px] leading-[16px] break-all whitespace-pre-wrap">
                              {body.length > 0 ? maskText(body) : "(no command)"}
                            </code>
                            {script ? (
                              <OpenLink onClick={() => onOpenPath(script)} />
                            ) : null}
                          </div>
                          {typeof timeout === "number" ? (
                            <span className="text-om-muted text-[11px]">
                              timeout {timeout}s
                            </span>
                          ) : null}
                          {extras.map(([key, value]) => (
                            <KeyValue key={key} label={key}>
                              <MaskedValue name={key} value={scalarText(value)} />
                            </KeyValue>
                          ))}
                        </Card>
                      );
                    })}
                  </div>
                ))}
              </div>
            ))}
          </div>
        </Section>
      ) : null}

      {ruleLists.length > 0 ||
      permissionFacts.length > 0 ||
      Object.keys(permissionRest).length > 0 ? (
        <Section label="Permissions">
          <div className="flex flex-col gap-2">
            {ruleLists.map(({ decision, rules }) => (
              <div key={decision} className="flex flex-col gap-1">
                {rules.map((rule, index) => {
                  const highlighted = hits(rule, matches);
                  return (
                    <div
                      // Duplicate rules in one list are legal; index keeps them apart.
                      key={`${rule}-${index}`}
                      ref={claim(highlighted)}
                      className={`flex items-center gap-2 rounded-[4px] border px-1.5 py-0.5 ${
                        highlighted
                          ? "bg-om-amber/12 border-om-amber"
                          : "border-transparent"
                      }`}
                    >
                      <Badge
                        variant={decision}
                        className="w-[46px] shrink-0 justify-center"
                      >
                        {decision}
                      </Badge>
                      <code className="text-om-text min-w-0 flex-1 font-mono text-[11px] break-all">
                        {rule}
                      </code>
                    </div>
                  );
                })}
              </div>
            ))}
            {permissionFacts.length > 0 ? (
              <div className="flex flex-col gap-0.5">
                {permissionFacts.map(([key, value]) =>
                  fact(key, Array.isArray(value) ? stringList(value).join(", ") : value),
                )}
              </div>
            ) : null}
            {Object.keys(permissionRest).length > 0 ? (
              <JsonTree value={permissionRest} depth={1} />
            ) : null}
          </div>
        </Section>
      ) : null}

      {instructions !== undefined && keys.instructions ? (
        <Section label={keys.instructions.label}>
          <Card highlighted={instructionsHit} innerRef={claim(instructionsHit)}>
            <span className="text-om-muted text-[11px]">
              {`${keys.instructions.key} · ${keys.instructions.caption}`}
            </span>
            <pre className="text-om-text font-mono text-[11px] leading-[16px] break-words whitespace-pre-wrap">
              {instructions}
            </pre>
          </Card>
        </Section>
      ) : null}

      {sessionFacts.length > 0 ? (
        <Section label="Session">
          <div className="flex flex-col gap-0.5">
            {sessionFacts.map((key) => fact(key, root[key]))}
          </div>
        </Section>
      ) : null}

      {sandbox.length > 0 && keys.sandbox ? (
        <Section label={keys.sandbox.label}>
          <div className="flex flex-col gap-0.5">
            {sandbox.map(([key, value]) => fact(key, value, key))}
          </div>
        </Section>
      ) : null}

      {keys.plugins && (enabledPlugins || pluginConfigs !== undefined) ? (
        <Section label="Plugins">
          <div className="flex flex-col gap-0.5">
            {Object.entries(enabledPlugins ?? {}).map(([id, value]) =>
              fact(
                id,
                typeof value === "boolean" ? (value ? "enabled" : "disabled") : value,
              ),
            )}
            {pluginConfigs !== undefined ? (
              <JsonTree value={{ [keys.plugins.configs]: pluginConfigs }} depth={1} />
            ) : null}
          </div>
        </Section>
      ) : null}

      {mcpFacts.length > 0 ? (
        <Section label="MCP">
          <div className="flex flex-col gap-0.5">
            {mcpFacts.map(([key, value]) => fact(key, value))}
          </div>
        </Section>
      ) : null}

      {env && Object.keys(env).length > 0 ? (
        <Section label="Env">
          <div className="flex flex-col gap-0.5">
            {Object.entries(env).map(([key, value]) => (
              <KeyValue key={key} label={key}>
                <MaskedValue name={key} value={scalarText(value)} />
              </KeyValue>
            ))}
          </div>
        </Section>
      ) : null}

      {Object.keys(rest).length > 0 ? (
        <Section label="Other">
          <JsonTree value={rest} depth={1} />
        </Section>
      ) : null}
    </div>
  );
}
