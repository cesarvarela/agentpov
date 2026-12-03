/**
 * Path logic for the remote folder browser: the typed path is both where the
 * list is and what it is filtered by. `~/projects/mon` lists `~/projects` and
 * keeps the folders matching "mon"; `~/projects/` lists it unfiltered.
 */

import { displayPath } from "./paths";

export interface BrowseInput {
  /** Absolute folder whose subfolders are listed. */
  dir: string;
  /** Text after the last slash, used to filter the list. */
  query: string;
}

export interface Crumb {
  label: string;
  path: string;
}

/** `dir/name`, without doubling the slash at the root. */
export function joinPath(dir: string, name: string): string {
  return dir === "/" ? `/${name}` : `${dir}/${name}`;
}

/** Parent folder of an absolute path; the root is its own parent. */
export function parentPath(path: string): string {
  const index = path.lastIndexOf("/");
  return index <= 0 ? "/" : path.slice(0, index);
}

/**
 * Splits what the user typed into the folder to list and the filter. Empty
 * input and `~` list the home folder. Null when the text is neither absolute
 * nor `~`-relative.
 */
export function splitBrowseInput(input: string, homeDir: string): BrowseInput | null {
  const text = input.trim();
  if (text === "" || text === "~") return { dir: homeDir, query: "" };

  let absolute: string;
  if (text.startsWith("~/")) absolute = `${homeDir}/${text.slice(2)}`;
  else if (text.startsWith("/")) absolute = text;
  else return null;

  absolute = absolute.replace(/\/{2,}/g, "/");
  const slash = absolute.lastIndexOf("/");
  return {
    dir: slash <= 0 ? "/" : absolute.slice(0, slash),
    query: absolute.slice(slash + 1),
  };
}

/** The input text that lists `dir` unfiltered: `~/projects/`, `/srv/`, `/`. */
export function inputFor(dir: string, homeDir: string): string {
  if (dir === "/") return "/";
  return `${displayPath(dir, null, homeDir)}/`;
}

/**
 * Folders to show for `query`: names starting with it first, then names
 * containing it, case-insensitive and sorted. Dot folders stay hidden unless
 * the query starts with a dot.
 */
export function filterDirs(names: string[], query: string): string[] {
  const needle = query.toLowerCase();
  const visible = needle.startsWith(".") ? names : names.filter((name) => !name.startsWith("."));
  const sorted = [...visible].sort((a, b) =>
    a.localeCompare(b, undefined, { sensitivity: "base", numeric: true }),
  );
  if (!needle) return sorted;
  const starts = sorted.filter((name) => name.toLowerCase().startsWith(needle));
  const contains = sorted.filter(
    (name) => !name.toLowerCase().startsWith(needle) && name.toLowerCase().includes(needle),
  );
  return [...starts, ...contains];
}

/** Breadcrumbs for `dir`, starting at `~` when it is inside the home folder. */
export function crumbsFor(dir: string, homeDir: string): Crumb[] {
  const inHome = homeDir !== "/" && (dir === homeDir || dir.startsWith(`${homeDir}/`));
  const root: Crumb = inHome ? { label: "~", path: homeDir } : { label: "/", path: "/" };
  const rest = inHome ? dir.slice(homeDir.length) : dir;
  const crumbs = [root];
  let current = root.path;
  for (const segment of rest.split("/").filter(Boolean)) {
    current = joinPath(current, segment);
    crumbs.push({ label: segment, path: current });
  }
  return crumbs;
}
