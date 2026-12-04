import { useEffect, useRef, useMemo } from "react";
import { parseToml } from "@agentpov/core/toml";
import { parseCodexToml } from "@agentpov/core/codex-config";
import { codexKey, codexDisplayValue, isHiddenCodexValue } from "../lib/codex";
import { JsonTree } from "./JsonViewer";
import type { ViewerProps } from "./types";

function ConfigNode({ name, path, value, target, depth }: {
  name: string; path: string; value: unknown; target?: string; depth: number;
}) {
  const hit = path === target;
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!hit || !ref.current) return;
    for (let parent = ref.current.parentElement; parent; parent = parent.parentElement) {
      if (parent instanceof HTMLDetailsElement) parent.open = true;
    }
    ref.current.scrollIntoView({ block: "nearest" });
  }, [hit, target]);
  const highlight = hit ? "rounded-sm bg-om-amber/12 outline outline-om-amber" : "";
  if (value && typeof value === "object" && (!Array.isArray(value) || !isHiddenCodexValue(path))) {
    return <div ref={ref} className={highlight} aria-current={hit ? "location" : undefined} data-selected-key={hit ? path : undefined}>
      <details open={depth < 1 || hit || target?.startsWith(path + ".")}>
        <summary className="cursor-pointer py-0.5">{name}</summary>
        <div className="border-om-border ml-1 border-l pl-3">
          {Object.entries(value).map(([child, item]) => <ConfigNode key={child} name={child}
            path={codexKey(path, child)} value={item} target={target} depth={depth + 1} />)}
        </div>
      </details>
    </div>;
  }
  return <div ref={ref} className={`flex gap-2 py-0.5 ${highlight}`} aria-current={hit ? "location" : undefined} data-selected-key={hit ? path : undefined}>
    <span className="text-om-muted">{name}</span>
    <span className="min-w-0 break-all">{codexDisplayValue(path, value)}</span>
  </div>;
}

function ConfigViewer({ content, tomlKey, format }: ViewerProps & { format: "TOML" | "JSON" }) {
  const result = useMemo(() => {
    try { return { value: format === "TOML" ? parseCodexToml(content) : JSON.parse(content) }; }
    catch { return null; }
  }, [content, format]);
  if (!result) return <p className="text-om-deny px-3 py-2 text-xs">Invalid {format}. Open Source to inspect this file.</p>;
  return <div className="px-3 py-2 font-mono text-[11px]">
    {Object.entries(result.value ?? {}).map(([name, value]) =>
      <ConfigNode key={name} name={name} path={codexKey("", name)} value={value} target={tomlKey} depth={0} />)}
  </div>;
}

export function TomlViewer(props: ViewerProps) {
  if (props.codex) return <ConfigViewer {...props} format="TOML" />;
  try {
    return <div className="px-3 py-2"><JsonTree value={parseToml(props.content)} /></div>;
  } catch (error) {
    return <div className="px-3 py-2">
      <p className="text-om-deny text-xs">Invalid TOML: {error instanceof Error ? error.message : String(error)}</p>
      <pre className="mt-2 whitespace-pre-wrap text-xs">{props.content}</pre>
    </div>;
  }
}

export function CodexHooksViewer(props: ViewerProps) {
  const event = props.matches?.[0];
  return <ConfigViewer {...props} tomlKey={event ? codexKey("hooks", event) : undefined} format="JSON" />;
}
