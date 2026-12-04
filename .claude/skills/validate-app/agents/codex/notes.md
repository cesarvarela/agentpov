# Codex native validation

Run on a machine with `codex-cli 0.171.0` on PATH. From the checkout:

```sh
pnpm -F @agentpov/core build
node .claude/skills/validate-app/agents/codex/view.mjs
```

The runner copies each case in `fixtures/codex/` (a repository and an isolated
user home) to a fresh temporary folder with `scripts/fixture.mjs`. It
cleans them up after each case, prints the scenario and mismatched fields, and exits
nonzero on differences or a version mismatch. The fixtures contain no hooks or credentials. The invalid MCP fixture uses a
nonexistent executable and a port-zero loopback URL. The CLI rejects the
mixed transport while decoding configuration, before tool startup. The native side uses
`codex debug prompt-input` and the app-server's `config/read` and `skills/list`
over stdio. These calls build startup context or inspect local data without
starting a model turn. Run on a host without machine-managed Codex settings
for reproducible results. The CLI can still see its machine policy.

The app side runs the regular `scripts/app-view.mjs --agent codex` entry point.
For successful startup, compare fixture instruction markers, project guidance
order and byte limit, per-path skill names and enabled states, and configured model/reasoning
settings. For expected startup failures, verify the CLI reported the fixture's
error and compare its blocked status with the app's. Covered cases include
trusted and untrusted projects, empty overrides, tilde base instructions,
ordered skill selectors, relative and home-relative skill files, directory
selectors, invalid TOML, an invalid permission enum missing or empty base guidance, numeric models, mixed MCP transports,
and a signed 64-bit maximum retained across both observations. Two nested
non-Git projects check trusted and untrusted custom roots, including the
intermediate settings override and exact instruction scope.

The comparisons cover synthetic markers and selected scalar settings. They
do not validate every byte of the model context, file provenance, session
overrides, desktop rendering, managed policy or plugin execution. OS, MDM and
cloud policy require separate fixtures. When updating the pin in
`native.mjs`, check the observations against the [CLI release](https://github.com/openai/codex/releases)
and rerun the suite.
