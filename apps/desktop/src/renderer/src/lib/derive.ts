/**
 * Shared screen helpers that need the renderer's path functions, so cannot
 * live in the kit: how a screen shortens paths and words provenance, its
 * title, and the folder view's own-versus-inherited splits. Provider-neutral.
 */
import type { SettingOrigin } from "@agentpov/core";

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
 * Splits `entries` by a parallel array of flags (`flags[i]` for
 * `entries[i]`): the flagged ones first, the rest second, each in order.
 * Which entries are flagged is the caller's (its provider's) decision.
 */
export function splitByFlags<T>(
  entries: readonly T[],
  flags: readonly boolean[],
): { own: T[]; inherited: T[] } {
  const own: T[] = [];
  const inherited: T[] = [];
  entries.forEach((entry, index) => (flags[index] ? own : inherited).push(entry));
  return { own, inherited };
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
