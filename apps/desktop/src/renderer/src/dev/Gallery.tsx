/**
 * Dev-only: every provider's screen side by side for the open folder and the
 * selected target, to compare them while working on the screens. Loaded
 * lazily from App only when `import.meta.env.DEV`, so production builds
 * leave it out. Open with `#gallery` in the URL or Cmd/Ctrl+Shift+G.
 *
 * It resolves on its own (one request per provider, with its own request
 * guard) and never touches the project's agent, session or source pane.
 */
import { useEffect, useRef, useState } from "react";
import { providerIds } from "@agentpov/core/files";
import { AGENTS } from "@agentpov/ui";

import type { AgentContext, AgentId } from "../../../shared/ipc";
import type { SelectedTarget } from "../hooks/useProject";
import { errorMessage } from "../lib/errors";
import { ProviderScreen } from "../screens/registry";

type Column =
  | { state: "loading" }
  | { state: "ready"; context: AgentContext }
  | { state: "error"; message: string };

const LOADING: Column = { state: "loading" };
const noop = () => {};

export default function Gallery({
  folder,
  target,
  homeDir,
  onClose,
}: {
  folder: string;
  target: SelectedTarget;
  homeDir: string;
  onClose: () => void;
}) {
  const [columns, setColumns] = useState<Partial<Record<AgentId, Column>>>({});
  /** Guards against a response for a target that is no longer selected. */
  const requestId = useRef(0);

  useEffect(() => {
    const api = window.agentpov;
    if (!api) return;
    const id = ++requestId.current;
    setColumns({});
    for (const agent of providerIds) {
      api
        .resolveContext(folder, target.path, target.kind, agent, undefined, false)
        .then(
          (context): Column => ({ state: "ready", context }),
          (cause: unknown): Column => ({ state: "error", message: errorMessage(cause) }),
        )
        .then((column) => {
          if (id !== requestId.current) return;
          setColumns((previous) => ({ ...previous, [agent]: column }));
        });
    }
    return () => {
      ++requestId.current;
    };
  }, [folder, target]);

  return (
    <div
      data-gallery
      className="bg-om-bg text-om-text fixed inset-0 z-50 flex flex-col"
    >
      <div className="border-om-border flex h-11 shrink-0 items-center gap-3 border-b px-4">
        <span className="text-[11px] font-medium tracking-wider uppercase">Gallery</span>
        <span className="text-om-muted min-w-0 flex-1 truncate font-mono text-xs" title={target.path}>
          {target.path}
        </span>
        <button
          type="button"
          data-gallery-close
          onClick={onClose}
          className="text-om-muted hover:bg-om-raised hover:text-om-text cursor-pointer rounded-md px-2 py-1 text-xs"
        >
          Close
        </button>
      </div>

      <div className="flex min-h-0 flex-1 overflow-x-auto">
        {providerIds.map((agent) => {
          const column = columns[agent] ?? LOADING;
          const meta = AGENTS.find((entry) => entry.id === agent);
          const Logo = meta?.Logo;
          return (
            <section
              key={agent}
              data-gallery-column={agent}
              data-gallery-state={column.state}
              className="border-om-border flex w-[560px] shrink-0 flex-col border-r"
            >
              <header className="border-om-border bg-om-panel flex h-9 shrink-0 items-center gap-2 border-b px-4 text-[13px] font-medium">
                {Logo ? <Logo className={`size-4 shrink-0 ${meta.colorClass ?? ""}`} /> : null}
                {meta?.name ?? agent}
              </header>
              <div className="flex min-h-0 flex-1 flex-col overflow-y-auto">
                {column.state === "ready" ? (
                  <ProviderScreen
                    context={column.context}
                    detail={null}
                    folder={folder}
                    target={target}
                    homeDir={homeDir}
                    loading={false}
                    activeSourceKey={null}
                    onOpenSource={noop}
                  />
                ) : (
                  <p
                    className={`px-4 py-3 text-xs ${
                      column.state === "error" ? "text-om-deny" : "text-om-muted animate-pulse"
                    }`}
                  >
                    {column.state === "error" ? column.message : "Reading agent context…"}
                  </p>
                )}
              </div>
            </section>
          );
        })}
      </div>
    </div>
  );
}
