// Starts this checkout's dev build (scripts/dev-app.mjs) under a fake HOME
// with remote debugging on, and stops exactly that process tree again.

import { spawn, spawnSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { createServer } from "node:net";
import { join } from "node:path";

const sleep = (ms) => new Promise((done) => setTimeout(done, ms));

/** Whether something listens on `port` on IPv4 or IPv6 loopback. */
export async function portTaken(port) {
  const tryListen = (host) =>
    new Promise((done) => {
      const server = createServer();
      server.once("error", (error) => done(error.code === "EADDRINUSE" || error.code === "EACCES"));
      server.listen({ port, host, exclusive: true }, () => server.close(() => done(false)));
    });
  return (await tryListen("127.0.0.1")) || (await tryListen("::1"));
}

/**
 * The dev bundle dev-app.mjs made for this checkout, and the signing identity
 * it was made with. dev-app signs the bundle with the login keychain, which a
 * fake HOME can't see: it would find no identity, decide the bundle is stale
 * and re-sign it ad hoc. So app-check hands it the recorded identity and
 * refuses to run when the bundle doesn't exist yet or no longer matches.
 */
export function devBundle(appDir, appName) {
  const cacheDir = join(appDir, "node_modules", ".cache", "agentpov-dev-app.noindex");
  const stampFile = join(cacheDir, "stamp.json");
  const bundle = join(cacheDir, `${appName}.app`);
  const hint = "Run `pnpm -F @agentpov/desktop dev` once with your real HOME to (re)make it, quit it, then run app-check again.";
  if (!existsSync(stampFile) || !existsSync(join(bundle, "Contents", "MacOS", "Electron"))) {
    throw new Error(`this checkout's dev bundle doesn't exist yet (${bundle}). ${hint}`);
  }
  const stamp = JSON.parse(readFileSync(stampFile, "utf8"));
  const electronVersion = JSON.parse(readFileSync(join(appDir, "node_modules", "electron", "package.json"), "utf8")).version;
  if (stamp.name !== appName || stamp.electronVersion !== electronVersion) {
    throw new Error(`this checkout's dev bundle is stale (made for ${stamp.name}, Electron ${stamp.electronVersion}). ${hint}`);
  }
  return { bundle, identity: stamp.identity };
}

/**
 * Spawns `node scripts/dev-app.mjs dev --remoteDebuggingPort <port>` in its
 * own process group, its output collected in `output` (and echoed when
 * `verbose`). Returns a handle whose `stop()` ends the whole tree.
 */
export function launch({ appDir, env, debugPort, bundle, verbose }) {
  const output = [];
  const child = spawn(process.execPath, ["scripts/dev-app.mjs", "dev", "--remoteDebuggingPort", String(debugPort)], {
    cwd: appDir,
    env,
    detached: true,
    stdio: ["ignore", "pipe", "pipe"],
  });
  let exited = child.exitCode !== null;
  child.on("exit", () => (exited = true));
  for (const [stream, name] of [[child.stdout, "out"], [child.stderr, "err"]]) {
    let partial = "";
    stream.setEncoding("utf8");
    stream.on("data", (chunk) => {
      const lines = (partial + chunk).split("\n");
      partial = lines.pop();
      for (const line of lines) {
        output.push({ stream: name, line, at: Date.now() });
        if (verbose) console.log(`  [app ${name}] ${line}`);
      }
    });
  }

  /** Whether any process still runs from this checkout's dev bundle. */
  const bundleProcesses = () => {
    const found = spawnSync("pgrep", ["-f", `${bundle}/Contents/`], { encoding: "utf8" });
    return found.stdout.trim().split("\n").filter(Boolean);
  };

  async function stop() {
    const group = -child.pid;
    const signal = (sig) => {
      try {
        process.kill(group, sig);
      } catch {
        // Already gone.
      }
    };
    signal("SIGTERM");
    const settled = async (ms) => {
      const deadline = Date.now() + ms;
      while (Date.now() < deadline) {
        if (exited && bundleProcesses().length === 0 && !(await portTaken(debugPort))) return true;
        await sleep(200);
      }
      return false;
    };
    if (await settled(8_000)) return;
    signal("SIGKILL");
    // Electron helpers re-parent to launchd when the main process dies first;
    // they still run from this checkout's bundle, which only this launch uses
    // (a second launch of this checkout would have failed on its ports).
    spawnSync("pkill", ["-KILL", "-f", `${bundle}/Contents/`], { stdio: "ignore" });
    if (await settled(5_000)) return;
    throw new Error(`the app didn't stop: processes ${bundleProcesses().join(", ") || "none"}, debug port ${debugPort} ${(await portTaken(debugPort)) ? "still taken" : "free"}`);
  }

  return { child, output, stop, hasExited: () => exited };
}
