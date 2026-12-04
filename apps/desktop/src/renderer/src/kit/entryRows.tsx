import { Badge } from "@agentpov/ui";
import type { RuleNote, VerdictDecision } from "@agentpov/core";

import { DecisionBadge, LayerBadge, NOTE_TONE, OffNote } from "./badges";
import { GlyphSpacer, LoadingGlyph, type LoadingMode } from "./Loading";
import { InertRow, RowButton } from "./RowButton";

/** What every openable row carries. */
interface OpenableRowProps {
  /** Tooltip of the whole row. */
  title: string | undefined;
  active: boolean;
  onOpen: () => void;
}

/** Why an entry is on disk but out of play: the right-hand note and its tooltip. */
export interface OffState {
  note: string;
  title: string;
}

/**
 * `ALLOW  Edit(src/**)  Project  settings.json  matches this folder`:
 * one permission rule, struck through when it is out of play.
 */
export function RuleRow({
  decision,
  rule,
  faded,
  struck,
  dim,
  badge,
  path,
  pathTitle,
  note,
  title,
  active,
  onOpen,
}: OpenableRowProps & {
  decision: VerdictDecision;
  /** The rule as written. */
  rule: string;
  /** Fade the decision pill: the rule lost to another. */
  faded: boolean;
  /** Strike the rule text: overridden or ignored. */
  struck: boolean;
  /** Fade the whole row: ignored. */
  dim: boolean;
  badge: string;
  path: string;
  pathTitle: string;
  /** The right-hand note; no tone leaves it uncoloured. */
  note: { text: string; tone?: RuleNote["tone"] };
}) {
  return (
    <RowButton active={active} dim={dim} height="h-[30px]" title={title} onClick={onOpen}>
      <DecisionBadge decision={decision} faded={faded}>
        {decision}
      </DecisionBadge>
      <span
        className={`min-w-0 flex-1 truncate font-mono text-xs ${
          struck ? "text-om-muted line-through" : "text-om-text"
        }`}
      >
        {rule}
      </span>
      <LayerBadge>{badge}</LayerBadge>
      <span className="text-om-muted shrink-0 truncate font-mono text-[11px]" title={pathTitle}>
        {path}
      </span>
      <span
        className={`max-w-[40%] shrink-0 truncate text-[11px] ${note.tone ? NOTE_TONE[note.tone] : ""}`}
        title={note.text}
      >
        {note.text}
      </span>
    </RowButton>
  );
}

/**
 * `PreToolUse  Edit|Write  lint.sh  PROJECT`, with a second line of details
 * when there are any. Struck through when the hook would not run.
 */
export function HookEventRow({
  event,
  matcher,
  command,
  type,
  details,
  badge,
  timeout,
  struck,
  dim,
  title,
  active,
  onOpen,
}: OpenableRowProps & {
  event: string;
  matcher: string;
  command: string;
  /** Hook type, shown before the command when it is not a plain command. */
  type: string | null;
  details: string[];
  badge: string;
  /** Timeout wording; omitted to leave the column out. */
  timeout?: string;
  struck: boolean;
  dim: boolean;
}) {
  return (
    <RowButton
      active={active}
      dim={dim}
      height={details.length > 0 ? "min-h-[42px] py-1.5" : "h-8"}
      title={title}
      onClick={onOpen}
    >
      <span className="text-om-text w-[92px] shrink-0 truncate text-[11px] font-medium" title={event}>
        {event}
      </span>
      <span className="text-om-muted w-[86px] shrink-0 truncate font-mono text-[11px]">
        {matcher}
      </span>
      <span className="flex min-w-0 flex-1 flex-col">
        <span
          className={`truncate font-mono text-xs ${
            struck ? "text-om-muted line-through" : ""
          }`}
          title={command}
        >
          {type ? <span className="text-om-muted">{type} </span> : null}
          {command}
        </span>
        {details.length > 0 ? (
          <span className="text-om-muted truncate text-[11px]" title={details.join(" · ")}>
            {details.join(" · ")}
          </span>
        ) : null}
      </span>
      <LayerBadge>{badge}</LayerBadge>
      {timeout !== undefined ? (
        <span className="text-om-muted shrink-0 text-[11px]">{timeout}</span>
      ) : null}
    </RowButton>
  );
}

/** `PROJECT  deploy  Ship the app to staging`, struck through when off. */
export function NamedEntryRow({
  badge,
  name,
  description,
  off,
  title,
  active,
  onOpen,
}: OpenableRowProps & {
  badge: string;
  name: string;
  description: string;
  off: OffState | null;
}) {
  return (
    <RowButton active={active} dim={off !== null} height="h-8" title={title} onClick={onOpen}>
      <LayerBadge>{badge}</LayerBadge>
      <span
        className={`w-[170px] shrink-0 truncate font-mono text-xs ${
          off ? "text-om-muted line-through" : ""
        }`}
        title={name}
      >
        {name}
      </span>
      <span className="text-om-muted min-w-0 flex-1 truncate text-[11px]">{description}</span>
      {off ? <OffNote text={off.note} title={off.title} /> : null}
    </RowButton>
  );
}

/** `PROJECT  reviewer  Reviews diffs` with a second line of facts, struck through when off. */
export function DescribedEntryRow({
  badge,
  name,
  description,
  facts,
  off,
  struck = off !== null,
  title,
  active,
  onOpen,
}: OpenableRowProps & {
  badge: string;
  name: string;
  description: string;
  facts: string[];
  off: OffState | null;
  /**
   * Fade the row and strike the name: the entry is out of play. Defaults to
   * having an off state; false keeps the note alone, for a state that is
   * worth a word but does not take the entry out (needs review, invalid).
   */
  struck?: boolean;
}) {
  return (
    <RowButton
      active={active}
      dim={struck}
      height={facts.length > 0 ? "min-h-[42px] py-1.5" : "h-8"}
      title={title}
      onClick={onOpen}
    >
      <LayerBadge>{badge}</LayerBadge>
      <span
        className={`w-[150px] shrink-0 truncate font-mono text-xs ${
          struck ? "text-om-muted line-through" : ""
        }`}
        title={name}
      >
        {name}
      </span>
      <span className="flex min-w-0 flex-1 flex-col">
        <span className="text-om-muted truncate text-[11px]">{description}</span>
        {facts.length > 0 ? (
          <span className="text-om-muted truncate font-mono text-[11px]">
            {facts.join(" · ")}
          </span>
        ) : null}
      </span>
      {off ? <OffNote text={off.note} title={off.title} /> : null}
    </RowButton>
  );
}

/**
 * `PROJECT  ●  terse  Short answers`: an entry with a loading-glyph slot,
 * empty when it is not in context, and facts as a muted note when not off.
 */
export function GlyphEntryRow({
  badge,
  glyph,
  name,
  description,
  facts,
  off,
  title,
  active,
  onOpen,
}: OpenableRowProps & {
  badge: string;
  glyph: { loading: LoadingMode; reason: string } | null;
  name: string;
  description: string;
  facts: string[];
  off: OffState | null;
}) {
  return (
    <RowButton active={active} dim={off !== null} height="h-8" title={title} onClick={onOpen}>
      <LayerBadge>{badge}</LayerBadge>
      {glyph ? <LoadingGlyph loading={glyph.loading} reason={glyph.reason} /> : <GlyphSpacer />}
      <span
        className={`w-[150px] shrink-0 truncate font-mono text-xs ${
          off ? "text-om-muted line-through" : ""
        }`}
        title={name}
      >
        {name}
      </span>
      <span className="text-om-muted min-w-0 flex-1 truncate text-[11px]">{description}</span>
      {off ? (
        <OffNote text={off.note} title={off.title} />
      ) : facts.length > 0 ? (
        <OffNote text={facts.join(" · ")} />
      ) : null}
    </RowButton>
  );
}

/**
 * `PROJECT  fixture-http  http  https://…  env FIXTURE  DISABLED`: a server
 * with its transport, target and the key names it sets. State is drawn with
 * the existing badge families: a deny pill for a server that will not load, a
 * plain badge for one that needs approval first. Servers have no colour of
 * their own.
 */
export function ServerRow({
  badge,
  name,
  transport,
  location,
  locationTitle,
  keys,
  offNote,
  pill,
  dim,
  title,
  active,
  onOpen,
}: OpenableRowProps & {
  badge: string;
  name: string;
  /** Transport column; `null` leaves it out. */
  transport: string | null;
  location: string;
  locationTitle: string | undefined;
  /** Key names only (`env FOO`, `header X`); never their values. */
  keys: string[];
  offNote: string | null;
  pill: { tone: "deny"; text: string; title: string } | { tone: "plain"; text: string } | null;
  dim: boolean;
}) {
  return (
    <RowButton active={active} dim={dim} height="h-8" title={title} onClick={onOpen}>
      <LayerBadge>{badge}</LayerBadge>
      <span className="w-[150px] shrink-0 truncate font-mono text-xs">{name}</span>
      {transport === null ? null : (
        <span className="text-om-muted w-[34px] shrink-0 text-[11px]">{transport}</span>
      )}
      <span
        className="text-om-muted min-w-0 flex-1 truncate font-mono text-[11px]"
        title={locationTitle}
      >
        {location}
      </span>
      {keys.length > 0 ? (
        <span
          className="text-om-muted shrink-0 truncate font-mono text-[11px]"
          title={keys.join(", ")}
        >
          {keys.join(", ")}
        </span>
      ) : null}
      {offNote !== null ? <OffNote text={offNote} /> : null}
      {pill?.tone === "deny" ? (
        <Badge variant="deny" className="shrink-0" title={pill.title}>
          {pill.text}
        </Badge>
      ) : null}
      {pill?.tone === "plain" ? <Badge className="shrink-0">{pill.text}</Badge> : null}
    </RowButton>
  );
}

/**
 * `USER  superpowers  official · 4.1.0  Core skills…  3 skills · 2 hooks`:
 * an installed package, with where it came from and what it brings.
 */
export function PackageRow({
  badge,
  name,
  nameTitle,
  origin,
  version,
  description,
  brings,
  off,
  offNote,
  title,
  active,
  onOpen,
}: OpenableRowProps & {
  badge: string;
  name: string;
  nameTitle: string;
  origin: string;
  version: string | undefined;
  description: string | undefined;
  /** What it contributes, already summed up; `null` leaves the line out. */
  brings: string | null;
  /** Faded and struck through: it contributes nothing. */
  off: boolean;
  offNote: string | null;
}) {
  return (
    <RowButton active={active} dim={off} height="min-h-[42px] py-1.5" title={title} onClick={onOpen}>
      <LayerBadge>{badge}</LayerBadge>
      <span className="flex w-[170px] shrink-0 flex-col">
        <span
          className={`truncate font-mono text-xs ${off ? "text-om-muted line-through" : ""}`}
          title={nameTitle}
        >
          {name}
        </span>
        <span className="text-om-muted truncate font-mono text-[11px]" title={nameTitle}>
          {origin}
          {version ? ` · ${version}` : ""}
        </span>
      </span>
      <span className="flex min-w-0 flex-1 flex-col">
        <span className="text-om-muted truncate text-[11px]" title={description}>
          {description ?? ""}
        </span>
        {brings ? (
          <span className="text-om-muted truncate font-mono text-[11px]">{brings}</span>
        ) : null}
      </span>
      {offNote !== null ? <OffNote text={offNote} /> : null}
    </RowButton>
  );
}

/**
 * `<key>  <value>  PROJECT  settings.json`: a
 * non-default setting shown at the top of the panel it changes. Inert when
 * nothing set it.
 *
 * `valueYieldsLast`: in a narrow row the note gives way first (down to
 * nothing), then the key truncates (its full text in a tooltip), and the
 * value only once neither is left. Without it only the value can shrink.
 */
export function SettingValueRow({
  badge,
  keyName,
  value,
  note,
  noteTitle,
  title,
  active,
  onOpen,
  valueYieldsLast = false,
}: {
  badge: string;
  keyName: string;
  value: string;
  note: string;
  noteTitle: string;
  title: string;
  active: boolean;
  onOpen?: () => void;
  valueYieldsLast?: boolean;
}) {
  const body = valueYieldsLast ? (
    <>
      <LayerBadge>{badge}</LayerBadge>
      {/* Key and value shrink only once the note (basis 0) has nothing left;
          inside, the value keeps its width until the key is gone. Its gap is
          padding, so the capped value never overhangs a zero-width key. */}
      <span className="flex min-w-0 items-center">
        <span className="text-om-muted min-w-0 truncate font-mono text-[11px]" title={keyName}>
          {keyName}
        </span>
        <span className="text-om-text max-w-full shrink-0 truncate pl-2.5 text-xs">{value}</span>
      </span>
      <span
        className="text-om-muted ml-auto min-w-0 max-w-[45%] flex-1 truncate text-right font-mono text-[11px]"
        title={noteTitle}
      >
        {note}
      </span>
    </>
  ) : (
    <>
      <LayerBadge>{badge}</LayerBadge>
      <span className="text-om-muted shrink-0 font-mono text-[11px]">{keyName}</span>
      <span className="text-om-text min-w-0 flex-1 truncate text-xs">{value}</span>
      <span
        className="text-om-muted max-w-[45%] shrink-0 truncate font-mono text-[11px]"
        title={noteTitle}
      >
        {note}
      </span>
    </>
  );
  if (!onOpen) {
    return <InertRow>{body}</InertRow>;
  }
  return (
    <RowButton active={active} height="h-[30px]" title={title} onClick={onOpen}>
      {body}
    </RowButton>
  );
}

/**
 * `PROJECT  settings.json  3 rules`: a file with how much it holds (or a word
 * on what it is). Faded with an off note instead when it is out of play.
 */
export function CountedFileRow({
  badge,
  path,
  count,
  off,
  title,
  active,
  onOpen,
}: OpenableRowProps & {
  badge: string;
  path: string;
  /** Muted words on the right; omitted to leave them out. */
  count?: string;
  /** Out of play: the row fades and the off note takes the count's place. */
  off?: OffState;
}) {
  return (
    <RowButton active={active} dim={off !== undefined} height="h-[30px]" title={title} onClick={onOpen}>
      <LayerBadge>{badge}</LayerBadge>
      <span className="min-w-0 flex-1 truncate font-mono text-xs">{path}</span>
      {off ? (
        <OffNote text={off.note} title={off.title} />
      ) : count !== undefined ? (
        <span className="text-om-muted shrink-0 text-[11px]">{count}</span>
      ) : null}
    </RowButton>
  );
}
