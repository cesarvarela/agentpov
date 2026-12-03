/**
 * Codex characterization fixture (`~/.codex/`, `/etc/codex/`, `.codex/`).
 * Import-free data so both packages' tests can load it. Resolved with the
 * `review` profile selected, as the session picker would.
 */
import type { CharacterizationFixture } from "./types";

const HOME = "/Users/dev";
const FOLDER = "/Users/dev/projects/acme";
const CODEX = `${HOME}/.codex`;

const agent = (name: string, description: string) =>
  `name = "${name}"\ndescription = "${description}"\ndeveloper_instructions = "Read carefully"\n`;

export const codexFixture: CharacterizationFixture = {
  provider: "codex",
  agent: "codex",
  homeDir: HOME,
  folder: FOLDER,
  options: { profile: "review" },
  targets: [
    { name: "file-src-api-handler", target: `${FOLDER}/src/api/handler.ts`, targetKind: "file" },
    { name: "folder-root", target: FOLDER, targetKind: "directory" },
    { name: "folder-src-api", target: `${FOLDER}/src/api`, targetKind: "directory" },
    // "Use selected folder": the startup directory moves to src/api.
    {
      name: "folder-src-api-started-there",
      target: `${FOLDER}/src/api`,
      targetKind: "directory",
      options: { workingDirectory: `${FOLDER}/src/api` },
    },
  ],
  files: {
    [`${FOLDER}/.git/HEAD`]: "ref: refs/heads/main\n",
    [`${FOLDER}/src/api/handler.ts`]: "export const handler = () => 1;\n",

    // ---- system & managed requirements ----
    "/etc/codex/config.toml": [
      'model = "system-model"',
      "",
      "[mcp_servers.demo]",
      'command = "demo-server"',
      'args = ["--old"]',
      "",
    ].join("\n"),
    "/etc/codex/requirements.toml": [
      'allowed_approval_policies = ["on-request", "never"]',
      'allowed_sandbox_modes = ["read-only", "workspace-write"]',
      "",
    ].join("\n"),

    // ---- user layer ----
    [`${CODEX}/config.toml`]: [
      'model = "gpt-5"',
      'approval_policy = "on-request"',
      'sandbox_mode = "danger-full-access"',
      "",
      "[sandbox_workspace_write]",
      "network_access = false",
      "",
      `[projects."${FOLDER}"]`,
      'trust_level = "trusted"',
      "",
      "[shell_environment_policy]",
      'inherit = "core"',
      "",
      // Known-wrong (d): these values show unmasked under Merged settings.
      "[shell_environment_policy.set]",
      'DB_PASS = "hunter2"',
      'NODE_ENV = "development"',
      "",
      "[mcp_servers.docs]",
      'url = "https://docs.example.com/mcp"',
      "",
      "[mcp_servers.off]",
      'command = "off-mcp"',
      "enabled = false",
      "",
      '[plugins."linear@openai"]',
      "enabled = true",
      "",
      '[plugins."old@openai"]',
      "enabled = false",
      "",
      "[[skills.config]]",
      'name = "legacy"',
      "enabled = false",
      "",
    ].join("\n"),
    [`${CODEX}/review.config.toml`]: [
      'model = "gpt-5-review"',
      "",
      "[mcp_servers.demo]",
      'args = ["--new"]',
      "",
    ].join("\n"),
    [`${CODEX}/AGENTS.override.md`]: "Global override guidance\n",
    [`${CODEX}/AGENTS.md`]: "Global guidance, shadowed by the override\n",
    [`${CODEX}/hooks.json`]: JSON.stringify(
      { hooks: { SessionStart: [{ hooks: [{ type: "command", command: "./user-start.sh" }] }] } },
      null,
      2,
    ),
    [`${CODEX}/rules/default.rules`]: 'prefix_rule(pattern = ["git", "push"], decision = "prompt")\n',
    [`${CODEX}/agents/reviewer.toml`]: agent("reviewer", "User reviewer"),
    // Broken agent file: the one diagnostic, outside the startup path.
    [`${CODEX}/agents/broken.toml`]: 'name = "broken\n',
    [`${HOME}/.agents/skills/lint/SKILL.md`]: "---\nname: lint\ndescription: Lint the code\n---\nLint.\n",
    [`${HOME}/.agents/skills/legacy/SKILL.md`]: "---\nname: legacy\ndescription: Old skill\n---\nOld.\n",

    // ---- project layer (trusted) ----
    [`${FOLDER}/.codex/config.toml`]: [
      'model_reasoning_effort = "high"',
      "",
      "[mcp_servers.projectdb]",
      'command = "db-mcp"',
      "",
    ].join("\n"),
    [`${FOLDER}/.codex/hooks.json`]: JSON.stringify(
      {
        hooks: {
          PreToolUse: [{ matcher: "Bash", hooks: [{ type: "command", command: "./guard.sh" }] }],
        },
      },
      null,
      2,
    ),
    [`${FOLDER}/.codex/agents/reviewer.toml`]: agent("reviewer", "Project reviewer"),
    [`${FOLDER}/.agents/skills/deploy/SKILL.md`]:
      "---\nname: deploy\ndescription: Deploy the project\n---\nDeploy.\n",
    [`${FOLDER}/AGENTS.md`]: "# Acme\nRoot instructions\n",
    [`${FOLDER}/src/api/AGENTS.md`]: "# API\nNested instructions\n",
  },
};
