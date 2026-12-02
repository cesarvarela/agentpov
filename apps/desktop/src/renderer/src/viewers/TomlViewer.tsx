import { parseCodexToml } from "@agentpov/core/toml";
import { JsonTree } from "./JsonViewer";
import type { ViewerProps } from "./types";

export function TomlViewer({ content }: ViewerProps) {
  try {
    return <div className="px-3 py-2"><JsonTree value={parseCodexToml(content)} /></div>;
  } catch (error) {
    return <div className="px-3 py-2">
      <p className="text-om-deny text-xs">Invalid TOML: {error instanceof Error ? error.message : String(error)}</p>
      <pre className="mt-2 whitespace-pre-wrap text-xs">{content}</pre>
    </div>;
  }
}
