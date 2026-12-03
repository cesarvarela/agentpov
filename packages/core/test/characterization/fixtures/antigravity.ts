/**
 * Antigravity characterization fixture (`~/.gemini/`, `.agents/` layout).
 * Import-free data so both packages' tests can load it.
 */
import type { CharacterizationFixture } from "./types";

const HOME = "/Users/dev";
const FOLDER = "/Users/dev/projects/acme";
const CONFIG = `${HOME}/.gemini/config`;
const CLI = `${HOME}/.gemini/antigravity-cli`;

const json = (value: unknown): string => JSON.stringify(value, null, 2);

export const antigravityFixture: CharacterizationFixture = {
  provider: "antigravity",
  agent: "antigravity",
  homeDir: HOME,
  folder: FOLDER,
  options: {},
  targets: [
    { name: "file-src-api-handler", target: `${FOLDER}/src/api/handler.ts`, targetKind: "file" },
    { name: "file-env", target: `${FOLDER}/.env`, targetKind: "file" },
    // No rule matches: the verdicts fall back to the agent's default wording.
    { name: "file-readme-no-rule", target: `${FOLDER}/README.md`, targetKind: "file" },
    { name: "folder-root", target: FOLDER, targetKind: "directory" },
    { name: "folder-src-api", target: `${FOLDER}/src/api`, targetKind: "directory" },
  ],
  files: {
    [`${FOLDER}/.git/HEAD`]: "ref: refs/heads/main\n",
    [`${FOLDER}/src/api/handler.ts`]: "export const handler = () => 1;\n",
    [`${FOLDER}/.env`]: "SECRET=1\n",

    // ---- instructions ----
    [`${HOME}/.gemini/GEMINI.md`]: "# Global\nGlobal gemini guidance\n",
    [`${FOLDER}/AGENTS.md`]: "# Acme\nFollow @[API Standards](docs/api.md).\n",
    [`${FOLDER}/docs/api.md`]: "---\ntitle: API\n---\nAlways validate input.\n",
    [`${FOLDER}/GEMINI.md`]: "# Acme gemini\nRoot gemini guidance\n",
    [`${FOLDER}/src/api/AGENTS.md`]: "# API\nNested subfolder file\n",
    [`${FOLDER}/.agents/rules/always.md`]: "---\ntrigger: always_on\n---\nAlways active\n",
    [`${FOLDER}/.agents/rules/model.md`]:
      "---\ntrigger: model_decision\ndescription: DB migrations\n---\nUse CONCURRENTLY\n",
    [`${FOLDER}/.agents/rules/ts.md`]: '---\ntrigger: glob\nglobs: "src/api/**/*.ts"\n---\nUse strict TS\n',
    [`${FOLDER}/.agents/rules/py.md`]: '---\ntrigger: glob\nglobs: "*.py"\n---\nPython only\n',
    [`${FOLDER}/.agents/rules/manual.md`]: "---\ntrigger: manual\n---\nRelease checklist\n",
    // Broken rule: the one diagnostic.
    [`${FOLDER}/.agents/rules/bad.md`]: "---\ntrigger: alwaysOn\n---\nInvalid camelCase\n",

    // ---- settings & permissions ----
    [`${CONFIG}/config.json`]: json({
      userSettings: {
        permissionPreset: "AGENT_PERMISSION_PRESET_AUTO",
        globalPermissionGrants: {
          allow: ["read_url(antigravity.google)"],
          deny: ["command(rm -rf)"],
        },
      },
      plugins: {
        alpha: {
          enabled: true,
          installedFrom: { marketplace: "antigravity-plugins-official", version: "2.0.0" },
        },
        beta: { enabled: false },
      },
    }),
    [`${CLI}/settings.json`]: json({
      agentMode: "auto",
      permissions: {
        allow: ["command(git)", "read_file(src)"],
        deny: ["read_file(.env)"],
      },
    }),
    [`${CONFIG}/projects/proj-1.json`]: json({
      id: "proj-1",
      name: "acme",
      projectResources: { resources: [{ gitFolder: { folderUri: `file://${FOLDER}` } }] },
      permissionGrants: {
        ask: ["command(git)"],
        allow: ["write_file(src/api)", "write_file(.env)"],
        deny: ["write_file(src/api/generated)"],
      },
    }),

    // ---- hooks ----
    [`${CONFIG}/hooks.json`]: json({
      "global-edit-lint": {
        PostToolUse: [
          {
            matcher: "edit_file|write_file",
            hooks: [{ type: "command", command: "./lint.sh", timeout: 10 }],
          },
        ],
      },
    }),
    [`${FOLDER}/.agents/hooks.json`]: json({
      "safety-gate": {
        enabled: false,
        PreToolUse: [{ matcher: "run_command", hooks: [{ command: "./check.sh" }] }],
      },
      "session-init": {
        SessionStart: [{ type: "command", command: "./init.sh" }],
        Stop: [{ command: "./verify.sh", timeout: 15 }],
      },
    }),

    // ---- MCP ----
    [`${CONFIG}/mcp_config.json`]: json({
      mcpServers: {
        remote: { serverUrl: "https://mcp.example.com/mcp", headers: { Authorization: "Bearer x" } },
        off: { command: "echo", disabled: true },
      },
    }),
    [`${FOLDER}/.agents/mcp_config.json`]: json({
      mcpServers: { localdb: { command: "sqlite-mcp", args: ["dev.db"] } },
    }),

    // ---- skills & subagents ----
    [`${CLI}/skills/cli-wins/SKILL.md`]: "---\nname: cli-wins\ndescription: CLI skill\n---\n",
    [`${FOLDER}/.agents/skills/cli-wins/SKILL.md`]:
      "---\nname: cli-wins\ndescription: Workspace shadowed by CLI\n---\n",
    [`${FOLDER}/.agents/skills/shared/SKILL.md`]: "---\nname: shared\ndescription: Workspace skill\n---\n",
    [`${CONFIG}/skills/shared/SKILL.md`]: "---\nname: shared\ndescription: Global skill\n---\n",
    [`${FOLDER}/.agents/agents/auditor.md`]: [
      "---",
      "name: code-auditor",
      "description: Security reviewer",
      "model: pro",
      "commandExecutionPolicy: sandbox",
      "tools:",
      "  - read_file",
      "  - run_command",
      "---",
      "Audit code.",
    ].join("\n"),
    [`${CONFIG}/agents/helper/agent.md`]:
      "---\nname: helper\ndescription: Global helper\nmodel: flash\n---\nHelp.\n",
    [`${CONFIG}/agents/code-auditor.md`]: "---\nname: code-auditor\ndescription: Global shadowed\n---\n",

    // ---- plugins ----
    [`${CONFIG}/plugins/alpha/.antigravity-plugin/plugin.json`]: json({
      name: "alpha",
      disabled: true,
      description: "Enabled by user override",
    }),
    [`${CONFIG}/plugins/alpha/mcp_config.json`]: json({
      mcpServers: { tools: { command: "node", args: ["${PLUGIN_ROOT}/server.mjs"] } },
    }),
    [`${CONFIG}/plugins/alpha/rules/AGENTS.md`]: "Alpha rule\n",
    [`${CONFIG}/plugins/beta/plugin.json`]: json({ name: "beta" }),
    [`${CONFIG}/plugins/beta/skills/hidden/SKILL.md`]:
      "---\nname: hidden\ndescription: From disabled plugin\n---\n",
    [`${CONFIG}/plugins/guard/plugin.json`]: json({ name: "guard" }),
    [`${CONFIG}/plugins/guard/hooks.json`]: json({
      "plugin-guard": {
        PreToolUse: [{ matcher: "*", hooks: [{ command: "node ./policy.mjs" }] }],
      },
    }),
  },
};
