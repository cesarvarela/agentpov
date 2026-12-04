import { pathFor, tidy, toAbsolute, type PathApi } from "./paths.js";
import { type FileSystemReader, type TargetKind } from "../providers/claude-code/types.js";

/**
 * What every provider's collectors share while one resolution runs. Each
 * provider extends it with the directories and switches only it reads.
 */
export interface BaseRun {
  fs: FileSystemReader;
  p: PathApi;
  platform: NodeJS.Platform;
  homeDir: string;
  /** Absolute, normalised project folder. */
  folder: string;
  /** Absolute, normalised target: a file, or a directory when `targetKind` says so. */
  file: string;
  /** Whether `file` is a file or a directory. */
  targetKind: TargetKind;
  /**
   * Nearest directory at or above `folder` holding a `.git` directory or file
   * (a worktree's root, for a worktree); `null` outside a repository.
   */
  gitRoot: string | null;
  /**
   * The main checkout's root: `gitRoot`, except in a linked worktree, where it
   * is the checkout the worktree belongs to. `folder` outside a repository.
   */
  repoRoot: string;
  diagnostics: string[];
}

/**
 * Builds the run every provider starts from: platform path rules, the folder
 * and target made absolute, and the repository around the folder.
 */
export async function createBaseRun(
  folder: string,
  target: string,
  options: {
    fs: FileSystemReader;
    homeDir: string;
    platform?: NodeJS.Platform;
    targetKind?: TargetKind;
  },
): Promise<BaseRun> {
  const platform = options.platform ?? process.platform;
  const p = pathFor(platform);
  const absoluteFolder = tidy(p, folder);
  const absoluteTarget = toAbsolute(p, absoluteFolder, target);
  const targetKind = options.targetKind ?? "file";

  const repository = await locateRepository(options.fs, p, absoluteFolder);

  return {
    fs: options.fs,
    p,
    platform,
    homeDir: tidy(p, options.homeDir),
    folder: absoluteFolder,
    file: absoluteTarget,
    targetKind,
    gitRoot: repository.gitRoot,
    repoRoot: repository.repoRoot,
    diagnostics: [],
  };
}

/** Reads a file, returning `null` when it is absent. Never throws for ENOENT. */
export async function readText(run: BaseRun, path: string): Promise<string | null> {
  return run.fs.readFile(path);
}

/** Byte size of a file, falling back to the UTF-8 length of `content`. */
export async function sizeOf(
  run: BaseRun,
  path: string,
  content: string,
): Promise<number> {
  const reported = await run.fs.fileSize(path);
  if (typeof reported === "number") return reported;
  return new TextEncoder().encode(content).length;
}

/** Lists a directory, returning `[]` when it is absent. */
export async function listDir(
  run: BaseRun,
  path: string,
): Promise<{ name: string; isDirectory: boolean }[]> {
  return (await run.fs.readDir(path)) ?? [];
}

/** Directories from `from` up to the filesystem root, nearest first, `from` included. */
export function ancestorsOf(p: PathApi, from: string): string[] {
  const out: string[] = [];
  let current = from;
  while (true) {
    out.push(current);
    const parent = p.dirname(current);
    if (parent === current) return out;
    current = parent;
  }
}

/**
 * Finds the git root above `folder` and, for a linked worktree, the main
 * checkout it belongs to. A worktree's `.git` is a file (`gitdir: <path>`);
 * that directory's `commondir` points at the main `.git`, whose parent is the
 * main checkout. A submodule's gitdir has no `commondir`, so it is its own root.
 */
export async function locateRepository(
  fs: FileSystemReader,
  p: PathApi,
  folder: string,
): Promise<{ gitRoot: string | null; repoRoot: string }> {
  for (const dir of ancestorsOf(p, folder)) {
    const dotGit = p.join(dir, ".git");
    if ((await fs.readDir(dotGit)) !== null) return { gitRoot: dir, repoRoot: dir };

    const pointer = await fs.readFile(dotGit);
    if (pointer === null) continue;
    const match = /^gitdir:\s*(.+?)\s*$/m.exec(pointer);
    if (!match) return { gitRoot: dir, repoRoot: dir };
    const gitDir = p.resolve(dir, match[1]!);
    const common = await fs.readFile(p.join(gitDir, "commondir"));
    if (common === null) return { gitRoot: dir, repoRoot: dir };
    const commonDir = p.resolve(gitDir, common.trim());
    return { gitRoot: dir, repoRoot: p.dirname(commonDir) };
  }
  return { gitRoot: null, repoRoot: folder };
}

/**
 * `folder` and every directory above it up to the git root, nearest first.
 * Outside a repository, just `folder`.
 */
export function projectDirsUpToGitRoot(run: BaseRun): string[] {
  if (run.gitRoot === null) return [run.folder];
  const out: string[] = [];
  for (const dir of ancestorsOf(run.p, run.folder)) {
    out.push(dir);
    if (dir === run.gitRoot) break;
  }
  return out;
}
