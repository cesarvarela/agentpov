import { AGENTS } from "@agentpov/ui";

import { FolderIcon, LogoIcon, ServerIcon } from "./Icons";
import { RecentRow } from "./ProjectSwitcher";
import type { RecentProject } from "../lib/recents";

interface WelcomeScreenProps {
  appName: string;
  isMac: boolean;
  recents: RecentProject[];
  opening: boolean;
  error: string | null;
  onOpenFolder: () => void;
  onOpenRemote: () => void;
  onOpenRecent: (entry: RecentProject) => void;
}

export function WelcomeScreen({
  appName,
  isMac,
  recents,
  opening,
  error,
  onOpenFolder,
  onOpenRemote,
  onOpenRecent,
}: WelcomeScreenProps) {
  const openFolderShortcut = isMac ? "⌘O" : "Ctrl+O";
  const openRemoteShortcut = isMac ? "⇧⌘O" : "Ctrl+Shift+O";

  return (
    <main className="relative flex flex-1 flex-col items-center justify-between overflow-hidden px-8 py-10">
      {/* Subtle radial dot grid + multi-agent iridescent aurora behind the hero */}
      <div
        aria-hidden="true"
        className="om-dot-grid pointer-events-none absolute inset-0 opacity-45 [mask-image:radial-gradient(ellipse_55%_55%_at_50%_46%,black_15%,transparent_100%)]"
      />
      <div
        aria-hidden="true"
        className="om-prism-aurora pointer-events-none absolute top-1/2 left-1/2 h-[420px] w-[620px] -translate-x-1/2 -translate-y-1/2 rounded-full opacity-75 blur-3xl"
      />

      <div aria-hidden="true" className="h-4 shrink-0" />

      <div className="relative flex w-full max-w-[440px] flex-col items-center gap-6 text-center">
        {/* Brand emblem + wordmark */}
        <div className="flex flex-col items-center gap-3.5">
          <div className="om-prism-border relative flex size-[72px] items-center justify-center rounded-[19px] p-px shadow-2xl shadow-black/50">
            <div className="from-om-raised to-om-panel flex size-full items-center justify-center rounded-[18px] bg-gradient-to-b">
              <LogoIcon className="size-12" />
            </div>
          </div>

          <div className="flex flex-col items-center gap-2">
            <h1 className="text-om-text text-[28px] leading-tight font-bold tracking-[-0.03em]">
              {appName}
            </h1>
            <p className="text-om-muted text-[13px]">
              See your project from your agent&rsquo;s point of view.
            </p>
            <div className="flex flex-wrap items-center justify-center gap-x-4 gap-y-1.5 pt-1 select-none">
              {AGENTS.map((agent) => {
                const Logo = agent.Logo;
                return (
                  <span key={agent.id} className="group relative inline-flex">
                    <span
                      className={`inline-flex items-center gap-1.5 text-[11px] ${
                        agent.supported
                          ? "text-om-text font-medium"
                          : "text-om-muted opacity-55 transition-opacity group-hover:opacity-85"
                      }`}
                    >
                      {Logo ? (
                        <Logo
                          className={`size-3.5 shrink-0 ${agent.colorClass ?? ""}`}
                        />
                      ) : null}
                      <span>{agent.name}</span>
                    </span>
                    {!agent.supported ? (
                      <span
                        role="tooltip"
                        className="border-om-border bg-om-panel text-om-muted pointer-events-none absolute top-[calc(100%+6px)] left-1/2 z-50 -translate-x-1/2 -translate-y-0.5 rounded-md border px-2 py-0.5 text-[10px] whitespace-nowrap opacity-0 shadow-xl transition-all duration-150 group-hover:translate-y-0 group-hover:opacity-100"
                      >
                        Coming soon
                      </span>
                    ) : null}
                  </span>
                );
              })}
            </div>
          </div>
        </div>

        {/* Primary actions */}
        <div className="grid w-full grid-cols-2 gap-2.5 text-left">
          <button
            type="button"
            disabled={opening}
            onClick={onOpenFolder}
            className="border-om-border bg-om-panel/90 hover:border-om-amber-border hover:bg-om-raised group flex cursor-pointer flex-col gap-3 rounded-xl border p-3.5 transition-all focus-visible:ring-2 focus-visible:ring-om-amber focus-visible:outline-none disabled:cursor-default disabled:opacity-60"
          >
            <div className="flex w-full items-center justify-between">
              <span className="bg-om-amber-bg border-om-amber-border text-om-amber flex size-7 items-center justify-center rounded-md border">
                <FolderIcon className="size-3.5" />
              </span>
              <kbd className="border-om-border bg-om-bg text-om-muted rounded-[4px] border px-1.5 py-0.5 font-mono text-[10px]">
                {openFolderShortcut}
              </kbd>
            </div>
            <div className="flex flex-col gap-0.5">
              <span className="text-om-text text-[13px] font-medium">
                Open folder
              </span>
              <span className="text-om-muted text-[11px]">
                Local project directory
              </span>
            </div>
          </button>

          <button
            type="button"
            disabled={opening}
            onClick={onOpenRemote}
            className="border-om-border bg-om-panel/90 hover:border-om-teal-border hover:bg-om-raised group flex cursor-pointer flex-col gap-3 rounded-xl border p-3.5 transition-all focus-visible:ring-2 focus-visible:ring-om-teal focus-visible:outline-none disabled:cursor-default disabled:opacity-60"
          >
            <div className="flex w-full items-center justify-between">
              <span className="bg-om-teal-bg border-om-teal-border text-om-teal flex size-7 items-center justify-center rounded-md border">
                <ServerIcon className="size-3.5" />
              </span>
              <kbd className="border-om-border bg-om-bg text-om-muted rounded-[4px] border px-1.5 py-0.5 font-mono text-[10px]">
                {openRemoteShortcut}
              </kbd>
            </div>
            <div className="flex flex-col gap-0.5">
              <span className="text-om-text text-[13px] font-medium">
                Open over SSH
              </span>
              <span className="text-om-muted text-[11px]">
                Remote host repository
              </span>
            </div>
          </button>
        </div>

        {opening ? (
          <p className="text-om-muted animate-pulse text-xs">Opening…</p>
        ) : error ? (
          <p className="text-om-deny max-w-md font-mono text-[11px]">{error}</p>
        ) : null}

        {/* Recent projects */}
        {recents.length > 0 ? (
          <section className="border-om-border bg-om-panel/90 flex w-full flex-col overflow-hidden rounded-xl border text-left">
            <div className="border-om-border text-om-muted border-b px-3 py-1.5 text-[10px] font-medium tracking-wider uppercase">
              Recent
            </div>
            <div className="flex flex-col p-1">
              {recents.slice(0, 6).map((entry) => (
                <button
                  key={`${entry.host ?? ""}\t${entry.path}`}
                  type="button"
                  disabled={opening}
                  onClick={() => onOpenRecent(entry)}
                  className="hover:bg-om-raised flex w-full cursor-pointer items-center gap-2 rounded-md px-2 py-1.5 transition-colors disabled:cursor-default disabled:opacity-60"
                >
                  <RecentRow entry={entry} />
                </button>
              ))}
            </div>
          </section>
        ) : null}
      </div>

      {/* Quiet runtime metadata */}
      <p className="text-om-muted/65 relative font-mono text-[11px]">
        electron {window.agentpov?.versions.electron ?? "—"} · chrome{" "}
        {window.agentpov?.versions.chrome ?? "—"} · node{" "}
        {window.agentpov?.versions.node ?? "—"}
      </p>
    </main>
  );
}
