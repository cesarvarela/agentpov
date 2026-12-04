// One app-check session: a fresh temp folder with the fixture project and a
// fake home, this checkout's dev build launched against them with remote
// debugging on, the fixture folder opened, and everything torn down again.

import { execFileSync } from "node:child_process";
import { mkdtempSync, realpathSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

import { checkoutInfo } from "../../../../scripts/checkout.mjs";
import { connect, findPage } from "./cdp.mjs";
import { buildFixture } from "./fixture.mjs";
import { devBundle, launch, portTaken } from "./launch.mjs";

export const appDir = resolve(fileURLToPath(import.meta.url), "../../..");
export const repoRoot = resolve(appDir, "../..");

/** Remote debugging sits this far above the checkout's renderer port (4001 → 9001, a worktree's 41xx → 91xx). */
const DEBUG_PORT_OFFSET = 5000;

/**
 * Sets everything up and returns the session. `log` prints progress. On any
 * failure part-way it tears down what it already started before rethrowing.
 */
export async function startSession({ hidden = true, keep = false, buildCore = true, verbose = false, log = () => {}, onSession = () => {} } = {}) {
  const checkout = checkoutInfo(appDir);
  const rendererPort = checkout.desktopPort;
  const debugPort = rendererPort + DEBUG_PORT_OFFSET;
  const session = {
    checkout,
    rendererPort,
    debugPort,
    tmp: null,
    project: null,
    home: null,
    bundle: null,
    app: null,
    page: null,
    keep,
    stopped: false,
  };
  // Hand the session out at once, so an interrupt mid-setup can stop it.
  onSession(session);
  const stillWanted = () => {
    if (session.stopped) throw new Error("stopped during setup");
  };

  try {
    for (const [port, what] of [[rendererPort, "renderer dev server"], [debugPort, "remote debugging"]]) {
      if (await portTaken(port)) {
        throw new Error(
          `port ${port} (${what} for ${checkout.appName}) is already in use. ` +
            `Is this checkout's dev build already running? Quit it, or find the owner with: lsof -nP -iTCP:${port} -sTCP:LISTEN`,
        );
      }
    }
    const { bundle, identity } = devBundle(appDir, checkout.appName);
    session.bundle = bundle;

    if (buildCore) {
      log("building @agentpov/core (the desktop app bundles it from dist)");
      execFileSync("pnpm", ["-F", "@agentpov/core", "build"], { cwd: repoRoot, stdio: ["ignore", "ignore", "inherit"] });
    }

    stillWanted();
    // realpath: macOS's tmpdir is a /var symlink, and the app shows real paths.
    session.tmp = realpathSync(mkdtempSync(join(tmpdir(), "agentpov-app-check-")));
    session.project = join(session.tmp, "proj");
    session.home = join(session.tmp, "home");
    buildFixture({ repoRoot, project: session.project, home: session.home });
    log(`fixture in ${session.tmp}`);

    const env = {
      ...process.env,
      HOME: session.home,
      AGENTPOV_PORT: String(rendererPort),
      AGENTPOV_APP_NAME: checkout.appName,
      AGENTPOV_WORKTREE: checkout.worktree ?? "",
      AGENTPOV_DATA_DIR: join(session.home, "Library", "Application Support", checkout.appName),
      AGENTPOV_SIGN_IDENTITY: identity,
      // No window, no Dock icon, no focus taken (src/main/index.ts).
      ...(hidden ? { AGENTPOV_HIDDEN: "1" } : {}),
    };
    // Agent config the real shell may point elsewhere.
    for (const key of [...(hidden ? [] : ["AGENTPOV_HIDDEN"]), "CLAUDE_CONFIG_DIR", "CODEX_HOME", "GEMINI_CLI_HOME", "XDG_CONFIG_HOME", "ELECTRON_EXEC_PATH"]) delete env[key];

    stillWanted();
    log(`launching ${checkout.appName} (renderer ${rendererPort}, debugging ${debugPort})`);
    session.app = launch({ appDir, env, debugPort, bundle, verbose });
    const target = await findPage(debugPort, `http://localhost:${rendererPort}`, 90_000);
    session.page = await connect(target);
    await session.page.enable();

    // Open the fixture without the native dialog: make it the one recent
    // project, reload (so the whole launch runs under the console listener),
    // and click it on the welcome screen.
    await session.page.evaluate(
      `localStorage.setItem("agentpov.recent", ${JSON.stringify(JSON.stringify([{ host: null, path: session.project }]))})`,
    );
    await session.page.reload();
    await session.page.run(async (ac, project) => {
      const row = await ac.waitFor(
        () => [...document.querySelectorAll("main button")].find((button) => button.querySelector(`[title="${CSS.escape(project)}"]`)),
        "the fixture in the welcome screen's recents",
        20_000,
      );
      row.click();
      await ac.waitFor(() => ac.treeRow(`${project}/src`), "the fixture's file tree", 20_000);
      await ac.waitFor(() => ac.viewHead().includes("FOLDER"), "the folder view", 20_000);
      await ac.settle(undefined, "the folder view to settle");
    }, session.project);
    log("fixture folder open");
    return session;
  } catch (error) {
    await stopSession(session).catch((stopError) => console.error(`app-check: cleanup failed: ${stopError.message}`));
    throw error;
  }
}

/** Quits the app this session started, frees its ports and removes the temp folder (unless kept). Idempotent. */
export async function stopSession(session) {
  if (session.stopped) return;
  session.stopped = true;
  session.page?.close();
  if (session.app) await session.app.stop();
  if (session.tmp && !session.keep) rmSync(session.tmp, { recursive: true, force: true });
}
