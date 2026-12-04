#!/usr/bin/env node
// What the app shows: runs the same resolveAgentContext call the desktop main
// process makes (apps/desktop/src/main/index.ts, "context:resolve") and prints
// it as compact JSON, file contents dropped.
//
// Usage: node app-view.mjs <folder> [target] [--dir] [--agent claude-code|antigravity|codex] [--config-dir <dir>]
//   target defaults to <folder>; --dir resolves it as a directory.
//   --agent selects which agent resolver to run (default: claude-code).
//   --config-dir resolves the user layer from <dir> (CLAUDE_CONFIG_DIR or
//   Antigravity global config dir), to match an adapter run with the same flag.

import { homedir, userInfo } from "node:os";
import { dirname, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const repo = resolve(dirname(fileURLToPath(import.meta.url)), "../../../..");
const core = await import(
  pathToFileURL(resolve(repo, "packages/core/dist/index.js")).href
).catch(() => {
  console.error("packages/core/dist missing: run `pnpm -F @agentpov/core build`");
  process.exit(1);
});

const args = process.argv.slice(2);
const dir = args.includes("--dir");
const option = (flag) => {
  const at = args.indexOf(flag);
  return at >= 0 ? args[at + 1] : undefined;
};
const agent = option("--agent") ?? "claude-code";
const configArg = option("--config-dir");
const configDir = configArg ? resolve(configArg) : undefined;
const userArg =
  option("--user") ??
  (() => {
    try {
      return userInfo().username || undefined;
    } catch {
      return undefined;
    }
  })();
const [folderArg, targetArg] = args.filter(
  (a, i) => !a.startsWith("--") && !["--config-dir", "--agent", "--user"].includes(args[i - 1]),
);
if (!folderArg) {
  console.error("usage: node app-view.mjs <folder> [target] [--dir] [--agent claude-code|antigravity|codex]");
  process.exit(1);
}
const folder = resolve(folderArg);
const target = targetArg ? resolve(folder, targetArg) : folder;

const ctx = await core.resolveAgentContext(agent, folder, target, {
  fs: core.createNodeFileSystem(),
  homeDir: homedir(),
  ...(agent === "codex"
    ? { codexHome: configDir ?? process.env.CODEX_HOME }
    : configDir ? { configDir } : {}),
  ...(userArg ? { user: userArg } : {}),
  targetKind: dir || !targetArg ? "directory" : "file",
});

if (agent === "codex") {
  const { projectAppView } = await import("../agents/codex/projection.mjs");
  console.log(JSON.stringify(projectAppView(ctx), null, 2));
  process.exit(0);
}

const pick = (obj, keys) =>
  Object.fromEntries(keys.filter((k) => obj[k] !== undefined).map((k) => [k, obj[k]]));

console.log(
  JSON.stringify(
    {
      folder: ctx.folder,
      target: ctx.file,
      targetKind: ctx.targetKind,
      memory: ctx.memory.map((m) =>
        pick(m, ["path", "layer", "kind", "loading", "reason", "scopedToFile", "appliesToGlobs", "importedBy", "bytes"]),
      ),
      settings: ctx.settings.map((s) => ({ path: s.path, layer: s.layer, keys: Object.keys(s.values) })),
      permissions: ctx.permissions,
      hooks: ctx.hooks,
      skills: ctx.skills.map((s) =>
        pick(s, ["name", "shortName", "source", "plugin", "subdir", "path", "shadowedBy", "disabled"]),
      ),
      agents: ctx.agents.map((a) => pick(a, ["name", "path", "layer", "model", "plugin", "shadowedBy", "disabled"])),
      mcpServers: ctx.mcpServers.map((m) => pick(m, ["name", "path", "layer", "transport", "state", "reason", "plugin"])),
      plugins: ctx.plugins,
      outputStyles: ctx.outputStyles,
      workflows: ctx.workflows,
      sandbox: ctx.sandbox,
      effective: ctx.effective,
      diagnostics: ctx.diagnostics,
    },
    null,
    2,
  ),
);
