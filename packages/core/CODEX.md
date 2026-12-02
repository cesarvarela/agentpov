# Codex configuration inspection

Implemented as a separate pure resolver in `src/codex/`. No Codex process,
MCP server, hook, skill script, or Starlark code is executed. Filesystem reads
use the same injectable reader as Claude Code, including the SSH backend.

```ts
const context = await resolveCodexContext(folder, selectedFile, {
  fs: createNodeFileSystem(),
  homeDir: os.homedir(),
  workingDirectory: folder,
  // Optional: codexHome, profile, trustOverride, systemConfigDir, platform.
});
```

The selected file and startup working directory are independent. The desktop
starts from the opened folder; **Use selected folder** changes the simulated
working directory explicitly. Profile selection uses separate
`<name>.config.toml` files. Trust overrides are inspection inputs and never
write to the user's configuration. The desktop honors local `CODEX_HOME`;
SSH inspections use the remote home default, not the local machine's variable.

## Included

- Global and root-to-cwd instruction discovery: `AGENTS.override.md`,
  `AGENTS.md`, configured fallback names, empty/shadowed entries, byte limits,
  `model_instructions_file`, and inline `developer_instructions`.
- System, user, selected profile and trusted project TOML layers, recursive
  table merging, array replacement, per-setting provenance, ignored project
  keys, malformed-file diagnostics, custom root markers and worktree trust.
- Local `.agents/skills` discovery; Codex-home `skills` (including `.system`)
  as a compatibility/bundled root; `/etc/codex/skills`; skill metadata,
  duplicate names and explicit disablement. Discovery is depth/count bounded.
- Configured MCP transports, disabled state and merged tool-policy fields.
- Inline and file-based hooks, additive discovery, feature disablement,
  project trust and unsupported handler status. Hook hash trust is not resolved.
- Standalone user/project custom agent TOML files and name shadowing.
- Configured plugins, local `.rules` source files, and file-based managed
  requirements. Known approval/sandbox requirement conflicts are diagnosed.
- Desktop source navigation, structured TOML, refresh, profile/trust previews,
  and a source-oriented Markdown export that excludes raw configuration values.

## Coverage limits

This is a **disk configuration preview**, not a running-chat inspector. It does
not infer a tool-call verdict, evaluate Starlark, enforce managed requirements,
probe MCP connections, or approve hooks. Permission fields show requested
settings, not a guaranteed grant. Unrecorded trust excludes project config
until an explicit trusted preview is selected.

CLI overrides, cloud/MDM settings, Windows managed policy, runtime defaults,
session grants, injected prompts, runtime memory, account connectors and
plugin-bundled capabilities are not reconstructed. Plugin rows show local
configuration without asserting installation. Skill lists describe discovered
metadata, not the exact token-budgeted list injected into a running chat.
Legacy inline `[profiles.*]` settings are diagnosed rather than applied.

Codex CLI 0.171.0 fixture checks cover global and project instruction selection,
the project byte budget, and per-directory trust. An explicitly untrusted startup
directory suppresses project guidance. A trusted repository can still contain
a directory with its own untrusted configuration layer.

Reference documentation:

- [Configuration](https://learn.chatgpt.com/docs/config-file/config-basic)
- [Profiles, roots and project restrictions](https://learn.chatgpt.com/docs/config-file/config-advanced)
- [Instruction discovery](https://learn.chatgpt.com/docs/agent-configuration/agents-md)
- [Skills](https://learn.chatgpt.com/docs/build-skills)
- [MCP](https://learn.chatgpt.com/docs/extend/mcp)
- [Hooks](https://learn.chatgpt.com/docs/hooks)
- [Custom agents](https://learn.chatgpt.com/docs/agent-configuration/subagents)
- [Command rules](https://learn.chatgpt.com/docs/agent-configuration/rules)
