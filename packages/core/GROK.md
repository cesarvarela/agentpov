# Grok Build configuration inspection

Implemented as `resolveContext(..., { agent: "grok-build" })`, or
`resolveAgentContext("grok-build", ...)`. Same `ResolvedContext` as Claude Code.
No hook, MCP server, or skill script is executed. Filesystem reads use the
injectable reader, including the SSH backend.

This is the Agents Window on the local machine: the editor and the files it
reads from the project and from `~/.cursor`. It is not a cloud agent, and it
is not the Terminal UI, which reads a different set of rule files.

## Included

- `AGENTS.md` from the target's directory up to the git root (or the opened
  folder). A closer file is listed after its parents. An `AGENTS.md` above
  the repository, or in a directory that is not an ancestor of the target, is
  not loaded.
- `.cursor/rules/**/*.mdc` in those same directories. `alwaysApply` loads
  every session. `globs` load when they match the target (a miss is omitted).
  A description with no globs is on demand. A rule with neither is manual
  (`@`-mention only). A plain `.md` in `.cursor/rules` is ignored.
- Skills from `.cursor/skills`, `.agents/skills`, `.claude/skills` and
  `.codex/skills`, in the project (including nested directories) and under
  the home directory. A nested skill is scoped to its directory. `paths`
  (and legacy `globs`) scope it to matching files. `~/.cursor/skills-cursor`
  is the built-in set. The same name: project, then user, then a local
  plugin, then a built-in skill.
- Slash commands in `.cursor/commands` and `~/.cursor/commands`, listed with
  the skills. A skill of the same name wins.
- Subagents in `.cursor/agents`, `.claude/agents` and `.grok/agents`, project
  and user. `.cursor` wins a name collision, then `.claude`, then `.grok`.
- Hooks in the enterprise file (`/Library/Application Support/Cursor/hooks.json`
  on macOS, `/etc/cursor/hooks.json` on Linux, `C:\ProgramData\Cursor\hooks.json`
  on Windows), `<project>/.cursor/hooks.json` and `~/.cursor/hooks.json`.
  Every file runs. `afterFileEdit` fires on an edit of the target; `preToolUse`
  does when its matcher hits a write tool, or when it has no matcher.
- MCP servers in `~/.cursor/mcp.json`, `<project>/.cursor/mcp.json`, and local
  plugins. The same name in two files is kept twice and reported in
  diagnostics. `disabled: true` is honored. The Customize on/off toggle is not
  in these files.
- Local plugins in `~/.cursor/plugins/local/<name>/` (`.cursor-plugin/plugin.json`
  or a root `plugin.json`), including their rules, skills, agents, commands,
  hooks and MCP servers. The row says activation is unknown: the import
  switch is not on disk, so the preview does not claim the plugin is on.
- CLI `permissions.allow` / `permissions.deny` from `~/.cursor/cli-config.json`
  and `<project>/.cursor/cli.json`. These are the CLI's lists, not the
  editor's allowlist. A project rule for the same tool and specifier replaces
  the user rule, whichever decision it is. The file verdict applies that
  replacement, for `Read` and `Write` only. Among the rules left, when
  different specifiers both match the file, a deny wins over an allow in any
  layer; the higher layer only picks which rule of that decision is shown.
  `approvalMode` is the CLI mode. `sandbox.mode` is the CLI sandbox switch.

## Not on disk

- User Rules and team rules. Both are edited in the dashboard. Nothing in the
  home directory holds them.
- Team hooks, team MCP servers, and marketplace plugins installed for the
  account. Local plugins are the ones with a directory.
- The editor's per-server MCP enablement toggle, and the third-party import
  switch. `.grok/` subagents are included; that switch can turn them off.
- Built-in subagents (Explore, and the rest of the Task list). They are not
  files.
- The Terminal UI's rule files: `*.md` in `.grok/rules/`, and `*.md` in
  `.cursor/rules/` and `.claude/rules/`. The CLI also reads a root `CLAUDE.md`.
  This view does not list those.
- `~/.cursor/rules/*.mdc`. A self-hosted worker reads that directory. The
  editor does not; editor-wide rules are User Rules.
- Cloud agent sessions, synced skills, and OAuth state.
