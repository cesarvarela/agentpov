#!/usr/bin/env node
// Runs the committed test fixtures in fixtures/ (see fixtures/README.md).
//
// A fixture is never used in place: inside this repo an agent would also load
// agentpov's own CLAUDE.md, .claude/ and git root, and the result would say
// more about this repo than about the fixture. So every run copies the
// fixture out to a fresh folder under the OS temp folder, refuses to go on if
// that folder sits inside any git work tree, runs `git init` where the
// fixture asks, runs the command there and deletes the folder again.
//
//   pnpm fixture list
//   pnpm fixture run <provider>/<scenario> [--keep] [--no-setup] [--user <name>] [-- <command…>]
//   pnpm fixture check
//
// run: the command runs with cwd = the folder the fixture says to open and
// these variables added to the environment (HOME is left alone, so real
// agents keep their sign-in):
//   AGENTPOV_FIXTURE          the fixture's name
//   AGENTPOV_FIXTURE_DIR      the temp folder
//   AGENTPOV_FIXTURE_PROJECT  the folder to open (also the cwd)
//   AGENTPOV_FIXTURE_HOME     the copied fake home (<dir>/home)
//   AGENTPOV_FIXTURE_CONFIG_<PROVIDER>  each provider config dir the fixture declares
//   CLAUDE_CONFIG_DIR, CODEX_HOME       the same, for the providers that read one
// With no command it prints the paths; --keep leaves the folder behind. The
// folder is deleted on exit, failure and SIGINT/SIGTERM/SIGHUP unless --keep,
// and the exit code is the command's.
//
// Stored names: under a fixture's project/ and home/, every name that starts
// with "." is stored as "dot-" + the rest (.claude -> dot-claude, .env ->
// dot-env, .gitignore -> dot-gitignore), so no agent working in this repo
// finds a fixture's config folders, and git applies no fixture .gitignore to
// the repo. The copy turns every "dot-X" back into ".X", at every depth and in
// symlink targets. fixture.json, copyPart's `rel` and everything a command sees
// use the real names. A real name starting with "dot-" cannot be stored.
//
// check: every fixture.json is valid, every file under fixtures/ is tracked
// by git (none ignored, untracked or with a mode git would not keep), no name
// under project/ or home/ starts with "." (or stores a .git), every symlink
// stays inside its tree, every placeholder is declared, and every fixture
// copies out cleanly (without its setup step, which may need an agent CLI).
//
// Import materializeFixture() (temp folder + cleanup) or the lower-level
// loadFixture/copyPart/gitInit/runSetup to build a fixture somewhere else.

import { execFileSync, spawn, spawnSync } from "node:child_process";
import {
  chmodSync,
  copyFileSync,
  existsSync,
  lstatSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  readlinkSync,
  realpathSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from "node:fs";
import { constants as osConstants, tmpdir, userInfo } from "node:os";
import { dirname, isAbsolute, join, relative, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";

export const repoRoot = resolve(dirname(fileURLToPath(import.meta.url)), "..");
export const fixturesDir = join(repoRoot, "fixtures");

const SPEC_FILE = "fixture.json";
/** The two trees a fixture may have, copied to <dir>/project and <dir>/home. */
const PARTS = ["project", "home"];
/** A name starting with "." is stored with this prefix instead of the dot (see the top of this file). */
export const STORED_DOT = "dot-";
/** Finder litter: never copied, never reported. */
const SKIP = new Set([".DS_Store"]);
const TOKEN = /@@([A-Z]+)@@/g;
const HAS_TOKEN = /@@[A-Z]+@@/;
const PLACEHOLDERS = ["DIR", "PROJECT", "HOME", "USER"];
const PROVIDERS = ["claude-code", "codex", "antigravity", "grok-build"];
/** The variable each provider reads its user config dir from, where it has one. */
const CONFIG_ENV = { "claude-code": "CLAUDE_CONFIG_DIR", codex: "CODEX_HOME" };
const SPEC_KEYS = ["description", "open", "git", "configDirs", "dirs", "substitute", "targets", "setup"];

/** Names of every fixture (`<provider>/<scenario>`) under `root` (default fixtures/), sorted. */
export function listFixtures({ root = fixturesDir } = {}) {
  const names = [];
  for (const group of readdirSync(root, { withFileTypes: true })) {
    if (!group.isDirectory()) continue;
    for (const scenario of readdirSync(join(root, group.name), { withFileTypes: true })) {
      if (scenario.isDirectory() && existsSync(join(root, group.name, scenario.name, SPEC_FILE))) {
        names.push(`${group.name}/${scenario.name}`);
      }
    }
  }
  return names.sort();
}

/** Reads and validates `<root>/<name>/fixture.json` (root: fixtures/). Throws listing every problem. */
export function loadFixture(name, { root = fixturesDir } = {}) {
  const dir = join(root, name);
  if (!/^[a-z0-9-]+\/[a-z0-9-]+$/.test(name) || !existsSync(join(dir, SPEC_FILE))) {
    throw new Error(`no fixture "${name}" (pnpm fixture list shows them)`);
  }
  let raw;
  try {
    raw = JSON.parse(readFileSync(join(dir, SPEC_FILE), "utf8"));
  } catch (error) {
    throw new Error(`${name}/${SPEC_FILE}: ${error.message}`);
  }
  const problems = [];
  const spec = {
    description: raw.description,
    open: raw.open,
    git: (raw.git ?? []).map((entry) => (typeof entry === "string" ? { path: entry, args: [] } : { args: [], ...entry })),
    configDirs: raw.configDirs ?? {},
    dirs: raw.dirs ?? [],
    substitute: raw.substitute ?? [],
    targets: raw.targets ?? [],
    setup: raw.setup,
  };
  const inPart = (what, rel) => {
    if (typeof rel !== "string" || isAbsolute(rel) || rel.split("/").includes("..")) {
      problems.push(`${what}: "${rel}" must be a relative path without ..`);
    } else if (!PARTS.includes(rel.split("/")[0])) {
      problems.push(`${what}: "${rel}" must start with ${PARTS.join("/ or ")}/`);
    } else if (rel.split("/").some((seg) => seg.startsWith(STORED_DOT))) {
      problems.push(`${what}: "${rel}": use real names here; a real name cannot start with "${STORED_DOT}"`);
    }
  };
  // fixture.json uses real names; on disk they are stored names.
  const onDisk = (rel) => {
    try {
      return existsSync(join(dir, storedPath(rel)));
    } catch {
      return false;
    }
  };
  for (const key of Object.keys(raw)) if (!SPEC_KEYS.includes(key)) problems.push(`unknown key "${key}"`);
  if (typeof spec.description !== "string" || !spec.description) problems.push("description: required");
  inPart("open", spec.open);
  if (typeof spec.open === "string" && !spec.open.startsWith("project")) problems.push("open: must be project or inside it");
  for (const entry of spec.git) {
    inPart("git", entry.path);
    if (!Array.isArray(entry.args) || entry.args.some((arg) => typeof arg !== "string")) problems.push(`git: args of ${entry.path} must be strings`);
  }
  for (const [provider, rel] of Object.entries(spec.configDirs)) {
    if (!PROVIDERS.includes(provider)) problems.push(`configDirs: unknown provider "${provider}"`);
    inPart(`configDirs.${provider}`, rel);
    if (typeof rel === "string" && !onDisk(rel)) problems.push(`configDirs.${provider}: ${rel} does not exist`);
  }
  for (const rel of spec.dirs) inPart("dirs", rel);
  for (const rel of spec.substitute) {
    inPart("substitute", rel);
    if (typeof rel === "string" && !onDisk(rel)) problems.push(`substitute: ${rel} does not exist`);
  }
  if (!Array.isArray(spec.targets) || spec.targets.some((t) => typeof t !== "string")) problems.push("targets: must be strings");
  if (spec.setup !== undefined && (typeof spec.setup !== "string" || !existsSync(join(dir, spec.setup)))) {
    problems.push(`setup: ${spec.setup} does not exist`);
  }
  if (problems.length > 0) throw new Error(`${name}/${SPEC_FILE}:\n  ${problems.join("\n  ")}`);
  return { name, dir, spec };
}

/** The OS user name, which Antigravity expands `{user}` to; `@@USER@@` resolves to it. */
export function osUser() {
  try {
    return userInfo().username || process.env.USER || "fixture-user";
  } catch {
    return process.env.USER || "fixture-user";
  }
}

/** The stored name of a real file or folder name: ".X" -> "dot-X". Throws on a real name starting with "dot-". */
export function storedName(name) {
  if (name.startsWith(STORED_DOT)) throw new Error(`"${name}": a real name cannot start with "${STORED_DOT}" (it would be read back as ".${name.slice(STORED_DOT.length)}")`);
  return name.startsWith(".") ? STORED_DOT + name.slice(1) : name;
}

/** The real name of a stored name: "dot-X" -> ".X"; anything else is unchanged. */
export function realName(name) {
  return name.startsWith(STORED_DOT) ? `.${name.slice(STORED_DOT.length)}` : name;
}

const mapSegments = (path, map) => path.split("/").map((seg) => (seg === "" || seg === "." || seg === ".." ? seg : map(seg))).join("/");
/** A fixture-relative path (e.g. "home/.claude") as stored on disk ("home/dot-claude"). Leaves "." and ".." alone. */
export const storedPath = (path) => mapSegments(path, storedName);
/** A stored path or symlink target with every "dot-X" segment read back as ".X". */
export const realPath = (path) => mapSegments(path, realName);

function resolveTokens(text, vars, where) {
  return text.replace(TOKEN, (match, key) => {
    if (!PLACEHOLDERS.includes(key)) throw new Error(`${where}: unknown placeholder ${match}`);
    if (vars[key] === undefined) throw new Error(`${where}: no value for ${match} here`);
    return vars[key];
  });
}

/**
 * Copies the fixture's `rel` (a tree named by its real names, e.g. "project"
 * or "home/.claude") to `dest`, which must not exist yet. Every stored
 * "dot-X" name becomes ".X", symlinks are copied with the same done to their
 * (relative) targets, `@@X@@` in file and folder names is resolved, and so is
 * `@@X@@` in the content of files the spec lists in `substitute`.
 * `vars`: { DIR, PROJECT, HOME, USER }.
 */
export function copyPart(fixture, rel, dest, vars) {
  const substitute = new Set(fixture.spec.substitute.map(storedPath));
  const walk = (srcRel, to) => {
    const from = join(fixture.dir, srcRel);
    const stat = lstatSync(from);
    if (stat.isSymbolicLink()) {
      symlinkSync(realPath(readlinkSync(from)), to);
    } else if (stat.isDirectory()) {
      mkdirSync(to, { recursive: true });
      for (const name of readdirSync(from).sort()) {
        if (SKIP.has(name)) continue;
        const real = realName(name);
        if (real === ".git") throw new Error(`${fixture.name}: ${srcRel}/${name}: a fixture cannot hold a repository; list the folder under "git" instead`);
        if (name.startsWith(".")) throw new Error(`${fixture.name}: ${srcRel}/${name}: store it as ${storedName(name)}`);
        if (real === "." || real === "..") throw new Error(`${fixture.name}: ${srcRel}/${name}: not a usable name`);
        walk(`${srcRel}/${name}`, join(to, resolveTokens(real, vars, `${fixture.name}/${srcRel}`)));
      }
    } else if (stat.isFile()) {
      if (substitute.has(srcRel)) {
        writeFileSync(to, resolveTokens(readFileSync(from, "utf8"), vars, `${fixture.name}/${srcRel}`));
      } else {
        copyFileSync(from, to);
      }
      chmodSync(to, stat.mode & 0o777);
    } else {
      throw new Error(`${fixture.name}/${srcRel}: not a file, folder or symlink`);
    }
  };
  walk(storedPath(rel), dest);
}

/** process.env without GIT_* variables, so a GIT_DIR or ceiling inherited from a hook can't redirect or blind git. */
function gitEnv() {
  return Object.fromEntries(Object.entries(process.env).filter(([key]) => !key.startsWith("GIT_")));
}

/** Throws if `dir` is inside a git work tree or git dir. */
export function assertOutsideGit(dir) {
  const result = spawnSync("git", ["rev-parse", "--absolute-git-dir"], { cwd: dir, env: gitEnv(), encoding: "utf8" });
  if (result.error) throw new Error(`git is needed to check the temp folder: ${result.error.message}`);
  if (result.status === 0) {
    throw new Error(`${dir} is inside the git repository ${result.stdout.trim()}; an agent there would load that repo too. Point TMPDIR somewhere outside any repo.`);
  }
}

export function gitInit(path, args = []) {
  execFileSync("git", ["init", "-q", ...args], { cwd: path, env: gitEnv(), stdio: ["ignore", "ignore", "inherit"] });
}

/** The variables a command run in the fixture gets (to add to process.env). */
export function fixtureEnv(fixture, { dir, project, home }) {
  const env = {
    AGENTPOV_FIXTURE: fixture.name,
    AGENTPOV_FIXTURE_DIR: dir,
    AGENTPOV_FIXTURE_PROJECT: project,
    AGENTPOV_FIXTURE_HOME: home,
  };
  for (const [provider, rel] of Object.entries(fixture.spec.configDirs)) {
    const path = join(dir, rel);
    env[`AGENTPOV_FIXTURE_CONFIG_${provider.toUpperCase().replace(/-/g, "_")}`] = path;
    if (CONFIG_ENV[provider]) env[CONFIG_ENV[provider]] = path;
  }
  return env;
}

/** Runs the fixture's setup script with node, cwd `cwd`, `env` added to process.env. Its output goes to stderr. */
export function runSetup(fixture, env, cwd) {
  if (!fixture.spec.setup) return;
  const result = spawnSync(process.execPath, [join(fixture.dir, fixture.spec.setup)], {
    cwd,
    env: { ...process.env, ...env },
    stdio: ["ignore", 2, 2],
  });
  if (result.error) throw result.error;
  if (result.status !== 0) throw new Error(`${fixture.name}: setup ${fixture.spec.setup} exited with ${result.status ?? result.signal}`);
}

/**
 * Copies a fixture into a fresh folder under the OS temp folder and returns
 * { name, dir, project (the folder to open), home, env, cleanup }. Throws,
 * having removed the folder, if anything fails. The caller deletes it with
 * cleanup(); nothing here installs signal handlers.
 */
export function materializeFixture(name, { prefix = "agentpov-fixture-", setup = true, user = osUser(), root = fixturesDir } = {}) {
  const fixture = loadFixture(name, { root });
  // realpath: macOS's tmpdir is a /var symlink, and agents report real paths.
  const dir = realpathSync(mkdtempSync(join(tmpdir(), prefix)));
  const cleanup = () => rmSync(dir, { recursive: true, force: true });
  try {
    assertOutsideGit(dir);
    const paths = { dir, project: join(dir, fixture.spec.open), home: join(dir, "home") };
    const vars = { DIR: dir, PROJECT: paths.project, HOME: paths.home, USER: user };
    for (const part of PARTS) if (existsSync(join(fixture.dir, part))) copyPart(fixture, part, join(dir, part), vars);
    mkdirSync(paths.home, { recursive: true });
    for (const rel of fixture.spec.dirs) mkdirSync(join(dir, resolveTokens(rel, vars, `${name} dirs`)), { recursive: true });
    if (!lstatSync(paths.project, { throwIfNoEntry: false })?.isDirectory()) throw new Error(`${name}: open folder ${fixture.spec.open} is missing after the copy`);
    for (const { path, args } of fixture.spec.git) gitInit(join(dir, path), args);
    const env = fixtureEnv(fixture, paths);
    if (setup) runSetup(fixture, env, paths.project);
    return { name, fixture, ...paths, env, cleanup };
  } catch (error) {
    cleanup();
    throw error;
  }
}

// ---- check ----------------------------------------------------------------

function walkDisk(root, visit, rel = "") {
  for (const entry of readdirSync(join(root, rel), { withFileTypes: true })) {
    if (SKIP.has(entry.name)) continue;
    const path = rel ? `${rel}/${entry.name}` : entry.name;
    visit(path, entry);
    if (entry.isDirectory() && !entry.isSymbolicLink()) walkDisk(root, visit, path);
  }
}

/** Every problem with the fixtures, as lines; empty when all is well. */
export function checkFixtures({ log = () => {} } = {}) {
  const problems = [];
  const names = listFixtures();
  if (names.length === 0) problems.push("no fixtures found");

  // Git keeps every file on disk, with its mode.
  const inGit = spawnSync("git", ["ls-files", "-s", "-z", "--", "fixtures"], { cwd: repoRoot, env: gitEnv(), encoding: "utf8" });
  if (inGit.status !== 0) {
    log(`git ls-files failed (${(inGit.stderr || inGit.error?.message || "").trim()}): tracking not checked`);
  } else {
    const tracked = new Map();
    for (const record of inGit.stdout.split("\0").filter(Boolean)) {
      const [meta, path] = record.split("\t");
      tracked.set(path, meta.split(" ")[0]);
    }
    walkDisk(fixturesDir, (path, entry) => {
      if (entry.isDirectory()) return;
      const repoPath = `fixtures/${path}`;
      const mode = tracked.get(repoPath);
      if (!mode) {
        // check-ignore -v also prints the negation that re-includes a path; only a plain pattern ignores it.
        const match = spawnSync("git", ["check-ignore", "-v", "--no-index", repoPath], { cwd: repoRoot, env: gitEnv(), encoding: "utf8" }).stdout.split("\t")[0];
        const ignored = match && !match.split(":").slice(2).join(":").startsWith("!");
        problems.push(`${repoPath}: not tracked by git${ignored ? ` (ignored by ${match})` : " (git add it)"}`);
        return;
      }
      const stat = lstatSync(join(fixturesDir, path));
      const want = stat.isSymbolicLink() ? "120000" : stat.mode & 0o111 ? "100755" : "100644";
      if (mode !== want) problems.push(`${repoPath}: git has mode ${mode}, disk has ${want}`);
    });
  }

  for (const name of names) {
    let fixture;
    try {
      fixture = loadFixture(name);
    } catch (error) {
      problems.push(error.message);
      continue;
    }
    const allowed = new Set([SPEC_FILE, ...PARTS, ...(fixture.spec.setup ? [fixture.spec.setup] : [])]);
    for (const entry of readdirSync(fixture.dir)) {
      if (!SKIP.has(entry) && !allowed.has(entry)) problems.push(`${name}/${entry}: only ${[...allowed].join(", ")} belong beside ${SPEC_FILE}`);
    }
    const substitute = new Set(fixture.spec.substitute.map(storedPath));
    for (const part of PARTS) {
      if (!existsSync(join(fixture.dir, part))) continue;
      walkDisk(fixture.dir, (path, entry) => {
        const where = `${name}/${path}`;
        const real = realName(entry.name);
        if (entry.name.startsWith(".")) problems.push(`${where}: store it as ${STORED_DOT}${entry.name.slice(1)} (names starting with "." are stored with "${STORED_DOT}")`);
        else if (real === ".git") problems.push(`${where}: a fixture cannot hold a repository; list the folder under "git"`);
        else if (real === "." || real === "..") problems.push(`${where}: not a usable name`);
        for (const [token, key] of entry.name.matchAll(TOKEN)) if (!PLACEHOLDERS.includes(key)) problems.push(`${where}: unknown placeholder ${token}`);
        if (entry.isSymbolicLink()) {
          const target = readlinkSync(join(fixture.dir, path));
          if (target.split("/").some((seg) => seg.startsWith(".") && seg !== "." && seg !== "..")) problems.push(`${where}: symlink target names a "." name; use the stored name (${target})`);
          const landing = resolve(dirname(join(fixture.dir, path)), target);
          if (isAbsolute(target)) problems.push(`${where}: symlink to an absolute path (${target})`);
          else if (!landing.startsWith(join(fixture.dir, part) + sep)) problems.push(`${where}: symlink leaves ${part}/ (${target})`);
          else if (!existsSync(landing)) problems.push(`${where}: dangling symlink (${target})`);
        } else if (entry.isFile()) {
          const text = readFileSync(join(fixture.dir, path), "utf8");
          const tokens = [...text.matchAll(TOKEN)].map((m) => m[0]);
          if (tokens.length > 0 && !substitute.has(path)) problems.push(`${where}: holds ${tokens[0]} but is not listed in "substitute"`);
          if (substitute.has(path) && tokens.length === 0) problems.push(`${where}: listed in "substitute" but holds no placeholder`);
          for (const token of tokens) if (!PLACEHOLDERS.includes(token.slice(2, -2))) problems.push(`${where}: unknown placeholder ${token}`);
        }
      }, part);
    }

    // Copies out cleanly (setup skipped: it may need an agent CLI).
    let copy;
    try {
      copy = materializeFixture(name, { setup: false });
      walkDisk(copy.dir, (path, entry) => {
        if (/(^|\/)\.git(\/|$)/.test(path)) return;
        if (entry.name.startsWith(STORED_DOT) || HAS_TOKEN.test(entry.name)) problems.push(`${name}: copy still has ${path}`);
        if (entry.isSymbolicLink() && !existsSync(join(copy.dir, path))) problems.push(`${name}: symlink ${path} does not resolve in the copy`);
      });
      for (const rel of fixture.spec.substitute) {
        const out = join(copy.dir, resolveTokens(rel, { DIR: copy.dir, PROJECT: copy.project, HOME: copy.home, USER: osUser() }, name));
        if (HAS_TOKEN.test(readFileSync(out, "utf8"))) problems.push(`${name}: ${rel} still has a placeholder after the copy`);
      }
      for (const { path } of fixture.spec.git) {
        if (!existsSync(join(copy.dir, path, ".git"))) problems.push(`${name}: git init did not run in ${path}`);
      }
      for (const target of fixture.spec.targets) {
        if (!existsSync(join(copy.project, target))) problems.push(`${name}: target "${target}" does not exist in the copy`);
      }
      log(`ok  ${name}`);
    } catch (error) {
      problems.push(`${name}: copy failed: ${error.message}`);
    } finally {
      if (copy) {
        copy.cleanup();
        if (existsSync(copy.dir)) problems.push(`${name}: ${copy.dir} survived cleanup`);
      }
    }
  }
  return problems;
}

// ---- CLI ------------------------------------------------------------------

const USAGE = `usage:
  pnpm fixture list
  pnpm fixture run <provider>/<scenario> [--keep] [--no-setup] [--user <name>] [-- <command…>]
  pnpm fixture check`;

function cliList() {
  for (const name of listFixtures()) {
    const { spec } = loadFixture(name);
    console.log(`${name.padEnd(36)} ${spec.description}`);
  }
}

function cliCheck() {
  const problems = checkFixtures({ log: (line) => console.log(line) });
  for (const problem of problems) console.error(`FAIL ${problem}`);
  console.log(problems.length === 0 ? `fixture check: ${listFixtures().length} fixtures OK` : `fixture check: ${problems.length} problem(s)`);
  process.exit(problems.length === 0 ? 0 : 1);
}

function cliRun(args) {
  let name;
  let keep = false;
  let setup = true;
  let user;
  let command = [];
  for (let i = 0; i < args.length; i++) {
    const arg = args[i];
    if (arg === "--") {
      command = args.slice(i + 1);
      break;
    } else if (arg === "--keep") keep = true;
    else if (arg === "--no-setup") setup = false;
    else if (arg === "--user") user = args[++i];
    else if (arg.startsWith("--")) {
      console.error(`unknown option ${arg}\n${USAGE}`);
      process.exit(2);
    } else if (!name) name = arg;
    else {
      // pnpm may drop the "--": the command starts at the first other word.
      command = args.slice(i);
      break;
    }
  }
  if (!name || (args.includes("--user") && !user)) {
    console.error(USAGE);
    process.exit(2);
  }

  let fx = null;
  let child = null;
  let done = false;
  const say = (line) => console.error(`fixture: ${line}`);
  const finish = (code) => {
    if (done) return;
    done = true;
    if (fx) {
      if (keep) say(`kept ${fx.dir}`);
      else {
        fx.cleanup();
        say(`removed ${fx.dir}`);
      }
    }
    process.exit(code);
  };
  // Last line of defence (an uncaught error, process.exit elsewhere).
  process.on("exit", () => {
    if (fx && !keep && !done) fx.cleanup();
  });
  for (const signal of ["SIGINT", "SIGTERM", "SIGHUP"]) {
    process.on(signal, () => {
      const code = 128 + osConstants.signals[signal];
      if (!child || child.exitCode !== null || child.signalCode !== null) return finish(code);
      // Let the command stop first, so nothing writes into a folder being deleted.
      say(`${signal}: stopping the command`);
      child.kill(signal);
      child.once("exit", () => finish(code));
      setTimeout(() => {
        child.kill("SIGKILL");
        finish(code);
      }, 5000).unref();
    });
  }

  try {
    fx = materializeFixture(name, { setup, ...(user ? { user } : {}) });
  } catch (error) {
    console.error(`fixture: ${error.message}`);
    finish(1);
    return;
  }
  say(`${name} in ${fx.dir}`);
  if (command.length === 0) {
    for (const [key, value] of Object.entries(fx.env)) console.log(`${key}=${value}`);
    if (!keep) say("no command given; pass --keep to keep the folder");
    finish(0);
    return;
  }
  child = spawn(command[0], command.slice(1), { cwd: fx.project, env: { ...process.env, ...fx.env }, stdio: "inherit" });
  child.on("error", (error) => {
    console.error(`fixture: ${command[0]}: ${error.message}`);
    finish(127);
  });
  child.on("exit", (code, signal) => finish(code ?? 128 + (osConstants.signals[signal] ?? 0)));
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const [verb, ...rest] = process.argv.slice(2);
  if (verb === "list") cliList();
  else if (verb === "check") cliCheck();
  else if (verb === "run") cliRun(rest);
  else {
    console.error(USAGE);
    process.exit(verb ? 2 : 0);
  }
}
