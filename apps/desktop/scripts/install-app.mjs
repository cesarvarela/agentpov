// Packages agentpov as a standalone app and installs it in /Applications: the
// build you use every day, which nothing in the repo touches afterwards (a
// merge, a rebuild, an agent working in main). Dev builds
// (scripts/dev-app.mjs) are named and kept apart per checkout.
//
//   node scripts/install-app.mjs build     package into node_modules/.cache/agentpov-app.noindex/
//   node scripts/install-app.mjs install   build, then replace /Applications/agentpov.app and open it
//
// It packages with electron-builder.yml, as the release does, but only as an
// unpacked app for this Mac's architecture: no DMG, no notarization, and
// signed here with your "Apple Development" identity (or
// AGENTPOV_SIGN_IDENTITY; ad hoc without one) instead of by electron-builder.
// No hardened runtime: only notarization needs it. The version is the latest
// v* tag's, with the commit in CFBundleVersion. It packages what's on disk,
// committed or not.
//
// Install from the main checkout; a worktree can only build.
// AGENTPOV_INSTALL_DIR installs somewhere other than /Applications (and then
// works in a worktree too, to try the swap out).

import { execFileSync } from "node:child_process";
import { existsSync, readdirSync, readFileSync, renameSync, rmSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

import { checkoutInfo } from "../../../scripts/checkout.mjs";

const NAME = "agentpov";
const BUNDLE_ID = "com.cesarvarela.agentpov";
const appDir = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const root = resolve(appDir, "../..");
const cacheDir = join(appDir, "node_modules", ".cache", "agentpov-app.noindex");
const installDir = process.env.AGENTPOV_INSTALL_DIR || "/Applications";
const installed = join(installDir, `${NAME}.app`);

const say = (line) => console.log(`install-app: ${line}`);
const run = (command, args, options = {}) => execFileSync(command, args, { cwd: root, stdio: "inherit", ...options });
const read = (command, args) => execFileSync(command, args, { cwd: root, encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] }).trim();

function signingIdentity() {
  if (process.env.AGENTPOV_SIGN_IDENTITY) return process.env.AGENTPOV_SIGN_IDENTITY;
  try {
    return /"(Apple Development: [^"]+)"/.exec(read("security", ["find-identity", "-v", "-p", "codesigning"]))?.[1] ?? null;
  } catch {
    return null;
  }
}

/** The latest v* tag reachable from HEAD, without the `v`; package.json's version without one. */
function version() {
  try {
    return read("git", ["describe", "--tags", "--abbrev=0", "--match", "v*"]).replace(/^v/, "");
  } catch {
    return JSON.parse(readFileSync(join(appDir, "package.json"), "utf8")).version;
  }
}

/** The one .app electron-builder wrote under `dir` (its folder is named by arch: mac, mac-arm64…). */
function findApp(dir) {
  const apps = readdirSync(dir, { withFileTypes: true })
    .filter((entry) => entry.isDirectory())
    .flatMap((entry) => readdirSync(join(dir, entry.name)).filter((name) => name.endsWith(".app")).map((name) => join(dir, entry.name, name)));
  if (apps.length !== 1) throw new Error(`install-app: expected one .app under ${dir}, found ${apps.length}: ${apps.join(", ")}`);
  return apps[0];
}

/** Builds and signs the app; returns its path. */
function build() {
  if (process.platform !== "darwin") throw new Error("install-app: macOS only.");
  const commit = read("git", ["rev-parse", "--short", "HEAD"]);
  const appVersion = version();
  const dirty = read("git", ["status", "--porcelain"]);
  say(`building ${NAME} ${appVersion} at ${commit}`);
  if (dirty) say("warning: the working tree has uncommitted changes; they are packaged too (it builds what is on disk).");

  run("pnpm", ["install", "--frozen-lockfile", "--prefer-offline", "--reporter=silent"]);
  run("pnpm", ["-F", "@agentpov/core", "build"]);
  run("pnpm", ["exec", "electron-vite", "build"], { cwd: appDir });

  rmSync(cacheDir, { recursive: true, force: true });
  const arch = process.arch === "arm64" ? "arm64" : "x64";
  run(
    "pnpm",
    [
      "exec", "electron-builder", "--mac", "dir", `--${arch}`, "--publish", "never",
      `-c.directories.output=${cacheDir}`,
      "-c.mac.identity=null",
      "-c.mac.notarize=false",
      `-c.extraMetadata.version=${appVersion}`,
      `-c.buildVersion=${appVersion}+${commit}`,
    ],
    { cwd: appDir, env: { ...process.env, CSC_IDENTITY_AUTO_DISCOVERY: "false" } },
  );
  const bundle = findApp(cacheDir);

  const identity = signingIdentity();
  if (!identity) say('warning: no "Apple Development" identity; signing ad hoc (set AGENTPOV_SIGN_IDENTITY to pick one).');
  say(`signing as ${identity ?? "ad hoc"}`);
  run("codesign", ["--force", "--deep", "--sign", identity ?? "-", bundle]);
  run("codesign", ["--verify", "--deep", "--strict", bundle]);
  say(`built ${bundle} (${appVersion}, ${commit}${dirty ? ", with uncommitted changes" : ""})`);
  return bundle;
}

/** Whether the installed app is running, by its executable's path. */
function running() {
  try {
    execFileSync("pgrep", ["-f", join(installed, "Contents", "MacOS")], { stdio: "ignore" });
    return true;
  } catch {
    return false;
  }
}

/** Asks the installed app to quit, if it runs, and waits for it to go. */
async function quitInstalled() {
  if (!running()) return;
  say(`asking ${NAME} to quit`);
  execFileSync("osascript", ["-e", `tell application id "${BUNDLE_ID}" to quit`], { stdio: "ignore" });
  for (let waited = 0; running(); waited++) {
    if (waited === 30) throw new Error(`install-app: ${NAME} didn't quit within 30 s; quit it and run again.`);
    await new Promise((done) => setTimeout(done, 1000));
  }
}

const command = process.argv[2];
if (command === "build") {
  build();
} else if (command === "install") {
  const checkout = checkoutInfo(appDir);
  if (checkout.worktree && !process.env.AGENTPOV_INSTALL_DIR) {
    console.error(`install-app: this is worktree ${checkout.worktree}. Install from the main checkout once the work is merged; here, build only (pnpm -F @agentpov/desktop build:app).`);
    process.exit(1);
  }
  const bundle = build();
  await quitInstalled();
  const old = `${installed}.old`;
  // A big tree on macOS can come back ENOTEMPTY mid-removal: retry, as rimraf does.
  const removeOld = () => rmSync(old, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
  removeOld();
  if (existsSync(installed)) renameSync(installed, old);
  // The cache and /Applications are one volume on a Mac with one disk; a copy otherwise.
  try {
    renameSync(bundle, installed);
  } catch {
    execFileSync("ditto", [bundle, installed]);
  }
  removeOld();
  say(`installed ${installed}; opening it`);
  execFileSync("open", [installed]);
} else {
  console.error("usage: install-app.mjs build | install");
  process.exit(1);
}
