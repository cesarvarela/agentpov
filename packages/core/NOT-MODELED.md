# What the resolver doesn't model yet

Checked against Claude Code 2.1.280 (docs as of 2.1.283); local-settings
precedence, the `cc-plugin-agents-md` plugin ID, the no-rule verdicts, the
order of rules and built-in safety checks, the read-block exemptions, a
plugin's two IDs across settings files and symlinked instruction files were
rechecked against 2.1.329 and its docs. Everything else the
docs describe for instructions, settings, permissions, hooks, skills,
subagents, MCP, plugins, output styles, workflows and the Bash sandbox is
modeled and validated with `.claude/skills/validate-app`.

Grouped by how much each one changes what the app shows.

## Changes results for real projects

- **Workspace trust.** Claude Code holds some project config back until the
  folder is trusted: project plugins (including `.claude/skills` plugins and
  their MCP servers), project subagents' frontmatter `hooks`,
  `permissions.additionalDirectories` from project settings,
  `extraKnownMarketplaces`, and project `permissions.allow` rules (/settings,
  /permissions; `deny` and `ask` apply right away, and an untracked
  `settings.local.json` skips the wait). /settings also says "most `env`
  values", while /permissions lists `env` as used before trust. The
  resolver assumes a trusted folder, so those allow rules count as live.
  Trust is
  recorded per project in `~/.claude.json`, so it can be read and shown as
  "needs trust" instead of loaded. `claude -p` never grants trust.
- **Managed sources other than files.** Server-managed settings (claude.ai or
  a gateway), the macOS `com.anthropic.claudecode` profile, the Windows
  HKLM/HKCU registry, and `managedSourcesBehavior` (`first-wins` vs `merge`).
  Only `managed-settings.json` + `managed-settings.d/` are read.
- **Environment variables.** Only `CLAUDE_CONFIG_DIR` is honoured (desktop,
  local folders). Not yet: `CLAUDE_CODE_DISABLE_AUTO_MEMORY`,
  `CLAUDE_CODE_DISABLE_WORKFLOWS`, `CLAUDE_CODE_PLUGIN_DIRS`,
  `CLAUDE_CODE_ADDITIONAL_DIRECTORIES_CLAUDE_MD`,
  `CLAUDE_CODE_SUBPROCESS_ENV_SCRUB`, `CLAUDE_CODE_PLUGIN_CACHE_DIR`.

## Gaps inside surfaces that are modeled

- With `permissions.blockReadsOutsideWorkingDirectories` on, Claude Code also
  keeps session-specific files readable without a prompt (this project's
  folder under `~/.claude/projects/`, the session's plan file, scratchpad and
  tool results). Seen only in the 2.1.329 binary; not modelled.
- A subdirectory's own `.claude/rules/` loading when a file there is read.
- Subagent files with no `name` or `description` are skipped by Claude Code;
  the resolver still lists them.
- Hook `if` conditions; `allowedHttpHookUrls` / `httpHookAllowedEnvVars`
  gating `http` hooks.
- `@imports` inside the managed `claudeMd` text.
- Symlinks over SSH: that reader can't resolve links, so under
  `claude-md-and-agents-md` a `CLAUDE.md` that symlinks to `AGENTS.md` shows
  twice (once on a local folder; the default mode reads `AGENTS.md` only when
  no `CLAUDE.md` exists, so it shows once either way), a file reached through
  two links is listed twice, and a `.claude/rules` link loop is cut 16 folders
  down with a diagnostic.
- A relative `@import` inside a `CLAUDE.md` or imported file that is a symlink
  resolves next to the link's target in Claude Code; the resolver resolves it
  next to the link. (A linked rule is listed under its real path, so its
  imports already resolve next to the target.)
- A symlinked rule file or rules folder whose target is outside the project is
  skipped by Claude Code until external includes are approved; the resolver
  lists it.
- Under `claude-md-and-agents-md`, Claude Code drops an `AGENTS.md` whose text
  is the same as the `CLAUDE.md` it already loaded; the resolver lists both.
- No-rule verdicts (`defaultVerdicts`): auto mode's classifier and plan
  approval are named, not predicted; a write inside the working directory
  that a symlink resolves outside it still prompts in Claude Code, but the
  reader can't see symlinks; the protected-path list is taken from the
  2.1.329 binary and matched by name only; the docs' session-specific
  exemptions from it (the session's plan files, a background session's
  scratch directory, markdown in the auto-memory and subagent-memory
  directories) are not modelled.
- `settings.local.json` stays in the folder when the repo root, its `.git` or
  its `.claude` belongs to another user; ownership isn't visible, so the root
  file is always used.
- A Windows absolute specifier such as `Read(C:\secrets\**)` is joined
  onto the settings directory; Claude Code's own handling of that form is
  unverified (`//c/...` is the documented one).
- Sandbox details: `$TMPDIR` as a default writable path,
  `network.strictAllowlist`, the exact protected-path list.
- A string under `enabledPlugins` is skipped as if the id were absent.
  Claude Code 2.1.329 disagrees with itself: a marketplace plugin's string
  was skipped, the built-in AGENTS.md plugin's turned it off.
- The legacy AGENTS.md plugin option `projectInstructions` (`claude`,
  `none`, `agents-fallback`, `both`) is still honoured by 2.1.329 when
  `instructionFiles` is unset or the default; the resolver ignores it.
- A marketplace plugin that is installed but named in no `enabledPlugins`
  shows as on by default; in the one case observed (2.1.329) the CLI didn't
  load it. Cause not established.

## Not knowable from disk

Session inputs Claude Code gets from how it was started, not from files:

- CLI flags: `--add-dir`, `--settings`, `--setting-sources`, `--plugin-dir`,
  `--plugin-url`, `--permission-mode`, `--mcp-config`, `--strict-mcp-config`,
  `--agents`.
- The `--settings` file is a settings layer of its own: for
  `enabledPlugins` it sits between local and managed, for `pluginConfigs`
  between user and managed (checked against Claude Code 2.1.329).
- The account's plan (workflows are off by default on Pro) and claude.ai
  synced skills/plugins that haven't been downloaded yet.

**Closing this with a CLI launch.** Started the way Claude Code is — `cd`
into the project and run `agentpov [claude flags…]` — the app would resolve
exactly what `claude [same flags]` would see there: the working directory is
the project, the environment variables above come from that shell, and the
flags are the ones `claude` takes, passed into `resolveContext` as session
options. That turns the env-var group and most of this group into modeled
inputs. Trust, non-file managed sources and the plan stay out of reach.

## Low value

Plugin LSP servers, monitors and themes; `statusLine` /
`subagentStatusLine`.
