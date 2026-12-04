import { projectDirsUpToGitRoot, readText, type BaseRun } from "../../kernel/run.js";
import { asStringArray, isRecord, parseLenientJson } from "../../kernel/json.js";
import { tidy, toAbsolute } from "../../kernel/paths.js";

/** Customization dot-directories Antigravity recognizes, in priority order. */
export const AGY_DOT_DIRS = [".agents", ".agent", "_agents", "_agent"] as const;

/** The base run plus Antigravity's own user config directory override. */
export interface AgyBaseRun extends BaseRun {
  /** Absolute `options.configDir`, when set: replaces `~/.gemini/config`. */
  configDir?: string;
}

export interface AgyRun extends AgyBaseRun {
  /** `~/.gemini` (or `options.configDir` when isolated via override). */
  geminiDir: string;
  /** `~/.gemini/config` (or `options.configDir` when overridden). */
  globalConfigDir: string;
  /** `~/.gemini/antigravity-cli` (or `<configDir>/antigravity-cli` when overridden). */
  cliDir: string;
  /** Explicit OS username for `{user}` expansion in `.gemini/config.json`. */
  user: string | undefined;
  /** Parsed `<gitRoot ?? folder>/.gemini/config.json`, read once and shared with settings. */
  repoConfig: { path: string; values: Record<string, unknown> } | null;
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

/** Deterministic codepoint sort (never locale-dependent). */
export function compareCodepoint(a: string, b: string): number {
  return a < b ? -1 : a > b ? 1 : 0;
}

export async function createAgyRun(
  base: AgyBaseRun,
  user?: string,
): Promise<AgyRun> {
  const { p } = base;
  // When `configDir` is explicitly overridden, keep `geminiDir` inside it so
  // we never escape to `dirname(configDir)` (e.g. `/tmp/AGENTS.md`).
  const geminiDir = base.configDir ?? p.join(base.homeDir, ".gemini");
  const globalConfigDir = base.configDir ?? p.join(base.homeDir, ".gemini", "config");
  const cliDir = base.configDir
    ? p.join(base.configDir, "antigravity-cli")
    : p.join(base.homeDir, ".gemini", "antigravity-cli");
  const workspaceDirs = projectDirsUpToGitRoot(base);
  // Never read host `process.env.USER` here: over SSH or in virtual tests that
  // leaks the local desktop account instead of the inspected backend's user.
  const trimmedUser = user?.trim();
  const resolvedUser = trimmedUser && trimmedUser.length > 0 ? trimmedUser : undefined;

  let repoConfig: { path: string; values: Record<string, unknown> } | null = null;
  let personalRepoDir: string | null = null;
  const repoRoot = base.gitRoot ?? base.folder;
  const repoConfigPath = tidy(p, p.join(repoRoot, ".gemini", "config.json"));
  const rawRepoConfig = await readText(base, repoConfigPath);
  if (rawRepoConfig !== null) {
    const parsed = parseLenientJson(rawRepoConfig);
    if (!isRecord(parsed)) {
      base.diagnostics.push(`${repoConfigPath}: invalid JSON in settings file`);
    } else {
      repoConfig = { path: repoConfigPath, values: parsed };
      if (typeof parsed["personal_customization_dir"] === "string") {
        const template = parsed["personal_customization_dir"].trim();
        if (template.length > 0) {
          const expanded = resolvedUser
            ? template.replace(/\{user\}/g, resolvedUser)
            : template;
          if (expanded.includes("{user}")) {
            base.diagnostics.push(
              `${repoConfigPath}: personal_customization_dir "${template}" needs an OS username to expand {user}`,
            );
          } else {
            personalRepoDir = toAbsolute(p, repoRoot, expanded);
          }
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
    repoConfig,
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
 * Strips `file://` or `vscode-remote://...` authority and decodes
 * percent-encoding from a URI stored in Antigravity's project JSON files.
 */
export function uriToPath(run: AgyRun, uri: string): string {
  let raw = uri.trim();
  if (raw.startsWith("file://")) {
    raw = raw.slice("file://".length);
    // Strip `localhost` authority (`file://localhost/Users/...` -> `/Users/...`).
    if (raw.toLowerCase().startsWith("localhost/")) {
      raw = raw.slice("localhost".length);
    } else if (run.platform === "win32" && !raw.startsWith("/")) {
      // Windows UNC share (`file://server/share/...` -> `//server/share/...`).
      raw = `//${raw}`;
    }
    try {
      raw = decodeURIComponent(raw);
    } catch {
      // keep raw when malformed percent-encoding appears
    }
    if (run.platform === "win32" && /^\/[A-Za-z]:/.test(raw)) {
      raw = raw.slice(1);
    }
  } else if (raw.startsWith("vscode-remote://")) {
    const rest = raw.slice("vscode-remote://".length);
    const slash = rest.indexOf("/");
    if (slash >= 0) {
      raw = rest.slice(slash);
      try {
        raw = decodeURIComponent(raw);
      } catch {
        // keep raw when malformed percent-encoding appears
      }
    }
  }
  return tidy(run.p, raw);
}

/** Expands a leading `~`, `~/`, or `~\` against `run.homeDir`. */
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
    (await run.fs.fileSize(primary)) !== null
  ) {
    return primary;
  }
  const fallback = toAbsolute(run.p, fallbackBase, trimmed);
  if (
    (await run.fs.readDir(fallback)) !== null ||
    (await run.fs.fileSize(fallback)) !== null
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
  /** Top-level `exclude` names/patterns declared in this manifest (and inherited ones). */
  excludes: string[];
}

const REGEX_META = /[*+?^$()|[\]\\]/;

/**
 * Matches an item name or relative path against Antigravity's `include_only` or
 * `exclude` lists: exact name, exact relative path, `.md`-stripped name/path,
 * or an anchored regex pattern (per Antigravity's `json_configs` docs, e.g.
 * `"experimental-.*"`).
 */
export function matchesManifestFilter(
  name: string,
  relName: string,
  patterns: readonly string[],
): boolean {
  const normRel = relName.replace(/\\/g, "/");
  const bareName = name.endsWith(".md") ? name.slice(0, -3) : name;
  const bareRel = normRel.endsWith(".md") ? normRel.slice(0, -3) : normRel;
  for (const raw of patterns) {
    // Read as a path, `\` is a Windows separator; read as a regex it is an
    // escape (`draft-\d+`), so the regex is compiled from the untouched entry.
    const pattern = raw.trim().replace(/^[/\\]+|[/\\]+$/g, "").replace(/\\/g, "/");
    const source = raw.trim().replace(/^\/+|\/+$/g, "");
    if (pattern.length === 0) continue;
    const barePattern = pattern.endsWith(".md") ? pattern.slice(0, -3) : pattern;
    if (
      pattern === name ||
      pattern === normRel ||
      barePattern === bareName ||
      barePattern === bareRel
    ) {
      return true;
    }
    if (REGEX_META.test(source)) {
      try {
        const re = new RegExp(`^(?:${source})$`);
        if (re.test(name) || re.test(normRel) || re.test(bareName) || re.test(bareRel)) {
          return true;
        }
      } catch {
        // invalid regex falls through
      }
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
  /**
   * Relative marker files that identify a directory entry as a single
   * customization directory itself (e.g. `["SKILL.md"]` or `["plugin.json"]`)
   * rather than a parent container to scan one level deep.
   */
  selfMarkerFiles?: readonly string[];
}

async function hasAnyMarkerFile(
  run: AgyRun,
  dirPath: string,
  markers: readonly string[],
): Promise<boolean> {
  for (const rel of markers) {
    const candidate = run.p.join(dirPath, ...rel.split("/"));
    if ((await run.fs.fileSize(candidate)) !== null) return true;
  }
  return false;
}

/**
 * Reads and expands a discovery manifest (`skills.json`, `rules.json`,
 * `agents.json`, `plugins.json`), recursively following `inherits` with a
 * per-branch cycle guard (supporting diamond inheritance).
 */
export async function expandManifest(
  run: AgyRun,
  manifestPath: string,
  options: ExpandManifestOptions,
  ancestors: ReadonlySet<string> = new Set(),
): Promise<ExpandedManifest> {
  const key = tidy(run.p, manifestPath);
  if (ancestors.has(key)) return { items: [], excludes: [] };
  const branchAncestors = new Set(ancestors);
  branchAncestors.add(key);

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
          ...(options.selfMarkerFiles ? { selfMarkerFiles: options.selfMarkerFiles } : {}),
        },
        branchAncestors,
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
      if (options.kind !== "dir" && (await run.fs.fileSize(entryPath)) !== null) {
        const name = run.p.basename(entryPath);
        if (
          (includeOnly.length === 0 || matchesManifestFilter(name, name, includeOnly)) &&
          (exclude.length === 0 || !matchesManifestFilter(name, name, exclude))
        ) {
          items.push({ path: entryPath, isDirectory: false, name, relName: name, manifestPath: key });
        }
        continue;
      }

      // Single customization directory (e.g. a skill dir containing SKILL.md,
      // plugin dir containing plugin.json, or agent dir containing agent.md).
      if (
        options.kind !== "file" &&
        options.selfMarkerFiles &&
        options.selfMarkerFiles.length > 0 &&
        (await hasAnyMarkerFile(run, entryPath, options.selfMarkerFiles))
      ) {
        const name = run.p.basename(entryPath);
        if (
          (includeOnly.length === 0 || matchesManifestFilter(name, name, includeOnly)) &&
          (exclude.length === 0 || !matchesManifestFilter(name, name, exclude))
        ) {
          items.push({ path: entryPath, isDirectory: true, name, relName: name, manifestPath: key });
        }
        continue;
      }

      // Parent directory scanned one level deep (plus nested `include_only` targets).
      const rawChildren = await run.fs.readDir(entryPath);
      const children = rawChildren
        ? [...rawChildren].sort((a, b) => compareCodepoint(a.name, b.name))
        : [];
      const nestedTargets = includeOnly
        .map((t) => t.trim().replace(/^[/\\]+|[/\\]+$/g, "").replace(/\\/g, "/"))
        .filter((rel) => rel.includes("/"));
      if (rawChildren === null && nestedTargets.length === 0) continue;

      const seenPaths = new Set<string>();
      for (const child of children) {
        if (child.name.startsWith(".")) continue;
        if (options.kind === "dir" && !child.isDirectory) continue;
        if (options.kind === "file" && child.isDirectory) continue;
        const childPath = tidy(run.p, run.p.join(entryPath, child.name));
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
      // `database/migrate-schema` or `security/api-keys.md` (with or without `.md`).
      for (const rel of nestedTargets) {
        let nestedPath = toAbsolute(run.p, entryPath, rel);
        let effectiveRel = rel;
        let isDir = (await run.fs.readDir(nestedPath)) !== null;
        let isFile = !isDir && (await run.fs.fileSize(nestedPath)) !== null;
        if (!isDir && !isFile && options.kind !== "dir" && !rel.endsWith(".md")) {
          const withMd = `${nestedPath}.md`;
          if ((await run.fs.fileSize(withMd)) !== null) {
            nestedPath = withMd;
            effectiveRel = `${rel}.md`;
            isFile = true;
          }
        }
        if (!isDir && !isFile) continue;
        if (options.kind === "dir" && !isDir) continue;
        if (options.kind === "file" && !isFile) continue;
        if (seenPaths.has(nestedPath)) continue;
        const name = run.p.basename(nestedPath);
        if (exclude.length > 0 && matchesManifestFilter(name, effectiveRel, exclude)) continue;
        seenPaths.add(nestedPath);
        items.push({
          path: nestedPath,
          isDirectory: isDir,
          name,
          relName: effectiveRel,
          manifestPath: key,
        });
      }
    }
  }

  return { items, excludes };
}
