# agentpov

Desktop app that shows what an AI coding agent sees for a file or folder:
instructions, memory, permission rules, hooks, skills, subagents, MCP servers.

## Layout

- `packages/core` — config resolvers. `resolveAgentContext(agent, …)` returns that provider's own context type. One provider per folder under `src/providers/<id>/`, reached through `src/providers/registry.ts`; provider-neutral helpers and types in `src/kernel/`. `@agentpov/core/files` is the renderer-safe entry (each provider's `files.ts`, plus `providerIds`); `@agentpov/core/toml` a provider-neutral TOML parser, `@agentpov/core/codex-config` Codex's own config helpers for its screen. Pure, injectable fs, tested with vitest. Desktop bundles it from `dist`, so run `pnpm -F @agentpov/core build` after changing it.
- `packages/ui` — shadcn-style components, the design tokens (`src/styles/globals.css`) and `AGENTS` (name, logo, colour per provider). Exports `src/` directly, no build.
- `apps/desktop` — Electron renderer (`src/renderer/src`), main and preload. Changing main or preload needs an Electron restart; the renderer hot-reloads. In the renderer:
  - `kit/` and `frame/` — provider-blind rows, panels, sections and the screen frame;
  - `screens/<id>/` — one screen per provider, picked only by `screens/registry.tsx`, with its own source-pane views in `screens/<id>/viewers/` (picked by the registry's `viewerFor`);
  - `viewers/` — the source pane's provider-blind views (markdown, MCP, JSON, TOML) and primitives (`SettingsViewer`, driven by a provider's `SettingsKeys`);
  - `dev/Gallery.tsx` — dev builds only: every provider's screen side by side (`#gallery` or Cmd/Ctrl+Shift+G).
- `apps/landing` — Next site on port 4000 (in the main checkout; see below).
- `fixtures/<provider>/<scenario>/` — committed test projects and fake homes for every provider ([fixtures/README.md](fixtures/README.md)). Names starting with `.` are stored as `dot-…` (`.claude/` is `dot-claude/`) so agents here don't find their config; never use them in place: `pnpm fixture run` copies one to a temp folder outside any repo and restores the names. Their text must stay inert (no instructions, hooks only log, MCP servers point at nothing): agents working here can load them.

### Providers

Each provider owns two folders: `packages/core/src/providers/<id>/` and `apps/desktop/src/renderer/src/screens/<id>/`, for `claude-code`, `codex`, `antigravity`, `grok-build`.

- Core: `index.ts` (its `Provider`: `resolve`, `optionsFromEnv`, optional `optionsFromSession`), `files.ts` (picker hint, tree marks, which viewer opens a path), `conclusions.ts` (what its screen shows: verdicts, rule notes, wording), `types.ts` (its own result and entry types).
- Screen: maps its own entries to kit props and lists its sections; `viewers/` says how the source pane shows its own files (its settings keys, its own views by kind). The renderer renders, it never decides a provider rule.

Work on a provider stays inside its folders. A provider may import `kernel/` and `providers/provider.ts`, never another provider; a screen may use `kit/`, `frame/`, `viewers/` and `lib/`, never another screen. There is no shared result type across providers.

Shared code (`kernel/`, `kit/`, `frame/`, the shell) must not learn provider rules: no `agent === "…"` branches, no provider-named identifiers or types, no flag or option whose only job is to tell providers apart. Share through small provider-blind primitives with plain props; if two providers' code can only be merged by adding such a switch, leave the duplication.

`packages/core/test/boundaries.test.ts` and `apps/desktop/test/boundaries.test.ts` enforce this. The desktop counts are exact ratchets (the registry's four cases; provider-named identifiers in shared code, now none): lower one when you remove an exception, never raise it.

Refactors here are guarded by characterization snapshots (`packages/core/test/characterization/`, `apps/desktop/test/characterization/`: screen text and full markup). Don't update one unless the change is meant to be visible; their READMEs say how.

## Design

- Colors: follow [design/PALETTE.md](design/PALETTE.md). One meaning per color, use `om-*` tokens, never hand-typed hex in components.
- Mocks and tokens history: [design/README.md](design/README.md).

## Commands

```bash
pnpm typecheck
pnpm -F @agentpov/core test
pnpm -F @agentpov/desktop test
pnpm -F @agentpov/desktop check:app   # launches the dev app hidden and checks it over CDP
pnpm fixture list | run <name> [-- <cmd>] | check   # committed fixtures, copied out to a temp folder
pnpm worktree:info    # this checkout's dev name, ports and data folder
pnpm app:install      # build, sign and install /Applications/agentpov.app (main checkout only)
```

Dev builds are named and ported per checkout (`scripts/checkout.mjs`): the main
checkout runs `agentpov (dev)` on 4001 (landing 4000); a worktree runs
`agentpov (<branch>)` on its own ports, with its own userData folder. In a
worktree, `pnpm -F @agentpov/desktop build:app` builds the app without installing it.
