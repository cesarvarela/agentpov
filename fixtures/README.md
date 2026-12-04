# Test fixtures

Real projects and fake user homes that exercise what agentpov resolves for
each provider. They are committed as plain files so they can be read,
reviewed and diffed, and they are **never used in place**: copy one out with
the runner. Names that start with `.` are stored as `dot-…` (`.claude` is
`dot-claude`, see [Stored names](#stored-names)), so read `dot-claude/` here
as `.claude/` in the copy.

```bash
pnpm fixture list
pnpm fixture run claude-code/kitchen-sink -- claude -p "list your skills"
pnpm fixture run antigravity/kitchen-sink --keep          # prints the paths, keeps the folder
pnpm fixture check                                        # integrity check, see below
```

`pnpm fixture run <provider>/<scenario> [--keep] [--no-setup] [--user <name>] [-- <command…>]`
copies the fixture to a fresh folder under the OS temp folder, refuses to go
on if that folder is inside any git work tree, runs `git init` where the
fixture asks, runs its setup step, then runs the command with its working
directory set to the folder the fixture says to open. It adds these to the
environment and leaves `HOME` alone (real agents keep their sign-in):

| Variable | Value |
|---|---|
| `AGENTPOV_FIXTURE` | the fixture's name |
| `AGENTPOV_FIXTURE_DIR` | the temp folder |
| `AGENTPOV_FIXTURE_PROJECT` | the folder to open (the command's cwd) |
| `AGENTPOV_FIXTURE_HOME` | the copied fake home, `<dir>/home` |
| `AGENTPOV_FIXTURE_CONFIG_<PROVIDER>` | each config dir the fixture declares, e.g. `AGENTPOV_FIXTURE_CONFIG_ANTIGRAVITY` |
| `CLAUDE_CONFIG_DIR`, `CODEX_HOME` | the same, for the providers that read one (Antigravity and Grok Build have none; pass the path as `--config-dir` or use it as `HOME`) |

Setting `CLAUDE_CONFIG_DIR` or `CODEX_HOME` swaps the agent's whole user
config, sign-in included, which is what an isolated check wants. A fixture
that declares no config dir for a provider leaves that provider on your real
one.

The folder is deleted when the command exits, fails or is interrupted
(SIGINT, SIGTERM, SIGHUP), unless `--keep`; the exit code is the command's.
`--no-setup` skips the setup step; `--user` sets what `@@USER@@` resolves to.
From code, `materializeFixture(name)` in `scripts/fixture.mjs` does the same
and returns `{ dir, project, home, env, cleanup }`.

**Why copy out:** inside this repo an agent also loads agentpov's own
`CLAUDE.md`, `.claude/`, `AGENTS.md` and git root, so the result would describe
this repo as much as the fixture. The fixture names in the table below are
the real ones, as they are in the copy.

## Fixtures

| Fixture | Opens | What it covers |
|---|---|---|
| `claude-code/kitchen-sink` | `project` | Every Claude Code surface: CLAUDE.md in each location with an `@import`, rules with and without `paths:`, a nested CLAUDE.md, `claudeMdExcludes`, project and local settings (permissions, every common hook event, sandbox, MCP approval keys), `.mcp.json` servers in every approval state, project/model-only/nested/symlinked skills, subagents, legacy commands, frontmatter hooks, an output style, a workflow. `home/.claude` is an isolated `CLAUDE_CONFIG_DIR` with user skills, a skills-dir plugin, a subagent, CLAUDE.md, an output style and a workflow; `home/.claude-marketplace` is a local marketplace whose `kit` plugin ships every component kind and whose `off-kit` plugin gets disabled. Targets: the folder, `src/api/handler.ts`, `src/web/page.ts`, `src/legacy/old.ts`, `secrets/key.txt`, `secrets/public.txt`. |
| `claude-code/nested` | `project/app` | The kitchen-sink project opened at `app/`, below an outer repo with one of each surface: whatever of the outer repo Claude Code still loads is what the app has to show. |
| `claude-code/agents-md` | `project` | Instructions only in `AGENTS.md` files (root, `.claude/`, nested, shadowed by a sibling CLAUDE.md), plus files Claude Code never reads. |
| `antigravity/kitchen-sink` | `project` | Every Antigravity surface: AGENTS.md/GEMINI.md, `@[label](path)` includes, rules in all four trigger modes, `rules.json`/`skills.json`/`agents.json`/`plugins.json` manifests with inheritance and excludes, a personal customization dir (`people/@@USER@@`), symlinked skills, subagents, enabled and disabled workspace plugins, hooks, MCP servers. `home/.gemini/config` is an isolated global config tree for `--config-dir` (the override layout: `config.json` and `antigravity-cli/` sit inside it). |
| `antigravity/nested` | `project/app` | The same project at `app/` below an outer repo with one of each surface. |
| `codex/*` (13) | `project/repo/src` | One case each of what `.claude/skills/validate-app/agents/codex/view.mjs` compares against the real CLI: `trusted`, `untrusted`, `empty-override`, `byte-budget`, `large-integer`, startup failures (`malformed`, `invalid-enum`, `missing-base`, `empty-base`, `numeric-model`, `mixed-mcp`), and `custom-root-trusted`/`-untrusted` (no git; `project_root_markers`, opened at `project/repo/src/nested`, with an AGENTS.md above the root that must not load). `home/` is the fake home (`HOME` for that suite) with `.codex/` as `CODEX_HOME`. |
| `grok-build/kitchen-sink` | `project` | Every Grok Build surface: AGENTS.md at the root and nested, `.cursor/rules` in each mode, project and nested skills, a command, subagents in `.cursor/agents` and `.claude/agents`, hooks, MCP servers, permissions; `home/.cursor` has user settings, hooks, MCP, skills, a built-in skill stand-in and a local plugin. Targets: the folder, `src/api/handler.ts`, `README.md`, `src/api`. |
| `all-providers/kitchen-sink` | `project` | What `pnpm -F @agentpov/desktop check:app` opens: the Claude kitchen-sink plus each check's extras (two matching permission rules 60 rules apart, a malformed hook group, a `disabled` key Claude ignores) and Codex, Antigravity and Grok Build files; `home/` is the fake `HOME` with `.codex/`, `.gemini/config/` and `.cursor/`. |

## Layout and `fixture.json`

```
<provider>/<scenario>/
  fixture.json     what to open and how to set it up (real names)
  project/         the project tree, stored names
  home/            the fake user home (optional), stored names
  setup.mjs        optional setup step
```

Paths in `fixture.json` use the real names (`home/.claude`, not
`home/dot-claude`): they describe the copy, and the runner finds the stored
form itself. So does `copyPart(fixture, "home/.claude", …)`.

```jsonc
{
  "description": "one line for pnpm fixture list",
  "open": "project/app",                 // the folder to open: cwd, AGENTPOV_FIXTURE_PROJECT
  "git": ["project", { "path": "project/repo", "args": ["--template="] }],  // folders to `git init`
  "configDirs": { "claude-code": "home/.claude" },   // which home folder is which provider's config dir
  "substitute": ["home/.codex/config.toml"],         // files whose @@PLACEHOLDERS@@ get resolved
  "dirs": [],                            // empty folders to create (git can't store them)
  "targets": ["", "src/api/handler.ts"], // worth selecting, relative to open ("" = the folder)
  "setup": "setup.mjs"                   // run with node after the copy, same env and cwd as the command
}
```

Placeholders, resolved in file and folder names and in the content of the
files listed in `substitute`: `@@DIR@@` (the temp folder), `@@PROJECT@@` (the
opened folder), `@@HOME@@` (`<dir>/home`), `@@USER@@` (the OS user, or
`--user`). Use them for anything that embeds an absolute path or the user
name (Codex trust keys and skill paths, Antigravity's project file and
personal dir). State a CLI must produce goes in a setup step instead:
`claude-code/kitchen-sink/setup.mjs` installs the marketplace's plugins with
`claude plugin` under the copied `CLAUDE_CONFIG_DIR`, because the CLI writes
absolute paths and timestamps.

## Stored names

Every file or folder name under a fixture's `project/` or `home/` that starts
with `.` is stored as `dot-` plus the rest, at any depth, with no list of
special names:

| In the copy | Stored here |
|---|---|
| `.claude/`, `.cursor/`, `.codex/`, `.agents/`, `.gemini/` … | `dot-claude/`, `dot-cursor/`, `dot-codex/`, `dot-agents/`, `dot-gemini/` … |
| `.mcp.json`, `.env`, `.agentpov-root` | `dot-mcp.json`, `dot-env`, `dot-agentpov-root` |
| a fixture's own `.gitignore` | `dot-gitignore` |

The copy turns every `dot-X` back into `.X`, and does the same to the
segments of symlink targets. This is what keeps the fixtures from being
picked up in this repo: agents find config by folder name (`.claude/skills/`,
`.cursor/agents/` …), and a fixture's `.gitignore` would apply to this repo.
It follows that a real name starting with `dot-` cannot be stored (it would
come back as `.…`); `fixture.json` paths that start a segment with `dot-` are
rejected, and so is a copy that still has a `dot-` name. Instruction files
whose names have no dot (`CLAUDE.md`, `AGENTS.md`, `GEMINI.md`) keep their
names; see below for what that means.

## What git would drop, and how each is kept

- **Ignored files.** `fixtures/.gitignore` re-includes everything (`!*`). It is
  deeper than the repo's `.gitignore` (`.env*`, `dist/`, `out/`, `*.log` …),
  `.git/info/exclude` and any global excludes file, so it wins over all of
  them. With the stored names nothing here matches those rules today (`.env`
  and `.claude/settings.local.json` were the ones that did), but a fixture
  may yet need a `*.log`, `dist/` or `out/` file, and global excludes differ
  per machine, so it stays. Only `.DS_Store` stays ignored, and the runner
  never copies it.
- **A fixture's own `.gitignore`** is stored as `dot-gitignore`, so git does
  not apply it to this repo.
- **`.git`.** A fixture cannot hold a repository (nor a `dot-git`); list the
  folder under `git`.
- **Empty folders.** List them under `dirs`.
- **Symlinks** are stored by git as links. They must be relative, name their
  targets by stored names and stay inside their `project/` or `home/` tree;
  the copy rewrites the target's `dot-` segments like any other name.
- **Executable bits** are kept by git (`100755`) and by the copy.

`pnpm fixture check` enforces all of it: every `fixture.json` is valid and
uses real names; every file on disk under `fixtures/` is in git's index with
the mode it has on disk (nothing ignored or forgotten); no name under
`project/` or `home/` starts with `.`, and none is stored as a `.git`; every
symlink is relative, names stored targets, stays inside its tree and is not
dangling; every placeholder is known and only in listed files; and every
fixture copies out to a temp folder (setup skipped, since it may need an
agent CLI) with its git folders, targets and resolved placeholders, no
`dot-` name left and every symlink resolving, and is deleted again. CI runs
it.

## Keep fixture text inert

These files sit in this repo, so an agent working here can read them, and
the instruction files keep their real names, so some providers load those on
their own (below). So:

- every instruction, rule, skill, subagent and command file says it is a test
  fixture and what it tests, and never asks an agent to do anything;
- hooks only append their event name to `.hooks.log` in the folder the agent
  started in (plugin hooks: in the plugin's root);
- MCP servers point at nothing (`node -e "process.exit(0)"`, a `never.js`
  that does not exist, `127.0.0.1:9`, or a nonexistent binary);
- no credentials, real hosts, package installs (`npx …`) or scripts to run.

Known exceptions, kept byte-identical to what the old generators wrote
because a check or a seeded scenario depends on them:

- the Codex files are bare markers (`AGENTPOV_FIXTURE_DOC_ROOT` …) or empty
  (`empty-base`, `empty-override`), since that suite matches markers and
  counts bytes (`byte-budget`);
- `all-providers` has hooks that only `echo` a sentinel the app check looks
  for (`AGY-FLAT-*`, `GROK-FLAT-*`, `MALFORMED-CLAUDE-GROUP`);
- the Claude output style `terse.md` has a one-line style body, and
  `release.js` is a workflow that only runs when invoked;
- the Claude `PreToolUse` hook `echo PreToolUse:Edit|Write >> …` pipes into a
  command named `Write`, so it fails harmlessly and logs nothing;
- the `FIXTURE.md` files of the seeded fixtures still say "Generated by
  …make-fixture.mjs".

What an agent working in this repo picks up from here, as agentpov's own
resolver models it (`app-view.mjs`, not live sessions). Started at this
repo's root, no provider lists anything under `fixtures/`: no skills,
subagents, rules, hooks, MCP servers or instruction files. The config folders
are stored as `dot-…`, so only names without a dot are still found:

- **Claude Code** loads a nested `CLAUDE.md`, `CLAUDE.local.md` (or
  `AGENTS.md` where there is no CLAUDE.md), with its `@imports`, when it
  reads a file below it: reading
  `claude-code/kitchen-sink/project/src/api/handler.ts` pulls in that
  fixture's `CLAUDE.md`, `CLAUDE.local.md`, `docs/conventions.md` and
  `src/api/CLAUDE.md`. Started inside a fixture's `project/`, it loads the
  same from there down.
- **Grok Build** applies `AGENTS.md` from a file's folder up to the repo
  root, so reading a file in a fixture that has them (Grok Build,
  Antigravity, Codex, `claude-code/agents-md`) pulls in that fixture's
  `AGENTS.md` files.
- **Antigravity** reads `AGENTS.md`/`GEMINI.md` (with their includes) only at
  the folder it was started in, so only when started inside a fixture.
- **Codex** reads `AGENTS.md` from the repo root down to the folder it was
  started in, so only when started inside a fixture: in
  `codex/trusted/project/repo/src` it loads that fixture's two marker files
  (and its user config stays the real `~/.codex`).
