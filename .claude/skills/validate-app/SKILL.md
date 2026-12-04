---
name: validate-app
description: Check that what agentpov shows for a folder or file matches what a coding agent (Claude Code, Antigravity or Codex) actually loads there, and flag anything wrong, missing, or new. Runs the app's resolver and a headless agent session side by side, diffs them, triages every difference against the real files and the docs, and sweeps the agent's changelog for config surfaces the app doesn't model yet. Use when asked to validate, verify, audit, or sanity-check the app's output, compare it with Claude Code or another agent, or find what the resolver gets wrong or is missing.
argument-hint: "[--agent claude-code|antigravity|codex] [folder] [target-file-or-dir]"
---

# Validate agentpov against the real agent

agentpov claims to show what a coding agent sees. This skill checks that
claim against the agent itself — a headless session in the same folder — and
reports every disagreement as **WRONG**, **MISSING** or **NEW**.

The scripts only line the two views up. The judgment — which side is right,
and why — is yours, and every finding needs evidence from disk, the agent, or
its docs.

## Inputs

- `--agent`: an `id` from `AGENTS` in `packages/ui/src/agents.tsx`. Default
  `claude-code`.
- `folder`: project to check. Default: the repo root of this checkout.
- `target`: file or directory inside it — what you'd select in the app's
  file tree. Default: the folder itself.

For `--agent codex`, build core and run the pinned, offline fixture suite:

```bash
pnpm -F @agentpov/core build
node .claude/skills/validate-app/agents/codex/view.mjs
```

The runner copies each committed case in `fixtures/codex/` to a temporary
folder, compares startup, instruction selection, fixture skills and settings,
and exits nonzero on differences. It accepts no project arguments. See
[Codex validation](agents/codex/notes.md) for coverage. The remaining
headless-session steps apply to Claude Code and Antigravity. Grok Build has
fixtures (`fixtures/grok-build/`) but no adapter here yet, so no headless
comparison.

One target proves little. For a full check, use the committed fixtures in
`fixtures/` (`pnpm fixture list`; what each covers is in
[fixtures/README.md](../../../fixtures/README.md)). Never use them in place:
inside this repo an agent also loads agentpov's own config. `pnpm fixture run`
copies one to a temp folder outside any repo, runs a command there with the
fixture's config dir in the environment (`CLAUDE_CONFIG_DIR`,
`AGENTPOV_FIXTURE_CONFIG_ANTIGRAVITY`, …) and deletes it afterwards. Each
file says what it tests; hooks only log to `.hooks.log` and MCP servers never
connect, so running an agent there is harmless.

```bash
V=$PWD/.claude/skills/validate-app   # absolute: the command runs in the copy
pnpm fixture run claude-code/kitchen-sink -- sh -c '
  node '$V'/scripts/app-view.mjs . src/api/handler.ts --config-dir "$CLAUDE_CONFIG_DIR" > '$S'/app.json &&
  node '$V'/agents/claude-code/view.mjs . src/api/handler.ts --config-dir "$CLAUDE_CONFIG_DIR" > '$S'/agent.json'
node $V/scripts/compare.mjs $S/app.json $S/agent.json
```

To keep a copy for several runs, copy them into the scratchpad with the
same scripts as before (they now copy the committed fixtures and print the
folder to open):

```bash
node $V/scripts/make-fixture.mjs $S/kitchen-sink --config $S/config --force
node $V/scripts/make-fixture.mjs $S/nested --nested --force
node $V/scripts/make-fixture.mjs $S/agents-md --agents-md --force
# Antigravity fixtures:
node $V/scripts/make-fixture.mjs $S/agy-kitchen-sink --agent antigravity --config $S/agy-config --force
node $V/scripts/make-fixture.mjs $S/agy-nested --agent antigravity --nested --force
```

| Fixture | Folder | Targets |
|---|---|---|
| kitchen-sink: a standalone project with every surface the app resolves | `$S/kitchen-sink` | the folder (`--dir`), `src/api/handler.ts`, `src/web/page.ts`, `src/legacy/old.ts`, `secrets/public.txt` |
| nested: the same project at `app/` inside an outer repo that has one of each surface | `$S/nested/app` | the folder (`--dir`), `secrets/key.txt` |
| agents-md: instructions only in `AGENTS.md` files, no CLAUDE.md anywhere | `$S/agents-md` | the folder (`--dir`), `pkg/index.ts`, `mixed/index.ts` |
| config: an isolated `CLAUDE_CONFIG_DIR` with an installed plugin shipping every component, a disabled plugin, a user skills-dir plugin, and user skills, agents, CLAUDE.md, output style, workflow | pass `--config-dir $S/config` to both views | run it against kitchen-sink |

The nested fixture checks a project opened below its repo root. Anything of
the outer repo that Claude Code loads and the app doesn't is a finding.

For a real project, unless the user named a target, run at least:

1. the folder itself (directory target), and
2. a file in a subdirectory that has its own instruction file, rules with
   path globs, or skills — whatever exists; `find` for them.

If the user has other real projects with rich config (hooks, MCP servers,
rules, subagents), ask whether to include one — they catch far more than
this repo does.

## Layout

```
scripts/app-view.mjs     what the app shows (shared)
scripts/compare.mjs      diffs the app against any adapter's view (shared)
scripts/make-fixture.mjs copies a committed fixture (fixtures/claude-code, or
                         fixtures/antigravity with --agent antigravity) to a path
agents/<id>/view.mjs     runs the agent headless, prints the common view
agents/<id>/notes.md     how the adapter works, what to trust, docs, limits
agents/<id>/ignore.json   accepted differences + last version validated
```

## Before you start

1. Check `AGENTS` in `packages/ui/src/agents.tsx`. If the agent is not
   `supported: true`, stop: the app doesn't resolve it, so there's nothing
   to validate. Say so.
2. If `agents/<id>/` doesn't exist for a supported agent, the adapter is
   missing. Offer to write one per **Adapter contract** below, then continue.
3. Read `agents/<id>/notes.md` and `agents/<id>/ignore.json`.

## Steps

Work in the scratchpad directory. `S` below is that path; `V` is
`.claude/skills/validate-app`.

### 1. Build core

The app view loads `packages/core/dist`, so it must match `src`:

```bash
pnpm -F @agentpov/core build
```

### 2. Collect both views

```bash
node $V/scripts/app-view.mjs <folder> [target] [--dir] [--config-dir <dir>] > $S/app.json
node $V/agents/<id>/view.mjs <folder> [target] [--config-dir <dir>] > $S/agent.json
node $V/scripts/compare.mjs $S/app.json $S/agent.json
```

Pass the same `--config-dir` to both, or neither: it swaps the user layer.

- `app-view` makes the same `resolveAgentContext` call the desktop main
  process makes. Pass `--dir` when the target is a directory.
- The adapter runs the real agent. `notes.md` says which fields are exact and
  which are the model's self-report, and what side effects running it has —
  heed them before running on a folder you haven't seen.
- `compare` prints ONLY APP / ONLY <AGENT> / both per category, and skips
  categories the adapter reports as `null`.

Keep `agent.json`'s `debug` array open: it shows which files and dirs the
agent actually looked at — the fastest way to see *why* something is missing.

### 3. Triage every difference

For each ONLY row, find the cause before labelling it. Look at the real file
(frontmatter, symlink vs directory, settings key), the debug log, and
`packages/core/src` for how the app treats it.

| Label | Meaning |
|---|---|
| **WRONG** | The app shows it, but the agent doesn't load it — or loads it differently (layer, state, loading mode, shadowing, permission verdict). |
| **MISSING** | The agent loads it from a surface the app already models, but the app doesn't show it. |
| **NEW** | The agent loads it from a surface the app doesn't model at all (a new config location, plugin kind, connector type). |
| **EXPECTED** | Matched by `agents/<id>/ignore.json` (`compare` counts these as "ignored") or explained by one of its `reminders`. Not reported, only counted. |

Then check what the diff can't see, reading config files directly against
the docs listed in `notes.md`:

- **Permissions** beyond Read: is each rule's `decision`, `matchesFile` and
  `overridden` right per the documented precedence and matching rules?
- **Hooks**: every hook in every layer present, and `firesOnEdit` right for
  its matcher?
- **MCP state**: `enabled` / `disabled` / `unapproved` right per the
  approval settings?
- **What the UI does with it**: if a category looks right in `app.json` but
  the user says the app shows otherwise, check the provider's
  `packages/core/src/providers/<id>/conclusions.ts` (verdicts, rule notes,
  which rules aim at a selected folder, wording; `app.json` leaves the
  conclusions out) and then its screen in
  `apps/desktop/src/renderer/src/screens/<id>/`, which picks and groups the
  entries before the shared kit draws them. `pnpm -F @agentpov/desktop dev`
  with `#gallery` (or Cmd/Ctrl+Shift+G) shows every provider's screen side by
  side for the selected target.

### 4. Sweep for new surfaces

Compare the adapter's `version` with `validatedVersion` in `ignore.json`
(`compare` prints a NOTE when they differ). If it is
newer, find the changelog entries between the two (`notes.md` says where;
for a subagent, pass an explicit model — `sonnet` at low effort is enough)
that touch where the agent reads instructions, memory, settings, permissions,
hooks, skills, subagents, MCP servers or plugins. Check each against
`packages/core/src/providers/<agent>/` (types in its `types.ts`) and report the ones the app doesn't model as
**NEW**. Also flag documented settings keys or frontmatter fields the app
parses the old way.

### 5. Report

Lead with counts: `N wrong · N missing · N new · N expected`. Then one row per
finding, most user-visible first:

| # | Label | What | Evidence | Likely fix |
|---|---|---|---|---|

- **Evidence** names the file on disk and what the agent did with it
  (view field, debug line, self-report, doc link).
- **Likely fix** points at the function in `packages/core/src` (or the
  renderer) that would change.

Don't change the resolver unless the user asks — this skill reports.
Offer to add accepted differences to `ignore.json` and bump
`validatedVersion`; edit it only after the user agrees.

## Adapter contract

`agents/<id>/view.mjs <folder> [target]` runs the agent in `<folder>`
without letting it change anything, reads `<target>` when it is a file, and
prints one JSON object:

```jsonc
{
  "agent": "<id>",
  "version": "1.2.3",               // agent version, for the changelog sweep
  "folder": "/abs", "target": "/abs" | null,
  "instructions": {
    "start": ["/abs/path", ...],    // instruction/memory files in context at start
    "afterRead": ["/abs/path"] | null  // added by reading the target; null for dirs
  },
  "skills": ["name", ...],          // as the agent names them
  "commands": ["name", ...],        // other invocable commands (legacy command files, built-ins)
  "agents": ["name", ...],          // subagents
  "mcpServers": [{ "name": "", "status": "", "source": "" }],
  "plugins": [{ "name": "", "source": "", "path": "" }],
  "read": "allowed" | "denied or failed: ..." | null,
  "hooks": [{ "subtype": "", "event": "", "name": "" }],
  "debug": ["log lines about config it read or skipped"],
  "extra": { }                      // anything agent-specific worth keeping
}
```

Any field the agent can't report is `null`, never `[]` — `[]` means "the
agent says there are none", and `compare` would flag everything the app
shows. Prefer machine output (init events, `--json` flags, debug logs) over
asking the model; when you must ask, say so in `notes.md`.

Each adapter folder also gets a `notes.md` (how it runs, what to trust, side
effects, docs and changelog links, limits) and an `ignore.json`:

```jsonc
{
  "validatedVersion": "1.2.3",
  "ignore": [
    // side: "app" or "agent"; category: instructions | skills | commands | agents | mcpServers | plugins
    { "category": "skills", "side": "agent", "names": ["..."], "reason": "why this is fine" },
    { "category": "plugins", "side": "agent", "pattern": "regex", "reason": "..." }
  ],
  // differences that need judgment, not a name match; printed after the diff
  "reminders": ["..."]
}
```

Every entry needs a `reason`. Ignore by exact name where you can, so a
new bundled item shows up as a difference instead of hiding under a pattern.

Pass `--agent <id>` to `app-view.mjs` for the corresponding app resolver.
