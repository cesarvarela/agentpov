// The project and home folder app-check opens, built at run time so no file
// named like live agent config (CLAUDE.md, AGENTS.md, .claude/settings.json,
// .mcp.json, .cursor/…) ever sits in this repo for an agent working here to
// load. The base is the validate-app skill's kitchen-sink fixture
// (.claude/skills/validate-app/scripts/make-fixture.mjs); `augment` adds what
// the checks look for. Each value a check asserts on is exported in FIXTURE.

import { execFileSync } from "node:child_process";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";

/** Names and strings the checks look for in the app. */
export const FIXTURE = {
  /** Two Claude Code permission rules that both match src/api/handler.ts, 60 padding rules apart in settings.json. */
  scrollRules: ["Read(./src/**)", "Edit(./src/api/**)"],
  /** The padding rule right before the second scroll rule: shown beside it, never highlighted. */
  scrollNeighbour: "Bash(padding-ask-59:*)",
  /** Command of a malformed Claude hook group (`{matcher, command}`, no `hooks` array): must show nowhere. */
  malformedHookCommand: "echo MALFORMED-CLAUDE-GROUP",
  /** That group's matcher, also a sentinel: if the group surfaced as a hook row, its matcher would show. */
  malformedHookMatcher: "MalformedGroupMatcher",
  /** Commands of the flat-form hooks in ~/.gemini/config/hooks.json. */
  antigravityHookCommands: ["echo AGY-FLAT-STOP", "echo AGY-FLAT-SESSIONSTART"],
  /** Commands of the flat-form hooks in .cursor/hooks.json. */
  grokHookCommands: ["echo GROK-FLAT-STOP", "echo GROK-FLAT-SHELL"],
  /** An MCP server with `"disabled": true`, in Antigravity's mcp_config.json and in Claude's .mcp.json. */
  antigravityDisabledServer: "agy-disabled",
  claudeDisabledKeyServer: "claude-disabled-key",
  /** The file every file-level check selects. */
  file: "src/api/handler.ts",
};

/** Builds the kitchen-sink project at `project` with make-fixture.mjs, then adds the checks' extras. */
export function buildFixture({ repoRoot, project, home }) {
  const maker = join(repoRoot, ".claude/skills/validate-app/scripts/make-fixture.mjs");
  execFileSync(process.execPath, [maker, project], { stdio: ["ignore", "ignore", "inherit"] });
  mkdirSync(home, { recursive: true });
  augment(project, home);
}

function augment(project, home) {
  const write = (path, body) => {
    mkdirSync(dirname(path), { recursive: true });
    writeFileSync(path, typeof body === "string" ? body : JSON.stringify(body, null, 2) + "\n");
  };
  const readJson = (path) => JSON.parse(readFileSync(path, "utf8"));
  const inProject = (rel) => join(project, rel);
  const inHome = (rel) => join(home, rel);

  // Claude Code: two matching rules thousands of pixels apart, and a malformed
  // hook group that must not surface as a hook.
  const settingsPath = inProject(".claude/settings.json");
  const settings = readJson(settingsPath);
  const pad = (count, tag) => Array.from({ length: count }, (_, i) => `Bash(padding-${tag}-${i}:*)`);
  const [first, second] = FIXTURE.scrollRules;
  settings.permissions.allow = [first, ...pad(60, "allow"), "Bash(npm test:*)"];
  settings.permissions.ask = [...pad(60, "ask"), second];
  settings.hooks.PreToolUse.push({ matcher: FIXTURE.malformedHookMatcher, command: FIXTURE.malformedHookCommand });
  settings.enabledMcpjsonServers.push(FIXTURE.claudeDisabledKeyServer);
  write(settingsPath, settings);

  // Claude .mcp.json: a server carrying `disabled: true`, which Claude Code doesn't read.
  const mcpPath = inProject(".mcp.json");
  const mcp = readJson(mcpPath);
  mcp.mcpServers[FIXTURE.claudeDisabledKeyServer] = { command: "node", args: ["-e", "0"], disabled: true };
  write(mcpPath, mcp);

  // Codex.
  write(inProject("AGENTS.md"), "# Codex fixture\n\nFixture: root AGENTS.md for Codex.\n");
  write(inProject("src/api/AGENTS.md"), "Fixture: nested AGENTS.md in src/api for Codex.\n");
  write(
    inHome(".codex/config.toml"),
    'model = "gpt-5"\napproval_policy = "on-request"\nsandbox_mode = "workspace-write"\n\n[mcp_servers.codex-fixture]\ncommand = "node"\nargs = ["-e", "process.exit(0)"]\n',
  );

  // Antigravity: flat-form user hooks and a disabled MCP server.
  write(inProject("GEMINI.md"), "# Antigravity fixture\n\nFixture: GEMINI.md.\n");
  write(inProject(".agents/rules/agy-rule.md"), "Fixture: Antigravity rule.\n");
  const [agyStop, agyStart] = FIXTURE.antigravityHookCommands;
  write(inHome(".gemini/config/hooks.json"), {
    "flat-group": {
      Stop: [{ type: "command", command: agyStop }],
      SessionStart: [{ type: "command", command: agyStart }],
    },
  });
  write(inHome(".gemini/config/mcp_config.json"), {
    mcpServers: {
      "agy-enabled": { command: "node", args: ["-e", "0"] },
      [FIXTURE.antigravityDisabledServer]: { command: "node", args: ["-e", "0"], disabled: true },
    },
  });

  // Grok Build: user deny + project allow on overlapping paths, flat-form hooks.
  const [grokStop, grokShell] = FIXTURE.grokHookCommands;
  write(inHome(".cursor/cli-config.json"), { permissions: { allow: [], deny: ["Read(src/**)"] } });
  write(inProject(".cursor/cli.json"), { permissions: { allow: ["Read(src/api/**)"], deny: [] } });
  write(inProject(".cursor/hooks.json"), {
    version: 1,
    hooks: { stop: [{ command: grokStop }], beforeShellExecution: [{ command: grokShell }] },
  });
  write(inProject(".cursor/rules/grok-rule.mdc"), "---\ndescription: Grok fixture rule\nalwaysApply: true\n---\nFixture: Grok rule.\n");
  write(inProject(".cursor/mcp.json"), { mcpServers: { "grok-srv": { command: "node", args: ["-e", "0"] } } });
}
