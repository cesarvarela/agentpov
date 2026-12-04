# Resolver characterization snapshots

Safety net for the provider refactor. `resolver.test.ts` calls only the public
`resolveAgentContext` and writes the full result, as JSON, to
`__snapshots__/<provider>.<target>.json`. A behaviour-neutral refactor must
leave every file here unchanged. A deliberate addition shows up as new keys
and nothing else: `conclusions.ruleAimsAtFolder`, for one, moved the folder
view's "matches this folder" decision from the renderer into each provider's
`conclusions.ts`. Update with `npx vitest run test/characterization -u` from
`packages/core`, and check that the diff only adds lines.

Fixtures (`fixtures/*.ts`) are import-free data: an in-memory file map with
fixed absolute POSIX paths, `platform: "darwin"`, `homeDir: /Users/dev`,
project `/Users/dev/projects/acme`. The desktop characterization tests load the
same fixtures.

| Provider | Targets | Exercises |
|---|---|---|
| `claude-code` | `src/api/handler.ts`, root, `src/api`, `~/.claude/CLAUDE.md` | managed/user/project/local settings, CLAUDE.md + `@import`, CLAUDE.local.md, directory CLAUDE.md, rules with and without `paths:`, auto memory, permission rules across layers (same rule in two layers, different-path deny vs allow, ignored `Write(path)`), settings and plugin hooks, malformed hook group, personal/project/nested/plugin/command skills with shadowing, subagents with shadowing, `.mcp.json` approved/disabled/unapproved plus a `disabled: true` server, `~/.claude.json` user and local servers, enabled and disabled marketplace plugins, output style, workflow, sandbox, `acceptEdits` mode, `blockReadsOutsideWorkingDirectories`, broken `managed-settings.d` drop-in |
| `codex` | `src/api/handler.ts`, root, `src/api`, `src/api` as startup directory (profile `review`) | system/user/profile/trusted project layers, requirements conflict, AGENTS.override.md shadowing AGENTS.md, skills incl. one disabled by `skills.config`, agents with shadowing and a broken TOML agent, hooks.json, rule files, MCP servers incl. `enabled = false`, plugins on/off, `shell_environment_policy.set` |
| `antigravity` | `src/api/handler.ts`, `README.md` (no rule), `.env`, root, `src/api` | GEMINI.md/AGENTS.md with `@[label](path)` include, all rule triggers plus an invalid one (diagnostic), config.json / CLI settings / project grants across layers, named hook groups incl. a disabled group, plugin hooks/rules/MCP, MCP with `disabled: true`, skill and agent shadowing, auto-mode terminal sandbox, sensitive `.env` |
| `grok-build` | `src/api/handler.ts`, `README.md` (no rule), root, `src/api` | AGENTS.md chain, `.cursor/rules` (always/glob/description/manual), CLI permissions across user/project, user + project + plugin hooks, broken managed hooks.json, MCP in both files incl. `disabled: true`, skill/command/agent shadowing, nested skill, local plugin, CLI sandbox |

`fixtures/empty.ts` adds a near-empty fixture per provider (a bare git repo at
`/Users/dev/projects/empty`; targets: a file inside, a file outside, the root
folder), snapshotted as `<provider>.empty.<target>.json`. They pin the
defaults: permission mode, no-rule verdicts, sandbox off.

## Known-wrong behaviour frozen on purpose

A later fix should be a conscious snapshot change.

- **(a) Claude Code root folder: allows overridden by denies on other paths.**
  `claude-code.folder-root.json` marks `Read(./src/**)` (allow, user, line 266)
  and `Edit(./src/api/**)` (ask, project, line 308) `overridden: true`,
  `overriddenBy: "project"`, though the denies they lose to are
  `Read(./secrets/**)` and `Edit(./.env)`, which cover different paths.
- **(b) Claude Code `blockReadsOutsideWorkingDirectories` denies a read under
  `~/.claude/`.** `claude-code.file-home-claude-md.json`, `defaultVerdicts`
  Read is `deny` ("the file tools refuse reads outside the working
  directories", line 695); the docs exempt `~/.claude/`.
- **(c) Grok Build losing allow "matches this file".**
  `grok-build.file-src-api-handler.json`: `Read(src/**)` deny (user, line 151)
  and `Read(src/api/**)` allow (project, line 181) both live, neither
  overridden; the Read verdict is the deny, yet the allow's
  `conclusions.ruleNotes` entry is `{ "tone": "allow" }` (line 502), which the
  screen draws as "matches this file" (pinned in
  `apps/desktop/test/characterization`).
- **(d) Codex `[shell_environment_policy.set]` values unmasked.** Renderer-only.
  The resolver carries raw config values by design (`codex.*.json`,
  `DB_PASS: "hunter2"`); the unmasked display is pinned in
  `apps/desktop/test/characterization`.
