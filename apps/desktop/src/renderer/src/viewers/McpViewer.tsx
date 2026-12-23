import { useEffect, useRef, useState } from "react";
import type { McpFileServer, McpReading } from "@agentpov/core/files";
import { Badge } from "@agentpov/ui";

import { ChevronRightIcon } from "../components/Icons";
import { displayPath } from "../lib/paths";
import { maskText } from "../kit/secrets";
import { JsonTree } from "./JsonViewer";
import {
  Card,
  ParseFailure,
  Section,
  ValueTable,
  hitsExactly,
  isRecord,
  parseJson,
} from "./shared";
import type { ViewerProps } from "./types";

/**
 * Rendered view of a file that declares MCP servers. The file's owner reads
 * the servers (`readMcp`, from `@agentpov/core/files`): which sections hold
 * them, how each is reached, whether it is disabled; this view only draws them.
 *
 * When the row that opened the file names one server, that server is the view:
 * its card sits expanded at the top and the rest collapse into a muted list.
 * Env and header *values* are only ever shown when their key does not name a
 * credential — see `MaskedValue` — and addresses, arguments and unknown keys go
 * through `kit/secrets`.
 */

/** A scope label longer than this is worse than no label at all in ~380px. */
const MAX_SCOPE_LABEL = 40;

/** A project key as a short human path, falling back to the key itself. */
function scopeLabel(key: string, folder: string, homeDir: string): string {
  const shown = displayPath(key, folder, homeDir);
  return shown.length <= MAX_SCOPE_LABEL ? shown : key;
}

function ScopeLabel({ scope }: { scope: string | null }) {
  if (scope === null) return null;
  return (
    <span className="text-om-muted shrink-0 truncate text-[11px]">{scope}</span>
  );
}

function ServerCard({
  server,
  scope,
  innerRef,
}: {
  server: McpFileServer;
  /** The server's scope as a short label, or null. */
  scope: string | null;
  innerRef?: (node: HTMLDivElement | null) => void;
}) {
  const { transport, target, disabled, env, headers } = server;
  const unknown = server.other;

  return (
    <Card innerRef={innerRef}>
      <div className="flex items-center gap-2">
        <span
          className={`min-w-0 flex-1 truncate font-mono text-xs font-semibold ${
            disabled ? "text-om-muted line-through" : "text-om-text"
          }`}
        >
          {server.name}
        </span>
        {disabled ? <Badge variant="deny">disabled</Badge> : null}
        <ScopeLabel scope={scope} />
        {transport ? (
          <span className="text-om-muted shrink-0 text-[11px]">
            {transport}
          </span>
        ) : null}
      </div>
      {target ? (
        <code className="text-om-muted font-mono text-[11px] leading-[16px] break-all whitespace-pre-wrap">
          {maskText(target)}
        </code>
      ) : null}
      {env ? <ValueTable label="env" values={env} /> : null}
      {headers ? <ValueTable label="headers" values={headers} /> : null}
      {Object.keys(unknown).length > 0 ? (
        <JsonTree value={unknown} depth={1} />
      ) : null}
    </Card>
  );
}

/** A disclosure for keys the viewer has no opinion about. */
function OtherKeys({
  keys,
  value,
  collapsed,
}: {
  keys: string[];
  value: Record<string, unknown>;
  collapsed: boolean;
}) {
  const [open, setOpen] = useState(!collapsed);
  if (keys.length === 0) return null;

  return (
    <Section label="Other">
      {open ? (
        <JsonTree value={value} depth={1} />
      ) : (
        <button
          type="button"
          onClick={() => setOpen(true)}
          className="text-om-muted hover:text-om-text flex cursor-pointer items-center gap-1 text-left text-[11px]"
        >
          <ChevronRightIcon className="size-3 shrink-0" />
          Other keys ({keys.length})
        </button>
      )}
    </Section>
  );
}

export function McpViewer({
  content,
  path,
  folder,
  homeDir,
  matches,
  readMcp,
}: ViewerProps) {
  const highlightRef = useRef<HTMLDivElement | null>(null);
  const matchKey = matches?.join("\n") ?? "";

  useEffect(() => {
    highlightRef.current?.scrollIntoView({ block: "center" });
  }, [matchKey, content]);

  const parsed = parseJson(content);
  if (!parsed.ok)
    return <ParseFailure error={parsed.error} content={content} />;
  if (!isRecord(parsed.value)) {
    return (
      <div className="px-3 py-2">
        <JsonTree value={parsed.value} />
      </div>
    );
  }

  const root = parsed.value;
  const reading: McpReading = readMcp
    ? readMcp(root, path)
    : { servers: [], other: root, collapseOther: false };
  const { servers, other: rest } = reading;

  const matched = servers.filter((server) => hitsExactly(server.name, matches));
  const expanded = matched.length > 0 ? matched : servers;

  let claimed = false;
  const claim = (highlighted: boolean) => {
    if (!highlighted || claimed) return undefined;
    claimed = true;
    return (node: HTMLDivElement | null) => {
      highlightRef.current = node;
    };
  };

  return (
    <div className="divide-om-border/60 flex flex-col divide-y">
      <Section label="MCP servers">
        {servers.length === 0 ? (
          <span className="text-om-muted text-[11px]">
            No servers declared.
          </span>
        ) : (
          <div className="flex flex-col gap-1.5">
            {expanded.map((server) => {
              return (
                <ServerCard
                  key={server.id}
                  server={server}
                  scope={server.scope === null ? null : scopeLabel(server.scope, folder, homeDir)}
                  innerRef={claim(matched.includes(server))}
                />
              );
            })}
          </div>
        )}
      </Section>


      <OtherKeys
        keys={Object.keys(rest)}
        value={rest}
        collapsed={reading.collapseOther}
      />
    </div>
  );
}
