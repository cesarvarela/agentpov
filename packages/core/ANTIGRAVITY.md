# Antigravity configuration inspection

Implemented as `resolveContext(..., { agent: "antigravity" })`, or
`resolveAgentContext("antigravity", ...)`. Returns `ResolvedContext`. No hook,
MCP server, or skill script is executed. Filesystem reads go through the
injectable `FileSystemReader`, including the SSH backend.

Checked against Antigravity (`agy`) 1.5.20–1.5.21 and the embedded
`agy-customizations` / `antigravity-guide` documentation.

## Included

- **Rules & instructions** — standalone `AGENTS.md` and `GEMINI.md` at
  `~/.gemini/`, `~/.gemini/config/`, each ancestor directory from the opened
  folder up to the git root, customization dot-directories (`.agents`,
  `.agent`, `_agents`, `_agent`), the personal repo directory (if configured),
  and enabled plugins' `rules/`. Antigravity walks **up** to the git root and
  never descends into subdirectories below the opened folder.
- **Modular rules** — `rules/*.md` with required frontmatter `trigger`
  (`always_on`, `model_decision`, `glob` with brace-expanded `globs`, `manual`),
  plus `rules.json` manifests (`entries`, `inherits` with cycle guard,
  `include_only`, scoped `exclude` with literal and regex patterns).
- **Inline includes & size budgets** — `@[label](path)` recursive includes (up
  to 5 levels), 24,000-byte per-file cap checked after expanding includes, and
  an approximate 20,000-token aggregate always-on rules budget diagnostic.
- **Skills & subagents** — CLI personal folders (`~/.gemini/antigravity-cli/skills`,
  `~/.gemini/skills`, exempt from manifest excludes), personal repo dir,
  workspace and ancestor dot-dirs + `skills.json` / `agents.json`, global
  `~/.gemini/config/{skills,agents}` + open-standard `~/.agents/skills` and
  `~/.agent/skills`, and enabled plugins (`<plugin>/skills`, `manifest.skills`,
  `<plugin>/agents`). Supports both `<name>.md` and `<name>/agent.md`.
- **Hooks** — named hook groups in `hooks.json` across `~/.gemini/config/`,
  workspace/ancestor/personal dot-dirs, and enabled plugin roots
  (`<plugin>/hooks.json`). Supports `SessionStart`, `PreToolUse`, `PostToolUse`,
  `PreInvocation`, `PostInvocation`, and `Stop`, `enabled: false`, and edit-tool
  matching against CLI (`edit_file`, `write_file`) and IDE
  (`replace_file_content`, `multi_replace_file_content`, `write_to_file`) tools.
  Per Antigravity's hooks spec, `PLUGIN_ROOT` and `PLUGIN_DATA` are passed as
  environment variables at runtime and are not textually substituted into
  `command`. Workspace hooks are annotated as requiring folder trust.
- **MCP servers** — `mcp_config.json` from `~/.gemini/config/`, workspace and
  personal dot-dirs, and enabled plugins (with `${PLUGIN_ROOT}` expansion and
  `<plugin>_<server>` namespacing). Supports stdio (`command`/`args`),
  Streamable HTTP (`url`/`serverUrl`), `env`, `headers`, and `disabled: true`.
- **Plugins** — discovered from personal repo, workspace/ancestor dot-dirs,
  `plugins.json`, and `~/.gemini/config/plugins/`. Reads
  `.antigravity-plugin/plugin.json`, `.gemini-plugin/plugin.json`, or root
  `plugin.json`. Enablement merges `~/.gemini/config/config.json` (`plugins`
  map) over `plugin.json` `disabled: true`.
- **Settings, permissions & terminal sandbox** — reads
  `~/.gemini/config/config.json` (Antigravity App global settings),
  `~/.gemini/antigravity-cli/settings.json` (Antigravity CLI settings),
  `<repoRoot>/.gemini/config.json` (`personal_customization_dir` with `{user}`
  expansion from the backend username), and the matched Antigravity App project
  file in `~/.gemini/config/projects/<id>.json` (including git worktree
  environment URIs). Permission rules follow `deny > ask > allow` across all
  layers, with `deny read_file(...)` implicitly blocking `write_file(...)` and
  feeding into the terminal sandbox read/write/domain/excluded-command view.

## Surface notes & not modeled yet

- **CLI vs. App vs. IDE settings** — Antigravity ships three surfaces (CLI,
  Antigravity 2.0 App, and IDE) that share `~/.gemini/config/` customizations
  but store some runtime toggles separately (`~/.gemini/antigravity-cli/settings.json`
  vs. `~/.gemini/config/config.json` and `projects/<id>.json`). When both files
  exist, this preview merges them (`App project > CLI > App global`) and notes
  which surface supplied the effective mode.
- **Workspace trust** — Antigravity gates project `.agents/hooks.json` on
  workspace trust. The resolver assumes a trusted folder and annotates project
  hooks accordingly rather than reading trust state from disk.
- **Project `mcp_config.json`** — Antigravity's official MCP guide documents
  only global (`~/.gemini/config/mcp_config.json`) and plugin
  (`<plugin>/mcp_config.json`) files; workspace `.agents/mcp_config.json` is
  still surfaced if present.
- **Built-in customizations** — Runtime-mounted built-in skills (e.g.
  `agy-customizations`, `antigravity-guide`, `run-workflow`) and built-in
  subagents (`self`, `research`, `browser`, `image-generator`) are not files in
  user/project config and are omitted.
- **Other unmodeled surfaces** — Legacy workflows (`workflows` is empty),
  Antigravity Sidecars, scheduled tasks, App-only non-workspace/internet/browser
  allowlist UI policies, and `PLUGIN_DATA` runtime state.

## Reference documentation

- [Customization discovery](https://antigravity.google/docs/customization-discovery.md)
- [Rules](https://antigravity.google/docs/rules.md)
- [Skills](https://antigravity.google/docs/skills.md)
- [Subagents](https://antigravity.google/docs/subagents.md)
- [Hooks](https://antigravity.google/docs/hooks.md)
- [MCP](https://antigravity.google/docs/mcp.md)
- [Plugins](https://antigravity.google/docs/plugins.md)
- [Permissions](https://antigravity.google/docs/permissions.md)
- [Terminal sandbox](https://antigravity.google/docs/sandbox.md)
- [CLI reference](https://antigravity.google/docs/cli/reference.md)
