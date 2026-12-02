import type { CSSProperties } from "react";
import type { AgentId } from "@agentpov/core";
import { AGENTS } from "@agentpov/ui";

import type { RecentProject } from "../lib/recents";
import {
  LogoIcon,
  SidebarIcon,
  SidebarRightIcon,
} from "./Icons";
import { ProjectSwitcher } from "./ProjectSwitcher";

const DRAG = { WebkitAppRegion: "drag" } as CSSProperties;
const NO_DRAG = { WebkitAppRegion: "no-drag" } as CSSProperties;

interface TopBarProps {
  agent: AgentId;
  onSelectAgent: (agent: AgentId) => void;
  appName: string;
  folder: string | null;
  /** SSH host of the open folder, or null for a local one. */
  host: string | null;
  folderLabel: string;
  recents: RecentProject[];
  /** A recent project is being opened. */
  opening: boolean;
  isMac: boolean;
  sidebarCollapsed: boolean;
  sourceOpen: boolean;
  onOpenFolder: () => void;
  onOpenRemote: () => void;
  onOpenRecent: (entry: RecentProject) => void;
  onToggleSidebar: () => void;
  onToggleSource: () => void;
}

const ACTIVE_PILL_STYLE: Record<string, { pill: string; dot: string }> = {
  "claude-code": {
    pill: "border-om-orange-border bg-om-orange-bg",
    dot: "bg-om-orange",
  },
  codex: {
    pill: "border-om-teal-border bg-om-teal-bg",
    dot: "bg-om-teal",
  },
  antigravity: {
    pill: "border-om-blue-border bg-om-blue-bg",
    dot: "bg-om-blue",
  },
};

export function TopBar({
  agent: selectedAgent,
  onSelectAgent,
  appName,
  folder,
  host,
  folderLabel,
  recents,
  opening,
  isMac,
  sidebarCollapsed,
  sourceOpen,
  onOpenFolder,
  onOpenRemote,
  onOpenRecent,
  onToggleSidebar,
  onToggleSource,
}: TopBarProps) {
  if (!folder) {
    // On the home screen, the welcome view already handles opening a project
    // and showing the brand mark, so keep a quiet draggable titlebar strip
    // with no inactive controls.
    return (
      <header
        aria-label={appName}
        className="h-[38px] shrink-0"
        style={DRAG}
      />
    );
  }

  return (
    <header
      className="border-om-border bg-om-panel relative flex h-[56px] shrink-0 items-center gap-4 border-b px-4"
      style={{ ...DRAG, paddingLeft: isMac ? 92 : 16 }}
    >
      <div
        aria-hidden="true"
        className="om-prism-hairline pointer-events-none absolute inset-x-0 bottom-0 h-px opacity-75"
      />

      {/* Left: Brand lockup (bold luminous visor + crisp white wordmark) */}
      <div className="flex shrink-0 items-center gap-3.5">
        {isMac ? (
          <span
            aria-hidden="true"
            className="bg-om-border h-5 w-px shrink-0"
          />
        ) : null}
        <div className="relative flex items-center gap-2.5">
          <span
            aria-hidden="true"
            className="pointer-events-none absolute -left-1 size-10 rounded-full opacity-35 blur-md"
            style={{ background: "var(--om-prism)" }}
          />
          <LogoIcon className="relative size-[38px] shrink-0" />
          <span className="text-om-text relative text-[19px] leading-none font-bold tracking-[-0.03em]">
            {appName}
          </span>
        </div>
      </div>

      {/* Center: Floating Agent Selector Pill Dock */}
      <div className="flex min-w-0 flex-1 items-center justify-center">
        <div
          className={`shrink-0 rounded-full p-px transition-shadow ${
            folder ? "om-prism-border" : "bg-om-border/80"
          }`}
          style={NO_DRAG}
        >
          <div className="bg-om-bg/95 flex items-center gap-0.5 rounded-full p-[3px] shadow-[inset_0_1px_0_rgba(255,255,255,0.04)]">
            {AGENTS.map((agent) => {
              const active = agent.id === selectedAgent;
              const Logo = agent.Logo;
              const style = ACTIVE_PILL_STYLE[agent.id] ?? ACTIVE_PILL_STYLE["claude-code"]!;
              return (
                <div key={agent.id} className="group relative">
                  <button
                    type="button"
                    aria-disabled={!agent.supported}
                    aria-pressed={active}
                    onClick={() => {
                      if (
                        agent.id === "claude-code" ||
                        agent.id === "codex" ||
                        agent.id === "antigravity"
                      ) {
                        onSelectAgent(agent.id);
                      }
                    }}
                    className={
                      `flex h-[26px] items-center gap-1.5 rounded-full border text-xs transition-colors ${active
                        ? `px-3 font-medium text-om-text ${style.pill}`
                        : `border-transparent px-2.5 text-om-muted ${agent.supported ? "cursor-pointer hover:bg-om-raised hover:text-om-text" : "cursor-default opacity-60"}`}`
                    }
                  >
                    {Logo ? (
                      <Logo
                        className={`size-3 shrink-0 ${
                          active || agent.supported
                            ? (agent.colorClass ?? "")
                            : `${agent.colorClass ?? ""} opacity-80`
                        }`}
                      />
                    ) : null}
                    <span className="whitespace-nowrap">{agent.name}</span>
                    {active ? (
                      <span
                        aria-hidden="true"
                        className={`ml-0.5 size-1.5 rounded-full ${style.dot}`}
                      />
                    ) : null}
                  </button>

                  {!agent.supported ? (
                    <span
                      role="tooltip"
                      className="border-om-border bg-om-panel text-om-muted pointer-events-none absolute top-[calc(100%+8px)] left-1/2 z-50 -translate-x-1/2 -translate-y-0.5 rounded-md border px-2 py-1 text-[11px] whitespace-nowrap opacity-0 shadow-xl transition-all duration-150 group-focus-within:translate-y-0 group-focus-within:opacity-100 group-hover:translate-y-0 group-hover:opacity-100"
                    >
                      Coming soon
                    </span>
                  ) : null}
                </div>
              );
            })}
          </div>
        </div>
      </div>

      {/* Right: Project folder switcher + pane toggles */}
      <div className="flex min-w-0 shrink-0 items-center gap-2.5" style={NO_DRAG}>
        <ProjectSwitcher
          folder={folder}
          host={host}
          folderLabel={folderLabel}
          recents={recents}
          opening={opening}
          isMac={isMac}
          onOpenFolder={onOpenFolder}
          onOpenRemote={onOpenRemote}
          onOpenRecent={onOpenRecent}
        />

        <span aria-hidden="true" className="bg-om-border/80 h-4 w-px shrink-0" />

        <div className="flex shrink-0 items-center gap-1.5">
          <button
            type="button"
            onClick={onToggleSidebar}
            disabled={!folder}
            title={sidebarCollapsed ? "Show sidebar" : "Hide sidebar"}
            aria-label={sidebarCollapsed ? "Show sidebar" : "Hide sidebar"}
            aria-pressed={!sidebarCollapsed}
            className={`border-om-border flex size-7 items-center justify-center rounded-md border transition-colors disabled:cursor-default disabled:opacity-40 disabled:hover:text-om-muted ${
              sidebarCollapsed
                ? "bg-om-bg text-om-muted hover:text-om-text"
                : "bg-om-raised text-om-text"
            }`}
          >
            <SidebarIcon className="size-4" filled={!sidebarCollapsed} />
          </button>
          <button
            type="button"
            onClick={onToggleSource}
            disabled={!folder}
            title={sourceOpen ? "Hide source pane" : "Show source pane"}
            aria-label={sourceOpen ? "Hide source pane" : "Show source pane"}
            aria-pressed={sourceOpen}
            className={`border-om-border flex size-7 items-center justify-center rounded-md border transition-colors disabled:cursor-default disabled:opacity-40 disabled:hover:text-om-muted ${
              sourceOpen
                ? "bg-om-raised text-om-text"
                : "bg-om-bg text-om-muted hover:text-om-text"
            }`}
          >
            <SidebarRightIcon className="size-4" filled={sourceOpen} />
          </button>
        </div>
      </div>
    </header>
  );
}
