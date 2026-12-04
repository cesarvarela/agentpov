// The project and home folder app-check opens: the committed fixture
// fixtures/all-providers/kitchen-sink (the validate-app kitchen-sink project
// plus what the checks look for, for all four providers, and a fake home),
// copied out by scripts/fixture.mjs. It is never opened in place: inside this
// repo the app would also see agentpov's own CLAUDE.md, .claude/ and git root,
// so the runner copies it to a temp folder outside any git repo and runs
// `git init` there. Its text is inert (fixtures/README.md), which is what lets
// these files live in the repo where agents work. Each value a check asserts
// on is exported in FIXTURE and must match the fixture's files.

import { materializeFixture } from "../../../../scripts/fixture.mjs";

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

/** The fixture app-check opens. */
export const FIXTURE_NAME = "all-providers/kitchen-sink";

/**
 * Copies the fixture into a fresh temp folder (outside any git repo) and
 * returns { dir, project, home, cleanup }: open `project`, use `home` as HOME.
 */
export function buildFixture({ prefix = "agentpov-app-check-" } = {}) {
  return materializeFixture(FIXTURE_NAME, { prefix, setup: false });
}
