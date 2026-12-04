/**
 * The one seam between the characterization tests and the app's source.
 *
 * Every `src/` import the characterization tests need lives here, so a
 * refactor that moves a component or function only has to update this file;
 * the tests and their snapshots stay as they are.
 */
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { resolveAgentContext, type AgentContext, type AgentId, type CodexContext } from "@agentpov/core";
import { marksForName, providerFiles, routeFile, type FileRoute } from "@agentpov/core/files";

import { CodexContextView, codexRowViewer } from "../../src/renderer/src/screens/codex";
import { ProviderScreen as ContextView, viewerFor } from "../../src/renderer/src/screens/registry";
import type { AgentContext as ScreenContext } from "@agentpov/core";
import { memfs } from "../../../../packages/core/test/memfs";
import type {
  CharacterizationFixture,
  CharacterizationTarget,
} from "../../../../packages/core/test/characterization/fixtures";

export { EMPTY_FIXTURES, FIXTURES } from "../../../../packages/core/test/characterization/fixtures";
export type { CharacterizationFixture, CharacterizationTarget };
export { marksForName, providerFiles, routeFile };

/** Fixed file detail, so the header line never depends on the machine. */
const DETAIL = { lines: 1, bytes: 33, truncated: false };

/**
 * Resolves a fixture target with the real resolver, then round-trips it
 * through JSON the way it crosses the IPC boundary into the renderer.
 */
export async function resolveFixture(
  fixture: CharacterizationFixture,
  target: CharacterizationTarget,
): Promise<AgentContext> {
  const context = await resolveAgentContext(fixture.agent, fixture.folder, target.target, {
    fs: memfs(fixture.files),
    homeDir: fixture.homeDir,
    platform: "darwin",
    targetKind: target.targetKind,
    ...fixture.options,
    ...target.options,
  });
  return JSON.parse(JSON.stringify(context)) as AgentContext;
}

const noop = () => {};

/** Static markup of the screen `App.tsx` shows for this agent and target. */
export function renderScreen(
  fixture: CharacterizationFixture,
  target: CharacterizationTarget,
  context: AgentContext,
): string {
  if (context.agent === "codex") {
    return renderToStaticMarkup(
      createElement(CodexContextView, {
        context: context as CodexContext,
        detail: target.targetKind === "file" ? DETAIL : null,
        homeDir: fixture.homeDir,
        loading: false,
        session: { ...fixture.options, ...target.options },
        onSessionChange: noop,
        onRefresh: noop,
        onOpenSource: noop,
        activeSourceKey: null,
      }),
    );
  }
  return renderToStaticMarkup(
    createElement(ContextView, {
      context: context as ScreenContext,
      detail: target.targetKind === "file" ? DETAIL : null,
      folder: fixture.folder,
      target: { path: target.target, kind: target.targetKind },
      homeDir: fixture.homeDir,
      loading: false,
      activeSourceKey: null,
      onOpenSource: noop,
    }),
  );
}

/**
 * Static markup of the MCP viewer for one file, as the source pane shows it
 * while `agent`'s view is open: with the reader of the path's owner.
 */
export function renderMcpViewer(
  agent: AgentId,
  path: string,
  content: string,
  folder: string,
  homeDir: string,
): string {
  const route = routeFile(path, agent);
  const shown = viewerFor(route);
  if (!shown) throw new Error(`no view for ${path} under ${agent}`);
  return renderToStaticMarkup(
    createElement(shown.Viewer, { path, content, folder, homeDir, readMcp: route.readMcp, onOpenPath: noop }),
  );
}

/**
 * Static markup of the settings viewer (hook cards) for one file, read with
 * `readHooks`: the settings view of the provider whose reader it is.
 */
export function renderSettingsViewer(
  readHooks: FileRoute["readHooks"],
  path: string,
  content: string,
  folder: string,
  homeDir: string,
): string {
  const owner = (Object.keys(providerFiles) as AgentId[]).find(
    (id) => readHooks !== undefined && providerFiles[id].readHooks === readHooks,
  );
  const shown = owner ? viewerFor({ kind: "settings", owner }) : null;
  if (!shown) throw new Error(`no provider's settings view reads hooks with this reader (${path})`);
  return renderToStaticMarkup(
    createElement(shown.Viewer, { path, content, folder, homeDir, readHooks, onOpenPath: noop }),
  );
}

/** Static markup of whichever viewer the source pane picks for `path` under `agent`'s view. */
export function renderRoutedViewer(
  agent: AgentId,
  path: string,
  content: string,
  folder: string,
  homeDir: string,
): string {
  return renderSourceViewer(agent, path, content, folder, homeDir);
}

/** What the row that opened a file passes along with it to the source pane. */
export interface OpenedWith {
  /** Substrings naming the row (a hook command, a rule, a setting key, an event). */
  matches?: string[];
  /** A full TOML key to reveal. */
  tomlKey?: string;
  /** Opened from a row of Codex's screen rather than from the file tree. */
  fromCodexRow?: boolean;
}

/**
 * Static markup of the rendered view the source pane shows for `path` under
 * `agent`'s view, as opened with `opened`; `""` when the file only has the
 * numbered-line view.
 */
export function renderSourceViewer(
  agent: AgentId,
  path: string,
  content: string,
  folder: string,
  homeDir: string,
  opened: OpenedWith = {},
): string {
  const route = routeFile(path, agent);
  // As the source pane picks it: the opener's own view, else the route's.
  const shown = (opened.fromCodexRow ? codexRowViewer(path) : undefined) ?? viewerFor(route);
  if (!shown) return "";
  return renderToStaticMarkup(
    createElement(shown.Viewer, {
      path,
      content,
      folder,
      homeDir,
      matches: opened.matches,
      tomlKey: opened.tomlKey,
      readHooks: route.readHooks,
      readMcp: route.readMcp,
      onOpenPath: noop,
    }),
  );
}

/** React 19.2's server `useId` output: `_R_` + a base-32 tree id + `_`. */
const USE_ID = /_R_[0-9a-v]+_/g;

/**
 * The JS engine's own `JSON.parse` message after the viewer's "Not valid JSON"
 * prefix (e.g. "Expected property name or '}' in JSON at position 2 …"). Its
 * wording changes between Node versions, so it is pinned as a placeholder.
 */
const JSON_PARSE_ERROR = /^(Not valid JSON — ).+$/;

/**
 * Static markup with one tag or text run per line, `useId` values replaced
 * by stable placeholders (as `markup.test.ts` normalizes it) and the engine's
 * `JSON.parse` message replaced by `«JSON.parse error»`.
 */
export function markupLines(html: string): string {
  const ids = new Map<string, string>();
  const stable = html.replace(USE_ID, (id) => {
    let placeholder = ids.get(id);
    if (!placeholder) {
      placeholder = `«id:${ids.size + 1}»`;
      ids.set(id, placeholder);
    }
    return placeholder;
  });
  const tokens = stable.match(/<!--[\s\S]*?-->|<(?:"[^"]*"|'[^']*'|[^'">])*>|[^<]+/g) ?? [];
  const engineFree = tokens.map((token) => token.replace(JSON_PARSE_ERROR, "$1«JSON.parse error»"));
  return `${engineFree.join("\n")}\n`;
}

// ---------------------------------------------------------------------------
// Markup → readable text

const BLOCK = new Set([
  "article", "aside", "button", "details", "div", "fieldset", "footer", "h1", "h2", "h3",
  "h4", "h5", "h6", "header", "label", "legend", "li", "main", "nav", "ol", "option", "p",
  "pre", "section", "select", "summary", "table", "tr", "ul",
]);
const VOID = new Set(["br", "hr", "img", "input", "meta", "link", "source", "wbr"]);
const STRIKE_OPEN = "\u0001";
const STRIKE_CLOSE = "\u0002";

function decode(text: string): string {
  return text
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#x27;|&#39;/g, "'")
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&");
}

/**
 * Tooltip text worth keeping: the `title` (or `aria-label`) lines that are not
 * bare absolute paths, which the rows already show in short form.
 */
function tooltipOf(attrs: string): string | null {
  const raw = /\s(?:title|aria-label)="([^"]*)"/.exec(attrs)?.[1];
  if (raw === undefined) return null;
  const text = decode(raw)
    .split("\n")
    .map((part) => part.trim())
    .filter((part) => part && !part.startsWith("/"))
    .join(" / ");
  return text || null;
}

/**
 * The visible text of static markup: tags stripped, whitespace collapsed, one
 * line per block element. Struck-through text (a `line-through` class) is
 * wrapped in `~~…~~`, and each `<option>` is prefixed `[x]` when selected,
 * `[ ]` otherwise, so states carried only by styling still show in a diff.
 * A tooltip (`title` / `aria-label`) whose text the line does not already
 * contain is appended as `⟨tooltip⟩`, so wording carried only there (loading
 * mode, chip provenance, why a row is off) is pinned too.
 */
export function visibleText(html: string): string {
  const lines: string[] = [];
  let line = "";
  const flush = () => {
    const text = line
      .replace(/\s+/g, " ")
      .replace(new RegExp(`${STRIKE_OPEN}\\s*`, "g"), "~~")
      .replace(new RegExp(`\\s*${STRIKE_CLOSE}`, "g"), "~~")
      .trim();
    if (text) lines.push(text);
    line = "";
  };
  type Open = { tag: string; strike: boolean; tooltip: string | null };
  const stack: Open[] = [];
  const close = (open: Open) => {
    if (open.strike) line += STRIKE_CLOSE;
    if (open.tooltip && !line.replace(/[\u0001\u0002]/g, "").replace(/\s+/g, " ").includes(open.tooltip)) {
      line += ` ⟨${open.tooltip}⟩`;
    }
  };
  let svgDepth = 0;
  const token = /<!--[\s\S]*?-->|<(\/?)([a-zA-Z][\w-]*)((?:"[^"]*"|'[^']*'|[^'">])*)>|([^<]+)/g;
  for (const match of html.matchAll(token)) {
    const [, closing, rawTag, attrs = "", text] = match;
    if (text !== undefined) {
      if (svgDepth === 0) line += decode(text);
      continue;
    }
    if (!rawTag) continue; // comment
    const tag = rawTag.toLowerCase();
    if (tag === "svg") svgDepth += closing ? -1 : attrs.trimEnd().endsWith("/") ? 0 : 1;
    if (svgDepth > 0 || tag === "svg") continue;
    if (closing) {
      let popped: Open | undefined;
      while ((popped = stack.pop()) && popped.tag !== tag) close(popped);
      if (popped) close(popped);
      if (BLOCK.has(tag)) flush();
      else line += " ";
      continue;
    }
    if (tag === "br") {
      flush();
      continue;
    }
    if (BLOCK.has(tag)) flush();
    else line += " ";
    if (tag === "option") line += /\sselected(?:=|\s|$)/.test(attrs) ? "[x] " : "[ ] ";
    const tooltip = tooltipOf(attrs);
    if (VOID.has(tag) || attrs.trimEnd().endsWith("/")) {
      if (tooltip && tag !== "input") line += ` ⟨${tooltip}⟩`;
      continue;
    }
    const strike = /\bclass="[^"]*\bline-through\b/.test(attrs);
    if (strike) line += STRIKE_OPEN;
    stack.push({ tag, strike, tooltip });
  }
  flush();
  return `${lines.join("\n")}\n`;
}
