import { JsonViewer } from "./JsonViewer";
import { MarkdownViewer } from "./MarkdownViewer";
import { McpViewer } from "./McpViewer";
import { TomlViewer } from "./TomlViewer";
import type { RouteKind, SourceViewer } from "./types";

export type { RouteKind, SourceViewer, Viewer, ViewerKind, ViewerProps } from "./types";

/**
 * The views every provider shares, by kind; a file's owner may show a kind
 * its own way instead (`viewerFor` in `screens/registry`). `text` has none:
 * the pane shows numbered lines. `settings` has none either: each owner shows
 * its settings files with the keys it reads (`SettingsViewer` and its
 * `SettingsKeys`).
 */
export const sharedViewers: Readonly<Partial<Record<RouteKind, SourceViewer>>> = {
  markdown: { Viewer: MarkdownViewer },
  mcp: { Viewer: McpViewer },
  json: { Viewer: JsonViewer },
  toml: { Viewer: TomlViewer },
};
