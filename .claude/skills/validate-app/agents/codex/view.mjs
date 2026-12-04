#!/usr/bin/env node
import assert from "node:assert/strict";
import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { listFixtures, materializeFixture } from "../../../../../scripts/fixture.mjs";
import { nativeView, run, version } from "./native.mjs";

if (process.argv.length !== 2) throw new Error("Usage: node agents/codex/view.mjs");
const appView = fileURLToPath(new URL("../../scripts/app-view.mjs", import.meta.url));
const compare = fileURLToPath(new URL("../../scripts/compare.mjs", import.meta.url));

// One committed fixture per case: fixtures/codex/<case> (see fixtures/README.md).
const CASES = [
  "trusted", "untrusted", "empty-override", "byte-budget", "malformed", "invalid-enum",
  "missing-base", "empty-base", "numeric-model", "mixed-mcp", "large-integer",
  "custom-root-trusted", "custom-root-untrusted",
];
// The start-up error the CLI must report for the cases built to fail.
const EXPECTED_FAILURE = {
  "numeric-model": "invalid type: integer",
  "mixed-mcp": "url is not supported for stdio",
  "empty-base": "file is empty",
  malformed: "config.toml",
  "invalid-enum": "fixture-invalid",
  "missing-base": "fixture-missing.md",
};
assert.deepEqual(
  listFixtures().filter((name) => name.startsWith("codex/")).map((name) => name.slice("codex/".length)).sort(),
  [...CASES].sort(),
  "fixtures/codex/ and CASES must list the same cases",
);

function put(path, text) {
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, text);
}

// Copies the case out to a temp folder (outside any repo, git-initialized
// where the fixture says) and runs everything with HOME set to its fake home.
function fixture(name) {
  const copy = materializeFixture(`codex/${name}`, { prefix: "agentpov-codex-validation-" });
  const home = copy.home;
  const codex = join(home, ".codex");
  const options = { cwd: copy.project, env: { PATH: process.env.PATH, HOME: home, CODEX_HOME: codex,
    XDG_CONFIG_HOME: join(home, ".config"), NO_COLOR: "1", GIT_CONFIG_NOSYSTEM: "1" } };
  return { copy, expectedFailure: EXPECTED_FAILURE[name], codex, options };
}

// Check explicit expected values as well as agreement so a misconfigured
// synthetic directory cannot make both sides silently fall back to defaults.
function assertNativeFixture(name, cli) {
  if (name.startsWith("custom-root-")) {
    const level = name === "custom-root-trusted" ? "high" : "low";
    assert.equal(cli.settings.model_reasoning_effort, level, name);
    assert.deepEqual(cli.instructions.startupGuidanceOrder, [
      "AGENTPOV_FIXTURE_DOC_GLOBAL", "AGENTPOV_FIXTURE_DOC_ROOT",
      "AGENTPOV_FIXTURE_DOC_INTERMEDIATE", "AGENTPOV_FIXTURE_DOC_NESTED",
    ], name);
  }
  if (name === "large-integer") {
    assert.equal(cli.settings.model_context_window, "9223372036854775807", name);
  }
}

let checkedVersion = false;
for (const name of CASES) {
  const { copy, options, codex, expectedFailure } = fixture(name);
  try {
    if (!checkedVersion) {
      const check = run("codex", ["--version"], options);
      if (check.status !== 0 || check.stdout.trim() !== `codex-cli ${version}`) {
        throw new Error(`Expected codex-cli ${version}; got ${check.stdout.trim() || check.stderr.trim()}`);
      }
      checkedVersion = true;
    }
    const cli = await nativeView(options, expectedFailure);
    assertNativeFixture(name, cli);
    const app = run(process.execPath, [appView, options.cwd, "--agent", "codex", "--config-dir", codex], options);
    if (app.status !== 0) throw new Error(app.stderr.trim());
    const appPath = join(copy.dir, "app.json");
    const cliPath = join(copy.dir, "cli.json");
    put(appPath, app.stdout);
    put(cliPath, JSON.stringify(cli));
    const diff = run(process.execPath, [compare, appPath, cliPath], options);
    if (diff.stderr) process.stderr.write(diff.stderr);
    console.log(`${name}: ${diff.stdout.trim()}`);
    if (diff.status !== 0) process.exitCode = 1;
  } finally {
    copy.cleanup();
  }
}
