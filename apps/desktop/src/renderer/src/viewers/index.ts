import { JsonViewer } from "./JsonViewer";
import { MarkdownViewer } from "./MarkdownViewer";
import { McpViewer } from "./McpViewer";
import { SettingsViewer } from "./SettingsViewer";
import { CodexHooksViewer, TomlViewer } from "./TomlViewer";
import type { Viewer, ViewerKind } from "./types";

export type { Viewer, ViewerKind, ViewerProps } from "./types";

/** Rendered viewers by kind; `text` has none, the pane shows lines instead. */
export const VIEWERS: Record<Exclude<ViewerKind, "text">, Viewer> = {
  markdown: MarkdownViewer,
  settings: SettingsViewer,
  mcp: McpViewer,
  json: JsonViewer,
  toml: TomlViewer,
  "codex-hooks": CodexHooksViewer,
};
