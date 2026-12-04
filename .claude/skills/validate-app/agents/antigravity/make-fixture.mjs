#!/usr/bin/env node
// Copies a committed Antigravity fixture to <dest>, so validate-app (and
// manual desktop checks) have something rich to verify. The fixtures live in
// fixtures/antigravity/ (see fixtures/README.md); the usual way is
// `pnpm fixture run antigravity/<name> -- <command>`, which picks a temp
// folder and deletes it afterwards. This keeps the old command line for
// callers that want the folder at a path of their own. Use a path outside any
// git repo (the scratchpad): it gets its own `git init`, so nothing above it
// leaks in.
//
// <dest> gets fixtures/antigravity/kitchen-sink; --nested gets
// antigravity/nested (an outer repo at <dest>, the project at <dest>/app,
// which is the folder to open: Antigravity walks up to the git root, never
// down into subfolders).
//
// --config <dir> also copies the kitchen-sink's isolated Antigravity global
// config tree (config.json, antigravity-cli/settings.json,
// projects/fixture-proj.json pointing at the folder to open, global
// rules/skills/agents/hooks/mcp/plugins) to <dir>, for `--config-dir <dir>`
// checks against `app-view.mjs`.
//
// --user <name> names the personal customization dir (people/<name>/); it
// defaults to the OS user, which is what Antigravity expands `{user}` to.
//
// Prints the folder to open.
//
// Usage: node make-fixture.mjs <dest> [--nested] [--config <dir>] [--user <name>] [--force]

import { existsSync, readdirSync, rmSync } from "node:fs";
import { join, relative, resolve } from "node:path";

import { copyPart, gitInit, loadFixture, osUser } from "../../../../../scripts/fixture.mjs";

const args = process.argv.slice(2);
const force = args.includes("--force");
const nested = args.includes("--nested");
const option = (flag) => {
  const at = args.indexOf(flag);
  return at >= 0 ? args[at + 1] : undefined;
};
const configArg = option("--config");
const userArg = option("--user") ?? osUser();
const destArg = args.find(
  (a, i) => !a.startsWith("--") && !["--config", "--user", "--agent"].includes(args[i - 1]),
);
if (!destArg || (args.includes("--config") && !configArg)) {
  console.error(
    "usage: node make-fixture.mjs <dest> [--nested] [--config <dir>] [--user <name>] [--force]",
  );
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

const fixture = loadFixture(nested ? "antigravity/nested" : "antigravity/kitchen-sink");
// fixture.json paths start with project/; here project/ is <root>.
const at = (rel) => join(root, relative("project", rel));
const dest = at(fixture.spec.open);
const vars = { DIR: root, PROJECT: dest, USER: userArg };
rmSync(root, { recursive: true, force: true });
copyPart(fixture, "project", root, vars);
for (const { path, args: gitArgs } of fixture.spec.git) gitInit(at(path), gitArgs);
if (configArg) buildConfig(resolve(configArg));
console.log(dest);

/** The kitchen-sink's isolated global config tree at `config`, its project file pointing at `dest`. */
function buildConfig(config) {
  if (existsSync(config)) {
    if (!force) {
      console.error(`${config} exists; pass --force to replace it`);
      process.exit(1);
    }
    rmSync(config, { recursive: true, force: true });
  }
  copyPart(loadFixture("antigravity/kitchen-sink"), "home/.gemini/config", config, vars);
}
