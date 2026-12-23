import { stat } from "node:fs/promises";
import { join } from "node:path";
import { app, BrowserWindow, dialog, ipcMain, shell, webContents } from "electron";
import {
  providerFor,
  resolveAgentContext,
  type AgentContext,
  type AgentId,
} from "@agentpov/core";

import type {
  FileNode,
  ReadFileResult,
  RemoteInfo,
  SshPrompt,
  TargetKind,
} from "../shared/ipc";
import {
  backendFor,
  closeAllRemotes,
  connectRemote,
  listRemoteDirs,
  openRemote,
  resetToLocal,
} from "./backends";
import { isWebUrl, openAsText, runProgram } from "./open";
import { startAskpass, stopAskpass } from "./ssh/askpass";
import { listSshHosts } from "./ssh/config";
import { PromptBroker } from "./ssh/prompts";

const isDev = !app.isPackaged;

// Electron logs every rejected ipcMain.handle call with console.error. When the
// terminal that launched the app is gone, stdout/stderr are closed pipes and
// that write throws EPIPE as an uncaught exception, so a plain "No folder"
// error turned into a crash dialog. Losing the log line is fine.
for (const stream of [process.stdout, process.stderr]) {
  stream.on("error", (error: NodeJS.ErrnoException) => {
    if (error.code !== "EPIPE") throw error;
  });
}

// Dev builds take the checkout's name and data folder from scripts/dev-app.mjs
// ("agentpov (<worktree>)"), so several can run beside the installed app.
if (isDev) {
  if (process.env["AGENTPOV_APP_NAME"]) app.setName(process.env["AGENTPOV_APP_NAME"]);
  if (process.env["AGENTPOV_DATA_DIR"]) app.setPath("userData", process.env["AGENTPOV_DATA_DIR"]);
}

// Hidden mode, for scripts/app-check.mjs: the app runs and renders without ever
// showing a window, a Dock icon or taking focus, so the user can keep working.
// The window is never shown and isn't throttled in the background, so timers,
// requestAnimationFrame and layout keep running for the checks.
const hidden = process.env["AGENTPOV_HIDDEN"] === "1";
if (hidden) app.dock?.hide();

function createWindow(): BrowserWindow {
  const window = new BrowserWindow({
    width: 1440,
    height: 900,
    minWidth: 960,
    minHeight: 640,
    show: false,
    backgroundColor: "#101216",
    titleBarStyle: process.platform === "darwin" ? "hiddenInset" : "default",
    trafficLightPosition: { x: 20, y: 22 },
    webPreferences: {
      preload: join(__dirname, "../preload/index.js"),
      sandbox: false,
      contextIsolation: true,
      nodeIntegration: false,
      ...(hidden ? { backgroundThrottling: false } : {}),
    },
  });

  if (!hidden) window.once("ready-to-show", () => window.show());

  const contentsId = window.webContents.id;
  window.on("closed", () => resetToLocal(contentsId));

  window.webContents.setWindowOpenHandler(({ url }) => {
    if (isWebUrl(url)) void shell.openExternal(url);
    return { action: "deny" };
  });
  // The app is one page: nothing in a rendered file may navigate it away.
  window.webContents.on("will-navigate", (event) => {
    const page = (url: string) => url.replace(/#.*$/, "");
    if (page(event.url) !== page(window.webContents.getURL())) event.preventDefault();
  });

  const devServerUrl = process.env["ELECTRON_RENDERER_URL"];
  if (isDev && devServerUrl) {
    void window.loadURL(devServerUrl);
  } else {
    void window.loadFile(join(__dirname, "../renderer/index.html"));
  }

  return window;
}

app.whenReady().then(() => {
  // Packaged builds get build/icon.icns from electron-builder; dev runs inside
  // the stock Electron.app, so swap its dock icon for ours.
  if (isDev && !hidden) app.dock?.setIcon(join(__dirname, "../../build/icon.png"));

  ipcMain.handle("app:getName", () => "agentpov");

  ipcMain.handle("dialog:openFolder", async (event): Promise<string | null> => {
    const win = BrowserWindow.fromWebContents(event.sender);
    const result = win
      ? await dialog.showOpenDialog(win, { properties: ["openDirectory"] })
      : await dialog.showOpenDialog({ properties: ["openDirectory"] });
    if (result.canceled || result.filePaths.length === 0) return null;
    resetToLocal(event.sender.id);
    return result.filePaths[0] ?? null;
  });

  ipcMain.handle(
    "fs:openLocal",
    async (event, folder: string): Promise<string> => {
      const info = await stat(folder).catch(() => null);
      if (!info?.isDirectory()) throw new Error(`No folder at ${folder}`);
      resetToLocal(event.sender.id);
      return folder;
    },
  );

  ipcMain.handle("ssh:listHosts", (): Promise<string[]> => listSshHosts());

  ipcMain.handle(
    "ssh:connect",
    (event, host: string): Promise<RemoteInfo> => connectRemote(host, event.sender.id),
  );

  ipcMain.handle(
    "ssh:listDirs",
    (event, host: string, folder: string): Promise<string[]> =>
      listRemoteDirs(event.sender.id, host, folder),
  );

  ipcMain.handle(
    "ssh:openFolder",
    (event, host: string, folder: string): Promise<RemoteInfo & { folder: string }> =>
      openRemote(event.sender.id, host, folder),
  );

  const prompts = new PromptBroker();

  ipcMain.handle("ssh:answer", (_event, id: number, value: string | null) =>
    prompts.answer(id, value),
  );

  // Prompts go to the window that started the connection, else the focused one.
  startAskpass((prompt: SshPrompt, windowId) => {
    const requester = windowId === null ? undefined : webContents.fromId(windowId);
    const target =
      (requester && !requester.isDestroyed() ? requester : undefined) ??
      (BrowserWindow.getFocusedWindow() ?? BrowserWindow.getAllWindows()[0])?.webContents;
    return prompts.ask(target, prompt);
  });

  ipcMain.handle(
    "fs:listTree",
    (event, folder: string): Promise<FileNode> =>
      backendFor(event.sender.id).listTree(folder),
  );

  ipcMain.handle(
    "context:resolve",
    (
      event,
      folder: string,
      target: string,
      targetKind: TargetKind = "file",
      agent: AgentId,
      session: unknown = undefined,
      refresh = false,
    ): Promise<AgentContext> => {
      const backend = backendFor(event.sender.id);
      const provider = providerFor(agent as string);
      // Each provider picks the environment variables it honours.
      // Only this machine's env is known, so a remote host gets none.
      const fromEnv = provider?.optionsFromEnv(process.env, {
        remote: Boolean(backend.host),
      });
      // What the provider's own screen set for this session, read by the
      // provider: the shell passes it on without looking inside.
      const fromSession = provider?.optionsFromSession?.(session);
      if (refresh) backend.clearCache?.();
      return resolveAgentContext(agent, folder, target, {
        ...fromSession,
        fs: backend.fs,
        homeDir: backend.homeDir,
        platform: backend.platform,
        targetKind,
        ...(backend.user ? { user: backend.user } : {}),
        ...fromEnv,
      });
    },
  );

  ipcMain.handle(
    "fs:readFile",
    (event, path: string): Promise<ReadFileResult> =>
      backendFor(event.sender.id).readFile(path),
  );

  ipcMain.handle(
    "shell:openInEditor",
    async (event, path: string): Promise<string> => {
      const { host } = backendFor(event.sender.id);
      if (host) return `${path} is on ${host}`;
      return openAsText(path, {
        platform: process.platform,
        run: runProgram,
        reveal: (file) => shell.showItemInFolder(file),
      });
    },
  );

  createWindow();

  app.on("activate", () => {
    if (!hidden && BrowserWindow.getAllWindows().length === 0) createWindow();
  });
});

app.on("will-quit", () => {
  closeAllRemotes();
  stopAskpass();
});

app.on("window-all-closed", () => {
  if (process.platform !== "darwin") app.quit();
});
