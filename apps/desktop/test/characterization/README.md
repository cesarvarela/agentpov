# Desktop characterization snapshots

Safety net for the provider refactor: what the user sees, not how the code is
organised. Contexts come from the real resolver on the shared fixtures in
`packages/core/test/characterization/fixtures` (round-tripped through JSON, as
over IPC). Every `src/` import lives in `harness.ts`; when a refactor moves a
component or function, update the import there and leave the tests and
snapshots alone.

## Files

- `screens.test.ts` → `__snapshots__/screen.<provider>.<target>.txt` for the
  rich fixtures and `screen.<provider>.empty.<target>.txt` for the near-empty
  ones (a bare git repo: file inside, file outside, root folder), which pin the
  no-rule verdict wording and every empty-state sentence. The Antigravity and
  Grok Build rich fixtures also have a `file-readme-no-rule` target, and Codex
  has `folder-src-api-started-there` (startup directory moved to `src/api`, as
  "Use selected folder" does). Renders
  the screen `App.tsx` picks (the provider's screen from `screens/registry`,
  file or folder view, for Claude Code, Antigravity and Grok Build;
  `CodexContextView` for Codex) with
  `renderToStaticMarkup`, no DOM and no `window.agentpov`. Pins verdict rows
  (tool, decision, winning rule, layer, source file, or the no-rule reason),
  session chips, the sandbox panel title and rows, section headings with
  counts, per-row state labels (overridden, shadowed, disabled, ignored,
  matches this file/folder, needs approval), empty-state sentences and
  diagnostics. Which rules match a selected folder and which instructions
  the folder itself adds are decided in core (`conclusions.ruleAimsAtFolder`,
  `conclusions.addedByFolder`, pinned in the core snapshots too); the screens
  only draw them.
- `markup.test.ts` → `__snapshots__/markup.<provider>.<target>.html` (and
  `markup.<provider>.empty.<target>.html`): the same fixtures, targets and
  `renderScreen` call as `screens.test.ts`, but the full
  `renderToStaticMarkup` output, so every tag, attribute, attribute value and
  class (in order, double spaces included) is pinned, not just the visible
  text. A refactor that only moves components (the kit and frame extraction)
  must leave these byte-identical. Normalized only for diffability: each tag
  and each text run between tags on its own line, exactly as rendered. React
  `useId` values (`_R_…_`, which follow the tree's shape) would be replaced
  by `«id:N»` in order of first appearance; today's fixtures render none
  (only `FilterableList` calls `useId`, and only past eight items).
- `file-knowledge.test.ts`, through `@agentpov/core/files` (each provider's
  `files.ts`; a file is read by the provider that owns its path). The older
  files keep section titles naming the functions this replaced; the test's
  header comment maps each title to the call it now makes.
  - `viewer-kind.txt`: `routeFile(path, <the path's provider>).kind` for every
    fixture path plus extras.
  - `viewer-route.txt`: `kind@owner` for every path under each provider's view.
  - `tree-marks.txt`: `marksForName` (every provider's marks, merged) for
    every file and directory name; `tree-marks-by-provider.txt`: which
    provider declares each mark.
  - `hooks.<case>.txt`: the case provider's `readHooks` and the reader the
    path's owner gives under another view (both on `{ hooks }` alone), and the
    visible text of the case provider's settings view (its own keys over the
    shared `SettingsViewer`, from `screens/<id>/viewers/` through the
    registry's `viewerFor`) with its reader, for
    Claude grouped, Claude malformed group, Claude plugin `hooks.json`,
    Antigravity flat, Antigravity named groups, Antigravity plugin, Grok flat,
    Grok plugin; for Codex `hooks.json`, which has no settings reader, the
    text of the `codex-hooks` view (Codex's own, in `screens/codex/viewers/`).
  - `mcp.<provider>.<file>.txt`: visible text of `McpViewer` for each provider's
    MCP files, with the owner's reader, each fixture including a
    `disabled: true` server where the provider has one.

- `viewer-markup.test.ts` → the full markup (normalized like `markup.test.ts`,
  plus the JS engine's `JSON.parse` message after "Not valid JSON —", whose
  wording changes between Node versions, written `«JSON.parse error»`) of the
  rendered viewer the source pane shows, through `renderSourceViewer`:
  - `viewer.<view>.html`: every fixture file with a rendered view, under each
    provider's view, opened from the file tree, one section per fixture and
    path headed with its route (`kind@owner`);
  - `viewer.codex-rows.html`: Codex's TOML and hooks files as a row of Codex's
    screen opens them (masked TOML with no key, plain and quoted keys and a
    missing key; hooks with and without an event);
  - `viewer.settings-matches.html`: every fixture `settings` file opened by a
    row naming a rule, a hook command, setting keys, a plugin and a sandbox
    key, pinning the highlight markup;
  - `viewer.synthetic-settings.<owner>.html`: a made-up settings file holding
    every key the settings viewer placed before each provider got its own
    settings keys, and one with each key in the wrong shape, at a path each
    `settings`-owning provider claims, plain and with matches. A key the owner
    does not read falls through to Other (a `permissions.*` one to the
    Permissions tree), and a project-folder variable it does not set opens
    nothing.

`visibleText` (harness.ts): tags stripped, whitespace collapsed, one line per
block element; text with a `line-through` class is written `~~text~~`; each
`<option>` is prefixed `[x]` (selected) or `[ ]`; a `title` / `aria-label`
whose text the line does not already contain is appended as `⟨tooltip⟩`
(absolute-path lines dropped), which pins wording carried only in tooltips:
the instruction loading mode, session-chip provenance, the verdict's full
`Tool(path)` call, sandbox reasons.

No component needed a stub: the provider screens (through
`screens/registry`), `CodexContextView`, the kit sections and rows and every
source-pane view (shared or a provider's own) all render with `renderToStaticMarkup` in the
node environment without `window.agentpov`.

## Not pinned here

- Antigravity named hook groups: the readers are given `{ hooks }` alone, which
  holds none, so the groups are pinned only through the settings view's text
  in `hooks.antigravity-named-groups.txt` (and in core,
  `antigravity-files.test.ts`).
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
  `DENY Read ⟨Read(/Users/dev/.claude/CLAUDE.md)⟩ no rule matches · the file tools refuse reads outside the working directories …`.
- **(c)** Grok Build file view: the allow that loses to the Read deny still
  reads "matches this file". `screen.grok-build.file-src-api-handler.txt`
  line 21 `allow Read(src/api/**) Project … matches this file`, though the Read
  verdict on line 16 is `DENY … from Read(src/**)`. The note is Grok Build's
  `conclusions.ruleNotes` (`{ tone: "allow" }` for any live rule that hits the
  target), drawn by the kit as "matches this file".
- **(d)** Codex shows `[shell_environment_policy.set]` values unmasked under
  Merged settings. `screen.codex.file-src-api-handler.txt` line 77
  `User shell_environment_policy.set.DB_PASS hunter2 ~/.codex/config.toml` (also in every Codex
  folder screen).
