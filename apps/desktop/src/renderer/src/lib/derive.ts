/**
 * Shared screen helpers that need the renderer's path functions, so cannot
 * live in the kit: how a screen shortens paths and words provenance, its
 * title, and the folder view's own-versus-inherited splits. Provider-neutral.
 */
import type { ConfigSource, SettingOrigin } from "@agentpov/core";

import type { SourceTarget } from "../hooks/useSource";
import type { RowEnv } from "../kit";
import {
  basename,
  dirname,
  displayPath,
  formatBytes,
  languageOf,
  projectPath,
  relativeTo,
  rowPath,
} from "./paths";

/** What every screen's rows read: the env the kit sections take, plus where the screen is. */
export interface ScreenEnv extends RowEnv {
  /** Project root. */
  folder: string;
  homeDir: string;
}

export function screenEnv(
  folder: string,
  homeDir: string,
  activeSourceKey: string | null,
  onOpenSource: (target: SourceTarget) => void,
): ScreenEnv {
  return {
    folder,
    homeDir,
    activeSourceKey,
    onOpenSource,
    rowPath: (path) => rowPath(path, folder, homeDir),
    projectPath: (path) => relativeTo(path, folder) ?? path,
    fileName: basename,
    size: formatBytes,
    provenance: (setting) => settingProvenance(setting, folder, homeDir),
  };
}

/** The file view's title parts: directory, name, path in the project, language. */
export function fileTitle(file: string, folder: string, homeDir: string) {
  const name = basename(file);
  return {
    /** Project-relative path, for the name's tooltip and the verdict calls. */
    rel: relativeTo(file, folder) ?? file,
    dir: `${displayPath(dirname(file), null, homeDir)}/`,
    name,
    language: languageOf(name),
  };
}

/**
 * The file view's header, as `FileScreen` takes it (the name opens the file's
 * source), and the target as the verdict calls name it.
 */
export function fileHeader(
  file: string,
  folder: string,
  homeDir: string,
  activeSourceKey: string | null,
  onOpenSource: (target: SourceTarget) => void,
) {
  const title = fileTitle(file, folder, homeDir);
  const key = `file:${file}`;
  return {
    /** Project-relative path, as `Tool(path)` calls name the target. */
    subject: title.rel,
    header: {
      dir: title.dir,
      name: title.name,
      nameTitle: title.rel,
      active: activeSourceKey === key,
      onOpen: () => onOpenSource({ key, path: file }),
      language: title.language,
    },
  };
}

/**
 * The folder view's title, as `FolderScreen` takes it: the root's own name, or
 * the folder's path in the project, with the full path as the tooltip.
 */
export function folderTitle(folder: string, target: string, homeDir: string) {
  const isRoot = target === folder;
  return {
    isRoot,
    label: isRoot ? basename(folder) : displayPath(target, folder, homeDir),
    title: target,
  };
}

/** Short form of the folder the first memory file sits in, or null with none. */
export function memoryDir(entries: readonly { path: string }[], homeDir: string): string | null {
  return entries[0] ? displayPath(dirname(entries[0].path), null, homeDir) : null;
}

/**
 * Splits instruction entries for a folder view into "this folder owns them"
 * and "inherited". An entry is folder-owned when it is a `directory`-layer
 * file (picked up because of where the target sits) that lives at or under
 * `folder`. A directory file between the project root and `folder` is an
 * ancestor's, so it counts as inherited.
 *
 * The test is the layer, so it holds for rule files too: a project-layer rule
 * loads for the whole project and is inherited here, however narrowly its
 * globs happen to point at this folder.
 *
 * @param entries instruction entries, in precedence order.
 * @param folder absolute path of the selected folder.
 */
export function splitFolderEntries<T extends ConfigSource>(
  entries: readonly T[],
  folder: string,
): { own: T[]; inherited: T[] } {
  const own: T[] = [];
  const inherited: T[] = [];
  for (const entry of entries) {
    const isOwn =
      entry.layer === "directory" && relativeTo(entry.path, folder) !== null;
    (isOwn ? own : inherited).push(entry);
  }
  return { own, inherited };
}

/**
 * The folder view's instruction split: the root sees one undivided list; a
 * subfolder leads with what it adds on top of the root (`splitFolderEntries`)
 * and shows the rest as inherited.
 */
export function folderInstructionSplit<T extends ConfigSource>(
  entries: readonly T[],
  target: string,
  isRoot: boolean,
): { own: T[]; inherited: T[] } {
  return isRoot ? { own: [], inherited: [...entries] } : splitFolderEntries(entries, target);
}

/**
 * Turns a rule specifier into a project-root-relative path, following the same
 * conventions as core's permission resolver: `//abs` is absolute, `~/x` is
 * home-relative, a single leading `/` is project-root relative, and `./x` and
 * bare `x` are relative to the root too. Returns null when the specifier
 * resolves outside the project.
 */
function specifierProjectPath(
  specifier: string,
  root: string,
  homeDir: string,
): string | null {
  const raw = specifier.trim();
  if (raw.length === 0) return null;
  if (raw.startsWith("//")) return relativeTo(raw.slice(1), root);
  if (raw.startsWith("~/")) {
    return relativeTo(`${homeDir}/${raw.slice(2)}`, root);
  }
  if (raw.startsWith("/")) return raw.replace(/^\/+/, "");
  return raw.replace(/^\.\//, "");
}

/** Leading segments of a glob before the first one holding a wildcard. */
function literalPrefix(pattern: string): string {
  const segments = pattern.replace(/\/+$/, "").split("/");
  const literal: string[] = [];
  for (const segment of segments) {
    if (/[*?]/.test(segment)) break;
    literal.push(segment);
  }
  return literal.join("/");
}

/**
 * Does this rule aim at `folder` rather than at the whole project?
 *
 * The specifier is resolved to a project-relative path (see
 * `specifierProjectPath`) and reduced to its wildcard-free leading segments.
 * The rule targets the folder when those literal segments are the folder's own
 * project-relative path or sit inside it — or when the specifier is exactly
 * the folder path. A rule with no specifier, or one whose pattern starts with
 * a wildcard (`**\/*.ts`), has an empty literal prefix: it covers the project
 * root too, so it is inherited, not folder-specific.
 *
 * @param rule candidate rule; callers pass ones that already `matchesFile`.
 * @param root absolute project root.
 * @param folder absolute path of the selected folder (never the root).
 * @param homeDir absolute home directory, for `~/` specifiers.
 */
export function ruleTargetsFolder(
  rule: { specifier?: string },
  root: string,
  folder: string,
  homeDir: string,
): boolean {
  if (!rule.specifier) return false;

  const folderPath = relativeTo(folder, root);
  // The root itself (`""`) is never "folder-specific", nor is a folder outside
  // the project.
  if (folderPath === null || folderPath === "") return false;

  const target = specifierProjectPath(rule.specifier, root, homeDir);
  if (target === null) return false;

  const cleanTarget = target.replace(/\/+$/, "");
  if (cleanTarget === folderPath) return true;

  const literal = literalPrefix(cleanTarget);
  if (literal === "") return false;
  return literal === folderPath || literal.startsWith(`${folderPath}/`);
}

/** `<key> in <project>/settings.json · note`, for tooltips. */
export function settingProvenance(
  setting: SettingOrigin,
  folder: string,
  homeDir: string,
): string {
  const where = setting.source
    ? `${setting.key} in ${projectPath(setting.source.path, folder, homeDir)}`
    : `${setting.key} not set, default`;
  return setting.note ? `${where} · ${setting.note}` : where;
}
