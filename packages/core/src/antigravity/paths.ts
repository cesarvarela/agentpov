import { listDir, projectDirsUpToGitRoot, readText, type ResolveRun } from "../context.js";
import { asStringArray, isRecord, parseLenientJson } from "../json.js";
import { tidy, toAbsolute } from "../paths.js";

/** Customization dot-directories Antigravity recognizes, in priority order. */
export const AGY_DOT_DIRS = [".agents", ".agent", "_agents", "_agent"] as const;

export interface AgyRun extends ResolveRun {
  /** `~/.gemini`. */
  geminiDir: string;
  /** `~/.gemini/config` (or `options.configDir` when overridden). */
  globalConfigDir: string;
  /** `~/.gemini/antigravity-cli` (or `<configDir>/antigravity-cli` when overridden). */
  cliDir: string;
  /** Username for `{user}` expansion in `.gemini/config.json`. */
  user: string | undefined;
  /**
   * Resolved personal customization directory inside a shared repo, from
   * `<gitRoot>/.gemini/config.json`'s `personal_customization_dir`, if any.
   */
  personalRepoDir: string | null;
  /**
   * Workspace folder and each parent up to `gitRoot`, nearest first.
   * Outside a git repository, just `[folder]`.
   */
  workspaceDirs: string[];
}

export async function createAgyRun(
  base: ResolveRun,
  user?: string,
): Promise<AgyRun> {
  const { p } = base;
  const geminiDir = base.configDir ? p.dirname(base.configDir) : p.join(base.homeDir, ".gemini");
  const globalConfigDir = base.configDir ?? p.join(base.homeDir, ".gemini", "config");
  const cliDir = base.configDir
    ? p.join(base.configDir, "antigravity-cli")
    : p.join(base.homeDir, ".gemini", "antigravity-cli");
  const workspaceDirs = projectDirsUpToGitRoot(base);
  const resolvedUser = user ?? process.env["USER"] ?? process.env["USERNAME"] ?? undefined;

  let personalRepoDir: string | null = null;
  const repoRoot = base.gitRoot ?? base.folder;
  const repoConfigPath = p.join(repoRoot, ".gemini", "config.json");
  const rawRepoConfig = await readText(base, repoConfigPath);
  if (rawRepoConfig !== null) {
    const parsed = parseLenientJson(rawRepoConfig);
    if (isRecord(parsed) && typeof parsed["personal_customization_dir"] === "string") {
      const template = parsed["personal_customization_dir"].trim();
      if (template.length > 0) {
        const expanded = resolvedUser
          ? template.replace(/\{user\}/g, resolvedUser)
          : template;
        if (!expanded.includes("{user}")) {
          personalRepoDir = toAbsolute(p, repoRoot, expanded);
        }
      }
    }
  }

  return {
    ...base,
    geminiDir,
    globalConfigDir,
    cliDir,
    user: resolvedUser,
    personalRepoDir,
    workspaceDirs,
  };
}

/** Existing customization dot-directories inside `dir`, in priority order. */
export async function dotDirsIn(run: AgyRun, dir: string): Promise<string[]> {
  const out: string[] = [];
  for (const name of AGY_DOT_DIRS) {
    const candidate = run.p.join(dir, name);
    if ((await run.fs.readDir(candidate)) !== null) {
      out.push(candidate);
    }
  }
  return out;
}

/**
 * Strips `file://` and decodes percent-encoding from a URI stored in
 * Antigravity's project JSON files (`folderUri`).
 */
export function uriToPath(run: AgyRun, uri: string): string {
  let raw = uri.trim();
  if (raw.startsWith("file://")) {
    raw = raw.slice("file://".length);
    try {
      raw = decodeURIComponent(raw);
    } catch {
      // keep raw when malformed percent-encoding appears
    }
    if (run.platform === "win32" && /^\/[A-Za-z]:/.test(raw)) {
      raw = raw.slice(1);
    }
  }
  return tidy(run.p, raw);
}

/** Expands a leading `~` or `~/` against `run.homeDir`. */
export function expandHome(run: AgyRun, raw: string): string {
  if (raw === "~") return run.homeDir;
  if (raw.startsWith("~/") || raw.startsWith("~\\")) {
    return run.p.join(run.homeDir, raw.slice(2));
  }
  return raw;
}

/**
 * Base directory for resolving relative paths inside a manifest:
 * - If the manifest lives inside one of `.agents` / `.agent` / `_agents` / `_agent`,
 *   its parent directory (the repo/workspace folder containing that dot-dir).
 * - Otherwise the manifest's own directory (e.g. `~/.gemini/config/`).
 */
function manifestBaseDir(run: AgyRun, manifestPath: string): string {
  const dir = run.p.dirname(manifestPath);
  const name = run.p.basename(dir);
  if ((AGY_DOT_DIRS as readonly string[]).includes(name)) {
    return run.p.dirname(dir);
  }
  return dir;
}

/**
 * Resolves a manifest `path` field per Antigravity's discovery docs:
 * absolute paths stay absolute; `~/` expands to home; relative paths try
 * `primaryBase`, falling back to `fallbackBase` (the repo root) if nothing
 * exists at `primaryBase`.
 */
async function resolveManifestPath(
  run: AgyRun,
  raw: string,
  primaryBase: string,
  fallbackBase: string | null,
): Promise<string> {
  const trimmed = expandHome(run, raw.trim());
  if (run.p.isAbsolute(trimmed)) return tidy(run.p, trimmed);
  const primary = toAbsolute(run.p, primaryBase, trimmed);
  if (!fallbackBase || fallbackBase === primaryBase) return primary;
  if (
    (await run.fs.readDir(primary)) !== null ||
    (await run.fs.readFile(primary)) !== null
  ) {
    return primary;
  }
  const fallback = toAbsolute(run.p, fallbackBase, trimmed);
  if (
    (await run.fs.readDir(fallback)) !== null ||
    (await run.fs.readFile(fallback)) !== null
  ) {
    return fallback;
  }
  return primary;
}

export interface ManifestItem {
  /** Absolute path of the discovered item (file or directory). */
  path: string;
  isDirectory: boolean;
  /** Name used for include_only / exclude matching (folder name or file name). */
  name: string;
  /** Relative path from the entry root, when nested via `include_only`. */
  relName: string;
  /** Absolute path of the manifest JSON that introduced this item. */
  manifestPath: string;
}

export interface ExpandedManifest {
  items: ManifestItem[];
  /** Top-level `exclude` names declared in this manifest (and inherited ones). */
  excludes: string[];
}

/**
 * Matches an item name/relative path against Antigravity's `include_only` or
 * `exclude` lists: exact name, exact relative path, or `.md`-stripped name
 * (per docs: "A file name, with or without `.md`"; wildcards are not supported,
 * though simple regex fallback isn't needed for literal matches).
 */
export function matchesManifestFilter(
  name: string,
  relName: string,
  patterns: readonly string[],
): boolean {
  const bareName = name.endsWith(".md") ? name.slice(0, -3) : name;
  const bareRel = relName.endsWith(".md") ? relName.slice(0, -3) : relName;
  for (const raw of patterns) {
    const pattern = raw.trim().replace(/^\/+|\/+$/g, "");
    if (pattern.length === 0) continue;
    const barePattern = pattern.endsWith(".md") ? pattern.slice(0, -3) : pattern;
    if (
      pattern === name ||
      pattern === relName ||
      barePattern === bareName ||
      barePattern === bareRel
    ) {
      return true;
    }
  }
  return false;
}

export interface ExpandManifestOptions {
  /** Whether each item is a directory (skills/plugins), a file (rules), or either (agents). */
  kind: "dir" | "file" | "either";
  /** Fallback base directory for relative paths (repo root for project manifests). */
  fallbackBase: string | null;
  /** Primary base override (e.g. repo root for personal-repo-dir manifests). */
  primaryBaseOverride?: string;
}

/**
 * Reads and expands a discovery manifest (`skills.json`, `rules.json`,
 * `agents.json`, `plugins.json`), recursively following `inherits` with a
 * cycle guard.
 */
export async function expandManifest(
  run: AgyRun,
  manifestPath: string,
  options: ExpandManifestOptions,
  visited: Set<string> = new Set(),
): Promise<ExpandedManifest> {
  const key = tidy(run.p, manifestPath);
  if (visited.has(key)) return { items: [], excludes: [] };
  visited.add(key);

  const raw = await readText(run, key);
  if (raw === null) return { items: [], excludes: [] };

  const parsed = parseLenientJson(raw);
  if (!isRecord(parsed)) {
    run.diagnostics.push(`${key}: invalid JSON in discovery manifest`);
    return { items: [], excludes: [] };
  }

  const baseDir = options.primaryBaseOverride ?? manifestBaseDir(run, key);
  const items: ManifestItem[] = [];
  const excludes: string[] = asStringArray(parsed["exclude"]);

  // 1. Inherited manifests, in declared order.
  if (Array.isArray(parsed["inherits"])) {
    for (const rawInherit of parsed["inherits"]) {
      if (!isRecord(rawInherit) || typeof rawInherit["path"] !== "string") continue;
      const inheritedPath = await resolveManifestPath(
        run,
        rawInherit["path"],
        baseDir,
        options.fallbackBase,
      );
      const child = await expandManifest(
        run,
        inheritedPath,
        {
          kind: options.kind,
          fallbackBase: options.fallbackBase,
        },
        visited,
      );
      const includeOnly = asStringArray(rawInherit["include_only"]);
      const exclude = asStringArray(rawInherit["exclude"]);
      for (const item of child.items) {
        if (includeOnly.length > 0 && !matchesManifestFilter(item.name, item.relName, includeOnly)) {
          continue;
        }
        if (exclude.length > 0 && matchesManifestFilter(item.name, item.relName, exclude)) {
          continue;
        }
        items.push(item);
      }
      excludes.push(...child.excludes);
    }
  }

  // 2. Declared `entries`.
  if (Array.isArray(parsed["entries"])) {
    for (const rawEntry of parsed["entries"]) {
      if (!isRecord(rawEntry) || typeof rawEntry["path"] !== "string") continue;
      const entryPath = await resolveManifestPath(
        run,
        rawEntry["path"],
        baseDir,
        options.fallbackBase,
      );
      const includeOnly = asStringArray(rawEntry["include_only"]);
      const exclude = asStringArray(rawEntry["exclude"]);

      // Single-file entry (e.g. a rule or agent `.md` file directly named).
      if (options.kind !== "dir" && (await run.fs.readFile(entryPath)) !== null) {
        const name = run.p.basename(entryPath);
        if (
          (includeOnly.length === 0 || matchesManifestFilter(name, name, includeOnly)) &&
          (exclude.length === 0 || !matchesManifestFilter(name, name, exclude))
        ) {
          items.push({ path: entryPath, isDirectory: false, name, relName: name, manifestPath: key });
        }
        continue;
      }

      // Directory entry: either a single customization dir (e.g. a skill dir
      // containing SKILL.md, or plugin dir containing plugin.json) OR a parent
      // directory scanned one level deep (plus nested `include_only` targets).
      const children = await listDir(run, entryPath);
      if (children.length === 0) {
        // Still try nested `include_only` targets in case the parent wasn't readable as list.
        if ((await run.fs.readDir(entryPath)) === null) continue;
      }

      const seenPaths = new Set<string>();
      for (const child of children) {
        if (child.name.startsWith(".")) continue;
        if (options.kind === "dir" && !child.isDirectory) continue;
        if (options.kind === "file" && child.isDirectory) continue;
        const childPath = run.p.join(entryPath, child.name);
        if (
          includeOnly.length > 0 &&
          !matchesManifestFilter(child.name, child.name, includeOnly)
        ) {
          continue;
        }
        if (exclude.length > 0 && matchesManifestFilter(child.name, child.name, exclude)) {
          continue;
        }
        seenPaths.add(childPath);
        items.push({
          path: childPath,
          isDirectory: child.isDirectory,
          name: child.name,
          relName: child.name,
          manifestPath: key,
        });
      }

      // `include_only` can name nested items deeper than one level, e.g.
      // `database/migrate-schema` or `security/api-keys.md`.
      for (const rawTarget of includeOnly) {
        const rel = rawTarget.trim().replace(/^\/+|\/+$/g, "");
        if (!rel.includes("/")) continue;
        const nestedPath = toAbsolute(run.p, entryPath, rel);
        if (seenPaths.has(nestedPath)) continue;
        const isDir = (await run.fs.readDir(nestedPath)) !== null;
        const isFile = !isDir && (await run.fs.readFile(nestedPath)) !== null;
        if (!isDir && !isFile) continue;
        if (options.kind === "dir" && !isDir) continue;
        if (options.kind === "file" && !isFile) continue;
        const name = run.p.basename(nestedPath);
        if (exclude.length > 0 && matchesManifestFilter(name, rel, exclude)) continue;
        seenPaths.add(nestedPath);
        items.push({
          path: nestedPath,
          isDirectory: isDir,
          name,
          relName: rel,
          manifestPath: key,
        });
      }
    }
  }

  return { items, excludes };
}
