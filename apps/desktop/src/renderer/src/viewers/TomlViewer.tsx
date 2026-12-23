import { parseToml } from "@agentpov/core/toml";
import { maskText } from "../kit/secrets";
import { JsonTree } from "./JsonViewer";
import type { ViewerProps } from "./types";

/** A TOML file as a value tree, or why it could not be parsed and its raw text. */
export function TomlViewer(props: ViewerProps) {
  try {
    return <div className="px-3 py-2"><JsonTree value={parseToml(props.content)} /></div>;
  } catch (error) {
    return <div className="px-3 py-2">
      <p className="text-om-deny text-xs">Invalid TOML: {error instanceof Error ? error.message : String(error)}</p>
      <pre className="mt-2 whitespace-pre-wrap text-xs">{maskText(props.content)}</pre>
    </div>;
  }
}
