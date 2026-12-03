# agentpov

A desktop app that shows **how a coding agent sees a folder**.

For Claude Code, select a project file to see its instructions, memory, settings,
permission rules, hooks, skills, subagents and MCP servers. Each entry links to
the file it came from.

Switch to Codex in the desktop agent picker to inspect startup instructions,
TOML settings and their sources, skills, MCP servers, hooks and custom agents.
You can preview a profile, project trust or a different startup directory.
The preview reads configuration from disk. [Codex coverage](packages/core/CODEX.md)

Switch to Antigravity to inspect `GEMINI.md` and `AGENTS.md`, modular `.agents/rules`
and discovery manifests, skills, subagents, hooks, MCP servers, plugins,
permissions and the terminal sandbox. [Antigravity coverage](packages/core/ANTIGRAVITY.md)

Switch to Grok Build to inspect `AGENTS.md` and `.cursor/rules`, skills,
subagents, hooks, MCP servers, local plugins, and the CLI's permission file.
[Grok Build coverage](packages/core/GROK.md)

Design mocks live in [`design/`](./design) (see `design/README.md`);
`agentpov-mocks.html` is the full editable canvas bundle.

## Layout

```
agentpov/
  apps/
    desktop/     @agentpov/desktop  — Electron + Vite + React 19 + Tailwind v4
    landing/     @agentpov/landing  — Next.js App Router marketing site
  packages/
    ui/          @agentpov/ui       — shared shadcn components + design tokens
    core/        @agentpov/core     — Claude Code, Codex, Antigravity and Grok Build resolvers
  design/        static hi-fi mockups
```

Tooling: pnpm workspaces + Turborepo, TypeScript everywhere, Tailwind v4 with a
single shared theme in `packages/ui/src/styles/globals.css`.

## Requirements

Node 24+, pnpm 10+.

## Getting started

```bash
pnpm install
```

### Run everything

```bash
pnpm dev          # turbo runs dev for both apps
pnpm build        # builds core, desktop and landing
pnpm typecheck
pnpm test
```

### Run one app

```bash
pnpm --filter @agentpov/desktop dev     # Electron window + Vite HMR
pnpm --filter @agentpov/landing dev     # http://localhost:4000 (main checkout)
```

### Installed app and worktrees

```bash
pnpm app:install      # build, sign and install /Applications/agentpov.app, then open it
pnpm worktree:info    # this checkout's dev app name, ports and data folder
```

`app:install` packages what is on disk with `electron-builder.yml` as an
unpacked app for this Mac's architecture (no DMG, no notarization), versioned
from the latest `v*` tag with the commit in `CFBundleVersion`, signs it with
your "Apple Development" identity (or `AGENTPOV_SIGN_IDENTITY`; ad hoc
without one), quits the running copy and swaps it in. It refuses in a git
worktree: install from the main checkout once the work is merged, and use
`pnpm --filter @agentpov/desktop build:app` there to build only.
`AGENTPOV_INSTALL_DIR` installs somewhere other than `/Applications`.

The desktop `dev` script (`apps/desktop/scripts/dev-app.mjs`) runs Electron
from a copy of Electron.app named after the checkout, so dev builds don't
mix with the installed app or with each other: the main checkout's is
`agentpov (dev)` on port 4001, a worktree's is `agentpov (<branch>)` (Claude's
`claude/` prefix dropped) on a port of its own in 4100–4499 (its landing in
4500–4899). Each keeps its data in `~/Library/Application Support/<that name>`.
`AGENTPOV_PORT` and `AGENTPOV_LANDING_PORT` override the ports.

### Packages

```bash
pnpm --filter @agentpov/core test       # vitest
pnpm --filter @agentpov/ui typecheck
```

## Packaging the desktop app

```bash
pnpm --filter @agentpov/core build             # desktop bundles core from dist/
pnpm --filter @agentpov/desktop dist:unsigned  # no signing, no notarization
open apps/desktop/release/agentpov-mac.dmg
```

This produces a universal (Apple Silicon + Intel) `agentpov-mac.dmg` in
`apps/desktop/release/`. Unsigned builds run on the machine that built them;
anywhere else Gatekeeper blocks them. `dist` is the signed variant and is
what CI runs.

The app icon (`apps/desktop/build/icon.icns`) is a placeholder rendered from
`build/icon.svg`; regenerate it with `pnpm --filter @agentpov/desktop make-icon`.

## Releasing

Push a version tag:

```bash
git tag v0.1.0
git push origin v0.1.0
```

`.github/workflows/release.yml` builds the DMG on `macos-latest`, signs it with
the Developer ID certificate, notarizes and staples it, and uploads
`agentpov-mac.dmg` to the GitHub Release for that tag. The app version is
taken from the tag (`v0.1.0` → `0.1.0`; a tag with a `-` is published as a
prerelease). The landing page links to
`https://github.com/cesarvarela/agentpov/releases/latest/download/agentpov-mac.dmg`,
so the asset name must stay version-less. Running the workflow manually on a
branch builds and signs the same DMG and attaches it to the run instead.

Required repository secrets:

| secret             | value                                                          |
| ------------------ | -------------------------------------------------------------- |
| `CSC_LINK`         | Developer ID Application certificate + key, `.p12`, base64     |
| `CSC_KEY_PASSWORD` | password of that `.p12`                                        |
| `APPLE_API_KEY`    | contents of the App Store Connect API key (`AuthKey_XXXX.p8`)  |
| `APPLE_API_KEY_ID` | that key's ID                                                  |
| `APPLE_API_ISSUER` | the App Store Connect issuer ID                                |

The workflow fails early if any of them is missing, and checks the result with
`codesign`, `stapler validate` and `spctl` before publishing.

`.github/workflows/ci.yml` runs `pnpm typecheck` and the core and desktop tests on every
push and pull request to `main`.

### Landing page

`apps/landing` is a static export (`output: "export"`). `.github/workflows/pages.yml`
builds it and deploys it to GitHub Pages on every push to `main` that touches
the landing or `packages/ui`, served at `https://cesarvarela.github.io/agentpov/`.
The workflow passes the Pages base path (`/agentpov`) as `PAGES_BASE_PATH`;
with a custom domain it is empty and nothing else changes.

## Notes

- The desktop app uses [`electron-vite`](https://electron-vite.org) for the
  main / preload / renderer split and
  [`electron-builder`](https://www.electron.build) for packaging
  (`apps/desktop/electron-builder.yml`). Every library is bundled into `out/`,
  so the desktop package keeps them all in `devDependencies` and the packaged
  app ships no `node_modules`.
- `@agentpov/ui` ships TypeScript source; consumers transpile it (Next.js via
  `transpilePackages`, the desktop renderer via Vite).
- Design tokens are defined once as `--om-*` custom properties and mapped onto
  shadcn's semantic tokens (`--background`, `--card`, `--primary` = amber,
  `--accent` = teal, …). The apps are dark by default.

## License

[MIT](./LICENSE)
