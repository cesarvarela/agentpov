# @agentpov/core

The resolution engine behind agentpov. Given a project folder and a file
inside it, it answers: **what does a coding agent actually see here?**

`resolveAgentContext(agent, folder, target, options)` is async, reads
everything through an injected `FileSystemReader`, and returns the context of
the agent asked for: `ClaudeCodeContext`, `CodexContext`, `AntigravityContext`
or `GrokBuildContext`, told apart by `agent`. Each provider's `types.ts` is
its contract; `src/kernel/types.ts` holds only what every provider shares.
`resolveContext(folder, file, options)` is the older entry point (Claude Code,
or Antigravity and Grok Build through `options.agent`).

```ts
import { resolveAgentContext, createNodeFileSystem } from "@agentpov/core";

const context = await resolveAgentContext("claude-code", "/projects/acme/shop-api", "src/api/payments.ts", {
  fs: createNodeFileSystem(),
  homeDir: os.homedir(),
});
```

Coverage per agent: [Codex](CODEX.md), [Antigravity](ANTIGRAVITY.md),
[Grok Build](GROK.md); what no provider models yet: [NOT-MODELED.md](NOT-MODELED.md).

## Layout

- `src/kernel/` — provider-neutral helpers (paths, globs, JSON, the base run)
  and the shared types. It holds no provider rule; it names providers only in
  the `AgentId` union and the `codex-hooks` viewer kind.
- `src/providers/<id>/` — one folder per agent (`claude-code`, `codex`,
  `antigravity`, `grok-build`). It may import `kernel/` and
  `providers/provider.ts`, never another provider. Its `index.ts` exports a
  `Provider`: `resolve`, `optionsFromEnv` (e.g. `CLAUDE_CONFIG_DIR`,
  `CODEX_HOME`) and, when its screen keeps a session, `optionsFromSession`
  (Codex's profile, trust and startup-directory preview). Its `files.ts`
  exports a `ProviderFiles`: the picker `hint`, the file-tree marks, and which
  viewer each of its config files gets.
- `src/providers/<id>/conclusions.ts` — what the app's screen shows, decided
  here rather than in the renderer: verdicts, rule notes, which rules aim at a
  selected folder, session chips, wording. Each provider has its own
  conclusions type (`ClaudeCodeConclusions`, …).
- `src/providers/registry.ts` — every provider by id; `src/files.ts`
  (`@agentpov/core/files`) — every provider's renderer-safe `files.ts`, in the
  same order, with `providerIds`. These two, `src/index.ts` (the public
  exports and the legacy `resolveContext` overloads) and `AgentId` are the
  only places in core that list the providers.

`test/boundaries.test.ts` enforces the import rules.

`file` may be absolute or relative to `folder`; the result always reports it
as absolute. Missing files are never errors — anything present but unusable
(bad JSON, a missing `@import`) shows up in `diagnostics`.

## What it collects

For Claude Code the resolver collects, with provenance for every item:

- **Memory / instructions** — every `CLAUDE.md` that applies to `file`: the
  enterprise-managed one, the user's `~/.claude/CLAUDE.md`, the project root
  one, imported files, and any `CLAUDE.md` in directories between the project
  root and the file itself.
- **Settings** — `settings.json` at each layer, merged, keeping which file each
  effective value came from.
- **Permission rules** — `allow` / `ask` / `deny` rules, matched against the
  selected file and against candidate tool calls, marking which rules are
  shadowed by a higher-precedence layer.
- **Hooks** — which hooks are registered for which lifecycle events
  (`PreToolUse`, `PostToolUse`, `SessionStart`, …), with their matchers, so a
  hook that never fires for this file is visible as such.
- **Skills, subagents and MCP servers** — what is available in this folder and
  where each one is defined.
- **Memory directory** — `~/.claude/projects/<slug>/memory/`, with `MEMORY.md`
  as the index and the rest recalled on demand.

## Precedence

For a single setting the strongest file wins, highest first:

```
Managed  >  Local  >  Project  >  User
```

| Layer | Typical source |
|---|---|
| Managed | system-wide managed policy settings |
| Local | `<repo root>/.claude/settings.local.json` (git-ignored, per-developer); one left in the folder by an older Claude Code still loads, below the root's |
| Project | `<folder>/.claude/settings.json`, `<repo>/CLAUDE.md` |
| User | `~/.claude/` (settings, CLAUDE.md, skills, agents) |
| Directory | `CLAUDE.md` and rules in subdirectories on the path to the file |

Permission rules don't follow that order: every layer's rules merge into one
set evaluated deny → ask → allow, so a deny anywhere beats an allow anywhere.
List-valued keys merge across files. When no rule matches a file, the
resolver's `defaultVerdicts` give the permission mode's outcome.

Instructions load in the opposite direction, broad to narrow: managed, user,
then each folder from the filesystem root down to the target (`CLAUDE.md`,
`AGENTS.md` per `instructionFiles`, `.claude/rules`, `CLAUDE.local.md`).

## Design goals

- **Pure and side-effect free at the API edge.** Filesystem access goes through
  an injectable reader so the resolver can be tested against fixtures and
  run against a hypothetical ("what if I added this rule?") tree. The resolver
  itself only ever touches `options.fs`, `options.homeDir` and
  `options.platform`; `createNodeFileSystem()` (in `src/kernel/node-fs.ts`) is the only
  place that talks to `node:fs`.
- **Provenance always.** Every entry carries the absolute path and layer it came
  from — the UI is built entirely around "why is this here?".
- **One result type per agent.** Each provider returns its own context and
  conclusions. Antigravity's and Grok Build's still carry some Claude-shaped
  session fields (`EffectiveSettings`, output styles, workflows), filled with
  defaults where the agent has no such concept.

## Scripts

```bash
pnpm --filter @agentpov/core build      # tsc → dist/
pnpm --filter @agentpov/core typecheck
pnpm --filter @agentpov/core test       # vitest
```
