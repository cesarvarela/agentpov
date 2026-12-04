#!/usr/bin/env node
// app-check: drives this checkout's real desktop dev build over the Chrome
// DevTools Protocol and checks what it shows for a committed fixture project,
// across all four providers (Claude Code, Codex, Antigravity, Grok Build).
// It covers what the desktop unit tests can't, having no DOM: console errors,
// views rendering, source-pane scrolling, hooks, MCP and permission verdicts.
//
//   pnpm -F @agentpov/desktop check:app [--show] [--keep] [--verbose] [--no-build]
//
//   --show      show the app's window (for debugging); by default it runs
//               hidden: no window, no Dock icon, never takes focus
//   --keep      leave the temp folder (fixture project + fake home) behind
//   --verbose   echo the dev build's output
//   --no-build  skip `pnpm -F @agentpov/core build` (the app bundles core from dist)
//
// Not part of `pnpm test`: it needs Electron, macOS and this checkout's free
// dev ports.
//
// What it does:
// 1. Copies the committed fixture fixtures/all-providers/kitchen-sink (the
//    validate-app kitchen-sink project with the checks' extras for all four
//    providers, and a fake home with user-level agent config) into a fresh
//    os.tmpdir() folder with scripts/fixture.mjs, which refuses a folder
//    inside any git repo and runs `git init` there. Copied out, never opened
//    in place: inside this repo the app would also see agentpov's own config
//    and git root. app-check/fixture.mjs names what the checks look for.
// 2. Launches `node scripts/dev-app.mjs dev --remoteDebuggingPort <port>`
//    with HOME (and the app's userData) inside that folder, and
//    AGENTPOV_HIDDEN=1 unless --show (src/main/index.ts: the window is never
//    shown and isn't throttled, the Dock icon is hidden). The debugging port
//    is this checkout's renderer port (scripts/checkout.mjs) + 5000, so
//    checkouts never collide; it fails fast if either port is taken.
// 3. Opens the fixture by making it the one recent project in localStorage
//    and clicking it on the welcome screen (no native dialog).
// 4. Runs app-check/checks.mjs's checks, one PASS/FAIL line each with what
//    it saw; exits 1 if any fail. Hidden, one more line from
//    app-check/focus.mjs: sampled every 0.5s from launch to the last check,
//    the app was never frontmost and had no window on screen.
// 5. Quits the app it started (its process group, then anything left running
//    from this checkout's dev bundle), frees the port and removes the temp
//    folder, also on failure, Ctrl-C or the overall deadline.
//
// The dev bundle: dev-app.mjs signs this checkout's Electron.app clone with
// the login keychain, which the fake HOME can't reach. app-check passes the
// identity recorded in the bundle's stamp, and refuses to run when the bundle
// doesn't exist yet or is stale: run `pnpm -F @agentpov/desktop dev` once
// with your real HOME first, then quit it.

import { CHECKS } from "./app-check/checks.mjs";
import { FIXTURE } from "./app-check/fixture.mjs";
import { watchFocus } from "./app-check/focus.mjs";
import { startSession, stopSession } from "./app-check/session.mjs";

const args = process.argv.slice(2);
const known = new Set(["--show", "--keep", "--verbose", "--no-build"]);
const unknown = args.filter((arg) => !known.has(arg));
if (unknown.length > 0) {
  console.error(`app-check: unknown argument ${unknown.join(" ")}\nusage: app-check.mjs [--show] [--keep] [--verbose] [--no-build]`);
  process.exit(2);
}
const keep = args.includes("--keep");
const verbose = args.includes("--verbose");
const hidden = !args.includes("--show");

/** Everything, launch included, must finish within this. */
const DEADLINE_MS = 6 * 60_000;
/** stderr lines from the dev build that are noise, not errors. Keep this narrow. */
const MAIN_NOISE = [
  /^DevTools listening on /,
  // macOS sandbox note from Electron's helper on a re-signed dev bundle.
  /^sandbox_extension_issue_file failed for .*Electron Helper\.app\/Contents\/Resources: 1 \(Operation not permitted\)$/,
];
const MAIN_ERROR = /error|exception|uncaught|unhandled|fatal|failed/i;

const say = (line) => console.log(`app-check: ${line}`);
let session = null;
let finishing = null;

/** Cleans up and exits; every caller after the first waits on the same cleanup. */
function finish(code, reason) {
  finishing ??= cleanUpAndExit(code, reason);
  return finishing;
}

async function cleanUpAndExit(code, reason) {
  if (reason) console.error(`app-check: ${reason}`);
  if (session && (session.app || session.tmp)) {
    try {
      await stopSession(session);
      say(`app stopped${keep ? `; kept ${session.tmp}` : ", temp folder removed"}`);
    } catch (error) {
      console.error(`app-check: cleanup failed: ${error.message}`);
      code = code || 1;
    }
  }
  process.exit(code);
}

process.on("uncaughtException", (error) => void finish(1, `crashed: ${error.stack ?? error}`));
process.on("unhandledRejection", (error) => void finish(1, `crashed: ${error?.stack ?? error}`));
for (const signal of ["SIGINT", "SIGTERM", "SIGHUP"]) {
  process.on(signal, () => void finish(130, `interrupted (${signal}), cleaning up`));
}
const deadline = setTimeout(() => void finish(1, `gave up after ${DEADLINE_MS / 60_000} minutes`), DEADLINE_MS);
deadline.unref();

let focus = null;
try {
  session = await startSession({
    hidden,
    keep,
    verbose,
    buildCore: !args.includes("--no-build"),
    log: say,
    onSession: (started) => {
      session = started;
      if (hidden) focus = watchFocus({ bundle: () => started.bundle, appName: started.checkout.appName });
    },
  });
} catch (error) {
  await finish(1, `setup failed: ${error.message}`);
}

const mainErrors = () =>
  session.app.output
    .filter(({ stream, line }) => line.trim() && (stream === "err" ? MAIN_ERROR.test(line) : /\b(Uncaught|Unhandled|Error:)/.test(line)))
    .filter(({ line }) => !MAIN_NOISE.some((noise) => noise.test(line.trim())))
    .map(({ line }) => line.trim());
const ctx = {
  page: session.page,
  project: session.project,
  home: session.home,
  fixture: FIXTURE,
  errors: {
    renderer: () => session.page.problems,
    main: mainErrors,
    mark: () => ({ renderer: session.page.problems.length, main: mainErrors().length }),
  },
};

let failed = 0;
for (const [name, check] of CHECKS) {
  if (finishing) break;
  // A check that throws (a wait timed out, the page went away) gets one more
  // try, said in its evidence; a check that ran and saw the wrong thing doesn't.
  const outputMark = session.app.output.length;
  let result;
  let firstError = null;
  for (let attempt = 0; attempt < 2 && !result; attempt++) {
    try {
      result = await check(ctx);
      if (firstError) result.evidence = `${result.evidence} (retried after: ${firstError})`;
    } catch (error) {
      const message = error.message.split("\n")[0];
      if (firstError || finishing) result = { ok: false, evidence: `threw: ${firstError ? `${firstError}; then ` : ""}${message}` };
      else firstError = message;
    }
  }
  if (finishing) break;
  if (!result.ok || firstError) {
    // A hot reload of the renderer mid-check resets its state: say so.
    const reloads = session.app.output.slice(outputMark).map(({ line }) => line.trim()).filter((line) => /\[vite\].*(hmr update|page reload|reload)/i.test(line));
    if (reloads.length > 0) result.evidence += ` [vite during this check: ${reloads.slice(0, 3).join(" | ")}]`;
  }
  if (!result.ok) failed++;
  console.log(`${result.ok ? "PASS" : "FAIL"}  ${name}: ${result.evidence}`);
  if (session.app.hasExited()) {
    failed++;
    console.log("FAIL  app still running: the dev build exited mid-run");
    break;
  }
}

if (focus && !finishing) {
  const result = await focus.stop();
  if (!result.ok) failed++;
  console.log(`${result.ok ? "PASS" : "FAIL"}  hidden: never frontmost, no window on screen: ${result.evidence}`);
}

if (finishing) await finishing;
const total = CHECKS.length + (focus ? 1 : 0);
say(failed === 0 ? `all ${total} checks passed` : `${failed} check(s) failed`);
await finish(failed === 0 ? 0 : 1);
