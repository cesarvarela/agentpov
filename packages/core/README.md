# @agentpov/core

The resolution engine behind agentpov. Given a project folder and a file
inside it, it answers: **what does a coding agent actually see here?**

This is implemented. `resolveContext(folder, file, options)` is async, reads
everything through an injected `FileSystemReader`, and returns a fully
populated `ResolvedContext`. The types in `src/kernel/types.ts` and `src/providers/claude-code/types.ts` are the contract.

For Codex, use `resolveCodexContext`, or dispatch through
`resolveAgentContext("codex" | "claude-code" | "antigravity" | "grok-build", folder, target, options)`.
Codex has a separate result type so Claude permission semantics never leak into
its preview. See [Codex coverage and inputs](CODEX.md). Antigravity and Grok
Build return the same `ResolvedContext` as Claude Code. See
[Antigravity coverage](ANTIGRAVITY.md) and [Grok Build coverage](GROK.md).

```ts
import { resolveContext, createNodeFileSystem } from "@agentpov/core";

const context = await resolveContext("/projects/acme/shop-api", "src/api/payments.ts", {
  fs: createNodeFileSystem(),
  homeDir: os.homedir(),
});
```

`file` may be absolute or relative to `folder`; the result always reports it
as absolute. Missing files are never errors — anything present but unusable
(bad JSON, a missing `@import`) shows up in `diagnostics`.

## What it collects

`resolveContext` collects, with provenance for every item:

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
- **One result type, Claude-shaped for now.** `ResolvedContext` was written for
  Claude Code: `EffectiveSettings`, `SandboxSummary`, output styles and
  workflows are Claude session concepts that Antigravity and Grok Build fill
  with defaults, and Codex returns its own `CodexContext`. Splitting the
  Claude-only fields out is pending.

## Scripts

```bash
pnpm --filter @agentpov/core build      # tsc → dist/
pnpm --filter @agentpov/core typecheck
pnpm --filter @agentpov/core test       # vitest
```
