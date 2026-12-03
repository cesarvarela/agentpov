import { readFile, stat } from "node:fs/promises";
import { homedir, userInfo } from "node:os";
import { createNodeFileSystem, type FileSystemReader } from "@agentpov/core";

import {
  READ_FILE_MAX_BYTES,
  type FileNode,
  type ReadFileResult,
} from "../shared/ipc";
import {
  decode,
  parseEntries,
  RemoteHost,
  type RemoteInfo,
  type RemoteOp,
} from "./ssh/session";
import { buildTree, listTree, MAX_DEPTH } from "./tree";

/** Where a window's project lives: this machine or one SSH host. */
export interface Backend {
  /** SSH host, or null for the local filesystem. */
  host: string | null;
  homeDir: string;
  platform: NodeJS.Platform;
  /** OS username on this backend (used for `{user}` expansion). */
  user?: string;
  fs: FileSystemReader;
  clearCache?(): void;
  listTree(folder: string): Promise<FileNode>;
  readFile(path: string): Promise<ReadFileResult>;
}

function localUsername(): string | undefined {
  try {
    return userInfo().username || process.env["USER"] || process.env["USERNAME"] || undefined;
  } catch {
    return process.env["USER"] || process.env["USERNAME"] || undefined;
  }
}

export const localBackend: Backend = {
  host: null,
  homeDir: homedir(),
  platform: process.platform,
  user: localUsername(),
  fs: createNodeFileSystem(),
  listTree,
  async readFile(path) {
    const info = await stat(path);
    if (!info.isFile()) throw new Error(`Not a file: ${path}`);

    const buffer = await readFile(path);
    const truncated = buffer.byteLength > READ_FILE_MAX_BYTES;
    const slice = truncated ? buffer.subarray(0, READ_FILE_MAX_BYTES) : buffer;

    return {
      path,
      content: slice.toString("utf8"),
      bytes: info.size,
      truncated,
    };
  },
};

/** A read-loop request made on behalf of one window, so ssh prompts reach it. */
type Request = (op: RemoteOp, path: string, cached?: boolean) => Promise<string[] | null>;

function remoteFileSystem(request: Request): FileSystemReader {
  return {
    async readFile(path) {
      const fields = await request("read", path);
      return fields ? decode(fields[0]) : null;
    },
    async readDir(path) {
      const fields = await request("list", path);
      if (!fields) return null;
      return parseEntries(fields[0]).map((entry) => ({
        name: entry.path.slice(entry.path.lastIndexOf("/") + 1),
        isDirectory: entry.isDirectory,
      }));
    },
    async fileSize(path) {
      const fields = await request("size", path);
      return fields ? Number(fields[0]) : null;
    },
  };
}

function remoteBackend(remote: RemoteHost, info: RemoteInfo, windowId: number): Backend {
  const request: Request = (op, path, cached = true) =>
    remote.request(op, path, { cached, windowId });
  return {
    host: remote.host,
    homeDir: info.homeDir,
    platform: info.platform,
    ...(info.user ? { user: info.user } : {}),
    fs: remoteFileSystem(request),
    clearCache: () => remote.clearCache(),
    async listTree(folder) {
      const fields = await request("tree", folder, false);
      if (!fields) throw new Error(`Not a folder on ${remote.host}: ${folder}`);
      return buildTree(folder, parseEntries(fields[0]), MAX_DEPTH);
    },
    async readFile(path) {
      const fields = await request("head", path);
      if (!fields) throw new Error(`Not a file on ${remote.host}: ${path}`);
      const bytes = Number(fields[0]);
      return {
        path,
        content: decode(fields[1]),
        bytes,
        truncated: bytes > READ_FILE_MAX_BYTES,
      };
    },
  };
}

const hosts = new Map<string, RemoteHost>();
const windows = new Map<number, Backend>();

function remoteHost(host: string): RemoteHost {
  let remote = hosts.get(host);
  if (!remote) {
    remote = new RemoteHost(host);
    hosts.set(host, remote);
  }
  return remote;
}

/** The backend serving a window (keyed by webContents id); local by default. */
export function backendFor(windowId: number): Backend {
  return windows.get(windowId) ?? localBackend;
}

/** Back to the local filesystem, after opening a local folder or closing the window. */
export function resetToLocal(windowId: number): void {
  windows.delete(windowId);
}

/** Connects to `host`, authenticating through the askpass bridge if needed. */
export async function connectRemote(host: string, windowId: number): Promise<RemoteInfo> {
  const remote = remoteHost(host);
  try {
    return await remote.connect(windowId);
  } catch (error) {
    hosts.delete(host);
    throw error;
  }
}

/** `~` and `~/…` expanded to the remote home, trailing slashes dropped. */
function absoluteRemotePath(folder: string, homeDir: string): string {
  let path = folder.trim();
  if (path === "~") path = homeDir;
  else if (path.startsWith("~/")) path = `${homeDir}/${path.slice(2)}`;
  if (!path.startsWith("/")) throw new Error("Use an absolute path or one starting with ~/");
  return path.length > 1 ? path.replace(/\/+$/, "") || "/" : path;
}

/** Names of the folders directly inside `folder` on `host`, for the folder browser. */
export async function listRemoteDirs(
  windowId: number,
  host: string,
  folder: string,
): Promise<string[]> {
  const remote = remoteHost(host);
  const info = await remote.connect(windowId);
  const path = absoluteRemotePath(folder, info.homeDir);
  const fields = await remote.request("list", path, { windowId });
  if (!fields) throw new Error(`No folder at ${path} on ${host}`);
  return parseEntries(fields[0])
    .filter((entry) => entry.isDirectory)
    .map((entry) => entry.path.slice(entry.path.lastIndexOf("/") + 1));
}

/**
 * Points a window at `folder` on `host`. `~` and `~/…` expand to the remote
 * home; the returned path is absolute.
 */
export async function openRemote(
  windowId: number,
  host: string,
  folder: string,
): Promise<RemoteInfo & { folder: string }> {
  const remote = remoteHost(host);
  const info = await remote.connect(windowId);
  const path = absoluteRemotePath(folder, info.homeDir);

  if (!(await remote.request("isdir", path, { cached: false, windowId }))) {
    throw new Error(`No folder at ${path} on ${host}`);
  }
  windows.set(windowId, remoteBackend(remote, info, windowId));
  return { ...info, folder: path };
}

export function closeAllRemotes(): void {
  for (const remote of hosts.values()) remote.close();
  hosts.clear();
}
