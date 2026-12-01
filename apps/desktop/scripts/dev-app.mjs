// Runs `electron-vite dev` from an Electron.app of the checkout's own, named
// after it ("agentpov (dev)" in the main checkout, "agentpov (<worktree>)" in
// a worktree: ../../../scripts/checkout.mjs) in the Dock, the menu bar and
// Cmd-Tab, so dev builds from several checkouts can be told apart and run at
// once.
//
//   node scripts/dev-app.mjs dev [electron-vite args]
//
// The bundle is a clone of node_modules' Electron.app in
// node_modules/.cache/agentpov-dev-app.noindex/ (`.noindex` keeps Spotlight
// out), with its name, our icon and the bundle id com.cesarvarela.agentpov.dev,
// signed with your "Apple Development" identity (or AGENTPOV_SIGN_IDENTITY;
// ad hoc without one). It's made again only when Electron, the name, the
// identity or the id change. Its executable stays `Electron`: the app's
// isPackaged, and with it isDev, follows that name.
//
// It hands the app the checkout's identity as environment, each unless the
// shell already set it: AGENTPOV_PORT (the renderer's dev server port),
// AGENTPOV_WORKTREE, AGENTPOV_APP_NAME and AGENTPOV_DATA_DIR (its userData).
// Elsewhere than macOS it skips the bundle and runs stock Electron.

import { execFileSync, spawn, spawnSync } from "node:child_process";
import { copyFileSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { createServer } from "node:net";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

import { checkoutInfo } from "../../../scripts/checkout.mjs";

const BUNDLE_ID = "com.cesarvarela.agentpov.dev";
const appDir = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const require = createRequire(join(appDir, "package.json"));
const say = (line) => console.log(`dev-app: ${line}`);

/** The electron package's folder, with its binary installed (electron ≥ 40 downloads it on first use, not on install). */
function ensureElectron() {
  const dir = dirname(require.resolve("electron/package.json"));
  const pathFile = join(dir, "path.txt");
  const installed = () => existsSync(pathFile) && existsSync(join(dir, "dist", readFileSync(pathFile, "utf8")));
  if (!installed()) {
    say("installing Electron's binary");
    // The package's `install-electron` bin.
    const { bin } = JSON.parse(readFileSync(join(dir, "package.json"), "utf8"));
    execFileSync(process.execPath, [join(dir, bin["install-electron"])], { cwd: dir, stdio: "inherit" });
    if (!installed()) throw new Error("dev-app: Electron's binary is still missing after install-electron.");
  }
  return dir;
}

function signingIdentity() {
  if (process.env.AGENTPOV_SIGN_IDENTITY) return process.env.AGENTPOV_SIGN_IDENTITY;
  try {
    const found = execFileSync("security", ["find-identity", "-v", "-p", "codesigning"], { encoding: "utf8" });
    return /"(Apple Development: [^"]+)"/.exec(found)?.[1] ?? "-";
  } catch {
    return "-";
  }
}

/** The checkout's bundle, made again only when what it's made of changed; returns its executable. */
function ensureBundle(electronDir, name) {
  const electronApp = join(electronDir, "dist", "Electron.app");
  const electronVersion = JSON.parse(readFileSync(join(electronDir, "package.json"), "utf8")).version;
  const identity = signingIdentity();
  const cacheDir = join(appDir, "node_modules", ".cache", "agentpov-dev-app.noindex");
  const bundle = join(cacheDir, `${name}.app`);
  const executable = join(bundle, "Contents", "MacOS", "Electron");
  const stampFile = join(cacheDir, "stamp.json");
  const stamp = JSON.stringify({ electronVersion, name, identity, id: BUNDLE_ID });
  if (existsSync(executable) && existsSync(stampFile) && readFileSync(stampFile, "utf8") === stamp) return executable;

  say(`making ${bundle}`);
  rmSync(cacheDir, { recursive: true, force: true });
  mkdirSync(cacheDir, { recursive: true });
  // An APFS clone costs no space; a plain copy elsewhere.
  try {
    execFileSync("cp", ["-cR", electronApp, bundle]);
  } catch {
    execFileSync("cp", ["-R", electronApp, bundle]);
  }
  const plist = join(bundle, "Contents", "Info.plist");
  for (const [key, value] of [["CFBundleName", name], ["CFBundleDisplayName", name], ["CFBundleIdentifier", BUNDLE_ID]]) {
    execFileSync("plutil", ["-replace", key, "-string", value, plist]);
  }
  // Electron.app's icon is a plain .icns named by CFBundleIconFile: ours goes in its place.
  const iconFile = execFileSync("plutil", ["-extract", "CFBundleIconFile", "raw", plist], { encoding: "utf8" }).trim();
  copyFileSync(join(appDir, "build", "icon.icns"), join(bundle, "Contents", "Resources", iconFile.endsWith(".icns") ? iconFile : `${iconFile}.icns`));
  if (identity === "-") say('warning: no "Apple Development" identity; signing ad hoc (set AGENTPOV_SIGN_IDENTITY to pick one).');
  execFileSync("codesign", ["--force", "--deep", "--sign", identity, bundle], { stdio: "inherit" });
  writeFileSync(stampFile, stamp);
  return executable;
}

/** Whether something already listens on `port`, on IPv4 or IPv6 loopback (Vite's `localhost` may be either). */
async function portTaken(port) {
  const tryListen = (host) =>
    new Promise((done) => {
      const server = createServer();
      server.once("error", (error) => done(error.code === "EADDRINUSE" || error.code === "EACCES"));
      server.listen({ port, host, exclusive: true }, () => server.close(() => done(false)));
    });
  return (await tryListen("127.0.0.1")) || (await tryListen("::1"));
}

/** electron-vite's CLI, run with this Node rather than whatever `electron-vite` is on PATH. */
function electronViteBin() {
  const pkgFile = require.resolve("electron-vite/package.json");
  const { bin } = JSON.parse(readFileSync(pkgFile, "utf8"));
  return join(dirname(pkgFile), typeof bin === "string" ? bin : bin["electron-vite"]);
}

const [command, ...rest] = process.argv.slice(2);
if (command !== "dev") {
  console.error("usage: dev-app.mjs dev [electron-vite args]");
  process.exit(1);
}

const checkout = checkoutInfo(appDir);
const given = {
  AGENTPOV_PORT: String(checkout.desktopPort),
  AGENTPOV_WORKTREE: checkout.worktree ?? "",
  AGENTPOV_APP_NAME: checkout.appName,
  // A macOS path; elsewhere AGENTPOV_APP_NAME alone moves Electron's default userData.
  AGENTPOV_DATA_DIR: process.platform === "darwin" ? checkout.dataDir : "",
};
const env = { ...process.env };
for (const [key, value] of Object.entries(given)) if (!env[key] && value) env[key] = value;

const port = Number(env.AGENTPOV_PORT);
if (await portTaken(port)) {
  console.error(
    `dev-app: port ${port} is already in use, so ${env.AGENTPOV_APP_NAME}'s renderer can't start there.\n` +
      `Stop whatever listens on it (lsof -nP -iTCP:${port} -sTCP:LISTEN), or pick another with AGENTPOV_PORT=<port>.`,
  );
  process.exit(1);
}

const electronDir = ensureElectron();
const bundleExecutable = process.platform === "darwin" && !env.ELECTRON_EXEC_PATH ? ensureBundle(electronDir, env.AGENTPOV_APP_NAME) : null;
if (bundleExecutable) env.ELECTRON_EXEC_PATH = bundleExecutable;
say(`${env.AGENTPOV_APP_NAME} on http://localhost:${port}${env.AGENTPOV_DATA_DIR ? `, data in ${env.AGENTPOV_DATA_DIR}` : ""}`);

/**
 * electron-vite leaves Electron running when it is stopped by a signal sent to
 * it alone (not Ctrl-C, which reaches the whole process group): end whatever
 * still runs from this checkout's bundle, which nothing else uses.
 */
function stopStrays() {
  if (!bundleExecutable) return;
  const bundle = resolve(bundleExecutable, "../../..");
  const pattern = `^${`${bundle}/Contents/`.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}`;
  spawnSync("pkill", ["-TERM", "-f", pattern], { stdio: "ignore" });
}

const child = spawn(process.execPath, [electronViteBin(), "dev", ...rest], { cwd: appDir, stdio: "inherit", env });
for (const signal of ["SIGINT", "SIGTERM", "SIGHUP"]) process.on(signal, () => child.kill(signal));
child.on("exit", (code, signal) => {
  stopStrays();
  process.exit(code ?? (signal ? 1 : 0));
});
