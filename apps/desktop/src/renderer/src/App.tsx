import { lazy, Suspense, useCallback, useEffect, useState } from "react";
import { Allotment, LayoutPriority } from "allotment";
import { providerIds } from "@agentpov/core/files";
import { AGENTS, Button } from "@agentpov/ui";

import { isSelectableAgent } from "./lib/agents";

import { FileTree } from "./components/FileTree";
import { RemoteDialog } from "./components/RemoteDialog";
import { SourcePane, SourcePaneEmpty } from "./components/SourcePane";
import { SshPromptDialog } from "./components/SshPromptDialog";
import { TopBar } from "./components/TopBar";
import { WelcomeScreen } from "./components/WelcomeScreen";
import { useProject } from "./hooks/useProject";
import { usePanePersistence } from "./hooks/usePanePersistence";
import {
  SIDEBAR_MAX_WIDTH,
  SIDEBAR_MIN_WIDTH,
  useSidebar,
} from "./hooks/useSidebar";
import { useSource } from "./hooks/useSource";
import { ProviderScreen } from "./screens/registry";
import { compactPath } from "./lib/paths";

const isMac = window.agentpov?.platform === "darwin";

/** Dev-only: every provider's screen side by side (see dev/Gallery.tsx). */
const Gallery = import.meta.env.DEV ? lazy(() => import("./dev/Gallery")) : null;
const GALLERY_HASH = "#gallery";

const SOURCE_DEFAULT_WIDTH = 480;
const SOURCE_MIN_WIDTH = 320;
const SOURCE_MAX_WIDTH = 900;

/** True while the user is typing somewhere, so Escape belongs to that field. */
function typingInField(): boolean {
  const active = document.activeElement;
  if (!(active instanceof HTMLElement)) return false;
  if (active.isContentEditable) return true;
  const tag = active.tagName;
  return tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT";
}

export default function App() {
  const [appName, setAppName] = useState("agentpov");
  const project = useProject();
  const { homeDir } = project;
  const [remoteOpen, setRemoteOpen] = useState(false);
  const closeRemote = useCallback(() => setRemoteOpen(false), []);
  const sidebar = useSidebar();
  const {
    source,
    open: sourceOpen,
    openSource,
    closeSource,
    reset: resetSource,
    toggle: toggleSource,
    canGoBack,
    canGoForward,
    goBack,
    goForward,
  } = useSource();
  const sourcePane = usePanePersistence("source", {
    defaultWidth: SOURCE_DEFAULT_WIDTH,
    minWidth: SOURCE_MIN_WIDTH,
    maxWidth: SOURCE_MAX_WIDTH,
  });

  useEffect(() => {
    window.agentpov
      ?.getAppName()
      .then(setAppName)
      .catch(() => {});
  }, []);

  const { collapsed, recordWidth, setCollapsed } = sidebar;
  const recordSourceWidth = sourcePane.recordWidth;

  const handleSizesChange = useCallback(
    (sizes: number[]) => {
      const width = sizes[0];
      if (!collapsed && width !== undefined) recordWidth(width);
      const sourceWidth = sizes[2];
      if (sourceOpen && sourceWidth !== undefined) {
        recordSourceWidth(sourceWidth);
      }
    },
    [collapsed, recordWidth, recordSourceWidth, sourceOpen],
  );

  /** Fired when a drag past the minimum snaps a side pane shut. */
  const handleVisibleChange = useCallback(
    (index: number, visible: boolean) => {
      if (index === 0) setCollapsed(!visible);
      else if (index === 2 && !visible) closeSource();
    },
    [closeSource, setCollapsed],
  );

  /** Escape closes the source pane, unless the user is typing in a field. */
  useEffect(() => {
    if (!sourceOpen) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== "Escape" || event.defaultPrevented) return;
      if (typingInField()) return;
      closeSource();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [closeSource, sourceOpen]);

  /** Cmd/Ctrl+[ and Cmd/Ctrl+] walk the source pane's history. */
  useEffect(() => {
    if (!sourceOpen) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.defaultPrevented) return;
      if (!(isMac ? event.metaKey : event.ctrlKey)) return;
      if (event.key !== "[" && event.key !== "]") return;
      if (typingInField()) return;
      event.preventDefault();
      if (event.key === "[") goBack();
      else goForward();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [goBack, goForward, sourceOpen]);

  const { folder, openFolder, setAgent } = project;

  /** Cmd/Ctrl+O opens a local folder, with Shift a folder over SSH. */
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.defaultPrevented) return;
      if (!(isMac ? event.metaKey : event.ctrlKey)) return;
      if (event.key.toLowerCase() !== "o") return;
      event.preventDefault();
      if (event.shiftKey) setRemoteOpen(true);
      else void openFolder();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [openFolder]);

  /** Cmd/Ctrl+1..N switches between supported agent POVs while a folder is open. */
  useEffect(() => {
    if (!folder) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.defaultPrevented || event.shiftKey || event.altKey) return;
      if (!(isMac ? event.metaKey : event.ctrlKey)) return;
      if (typingInField()) return;
      const index = Number(event.key) - 1;
      if (!Number.isInteger(index) || index < 0 || index >= providerIds.length) return;
      const next = providerIds[index];
      if (!isSelectableAgent(next)) return;
      event.preventDefault();
      setAgent(next);
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [folder, setAgent]);

  /**
   * Another project drops the source pane and its history: those paths belong
   * to the previous folder, possibly on another machine.
   */
  useEffect(() => {
    resetSource();
  }, [folder, project.host, project.agent, resetSource]);

  /** Opening a folder always reveals the tree, even if it was collapsed before. */
  useEffect(() => {
    if (folder) setCollapsed(false);
  }, [folder, setCollapsed]);

  /** Dev-only: `#gallery` or Cmd/Ctrl+Shift+G opens the gallery; Escape closes it. */
  const [galleryOpen, setGalleryOpen] = useState(
    () => import.meta.env.DEV && window.location.hash === GALLERY_HASH,
  );
  const closeGallery = useCallback(() => {
    setGalleryOpen(false);
    if (window.location.hash === GALLERY_HASH) {
      window.history.replaceState(null, "", window.location.pathname + window.location.search);
    }
  }, []);
  useEffect(() => {
    if (!import.meta.env.DEV) return;
    const onHash = () => setGalleryOpen(window.location.hash === GALLERY_HASH);
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.defaultPrevented || typingInField()) return;
      if (event.key === "Escape" && galleryOpen) {
        event.preventDefault();
        closeGallery();
        return;
      }
      if (!(isMac ? event.metaKey : event.ctrlKey) || !event.shiftKey) return;
      if (event.key.toLowerCase() !== "g") return;
      event.preventDefault();
      if (galleryOpen) closeGallery();
      else setGalleryOpen(true);
    };
    window.addEventListener("hashchange", onHash);
    window.addEventListener("keydown", onKeyDown);
    return () => {
      window.removeEventListener("hashchange", onHash);
      window.removeEventListener("keydown", onKeyDown);
    };
  }, [closeGallery, galleryOpen]);

  const activeAgentMeta = AGENTS.find((entry) => entry.id === project.agent);
  const agentDotClass = activeAgentMeta?.dotClass ?? "bg-om-orange";

  return (
    <div className="bg-background text-foreground flex h-full flex-col">
      <TopBar
        agent={project.agent}
        onSelectAgent={project.setAgent}
        appName={appName}
        folder={folder}
        host={project.host}
        folderLabel={folder ? compactPath(folder, homeDir) : ""}
        recents={project.recents}
        opening={project.opening}
        isMac={isMac}
        sidebarCollapsed={sidebar.collapsed}
        sourceOpen={sourceOpen}
        onOpenFolder={() => void project.openFolder()}
        onOpenRemote={() => setRemoteOpen(true)}
        onOpenRecent={(entry) => void project.openRecent(entry)}
        onGoHome={project.closeFolder}
        onToggleSidebar={sidebar.toggle}
        onToggleSource={toggleSource}
      />

      {folder ? (
        <div className="flex min-h-0 flex-1">

          <div className="min-w-0 flex-1">
            <Allotment
              proportionalLayout={false}
              onChange={handleSizesChange}
              onVisibleChange={handleVisibleChange}
            >
              <Allotment.Pane
                preferredSize={sidebar.initialWidth}
                minSize={SIDEBAR_MIN_WIDTH}
                maxSize={SIDEBAR_MAX_WIDTH}
                snap
                visible={!sidebar.collapsed}
              >
                <FileTree
                  folder={folder}
                  tree={project.tree}
                  selected={project.target?.path ?? null}
                  expanded={project.expanded}
                  agentDotClass={agentDotClass}
                  onSelect={project.select}
                  onToggleDir={project.toggleDir}
                />
              </Allotment.Pane>

              <Allotment.Pane priority={LayoutPriority.High}>
                <main className="flex h-full min-w-0 flex-col overflow-hidden">
                  {project.error ? (
                    <div className="text-om-deny border-om-border border-b px-5 py-2 text-[11px]">
                      {project.error}
                    </div>
                  ) : null}
                  {!project.context && project.loading ? (
                    <div className="flex flex-1 flex-col items-center justify-center gap-2 px-8 text-center">
                      <p className="text-om-text animate-pulse text-sm">
                        {project.host
                          ? `Reading agent context from ${project.host}…`
                          : "Reading agent context…"}
                      </p>
                      <p className="text-om-muted max-w-sm text-xs">
                        Instructions, memory, settings, hooks, skills and MCP servers.
                      </p>
                    </div>
                  ) : !project.context ? (
                    <div className="flex flex-1 flex-col items-center justify-center gap-3 px-8 text-center">
                      <p className="text-om-text text-sm">Couldn’t read the agent context.</p>
                      <Button variant="outline" size="sm" onClick={project.refresh}>
                        Try again
                      </Button>
                    </div>
                  ) : (
                    <ProviderScreen
                      context={project.context}
                      detail={project.detail}
                      folder={folder}
                      target={project.contextTarget}
                      homeDir={homeDir}
                      loading={project.loading}
                      activeSourceKey={source?.key ?? null}
                      onOpenSource={openSource}
                      session={project.session}
                      onSessionChange={project.setSession}
                      onRefresh={project.refresh}
                    />
                  )}
                </main>
              </Allotment.Pane>

              <Allotment.Pane
                preferredSize={sourcePane.initialWidth}
                minSize={SOURCE_MIN_WIDTH}
                maxSize={SOURCE_MAX_WIDTH}
                snap
                visible={sourceOpen}
              >
                {source ? (
                  <SourcePane
                    remote={project.host !== null}
                    agent={project.agent}
                    source={source}
                    folder={folder}
                    homeDir={homeDir}
                    onOpenPath={(path, line) =>
                      openSource({
                        key: `path:${path}`,
                        path,
                        ...(line === undefined ? {} : { line }),
                      })
                    }
                    canGoBack={canGoBack}
                    canGoForward={canGoForward}
                    onBack={goBack}
                    onForward={goForward}
                  />
                ) : (
                  <SourcePaneEmpty />
                )}
              </Allotment.Pane>
            </Allotment>
          </div>
        </div>
      ) : (
        <WelcomeScreen
          appName={appName}
          isMac={isMac}
          recents={project.recents}
          opening={project.opening}
          error={project.error}
          onOpenFolder={() => void project.openFolder()}
          onOpenRemote={() => setRemoteOpen(true)}
          onOpenRecent={(entry) => void project.openRecent(entry)}
        />
      )}

      {remoteOpen ? (
        <RemoteDialog
          recents={project.recents}
          onOpen={project.openRemote}
          onClose={closeRemote}
        />
      ) : null}
      <SshPromptDialog />
      {Gallery && galleryOpen && folder && project.target ? (
        <Suspense fallback={null}>
          <Gallery
            folder={folder}
            target={project.target}
            homeDir={homeDir}
            onClose={closeGallery}
          />
        </Suspense>
      ) : null}
    </div>
  );
}
