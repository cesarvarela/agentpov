# Test fixtures

Real projects and fake user homes that exercise what agentpov resolves for
each provider. They are committed as plain files so they can be read,
reviewed and diffed, and they are **never used in place**: copy one out with
the runner.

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
this repo as much as the fixture.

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
  fixture.json     what to open and how to set it up
  project/         the project tree, real file names
  home/            the fake user home (optional)
  setup.mjs        optional setup step
```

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

## What git would drop, and how each is kept

- **Ignored files.** `fixtures/.gitignore` re-includes everything (`!*`). It is
  deeper than the repo's `.gitignore` (`.env*`, `dist/`, `out/`, `*.log` …),
  `.git/info/exclude` and any global excludes file (one here ignores
  `**/.claude/settings.local.json`), so it wins over all of them. Only
  `.DS_Store` stays ignored, and the runner never copies it.
- **A fixture's own `.gitignore`** would apply to this repo and could hide
  fixture files (`secrets/`, `CLAUDE.local.md` …). Store it as
  `.gitignore.fixture`; the runner renames it back on copy.
- **`.git`.** A fixture cannot hold a repository; list the folder under `git`.
- **Empty folders.** List them under `dirs`.
- **Symlinks** are stored by git as links and copied as they are. They must be
  relative and stay inside their `project/` or `home/` tree.
- **Executable bits** are kept by git (`100755`) and by the copy.

`pnpm fixture check` enforces all of it: every `fixture.json` is valid; every
file on disk under `fixtures/` is in git's index with the mode it has on disk
(nothing ignored or forgotten); no `.git` or bare `.gitignore` inside; every
symlink is relative, inside its tree and not dangling; every placeholder is
known and only in listed files; and every fixture copies out to a temp folder
(setup skipped, since it may need an agent CLI), with its git folders, targets
and resolved placeholders, and is deleted again. CI runs it.

## Keep fixture text inert

These files sit in this repo, so an agent working here can read them, and
some providers load them on their own (below). So:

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

What an agent working in this repo would pick up from here without being
told to, as agentpov's own resolver models it (`app-view.mjs` against this
repo, not live sessions):

- **Claude Code** loads a nested `CLAUDE.md` (or `AGENTS.md` where there is no
  CLAUDE.md), with its `@imports`, when it reads a file below it, and a nested
  `.claude/skills/` when it reads or edits a file there. Reading
  `claude-code/kitchen-sink/project/src/api/handler.ts` pulls in that
  fixture's five instruction files and its skills (namespaced by directory),
  including `hooked`, whose frontmatter hook would run (and log to this
  repo's `.hooks.log`) only once it is invoked. Settings, hooks, rules and
  `.mcp.json` come only from the folder Claude started in, never from here.
- **Grok Build** finds nested skills and subagents anywhere in the project
  (`.cursor/`, `.agents/`, `.claude/`, `.codex/` skill folders and agent
  folders, scoped to their directory), so a session at this repo's root lists
  about a hundred fixture skills and ten subagents, the ones under fixture
  `home/` folders included. It also applies `AGENTS.md` and `.cursor/rules`
  from a file's directory up to the repo root.
- **Codex** reads `AGENTS.md` only from the repo root down to its working
  directory, and **Antigravity** only at the workspace root; neither looks
  inside `fixtures/` unless started there.
