/**
 * Claude Code characterization fixture. Import-free data so both
 * `packages/core` and `apps/desktop` tests can load it.
 */
import type { CharacterizationFixture } from "./types";

const HOME = "/Users/dev";
const FOLDER = "/Users/dev/projects/acme";
const MANAGED_DIR = "/Library/Application Support/ClaudeCode";
const PLUGINS = `${HOME}/.claude/plugins`;
const GUARD = `${PLUGINS}/cache/official/guard/1.0.0`;
const OLD = `${PLUGINS}/cache/official/old/1.0.0`;
const MEMORY = `${HOME}/.claude/projects/-Users-dev-projects-acme/memory`;

const json = (value: unknown): string => JSON.stringify(value, null, 2);
const group = (matcher: string | undefined, command: string, extra: Record<string, unknown> = {}) => ({
  ...(matcher === undefined ? {} : { matcher }),
  hooks: [{ type: "command", command, ...extra }],
});

export const claudeCodeFixture: CharacterizationFixture = {
  provider: "claude-code",
  agent: "claude-code",
  homeDir: HOME,
  folder: FOLDER,
  options: {},
  targets: [
    { name: "file-src-api-handler", target: `${FOLDER}/src/api/handler.ts`, targetKind: "file" },
    { name: "folder-root", target: FOLDER, targetKind: "directory" },
    { name: "folder-src-api", target: `${FOLDER}/src/api`, targetKind: "directory" },
    // ~/.claude/CLAUDE.md with blockReadsOutsideWorkingDirectories on: the file tools
    // exempt it (the mode's usual prompt), sandboxed Bash reads stay blocked.
    { name: "file-home-claude-md", target: `${HOME}/.claude/CLAUDE.md`, targetKind: "file" },
  ],
  files: {
    [`${FOLDER}/.git/HEAD`]: "ref: refs/heads/main\n",
    [`${FOLDER}/src/api/handler.ts`]: "export const handler = () => 1;\n",

    // ---- managed layer ----
    [`${MANAGED_DIR}/managed-settings.json`]: json({
      permissions: { deny: ["Bash(rm -rf:*)"] },
      sandbox: { network: { deniedDomains: ["evil.example.com"] } },
    }),
    // Broken drop-in: the one diagnostic.
    [`${MANAGED_DIR}/managed-settings.d/20-broken.json`]: "{ not json",

    // ---- user layer ----
    [`${HOME}/.claude/settings.json`]: json({
      permissions: {
        defaultMode: "acceptEdits",
        blockReadsOutsideWorkingDirectories: true,
        allow: ["Read(./src/**)", "Bash(npm run test:*)"],
      },
      enabledPlugins: { "guard@official": true, "old@official": false },
      hooks: {
        PostToolUse: [group("Edit|Write", "prettier --write", { timeout: 30 })],
        Stop: [group(undefined, "notify.sh")],
      },
    }),
    [`${HOME}/.claude/CLAUDE.md`]: "# User instructions\nPrefer small diffs.\n",
    [`${HOME}/.claude.json`]: json({
      mcpServers: { memory: { command: "mcp-memory", args: ["--fast"] } },
      projects: {
        [FOLDER]: { mcpServers: { scratch: { type: "http", url: "https://scratch.example.com/mcp" } } },
      },
    }),
    [`${HOME}/.claude/skills/deploy/SKILL.md`]:
      "---\nname: deploy\ndescription: Personal deploy skill\n---\nDeploy it.\n",
    [`${HOME}/.claude/agents/reviewer.md`]:
      "---\nname: reviewer\ndescription: User reviewer\n---\nReview.\n",
    [`${MEMORY}/MEMORY.md`]: "- [Ports](ports.md) — dev ports\n",
    [`${MEMORY}/ports.md`]: "---\ndescription: Dev ports for acme\n---\nUse 4000.\n",

    // ---- plugins ----
    [`${PLUGINS}/installed_plugins.json`]: json({
      version: 2,
      plugins: {
        "guard@official": [{ scope: "user", installPath: GUARD, version: "1.0.0" }],
        "old@official": [{ scope: "user", installPath: OLD, version: "1.0.0" }],
      },
    }),
    [`${GUARD}/.claude-plugin/plugin.json`]: json({ name: "guard", version: "1.0.0", description: "Guard rails" }),
    [`${GUARD}/hooks/hooks.json`]: json({
      hooks: { PreToolUse: [group("Edit", "${CLAUDE_PLUGIN_ROOT}/check.sh")] },
    }),
    [`${GUARD}/skills/scan/SKILL.md`]: "---\nname: scan\ndescription: Scan for secrets\n---\nScan.\n",
    [`${GUARD}/.mcp.json`]: json({ scanner: { command: "scan-mcp" } }),
    [`${OLD}/.claude-plugin/plugin.json`]: json({ name: "old", version: "1.0.0", description: "Retired" }),
    [`${OLD}/skills/legacy/SKILL.md`]: "---\nname: legacy\ndescription: Old skill\n---\nOld.\n",

    // ---- project layer ----
    [`${FOLDER}/.claude/settings.json`]: json({
      permissions: {
        deny: ["Read(./secrets/**)", "Edit(./.env)"],
        ask: ["Edit(./src/api/**)"],
        allow: ["Bash(npm run test:*)", "Write(./docs/**)"],
      },
      enabledMcpjsonServers: ["github"],
      outputStyle: "terse",
      sandbox: {
        enabled: true,
        excludedCommands: ["docker"],
        filesystem: { allowWrite: ["./dist"], denyRead: ["./secrets"] },
        network: { allowedDomains: ["github.com"] },
      },
      hooks: {
        PreToolUse: [group("Bash", "./scripts/guard-bash.sh")],
        // Malformed: Claude Code ignores a group without a `hooks` array.
        PostToolUse: [{ matcher: "Edit", command: "./scripts/flat.sh" }],
      },
    }),
    [`${FOLDER}/.claude/settings.local.json`]: json({
      permissions: { allow: ["Edit(./src/**)"] },
      disabledMcpjsonServers: ["legacy"],
    }),
    [`${FOLDER}/CLAUDE.md`]: "# Acme\nSee @docs/conventions.md for style.\n",
    [`${FOLDER}/docs/conventions.md`]: "# Conventions\nTabs, not spaces.\n",
    [`${FOLDER}/CLAUDE.local.md`]: "# Local notes\nMy sandbox DB is on 5433.\n",
    [`${FOLDER}/src/api/CLAUDE.md`]: "# API\nValidate every input.\n",
    [`${FOLDER}/.claude/rules/general.md`]: "# General\nWrite tests first.\n",
    [`${FOLDER}/.claude/rules/api.md`]:
      "---\npaths:\n  - \"src/api/**\"\n---\n# API rule\nReturn typed errors.\n",
    [`${FOLDER}/.claude/rules/web.md`]:
      "---\npaths:\n  - \"src/web/**\"\n---\n# Web rule\nUse server components.\n",
    [`${FOLDER}/.claude/skills/deploy/SKILL.md`]:
      "---\nname: deploy\ndescription: Project deploy skill\n---\nDeploy the project.\n",
    [`${FOLDER}/.claude/skills/release/SKILL.md`]:
      "---\nname: release\ndescription: Cut a release\nallowed-tools: Bash, Read\n---\nRelease.\n",
    [`${FOLDER}/.claude/commands/lint.md`]: "---\ndescription: Run the linter\n---\nnpm run lint\n",
    [`${FOLDER}/src/api/.claude/skills/api-docs/SKILL.md`]:
      "---\nname: api-docs\ndescription: Document the API\n---\nDocs.\n",
    [`${FOLDER}/.claude/agents/reviewer.md`]:
      "---\nname: reviewer\ndescription: Project reviewer\ntools: Read, Grep\nmodel: sonnet\n---\nReview.\n",
    [`${FOLDER}/.claude/agents/tester.md`]:
      "---\nname: tester\ndescription: Runs tests\n---\nTest.\n",
    [`${FOLDER}/.claude/output-styles/terse.md`]:
      "---\nname: terse\ndescription: Short answers\n---\nBe brief.\n",
    [`${FOLDER}/.claude/workflows/release.js`]:
      "export const meta = {\n  name: 'release',\n  description: 'Release workflow',\n}\n\nreturn await agent('go')\n",
    [`${FOLDER}/.mcp.json`]: json({
      mcpServers: {
        github: { type: "http", url: "https://api.githubcopilot.com/mcp/" },
        legacy: { command: "legacy-mcp" },
        pending: { command: "pending-mcp" },
        db: { command: "db-mcp", disabled: true },
      },
    }),
  },
};
