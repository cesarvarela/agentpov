import { ancestorsOf, type BaseRun } from "../../kernel/run.js";
import { globCoversDirectory, matchGlob } from "../../kernel/glob.js";
import { tidy, toPosix } from "../../kernel/paths.js";
import { type FrontmatterValue } from "../../kernel/frontmatter.js";

/** A resolve run plus the directories Grok Build reads. */
export interface GrokRun extends BaseRun {
  /** `~/.cursor`. */
  cursorHome: string;
  /**
   * Where project config lives: the git root, or the opened folder outside a
   * repository. Nested `AGENTS.md` and `.cursor/rules` still apply from the
   * target's own directory up to here.
   */
  projectRoot: string;
  /** Directory of the target file, or the target itself when it is a directory. */
  targetDir: string;
}

export async function createGrokRun(base: BaseRun): Promise<GrokRun> {
  const targetDir = base.targetKind === "directory" ? base.file : base.p.dirname(base.file);
  return {
    ...base,
    cursorHome: tidy(base.p, base.p.join(base.homeDir, ".cursor")),
    projectRoot: base.gitRoot ?? base.folder,
    targetDir,
  };
}

/** Enterprise `hooks.json`. Team hooks are dashboard-only and have no file. */
export function managedHooksPath(platform: NodeJS.Platform): string {
  if (platform === "darwin") return "/Library/Application Support/Cursor/hooks.json";
  if (platform === "win32") return "C:\\ProgramData\\Cursor\\hooks.json";
  return "/etc/cursor/hooks.json";
}

/**
 * Directories from `projectRoot` down to the target's directory, root first.
 * Stops at the project root, so an `AGENTS.md` above the repository is not read.
 */
export function scopeDirs(run: GrokRun): string[] {
  const dirs: string[] = [];
  const seen = new Set<string>();
  for (const dir of ancestorsOf(run.p, run.targetDir)) {
    if (seen.has(dir)) break;
    seen.add(dir);
    dirs.push(dir);
    if (dir === run.projectRoot) break;
  }
  return dirs.reverse();
}

/** The parts of a run that say how a path or pattern is read. */
export type GrokPathRules = Pick<GrokRun, "p" | "homeDir" | "projectRoot">;

/** Path of `abs` relative to the project root, posix, or null when it sits outside. */
export function projectRelative(run: Pick<GrokRun, "p" | "projectRoot">, abs: string): string | null {
  const rel = run.p.relative(run.projectRoot, abs);
  if (rel === "") return "";
  if (rel.startsWith("..") || run.p.isAbsolute(rel)) return null;
  return toPosix(rel);
}

/** `~/x` against the configured home. Anything else is returned unchanged. */
export function expandUser(run: Pick<GrokRun, "p" | "homeDir">, value: string): string {
  if (value === "~") return run.homeDir;
  if (value.startsWith("~/")) return tidy(run.p, run.p.join(run.homeDir, value.slice(2)));
  return value;
}

/** Comma-separated string or YAML list, as Grok Build writes `globs` and `paths`. */
export function splitPatterns(value: FrontmatterValue | undefined): string[] {
  if (value === undefined) return [];
  const parts = Array.isArray(value) ? value : value.split(",");
  return parts.map((part) => part.trim()).filter((part) => part.length > 0);
}

/**
 * A glob as Grok Build's matcher reads it: `\` turned into `/`, a leading
 * `./` dropped, `~` expanded, and absolute when it then starts with `/` or a
 * drive letter (anything else is relative to the project root). `everything`
 * for `*`, `**` and `**\/*`, which match every target. Null when empty.
 */
export function readPattern(
  run: Pick<GrokRun, "p" | "homeDir">,
  pattern: string,
): { pattern: string; absolute: boolean; everything: boolean } | null {
  const clean = pattern.trim().replace(/^\.\//, "").replace(/\\/g, "/");
  if (clean.length === 0) return null;
  if (clean === "*" || clean === "**" || clean === "**/*") {
    return { pattern: clean, absolute: false, everything: true };
  }

  // Expand `~/` before the absolute check. An unexpanded `~/src` does not
  // start with `/`, so it used to be compared as a project-relative path.
  const expandedUser = expandUser(run, clean);
  const absolute = expandedUser.startsWith("/") || /^[A-Za-z]:[\\/]/.test(expandedUser);
  return { pattern: absolute ? toPosix(expandedUser) : expandedUser, absolute, everything: false };
}

/**
 * Does a project-relative glob (or an absolute one) match the resolved target?
 * A directory target matches when the pattern could cover something inside it.
 * Bare `*.ts` matches the project root only; `**\/*.ts` matches anywhere.
 */
export function globMatchesTarget(run: GrokRun, pattern: string): boolean {
  const read = readPattern(run, pattern);
  if (read === null) return false;
  if (read.everything) return true;
  const { pattern: expanded, absolute } = read;
  const rel = projectRelative(run, run.file);
  const target = absolute ? toPosix(run.file) : rel;
  if (target === null) return false;

  if (run.targetKind === "directory") {
    // `""` is the project root. `globCoversDirectory` treats that as every
    // pattern that could match something inside the folder. `"."` is a
    // literal segment and drops `src/**`.
    return globCoversDirectory(expanded, target);
  }
  return matchGlob(expanded, target);
}

/** True when `abs` is `dir` or a path inside it. */
export function isInside(run: GrokRun, abs: string, dir: string): boolean {
  const rel = run.p.relative(dir, abs);
  return rel === "" || (!rel.startsWith("..") && !run.p.isAbsolute(rel));
}
