# agentpov

Desktop app that shows what an AI coding agent sees for a file or folder:
instructions, memory, permission rules, hooks, skills, subagents, MCP servers.

## Layout

- `packages/core` — config resolvers (`resolveAgentContext`), one per provider under `src/providers/<id>/`, reached through `src/providers/registry.ts`; provider-neutral helpers and types in `src/kernel/`. Pure, injectable fs, tested with vitest. Desktop bundles it from `dist`, so run `pnpm -F @agentpov/core build` after changing it.
- `packages/ui` — shadcn-style components and the design tokens (`src/styles/globals.css`). Exports `src/` directly, no build.
- `apps/desktop` — Electron renderer (`src/renderer/src`), main and preload. Changing main or preload needs an Electron restart; the renderer hot-reloads.
- `apps/landing` — Next site on port 4000 (in the main checkout; see below).

### Providers

Each provider lives in its own folder under `packages/core/src/providers/`: `claude-code/`, `codex/`, `antigravity/`, `grok-build/`. Work on a provider stays inside its folder; it may import `kernel/` and `providers/provider.ts`, never another provider. `kernel/` and shared desktop code must not learn provider rules (no `agent === "…"` branches, no sets of provider ids). What a provider knows about its own config files (tree marks, which viewer a path gets, how its hooks and MCP files read) lives in its `files.ts`, which the renderer reaches through `@agentpov/core/files` (`src/files.ts`); keep it pure, with no `node:` or resolver import. `packages/core/test/boundaries.test.ts` and `apps/desktop/test/boundaries.test.ts` enforce this with ratcheted counts of the known exceptions: lower them when you remove one, never raise them.

## Design

- Colors: follow [design/PALETTE.md](design/PALETTE.md). One meaning per color, use `om-*` tokens, never hand-typed hex in components.
- Mocks and tokens history: [design/README.md](design/README.md).

## Commands

```bash
pnpm typecheck
pnpm -F @agentpov/core test
pnpm -F @agentpov/desktop test
pnpm worktree:info    # this checkout's dev name, ports and data folder
pnpm app:install      # build, sign and install /Applications/agentpov.app (main checkout only)
```

Dev builds are named and ported per checkout (`scripts/checkout.mjs`): the main
checkout runs `agentpov (dev)` on 4001 (landing 4000); a worktree runs
`agentpov (<branch>)` on its own ports, with its own userData folder. In a
worktree, `pnpm -F @agentpov/desktop build:app` builds the app without installing it.
