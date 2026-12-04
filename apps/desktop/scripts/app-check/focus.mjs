// Watches, while app-check runs hidden, that the dev build never comes to the
// front or puts a window on screen. Every ~0.5s it samples the frontmost
// application (`lsappinfo front`) and the on-screen windows' owner pids
// (CGWindowListCopyWindowInfo through JXA: owner pids need no Screen Recording
// permission), and compares both with the processes running from this
// checkout's dev bundle. macOS only; elsewhere it reports that it can't tell.

import { execFile } from "node:child_process";
import { promisify } from "node:util";

const run = promisify(execFile);

const ON_SCREEN_PIDS = `
ObjC.import("CoreGraphics");
const list = ObjC.castRefToObject($.CGWindowListCopyWindowInfo($.kCGWindowListOptionOnScreenOnly, $.kCGNullWindowID));
const pids = [];
for (let i = 0; i < list.count; i++) pids.push(list.objectAtIndex(i).objectForKey("kCGWindowOwnerPID").js);
pids.join(" ");
`;

async function frontApp() {
  const { stdout: asn } = await run("lsappinfo", ["front"]);
  const { stdout } = await run("lsappinfo", ["info", "-only", "name", "-only", "pid", asn.trim()]);
  return { name: /^"([^"]*)"/.exec(stdout.trim())?.[1] ?? "?", pid: Number(/pid = (\d+)/.exec(stdout)?.[1] ?? 0) };
}

async function bundlePids(bundle) {
  const found = await run("pgrep", ["-f", `${bundle}/Contents/`]).catch(() => ({ stdout: "" }));
  return new Set(found.stdout.trim().split("\n").filter(Boolean).map(Number));
}

/** Starts sampling; `bundle()` returns this checkout's dev bundle path once known. Returns { stop() → result }. */
export function watchFocus({ bundle, appName, intervalMs = 500 }) {
  const fronts = new Map();
  const problems = [];
  let samples = 0;
  let sampling = null;
  let errors = 0;

  async function sample() {
    const path = bundle();
    if (!path) return;
    try {
      const [front, ours, onScreen] = await Promise.all([
        frontApp(),
        bundlePids(path),
        run("osascript", ["-l", "JavaScript", "-e", ON_SCREEN_PIDS]).then(({ stdout }) => stdout.trim().split(/\s+/).filter(Boolean).map(Number)),
      ]);
      samples++;
      fronts.set(front.name, (fronts.get(front.name) ?? 0) + 1);
      if (ours.has(front.pid) || front.name === appName) problems.push(`${appName} frontmost (pid ${front.pid})`);
      const shown = onScreen.filter((pid) => ours.has(pid));
      if (shown.length > 0) problems.push(`window on screen from pid ${[...new Set(shown)].join(", ")}`);
    } catch {
      errors++;
    }
  }

  const timer = setInterval(() => {
    sampling ??= sample().finally(() => (sampling = null));
  }, intervalMs);
  timer.unref();

  return {
    async stop() {
      clearInterval(timer);
      await sampling;
      const seen = [...fronts].map(([name, count]) => `${name} ×${count}`).join(", ");
      if (samples === 0) return { ok: false, evidence: `no samples taken${errors ? ` (${errors} failed)` : ""}` };
      if (problems.length > 0) return { ok: false, evidence: `${[...new Set(problems)].slice(0, 3).join("; ")} (${samples} samples; frontmost: ${seen})` };
      return { ok: true, evidence: `${samples} samples, never frontmost, no window on screen; frontmost: ${seen}${errors ? `; ${errors} samples failed` : ""}` };
    },
  };
}
