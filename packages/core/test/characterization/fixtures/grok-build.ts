/**
 * Grok Build characterization fixture (Cursor-style `.cursor/` layout).
 * Import-free data so both packages' tests can load it.
 */
import type { CharacterizationFixture } from "./types";

const HOME = "/Users/dev";
const FOLDER = "/Users/dev/projects/acme";
const PLUGIN = `${HOME}/.cursor/plugins/local/review`;

const json = (value: unknown): string => JSON.stringify(value, null, 2);

export const grokBuildFixture: CharacterizationFixture = {
  provider: "grok-build",
  agent: "grok-build",
  homeDir: HOME,
  folder: FOLDER,
  options: {},
  targets: [
    // Known-wrong (c): duplicate Read verdict row, losing allow still "matches this file".
    { name: "file-src-api-handler", target: `${FOLDER}/src/api/handler.ts`, targetKind: "file" },
    // No rule matches: the verdicts fall back to the agent's default wording.
    { name: "file-readme-no-rule", target: `${FOLDER}/README.md`, targetKind: "file" },
    { name: "folder-root", target: FOLDER, targetKind: "directory" },
    { name: "folder-src-api", target: `${FOLDER}/src/api`, targetKind: "directory" },
  ],
  files: {
    [`${FOLDER}/.git/HEAD`]: "ref: refs/heads/main\n",
    [`${FOLDER}/src/api/handler.ts`]: "export const handler = () => 1;\n",

    // ---- managed: broken hooks file, the one diagnostic ----
    "/Library/Application Support/Cursor/hooks.json": "{ not json",

    // ---- user layer ----
    [`${HOME}/.cursor/cli-config.json`]: json({
      approvalMode: "allowlist",
      sandbox: { mode: "enabled", networkAccess: "user_config_with_defaults" },
      permissions: {
        allow: ["Shell(git)", "Write(src/**)"],
        deny: ["Read(src/**)", "Read(.env*)"],
      },
    }),
    [`${HOME}/.cursor/hooks.json`]: json({
      version: 1,
      hooks: { stop: [{ type: "prompt", prompt: "Was this finished?", timeout: 10 }] },
    }),
    [`${HOME}/.cursor/mcp.json`]: json({
      mcpServers: { github: { command: "npx", args: ["-y", "github-mcp"] } },
    }),
    [`${HOME}/.cursor/skills/ship/SKILL.md`]: "---\nname: ship\ndescription: User copy\n---\nUser\n",
    [`${HOME}/.cursor/skills-cursor/create-rule/SKILL.md`]:
      "---\nname: create-rule\ndescription: Built in\n---\nRules\n",

    // ---- local plugin ----
    [`${PLUGIN}/.cursor-plugin/plugin.json`]: json({
      name: "review",
      version: "1.2.0",
      description: "Review plugin",
    }),
    [`${PLUGIN}/skills/review-pr/SKILL.md`]:
      "---\nname: review-pr\ndescription: Review a pull request\n---\nRead the diff\n",
    [`${PLUGIN}/rules/style.mdc`]: "---\nalwaysApply: true\n---\nNo semicolons\n",
    [`${PLUGIN}/agents/security-reviewer.md`]:
      "---\nname: security-reviewer\ndescription: Security\n---\nCheck it\n",
    [`${PLUGIN}/hooks/hooks.json`]: json({
      hooks: { afterFileEdit: [{ command: "./scripts/format.py" }] },
    }),
    [`${PLUGIN}/mcp.json`]: json({ mcpServers: { review: { command: "review-mcp" } } }),

    // ---- project layer ----
    [`${FOLDER}/.cursor/cli.json`]: json({
      approvalMode: "unrestricted",
      permissions: {
        allow: ["Shell(git)", "Read(src/api/**)"],
        deny: ["Write(src/api/generated/**)"],
      },
    }),
    [`${FOLDER}/.cursor/hooks.json`]: json({
      version: 1,
      hooks: {
        afterFileEdit: [{ command: ".cursor/hooks/format.sh" }],
        preToolUse: [{ command: "./hooks/check.sh", matcher: "Write|Edit" }],
        beforeShellExecution: [{ command: "./hooks/shell.sh", matcher: "rm" }],
      },
    }),
    [`${FOLDER}/.cursor/mcp.json`]: json({
      mcpServers: {
        github: { url: "https://example.com/mcp" },
        docs: { url: "https://example.com/sse", type: "sse", disabled: true },
      },
    }),
    [`${FOLDER}/AGENTS.md`]: "# Acme\nProject instructions\n",
    [`${FOLDER}/src/api/AGENTS.md`]: "# API\nAPI instructions\n",
    [`${FOLDER}/src/web/AGENTS.md`]: "# Web\nA sibling directory\n",
    [`${FOLDER}/.cursor/rules/always.mdc`]: "---\nalwaysApply: true\n---\nAlways on\n",
    [`${FOLDER}/.cursor/rules/ts.mdc`]:
      "---\nglobs: src/api/**/*.ts\nalwaysApply: false\n---\nStrict TS\n",
    [`${FOLDER}/.cursor/rules/py.mdc`]: "---\nglobs: **/*.py\nalwaysApply: false\n---\nPython only\n",
    [`${FOLDER}/.cursor/rules/migrations.mdc`]:
      "---\ndescription: Database migrations\nalwaysApply: false\n---\nUse expand\n",
    [`${FOLDER}/.cursor/rules/manual.mdc`]: "---\nalwaysApply: false\n---\nMention me\n",
    [`${FOLDER}/.cursor/skills/ship/SKILL.md`]:
      "---\nname: ship\ndescription: Ship the project\n---\nDo it\n",
    [`${FOLDER}/.cursor/commands/ship.md`]: "Ship from a command\n",
    [`${FOLDER}/apps/web/.cursor/skills/deploy-web/SKILL.md`]:
      "---\nname: deploy-web\ndescription: Deploy web\n---\nDeploy\n",
    [`${FOLDER}/.cursor/agents/review.md`]:
      "---\nname: review\ndescription: Review changes\nmodel: inherit\n---\nLook hard\n",
    [`${FOLDER}/.claude/agents/review.md`]: "---\nname: review\ndescription: Claude copy\n---\nOther\n",
  },
};
