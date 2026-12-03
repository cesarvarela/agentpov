#!/usr/bin/env node
import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { nativeView, run, version } from "./native.mjs";

if (process.argv.length !== 2) throw new Error("Usage: node agents/codex/view.mjs");
const appView = fileURLToPath(new URL("../../scripts/app-view.mjs", import.meta.url));
const compare = fileURLToPath(new URL("../../scripts/compare.mjs", import.meta.url));
const scratch = realpathSync(mkdtempSync(join(tmpdir(), "agentpov-codex-validation-")));

function put(path, text) {
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, text);
}

function fixture(name) {
  const dir = join(scratch, name);
  const home = join(dir, "home");
  const codex = join(home, ".codex");
  const repo = join(dir, "repo");
  const custom = name.startsWith("custom-root-");
  const intermediate = join(repo, "src");
  const cwd = custom ? join(intermediate, "nested") : intermediate;
  mkdirSync(cwd, { recursive: true });
  const options = { cwd, env: { PATH: process.env.PATH, HOME: home, CODEX_HOME: codex,
    XDG_CONFIG_HOME: join(home, ".config"), NO_COLOR: "1", GIT_CONFIG_NOSYSTEM: "1" } };
  if (custom) {
    put(join(repo, ".agentpov-root"), "");
    put(join(dir, "AGENTS.md"), "AGENTPOV_FIXTURE_DOC_OUTSIDE");
    put(join(intermediate, "AGENTS.md"), "AGENTPOV_FIXTURE_DOC_INTERMEDIATE");
    put(join(intermediate, ".codex/config.toml"), 'model_reasoning_effort = "high"');
  } else {
    const git = run("git", ["init", "--quiet", "--template=", repo], options);
    if (git.status !== 0) throw new Error(git.stderr);
  }
  put(join(codex, "AGENTS.md"), "AGENTPOV_FIXTURE_DOC_GLOBAL");
  put(join(repo, "AGENTS.md"), "AGENTPOV_FIXTURE_DOC_ROOT_SHADOWED");
  put(join(repo, "AGENTS.override.md"), "AGENTPOV_FIXTURE_DOC_ROOT");
  put(join(cwd, "AGENTS.md"), "AGENTPOV_FIXTURE_DOC_NESTED");
  put(join(home, "base.md"), "AGENTPOV_FIXTURE_BASE");
  put(join(repo, ".codex/config.toml"), 'model_reasoning_effort = "medium"');
  const skills = join(codex, "skills");
  for (const id of ["ordered", "relative", "tilde", "directory", "named"]) {
    put(join(skills, id, "SKILL.md"),
      `---\nname: agentpov-fixture-${id}\ndescription: fixture ${id}\n---\nfixture\n`);
  }
  let config = [
    'model = "gpt-6.2-sol"',
    'model_reasoning_effort = "low"',
    'developer_instructions = "AGENTPOV_FIXTURE_DEVELOPER"',
    'model_instructions_file = "~/base.md"',
    `[projects.${JSON.stringify(repo)}]`,
    `trust_level = "${name.endsWith("untrusted") ? "untrusted" : "trusted"}"`,
    '[[skills.config]]', 'name = "agentpov-fixture-named"', 'enabled = false',
    '[[skills.config]]', 'name = "agentpov-fixture-ordered"', 'enabled = false',
    '[[skills.config]]', `path = ${JSON.stringify(join(skills, "ordered/SKILL.md"))}`, 'enabled = true',
    '[[skills.config]]', 'path = "skills/relative/SKILL.md"', 'enabled = false',
    '[[skills.config]]', 'path = "~/.codex/skills/tilde/SKILL.md"', 'enabled = false',
    '[[skills.config]]', `path = ${JSON.stringify(join(skills, "directory"))}`, 'enabled = false',
  ].join("\n");
  let expectedFailure;
  if (custom) config = 'project_root_markers = [".agentpov-root"]\n' + config;
  if (name === "numeric-model") {
    config = "model = 17";
    expectedFailure = "invalid type: integer";
  }
  if (name === "mixed-mcp") {
    config = [
      "[mcp_servers.fixture]", 'command = "/agentpov-validation-nonexistent/mcp"',
      'url = "http://127.0.0.1:0"',
    ].join("\n");
    expectedFailure = "url is not supported for stdio";
  }
  if (name === "large-integer") config = "model_context_window = 9223372036854775807\n" + config;
  if (name === "empty-override") put(join(repo, "AGENTS.override.md"), "");
  if (name === "byte-budget") config = `project_doc_max_bytes = ${Buffer.byteLength("AGENTPOV_FIXTURE_DOC_ROOT")}\n${config}`;
  if (name === "empty-base") { put(join(home, "base.md"), ""); expectedFailure = "file is empty"; }
  if (name === "malformed") { config = "broken ?"; expectedFailure = "config.toml"; }
  if (name === "invalid-enum") { config = 'approval_policy = "fixture-invalid"'; expectedFailure = "fixture-invalid"; }
  if (name === "missing-base") { config = 'model_instructions_file = "fixture-missing.md"'; expectedFailure = "fixture-missing.md"; }
  put(join(codex, "config.toml"), config);
  return {
    expectedFailure, codex,
    options,
  };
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

try {
  let checkedVersion = false;
  for (const name of [
    "trusted", "untrusted", "empty-override", "byte-budget", "malformed", "invalid-enum",
    "missing-base", "empty-base", "numeric-model", "mixed-mcp", "large-integer",
    "custom-root-trusted", "custom-root-untrusted",
  ]) {
    const { options, codex, expectedFailure } = fixture(name);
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
    const appPath = join(scratch, name, "app.json");
    const cliPath = join(scratch, name, "cli.json");
    put(appPath, app.stdout);
    put(cliPath, JSON.stringify(cli));
    const diff = run(process.execPath, [compare, appPath, cliPath], options);
    if (diff.stderr) process.stderr.write(diff.stderr);
    console.log(`${name}: ${diff.stdout.trim()}`);
    if (diff.status !== 0) process.exitCode = 1;
  }
} finally {
  rmSync(scratch, { recursive: true, force: true });
}
