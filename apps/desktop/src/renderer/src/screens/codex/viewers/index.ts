/**
 * How the source pane shows Codex's files: its hooks files wherever they are
 * opened (`codexViewers`, by the kind Codex claims them as), and, for a row of
 * Codex's screen, the masked views its TOML and hooks files open in
 * (`codexRowViewer`).
 */
import { routeFile } from "@agentpov/core/files";

import type { SourceTarget } from "../../../hooks/useSource";
import type { SourceViewer } from "../../../viewers";
import { CodexConfigViewer, CodexHooksViewer } from "./ConfigViewer";
import { tomlKeyLine } from "./toml-source";

export { CodexConfigViewer, CodexHooksViewer } from "./ConfigViewer";
export { codexDisplayValue, codexKey, codexKeyParts, isHiddenCodexValue } from "./codex";
export { tomlKeyLine } from "./toml-source";

/** The line that first defines the target's TOML key; the pane's own search when there is no key. */
function keyLine(content: string, target: SourceTarget): number | null | undefined {
  return target.tomlKey ? tomlKeyLine(content, target.tomlKey) : undefined;
}

/** A hooks file keyed by event: scrolls to the event a row named, or to a TOML key. */
const hooksFile: SourceViewer = {
  Viewer: CodexHooksViewer,
  holdsScroll: (target) => Boolean(target.tomlKey) || Boolean(target.matches?.length),
  sourceLine: keyLine,
};

/** A configuration file: masked, scrolled to a TOML key when one is named. */
const configFile: SourceViewer = {
  Viewer: CodexConfigViewer,
  holdsScroll: (target) => Boolean(target.tomlKey),
  sourceLine: keyLine,
};

/**
 * Codex's own views, by the kind its `claim` gives a path. Opened from the
 * tree they start wherever the pane's default puts them; the rendered view of
 * a configuration file is the masked one.
 */
export const codexViewers: Readonly<Record<string, SourceViewer>> = {
  "codex-hooks": hooksFile,
  "codex-config": configFile,
};

/** A TOML file opened from a row: masked, starting on the rendered view, scrolled to its key. */
const configFromRow: SourceViewer = { ...configFile, startsRendered: true };

/** A hooks file opened from a row: the same view, starting on the rendered view. */
const hooksFromRow: SourceViewer = { ...hooksFile, startsRendered: true };

/**
 * The view a row of Codex's screen opens `path` in, instead of the one its
 * path gets: the masked configuration for a TOML file, the hooks view for a
 * hooks file, nothing for anything else. The same object every time, so the
 * pane's history sees two clicks on one row as one spot.
 */
export function codexRowViewer(path: string): SourceViewer | undefined {
  const { kind } = routeFile(path, "codex");
  if (kind === "codex-config" || kind === "toml") return configFromRow;
  if (kind === "codex-hooks") return hooksFromRow;
  return undefined;
}
