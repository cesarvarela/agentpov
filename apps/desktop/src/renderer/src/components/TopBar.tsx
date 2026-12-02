import type { CSSProperties } from "react";
import type { AgentId } from "@agentpov/core";

import type { RecentProject } from "../lib/recents";
import { AgentSwitcher } from "./AgentSwitcher";
import {
  BreadcrumbSlashIcon,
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
  onGoHome: () => void;
  onToggleSidebar: () => void;
  onToggleSource: () => void;
}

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
  onGoHome,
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
      className="border-om-border bg-om-panel relative flex h-[56px] shrink-0 items-center gap-3 border-b px-4"
      style={{ ...DRAG, paddingLeft: isMac ? 92 : 16 }}
    >
      <div
        aria-hidden="true"
        className="om-prism-hairline pointer-events-none absolute inset-x-0 bottom-0 h-px opacity-75"
      />

      {/* Left: Unified 3-segment breadcrumb (agentpov / agent / project) */}
      <nav
        aria-label="Context path"
        className="flex min-w-0 items-center gap-2"
      >
        <div className="flex shrink-0 items-center gap-3.5">
          {isMac ? (
            <span
              aria-hidden="true"
              className="bg-om-border h-5 w-px shrink-0"
            />
          ) : null}
          <button
            type="button"
            onClick={onGoHome}
            title="Home"
            aria-label={`${appName} home`}
            style={NO_DRAG}
            className="group relative flex cursor-pointer items-center gap-2.5 rounded-lg py-1"
          >
            <span
              aria-hidden="true"
              className="pointer-events-none absolute -left-1 size-10 rounded-full opacity-0 blur-md transition-opacity duration-200 group-hover:opacity-40 group-focus-visible:opacity-40"
              style={{ background: "var(--om-prism)" }}
            />
            <LogoIcon className="relative size-[38px] shrink-0" />
            <span className="text-om-text relative text-[19px] leading-none font-bold tracking-[-0.03em]">
              {appName}
            </span>
          </button>
        </div>

        <BreadcrumbSlashIcon className="text-om-muted/40 ml-0.5 shrink-0" />

        <AgentSwitcher
          agent={selectedAgent}
          isMac={isMac}
          onSelectAgent={onSelectAgent}
        />

        <BreadcrumbSlashIcon className="text-om-muted/40 shrink-0" />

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
      </nav>

      {/* Right: Pane toggles (empty center stays draggable) */}
      <div className="ml-auto flex shrink-0 items-center gap-1.5" style={NO_DRAG}>
        <button
          type="button"
          onClick={onToggleSidebar}
          disabled={!folder}
          title={sidebarCollapsed ? "Show sidebar" : "Hide sidebar"}
          aria-label={sidebarCollapsed ? "Show sidebar" : "Hide sidebar"}
          aria-pressed={!sidebarCollapsed}
          className={`border-om-border flex size-8 items-center justify-center rounded-md border transition-colors disabled:cursor-default disabled:opacity-40 disabled:hover:text-om-muted ${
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
          className={`border-om-border flex size-8 items-center justify-center rounded-md border transition-colors disabled:cursor-default disabled:opacity-40 disabled:hover:text-om-muted ${
            sourceOpen
              ? "bg-om-raised text-om-text"
              : "bg-om-bg text-om-muted hover:text-om-text"
          }`}
        >
          <SidebarRightIcon className="size-4" filled={sourceOpen} />
        </button>
      </div>
    </header>
  );
}
