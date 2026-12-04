# Antigravity (`agy`) adapter

## What `view.mjs` does

Combines exact CLI queries with a short headless `agy -p` session in `<folder>`:

- `agy --version` — exact CLI version.
- `agy plugin list --json` — exact installed plugins, enabled state, version, source and path.
- `agy mcp list` — exact MCP servers and status.
- `agy -p ... --output-format stream-json --log-file <tmp>` — stream-json `init` event (`permission_mode`, `cwd`, `tools`), `hooks_manager` debug log lines, `read_file` tool result on `<target>`, and a constrained self-report of rules, skills and subagents present in the system prompt.

| Field | Source | Trust |
|---|---|---|
| `version` | `agy --version` | exact |
| `plugins` | `agy plugin list --json` | exact |
| `mcpServers` | `agy mcp list` | exact |
| `read` | `read_file` / `view_file` tool step in stream-json | exact |
| `debug` | `--log-file` filtered for hooks/skills/plugins/mcp/settings | exact |
| `instructions`, `skills`, `agents` | model self-report from system prompt | self-report — rerun once if it disagrees with disk |
| `hooks` | `null` (CLI does not emit hook events in stream-json; check `debug` for `hooks_manager.go`) | log-only |

**Side effect:** `SessionStart`, `PreInvocation`, `PreToolUse` and `Stop` hooks in `<folder>/.agents/hooks.json` or `~/.gemini/config/hooks.json` will run. Read them before running on an unfamiliar folder.

## Fixtures

The fixtures are committed in `fixtures/antigravity/` (`kitchen-sink`, with its
global config tree in `home/.gemini/config`, and `nested`). Run a command in a
temp copy with `pnpm fixture run antigravity/kitchen-sink -- <command>` (the
config tree is in `$AGENTPOV_FIXTURE_CONFIG_ANTIGRAVITY`), or copy them
outside any git repo (in the scratchpad):

```bash
node .claude/skills/validate-app/scripts/make-fixture.mjs $S/agy-kitchen-sink --agent antigravity --config $S/agy-config --force
node .claude/skills/validate-app/scripts/make-fixture.mjs $S/agy-nested --agent antigravity --nested --force
```

Good targets: the folder itself (`--dir`), `src/api/handler.ts` (glob matches; `src/api/AGENTS.md` must stay unloaded), `src/web/page.ts`, and `.env` (default sensitive block). For live `agy` comparison omit `--config-dir` (since `agy` reads `~/.gemini/config`); use `--config-dir $S/agy-config` with `app-view.mjs` to exercise global/CLI/project config resolution in isolation.

## Docs

- Discovery & manifests: https://antigravity.google/docs/customization-discovery.md
- Rules: https://antigravity.google/docs/rules.md
- Skills: https://antigravity.google/docs/skills.md
- Custom subagents: https://antigravity.google/docs/subagents.md
- Hooks: https://antigravity.google/docs/hooks.md
- MCP: https://antigravity.google/docs/mcp.md
- Plugins: https://antigravity.google/docs/plugins.md
- Permissions: https://antigravity.google/docs/permissions.md
- Terminal sandbox: https://antigravity.google/docs/sandbox.md
- Settings & CLI reference: https://antigravity.google/docs/settings.md, https://antigravity.google/docs/cli/reference.md
- Changelog: https://antigravity.google/docs/changelog.md

## Limits

- `agy` does not currently support an isolated `--config-dir` flag for `~/.gemini/config`, so the user's own `~/.gemini/config/` and `~/.gemini/antigravity-cli/` are part of both views (passing `--config-dir` logs a warning).
- Disabled MCP servers reported by `agy mcp list` are filtered out in `view.mjs` to match `compare.mjs`'s enabled-server comparison.
- Built-in skills (`agy-customizations`, `antigravity-guide`, `automation`, `conversations`, `generative_ui`, `mcp-app-development`, `migrate-agent-settings`, `migrate-workflows`, `plugin`, `run-workflow`, `swarm_monitor`, `swarm_pane`, `ui-plugin-navigation`) and built-in subagents (`self`, `research`, `browser`, `image-generator`) are mounted internally by Antigravity and listed in `ignore.json`.
- `agy plugin list --json` lists globally installed plugins in `~/.gemini/config/plugins/`; workspace plugins in `.agents/plugins/` are discovered per session.
- See `packages/core/ANTIGRAVITY.md` for modeled vs. unmodeled surfaces.
