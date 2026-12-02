import { useEffect, useRef, useState, type CSSProperties } from "react";
import type { AgentId } from "@agentpov/core";
import { AGENTS } from "@agentpov/ui";

import { CheckIcon, ChevronsUpDownIcon } from "./Icons";

const NO_DRAG = { WebkitAppRegion: "no-drag" } as CSSProperties;

/** Ordered supported agent IDs, matching Cmd/Ctrl+1..N shortcuts. */
export const SUPPORTED_AGENT_IDS: readonly AgentId[] = [
  "claude-code",
  "codex",
  "antigravity",
  "grok-build",
];

const AGENT_HINT: Record<AgentId, string> = {
  "claude-code": "CLAUDE.md · .claude/",
  codex: "AGENTS.md · .codex/",
  antigravity: "GEMINI.md · .agents/",
  "grok-build": "AGENTS.md · .cursor/",
};

function isSupportedAgentId(id: string): id is AgentId {
  return (SUPPORTED_AGENT_IDS as readonly string[]).includes(id);
}

interface AgentSwitcherProps {
  agent: AgentId;
  isMac: boolean;
  onSelectAgent: (agent: AgentId) => void;
}

/**
 * Breadcrumb select for switching which coding agent's POV is displayed.
 * Supported agents are selectable via click, arrow keys, or Cmd/Ctrl+1..N;
 * upcoming agents stay visible as muted rows with a "Soon" badge.
 */
export function AgentSwitcher({
  agent: selectedAgent,
  isMac,
  onSelectAgent,
}: AgentSwitcherProps) {
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement | null>(null);
  const triggerRef = useRef<HTMLButtonElement | null>(null);
  const menuRef = useRef<HTMLDivElement | null>(null);

  const active =
    AGENTS.find((entry) => entry.id === selectedAgent) ?? AGENTS[0]!;
  const ActiveLogo = active.Logo;
  const supported = AGENTS.filter(
    (entry) => entry.supported && isSupportedAgentId(entry.id),
  );
  const upcoming = AGENTS.filter((entry) => !entry.supported);

  useEffect(() => {
    if (!open) return;
    const activeItem = menuRef.current?.querySelector<HTMLButtonElement>(
      "[data-item][aria-checked='true']",
    );
    (
      activeItem ??
      menuRef.current?.querySelector<HTMLButtonElement>("[data-item]")
    )?.focus();

    const onPointer = (event: MouseEvent) => {
      if (!rootRef.current?.contains(event.target as Node)) setOpen(false);
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.stopPropagation();
        setOpen(false);
        triggerRef.current?.focus();
        return;
      }
      if (event.key !== "ArrowDown" && event.key !== "ArrowUp") return;
      event.preventDefault();
      const items = [
        ...(menuRef.current?.querySelectorAll<HTMLButtonElement>(
          "[data-item]",
        ) ?? []),
      ];
      if (items.length === 0) return;
      const index = items.indexOf(document.activeElement as HTMLButtonElement);
      const step = event.key === "ArrowDown" ? 1 : -1;
      items[(index + step + items.length) % items.length]?.focus();
    };
    window.addEventListener("mousedown", onPointer);
    window.addEventListener("keydown", onKey, true);
    return () => {
      window.removeEventListener("mousedown", onPointer);
      window.removeEventListener("keydown", onKey, true);
    };
  }, [open]);

  const mod = isMac ? "⌘" : "Ctrl+";

  return (
    <div ref={rootRef} className="relative shrink-0" style={NO_DRAG}>
      <button
        ref={triggerRef}
        type="button"
        onClick={() => setOpen((value) => !value)}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-label={`Agent: ${active.name}. Switch agent`}
        title={`Agent POV: ${active.name}`}
        className={`text-om-text hover:bg-om-raised flex h-9 cursor-pointer items-center gap-2 rounded-lg px-2.5 text-sm font-medium transition-colors ${
          open ? "bg-om-raised" : ""
        }`}
      >
        {ActiveLogo ? (
          <ActiveLogo
            className={`size-4 shrink-0 ${active.colorClass ?? ""}`}
          />
        ) : null}
        <span className="whitespace-nowrap">{active.name}</span>
        <ChevronsUpDownIcon className="text-om-muted size-4 shrink-0" />
      </button>

      {open ? (
        <div
          ref={menuRef}
          role="menu"
          aria-label="Select agent"
          className="border-om-border bg-om-panel absolute left-0 top-[calc(100%+6px)] z-40 flex w-[292px] flex-col rounded-lg border p-1.5 shadow-2xl"
        >
          <div className="text-om-muted px-2.5 pb-1.5 pt-1 text-[11px] font-medium tracking-wider uppercase">
            Agent POV
          </div>

          <div className="flex flex-col gap-0.5">
            {supported.map((entry) => {
              const id = entry.id as AgentId;
              const isActive = id === selectedAgent;
              const Logo = entry.Logo;
              const shortcutIndex = SUPPORTED_AGENT_IDS.indexOf(id);
              const hint = AGENT_HINT[id];
              return (
                <button
                  key={id}
                  type="button"
                  role="menuitemradio"
                  aria-checked={isActive}
                  data-item
                  onClick={() => {
                    setOpen(false);
                    onSelectAgent(id);
                  }}
                  className={`hover:bg-om-raised focus:bg-om-raised flex w-full cursor-pointer items-center gap-2.5 rounded-md px-2.5 py-2 text-left text-[13px] transition-colors outline-none ${
                    isActive ? "bg-om-raised text-om-text" : "text-om-text"
                  }`}
                >
                  {Logo ? (
                    <Logo
                      className={`size-4 shrink-0 ${entry.colorClass ?? ""}`}
                    />
                  ) : null}
                  <div className="min-w-0 flex-1">
                    <div className="truncate font-medium">{entry.name}</div>
                    <div className="text-om-muted truncate font-mono text-xs">
                      {hint}
                    </div>
                  </div>
                  <div className="ml-2 flex shrink-0 items-center gap-2">
                    {shortcutIndex >= 0 ? (
                      <span className="text-om-muted/80 font-mono text-xs">
                        {mod}
                        {shortcutIndex + 1}
                      </span>
                    ) : null}
                    <span
                      className={`flex size-4 items-center justify-center ${
                        isActive ? (entry.colorClass ?? "text-om-text") : ""
                      }`}
                    >
                      {isActive ? <CheckIcon className="size-4" /> : null}
                    </span>
                  </div>
                </button>
              );
            })}
          </div>

          {upcoming.length > 0 ? (
            <>
              <div className="bg-om-border my-1.5 h-px" />
              <div className="flex flex-col gap-0.5">
                {upcoming.map((entry) => {
                  const Logo = entry.Logo;
                  return (
                    <div
                      key={entry.id}
                      role="menuitem"
                      aria-disabled="true"
                      className="text-om-muted/65 flex cursor-default items-center gap-2.5 rounded-md px-2.5 py-2 text-[13px] select-none"
                    >
                      {Logo ? (
                        <Logo
                          className={`size-4 shrink-0 opacity-60 ${entry.colorClass ?? ""}`}
                        />
                      ) : null}
                      <span className="font-medium">{entry.name}</span>
                      <span className="border-om-border bg-om-bg/70 text-om-muted ml-auto rounded-[4px] border px-1.5 py-px text-[11px]">
                        Soon
                      </span>
                    </div>
                  );
                })}
              </div>
            </>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}
