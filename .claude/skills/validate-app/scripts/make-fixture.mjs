#!/usr/bin/env node
// Copies a committed Claude Code fixture to <dest>, so validate-app has
// something rich to check. The fixtures live in fixtures/claude-code/ (see
// fixtures/README.md); the usual way is `pnpm fixture run claude-code/<name>
// -- <command>`, which picks a temp folder and deletes it afterwards. This
// keeps the old command line for callers that want the folder at a path of
// their own. Use a path outside any git repo (the scratchpad): it gets its
// own `git init`, so nothing above it leaks in.
//
// <dest> gets fixtures/claude-code/kitchen-sink; --nested gets
// claude-code/nested (an outer repo at <dest>, the project at <dest>/app,
// which is the folder to open); --agents-md gets claude-code/agents-md.
//
// --config <dir> also copies the kitchen-sink's isolated Claude Code user
// config to <dir> and its local marketplace to <dir>-marketplace, then
// installs the marketplace's plugins with `claude plugin` under
// CLAUDE_CONFIG_DIR=<dir> (the fixture's setup step), so the real ~/.claude
// is never touched. Pass it as CLAUDE_CONFIG_DIR (adapter and app-view take
// --config-dir <dir>).
//
// Prints the folder to open.
//
// Usage: node make-fixture.mjs <dest> [--agent claude-code|antigravity] [--nested | --agents-md] [--config <dir>] [--force]

import { spawnSync } from "node:child_process";
import { existsSync, readdirSync, rmSync } from "node:fs";
import { dirname, join, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";

import { copyPart, gitInit, loadFixture, osUser, runSetup } from "../../../../scripts/fixture.mjs";

const args = process.argv.slice(2);
const agentAt = args.indexOf("--agent");
const agentArg = agentAt >= 0 ? args[agentAt + 1] : undefined;
if (agentArg === "antigravity") {
  const script = resolve(dirname(fileURLToPath(import.meta.url)), "../agents/antigravity/make-fixture.mjs");
  const forwarded = args.filter((_, i) => i !== agentAt && i !== agentAt + 1);
  const res = spawnSync(process.execPath, [script, ...forwarded], { stdio: "inherit" });
  process.exit(res.status ?? 1);
}
if (agentArg && agentArg !== "claude-code") {
  console.error(`no fixture generator for --agent ${agentArg}`);
  process.exit(1);
}
const force = args.includes("--force");
const nested = args.includes("--nested");
const agentsMd = args.includes("--agents-md");
const configAt = args.indexOf("--config");
const configArg = configAt >= 0 ? args[configAt + 1] : undefined;
const destArg = args.find(
  (a, i) => !a.startsWith("--") && !["--config", "--agent"].includes(args[i - 1]),
);
if (!destArg || (configAt >= 0 && !configArg)) {
  console.error("usage: node make-fixture.mjs <dest> [--nested | --agents-md] [--config <dir>] [--force]");
  process.exit(1);
}
const root = resolve(destArg);
if (existsSync(root) && readdirSync(root).length > 0) {
  if (!force) {
    console.error(`${root} is not empty; pass --force to replace it`);
    process.exit(1);
  }
  rmSync(root, { recursive: true, force: true });
}

const fixture = loadFixture(agentsMd ? "claude-code/agents-md" : nested ? "claude-code/nested" : "claude-code/kitchen-sink");
// fixture.json paths start with project/; here project/ is <root>.
const at = (rel) => join(root, relative("project", rel));
const dest = at(fixture.spec.open);
rmSync(root, { recursive: true, force: true });
copyPart(fixture, "project", root, { DIR: root, PROJECT: dest, USER: osUser() });
for (const { path, args: gitArgs } of fixture.spec.git) gitInit(at(path), gitArgs);
if (configArg) buildConfig(resolve(configArg));
console.log(dest);

/** The kitchen-sink's isolated CLAUDE_CONFIG_DIR at `config`, plugins installed by its setup step. */
function buildConfig(config) {
  if (existsSync(config)) {
    if (!force) {
      console.error(`${config} exists; pass --force to replace it`);
      process.exit(1);
    }
    rmSync(config, { recursive: true, force: true });
  }
  const market = `${config}-marketplace`;
  rmSync(market, { recursive: true, force: true });
  const kitchenSink = loadFixture("claude-code/kitchen-sink");
  copyPart(kitchenSink, "home/.claude-marketplace", market, {});
  copyPart(kitchenSink, "home/.claude", config, {});
  runSetup(kitchenSink, { CLAUDE_CONFIG_DIR: config }, dirname(config));
}
