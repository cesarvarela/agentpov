// Which checkout this is, and what its dev builds are called and listen on.
// The one place a worktree's identity is worked out: the desktop dev launcher
// (apps/desktop/scripts/dev-app.mjs), the landing's dev script and
// `pnpm worktree:info` all read it; the apps themselves know nothing of
// worktrees.
//
// A worktree is named after its branch, not its folder: worktree folders get
// reused under other branches, and the new branch shouldn't inherit the old
// one's name, ports and data. Node built-ins only.
//
//   node scripts/checkout.mjs info [--json]

import { execFileSync } from "node:child_process";
import { homedir } from "node:os";
import { basename, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

export const APP_NAME = "agentpov";
export const MAIN_DESKTOP_PORT = 4001;
export const MAIN_LANDING_PORT = 4000;
const DESKTOP_RANGE = 4100;
const LANDING_RANGE = 4500;
const RANGE_SIZE = 400;

/** Letters, digits, `.`, `_` and `-`; anything else a `-`, no leading or trailing `-` or `.`. */
export function sanitizeName(value) {
  return value.replace(/[^A-Za-z0-9._-]+/g, "-").replace(/^[-.]+|[-.]+$/g, "");
}

/** A worktree's name from its branch: Claude's `claude/` and `worktree-` prefixes dropped, then sanitized. */
export function nameOfBranch(branch) {
  return sanitizeName(branch.replace(/^(claude\/|worktree-)/, ""));
}

/** The worktree's name: its branch's, or its folder's when detached (or the branch sanitizes to nothing). */
export function worktreeName(branch, folder) {
  return (branch && nameOfBranch(branch)) || sanitizeName(folder) || "worktree";
}

/** A stable offset in [0, RANGE_SIZE) for a name: FNV-1a. */
export function portOffset(name) {
  let hash = 0x811c9dc5;
  for (const ch of name) hash = Math.imul(hash ^ ch.charCodeAt(0), 0x01000193) >>> 0;
  return hash % RANGE_SIZE;
}

/** The desktop renderer's dev port: 4001 in the main checkout, 4100–4499 in a worktree. */
export const desktopPortOf = (worktree) => (worktree ? DESKTOP_RANGE + portOffset(worktree) : MAIN_DESKTOP_PORT);

/** The landing's dev port: 4000 in the main checkout, 4500–4899 in a worktree (same offset as the desktop's). */
export const landingPortOf = (worktree) => (worktree ? LANDING_RANGE + portOffset(worktree) : MAIN_LANDING_PORT);

/**
 * Everything about a checkout, from facts git gives: whether it is a linked
 * worktree, its branch (null when detached) and its folder. Pure.
 */
export function describeCheckout({ linked, branch, folder, home = homedir() }) {
  const worktree = linked ? worktreeName(branch, folder) : null;
  const appName = `${APP_NAME} (${worktree ?? "dev"})`;
  return {
    worktree,
    branch: branch ?? null,
    desktopPort: desktopPortOf(worktree),
    landingPort: landingPortOf(worktree),
    appName,
    dataDirName: appName,
    dataDir: join(home, "Library", "Application Support", appName),
  };
}

const git = (dir, args) => execFileSync("git", args, { cwd: dir, encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] }).trim();

/** The checkout holding `dir`, asked of git. Outside git it counts as a main checkout. */
export function checkoutInfo(dir = process.cwd(), home = homedir()) {
  let root = resolve(dir);
  let linked = false;
  let branch = null;
  try {
    root = git(dir, ["rev-parse", "--show-toplevel"]);
    const gitDir = resolve(dir, git(dir, ["rev-parse", "--git-dir"]));
    const commonDir = resolve(dir, git(dir, ["rev-parse", "--git-common-dir"]));
    linked = gitDir !== commonDir;
    try {
      branch = git(dir, ["symbolic-ref", "--short", "-q", "HEAD"]) || null;
    } catch {
      branch = null; // detached
    }
  } catch {
    // Not a git checkout (a tarball): the main checkout's values.
  }
  return { root, ...describeCheckout({ linked, branch, folder: basename(root), home }) };
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const [command, ...flags] = process.argv.slice(2);
  if (command !== "info") {
    console.error("usage: checkout.mjs info [--json]");
    process.exit(1);
  }
  const info = checkoutInfo();
  if (flags.includes("--json")) {
    console.log(JSON.stringify(info, null, 2));
  } else {
    console.log(`checkout      ${info.root}`);
    console.log(`worktree      ${info.worktree ?? "(main checkout)"}`);
    console.log(`branch        ${info.branch ?? "(detached)"}`);
    console.log(`app name      ${info.appName}`);
    console.log(`data dir      ${info.dataDir}`);
    console.log(`desktop port  ${info.desktopPort}`);
    console.log(`landing port  ${info.landingPort}`);
  }
}
