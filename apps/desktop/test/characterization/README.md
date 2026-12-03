# Desktop characterization snapshots

Safety net for the provider refactor: what the user sees, not how the code is
organised. Contexts come from the real resolver on the shared fixtures in
`packages/core/test/characterization/fixtures` (round-tripped through JSON, as
over IPC). Every `src/` import lives in `harness.ts`; when a refactor moves a
component or function, update the import there and leave the tests and
snapshots alone.

## Files

- `screens.test.ts` → `__snapshots__/screen.<provider>.<target>.txt`. Renders
  the screen `App.tsx` picks (`ContextView` → file or folder view for Claude
  Code, Antigravity and Grok Build; `CodexContextView` for Codex) with
  `renderToStaticMarkup`, no DOM and no `window.agentpov`. Pins verdict rows
  (tool, decision, winning rule, layer, source file, or the no-rule reason),
  session chips, the sandbox panel title and rows, section headings with
  counts, per-row state labels (overridden, shadowed, disabled, ignored,
  matches this file/folder, needs approval), empty-state sentences and
  diagnostics.
- `file-knowledge.test.ts`:
  - `viewer-kind.txt`: `viewerKindFor` for every fixture path plus extras.
  - `tree-marks.txt`: `marksForName` for every file and directory name.
  - `hooks.<case>.txt`: `readHooks(root.hooks, agent)`, `readHooks(root.hooks)`
    and the visible text of `SettingsViewer` for Claude grouped, Claude
    malformed group, Claude plugin `hooks.json`, Antigravity flat, Antigravity
    named groups, Antigravity plugin, Grok flat, Grok plugin and Codex
    `hooks.json`.
  - `mcp.<provider>.<file>.txt`: visible text of `McpViewer` for each provider's
    MCP files, each fixture including a `disabled: true` server where the
    provider has one.

`visibleText` (harness.ts): tags stripped, whitespace collapsed, one line per
block element; text with a `line-through` class is written `~~text~~`; each
`<option>` is prefixed `[x]` (selected) or `[ ]`.

## Not pinned here

- Antigravity named hook groups are read by the non-exported
  `readAgyNamedHooks`; `readHooks` returns `[]` for them, so they are pinned
  only through the `SettingsViewer` text in `hooks.antigravity-named-groups.txt`.
- Codex `hooks.json` routing to the `codex-hooks` viewer happens inline in
  `SourcePane` (`source.codex && basename === "hooks.json"`), not in
  `viewerKindFor`; `viewer-kind.txt` shows the non-Codex routing (`settings`).
- Codex declares MCP servers in TOML, so there is no Codex `McpViewer` case.

## Known-wrong behaviour frozen on purpose

A later fix should be a conscious snapshot change.

- **(a)** Claude Code root-folder view strikes through allows overridden by
  denies on different paths. `screen.claude-code.folder-root.txt`:
  - line 22 `ask ~~Edit(./src/api/**)~~ … overridden by deny in project settings`
    (the deny is `Edit(./.env)`);
  - line 26 `allow ~~Read(./src/**)~~ … overridden by deny in project settings`
    (the deny is `Read(./secrets/**)`).
- **(b)** Claude Code with `permissions.blockReadsOutsideWorkingDirectories` shows
  DENY for reading a file under `~/.claude/`, which the docs exempt.
  `screen.claude-code.file-home-claude-md.txt` line 17
  `DENY Read no rule matches · the file tools refuse reads outside the working directories …`.
- **(c)** Grok Build file view repeats the Read verdict as a third row keyed by
  rule text, and the losing allow still reads "matches this file".
  `screen.grok-build.file-src-api-handler.txt` line 18
  `DENY Read(src/**) from Read(src/**) …` (duplicate of line 16) and line 22
  `allow Read(src/api/**) Project … matches this file`.
- **(d)** Codex shows `[shell_environment_policy.set]` values unmasked under
  Merged settings. `screen.codex.file-src-api-handler.txt` line 77
  `user shell_environment_policy.set.DB_PASS hunter2` (also in both folder
  screens).
