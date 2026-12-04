import { describe, expect, it } from "vitest";

import { matchesManifestFilter } from "../src/providers/antigravity/paths.js";
import { resolveContext, type AntigravityResolveOptions } from "../src/index.js";
import { memfs } from "./memfs.js";

const HOME = "/Users/dev";
const FOLDER = "/projects/acme";

function run(
  files: Record<string, string>,
  target = "src/api/handler.ts",
  extra: Partial<AntigravityResolveOptions> = {},
) {
  return resolveContext(FOLDER, target, {
    agent: "antigravity",
    fs: memfs(files),
    homeDir: HOME,
    platform: "darwin",
    ...extra,
  });
}

describe("Antigravity resolver", () => {
  describe("rules & instructions", () => {
    it("collects global and workspace AGENTS.md, GEMINI.md and .agents/ variants cumulatively", async () => {
      const ctx = await run({
        [`${HOME}/.gemini/AGENTS.md`]: "global agents",
        [`${HOME}/.gemini/GEMINI.md`]: "global gemini",
        [`${HOME}/.gemini/config/AGENTS.md`]: "config agents",
        [`${HOME}/.gemini/config/GEMINI.md`]: "config gemini",
        [`${FOLDER}/AGENTS.md`]: "root agents",
        [`${FOLDER}/GEMINI.md`]: "root gemini",
        [`${FOLDER}/.agents/AGENTS.md`]: "dot agents",
        [`${FOLDER}/.agents/GEMINI.md`]: "dot gemini",
        // Antigravity does NOT walk subfolders below the workspace folder.
        [`${FOLDER}/src/api/AGENTS.md`]: "nested subfolder should not load",
        [`${FOLDER}/src/api/GEMINI.md`]: "nested subfolder should not load",
      });

      expect(ctx.agent).toBe("antigravity");
      expect(ctx.memory.map((m) => [m.path, m.kind, m.layer, m.loading])).toEqual([
        [`${HOME}/.gemini/AGENTS.md`, "agents-md", "user", "always"],
        [`${HOME}/.gemini/GEMINI.md`, "gemini-md", "user", "always"],
        [`${HOME}/.gemini/config/AGENTS.md`, "agents-md", "user", "always"],
        [`${HOME}/.gemini/config/GEMINI.md`, "gemini-md", "user", "always"],
        [`${FOLDER}/AGENTS.md`, "agents-md", "project", "always"],
        [`${FOLDER}/GEMINI.md`, "gemini-md", "project", "always"],
        [`${FOLDER}/.agents/AGENTS.md`, "agents-md", "project", "always"],
        [`${FOLDER}/.agents/GEMINI.md`, "gemini-md", "project", "always"],
      ]);
    });

    it("walks up parent directories to git root when opened in a subfolder", async () => {
      const ctx = await resolveContext("/repo/services/api", "index.ts", {
        agent: "antigravity",
        fs: memfs({
          "/repo/.git/HEAD": "ref: refs/heads/main\n",
          "/repo/AGENTS.md": "repo root",
          "/repo/services/GEMINI.md": "services dir",
          "/repo/services/api/AGENTS.md": "api workspace",
          "/AGENTS.md": "above git root should not load",
        }),
        homeDir: HOME,
        platform: "darwin",
      });

      expect(ctx.memory.map((m) => m.path)).toEqual([
        "/repo/AGENTS.md",
        "/repo/services/GEMINI.md",
        "/repo/services/api/AGENTS.md",
      ]);
    });

    it("handles all four modular rule trigger modes and flags missing/invalid triggers", async () => {
      const ctx = await run({
        [`${FOLDER}/.agents/rules/always.md`]: "---\ntrigger: always_on\n---\nAlways active",
        [`${FOLDER}/.agents/rules/model.md`]:
          "---\ntrigger: model_decision\ndescription: DB migrations\n---\nUse CONCURRENTLY",
        [`${FOLDER}/.agents/rules/ts.md`]:
          '---\ntrigger: glob\nglobs: "*.ts, src/api/*.tsx"\n---\nUse strict TS',
        [`${FOLDER}/.agents/rules/py.md`]:
          '---\ntrigger: glob\nglobs: "*.py"\n---\nPython only',
        [`${FOLDER}/.agents/rules/manual.md`]: "---\ntrigger: manual\n---\nRelease checklist",
        [`${FOLDER}/.agents/rules/bad.md`]: "---\ntrigger: alwaysOn\n---\nInvalid camelCase",
        [`${FOLDER}/.agents/rules/no-fm.md`]: "# Missing frontmatter",
      });

      expect(
        ctx.memory.map((m) => ({
          path: m.path,
          kind: m.kind,
          loading: m.loading,
          scopedToFile: m.scopedToFile,
          globs: m.appliesToGlobs,
        })),
      ).toEqual([
        {
          path: `${FOLDER}/.agents/rules/always.md`,
          kind: "rule",
          loading: "always",
          scopedToFile: false,
          globs: undefined,
        },
        {
          path: `${FOLDER}/.agents/rules/manual.md`,
          kind: "rule",
          loading: "on-demand",
          scopedToFile: false,
          globs: undefined,
        },
        {
          path: `${FOLDER}/.agents/rules/model.md`,
          kind: "rule",
          loading: "on-demand",
          scopedToFile: false,
          globs: undefined,
        },
        {
          path: `${FOLDER}/.agents/rules/ts.md`,
          kind: "rule",
          loading: "on-read",
          scopedToFile: true,
          globs: ["*.ts", "src/api/*.tsx"],
        },
      ]);
      expect(ctx.diagnostics).toHaveLength(2);
      expect(ctx.diagnostics.some((d) => d.includes("bad.md"))).toBe(true);
      expect(ctx.diagnostics.some((d) => d.includes("no-fm.md"))).toBe(true);
    });

    it("expands @[label](path) includes but ignores bare @filename references and code blocks", async () => {
      const ctx = await run({
        [`${FOLDER}/AGENTS.md`]: [
          "Follow @[API Standards](docs/api.md).",
          "Check @src/db/schema.ts (not inlined).",
          "`@[Ignored](docs/inline-code.md)`",
          "```md",
          "@[Ignored](docs/fenced.md)",
          "```",
          "Missing: @[Gone](docs/missing.md)",
        ].join("\n"),
        [`${FOLDER}/docs/api.md`]: "---\ntitle: API\n---\nAlways validate input.",
        [`${FOLDER}/src/db/schema.ts`]: "export const schema = {};",
      });

      expect(ctx.memory.map((m) => [m.path, m.kind, m.importedAtLine])).toEqual([
        [`${FOLDER}/AGENTS.md`, "agents-md", undefined],
        [`${FOLDER}/docs/api.md`, "import", 1],
      ]);
      expect(ctx.memory[1]?.importedBy).toBe(`${FOLDER}/AGENTS.md`);
      expect(ctx.diagnostics.some((d) => d.includes("missing.md"))).toBe(true);
    });

    it("loads nested rules via rules.json include_only and honors exclude", async () => {
      const ctx = await run({
        [`${FOLDER}/.agents/rules/kept.md`]: "---\ntrigger: always_on\n---\nKept",
        [`${FOLDER}/.agents/rules/dropped.md`]: "---\ntrigger: always_on\n---\nDropped",
        [`${FOLDER}/.agents/rules/security/keys.md`]: "---\ntrigger: always_on\n---\nNested",
        [`${FOLDER}/.agents/rules.json`]: JSON.stringify({
          exclude: ["dropped.md"],
          entries: [
            { path: ".agents/rules", include_only: ["security/keys.md"] },
          ],
        }),
      });

      expect(ctx.memory.map((m) => m.path)).toEqual([
        `${FOLDER}/.agents/rules/kept.md`,
        `${FOLDER}/.agents/rules/security/keys.md`,
      ]);
    });
  });

  describe("skills & subagents", () => {
    it("resolves skills with Antigravity priority (CLI > personal repo > workspace > global) and plugin namespacing", async () => {
      const ctx = await run(
        {
          [`${FOLDER}/.git/HEAD`]: "ref: refs/heads/main\n",
          [`${FOLDER}/.gemini/config.json`]: JSON.stringify({
            personal_customization_dir: "people/{user}",
          }),
          [`${HOME}/.gemini/antigravity-cli/skills/cli-wins/SKILL.md`]:
            "---\nname: cli-wins\ndescription: CLI skill\n---\n",
          [`${FOLDER}/.agents/skills/cli-wins/SKILL.md`]:
            "---\nname: cli-wins\ndescription: Workspace shadowed by CLI\n---\n",
          [`${HOME}/.gemini/antigravity-cli/skills/cli-exempt/SKILL.md`]:
            "---\nname: cli-exempt\ndescription: CLI skill exempt from exclude\n---\n",
          [`${FOLDER}/people/alice/.agents/skills/shared/SKILL.md`]:
            "---\nname: shared\ndescription: Personal repo skill\n---\n",
          [`${FOLDER}/.agents/skills/shared/SKILL.md`]:
            "---\nname: shared\ndescription: Workspace skill\n---\n",
          [`${HOME}/.gemini/config/skills/shared/SKILL.md`]:
            "---\nname: shared\ndescription: Global skill\n---\n",
          [`${HOME}/.agents/skills/open-standard/SKILL.md`]:
            "---\nname: open-standard\ndescription: User dot-agents skill\n---\n",
          [`${HOME}/.gemini/config/skills/hidden/SKILL.md`]:
            "---\nname: hidden\ndescription: Excluded by manifest\n---\n",
          [`${FOLDER}/.agents/skills.json`]: JSON.stringify({
            exclude: ["hidden", "cli-exempt"],
          }),
          [`${HOME}/.gemini/config/plugins/kit/plugin.json`]: JSON.stringify({
            name: "kit",
            version: "1.0.0",
          }),
          [`${HOME}/.gemini/config/plugins/kit/skills/shared/SKILL.md`]:
            "---\nname: shared\ndescription: Plugin skill\n---\n",
        },
        "index.ts",
        { user: "alice" },
      );

      // `hidden` is excluded by manifest; `cli-exempt` in CLI dir is exempt from manifest exclude!
      expect(ctx.skills.find((s) => s.shortName === "hidden")).toBeUndefined();
      expect(ctx.skills.find((s) => s.shortName === "cli-exempt")?.path).toBe(
        `${HOME}/.gemini/antigravity-cli/skills/cli-exempt/SKILL.md`,
      );

      // Isolated CLI-over-workspace shadowing (without manifest exclude confounding the workspace copy).
      const cliWins = ctx.skills.filter((s) => s.shortName === "cli-wins");
      expect(cliWins).toHaveLength(2);
      expect(cliWins.map((s) => [s.path, s.shadowedBy?.path])).toEqual([
        [`${HOME}/.gemini/antigravity-cli/skills/cli-wins/SKILL.md`, undefined],
        [
          `${FOLDER}/.agents/skills/cli-wins/SKILL.md`,
          `${HOME}/.gemini/antigravity-cli/skills/cli-wins/SKILL.md`,
        ],
      ]);

      const shared = ctx.skills.filter((s) => s.shortName === "shared" && !s.plugin);
      expect(shared.map((s) => [s.layer, s.shadowedBy?.layer])).toEqual([
        ["local", undefined],
        ["project", "local"],
        ["user", "local"],
      ]);

      // Open-standard `~/.agents/skills/` is discovered as a personal skill.
      expect(ctx.skills.find((s) => s.name === "open-standard")).toMatchObject({
        layer: "user",
        source: "personal",
      });

      // Plugin skill keeps its bare name (matching `agy`) and is NOT shadowed by standalone `shared`.
      const pluginSkill = ctx.skills.find((s) => s.plugin === "kit");
      expect(pluginSkill).toMatchObject({
        name: "shared",
        shortName: "shared",
        source: "plugin",
      });
      expect(pluginSkill?.shadowedBy).toBeUndefined();
    });

    it("discovers custom agents in both <name>.md and <name>/agent.md forms", async () => {
      const ctx = await run({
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
        [`${HOME}/.gemini/config/agents/helper/agent.md`]: [
          "---",
          "name: helper",
          "description: Global helper",
          "model: flash",
          "---",
          "Help.",
        ].join("\n"),
        [`${HOME}/.gemini/config/agents/code-auditor.md`]:
          "---\nname: code-auditor\ndescription: Global shadowed\n---\n",
      });

      const auditor = ctx.agents.find((a) => a.name === "code-auditor" && !a.shadowedBy);
      expect(auditor).toMatchObject({
        layer: "project",
        model: "pro",
        permissionMode: "sandbox",
        tools: ["read_file", "run_command"],
      });

      const shadowed = ctx.agents.find((a) => a.name === "code-auditor" && a.shadowedBy);
      expect(shadowed?.shadowedBy?.layer).toBe("project");

      const helper = ctx.agents.find((a) => a.name === "helper");
      expect(helper).toMatchObject({
        layer: "user",
        path: `${HOME}/.gemini/config/agents/helper/agent.md`,
        model: "flash",
      });
    });
  });

  describe("hooks", () => {
    it("parses named groups, grouped tool events, flat lifecycle events, disabled groups, and plugin hooks", async () => {
      const ctx = await run({
        [`${HOME}/.gemini/config/hooks.json`]: JSON.stringify({
          "global-edit-lint": {
            PostToolUse: [
              {
                matcher: "edit_file|write_file",
                hooks: [{ type: "command", command: "./lint.sh", timeout: 10 }],
              },
            ],
          },
        }),
        [`${FOLDER}/.agents/hooks.json`]: JSON.stringify({
          "safety-gate": {
            enabled: false,
            PreToolUse: [
              {
                matcher: "run_command",
                hooks: [{ command: "./check.sh" }],
              },
            ],
          },
          "session-init": {
            SessionStart: [{ type: "command", command: "./init.sh" }],
            Stop: [{ command: "./verify.sh", timeout: 15 }],
          },
        }),
        [`${HOME}/.gemini/config/plugins/guard/plugin.json`]: JSON.stringify({
          name: "guard",
        }),
        [`${HOME}/.gemini/config/plugins/guard/hooks.json`]: JSON.stringify({
          "plugin-guard": {
            PreToolUse: [
              {
                matcher: "*",
                hooks: [{ command: "node ./policy.mjs" }],
              },
            ],
          },
        }),
      });

      expect(ctx.hooks).toHaveLength(5);

      const lint = ctx.hooks.find((h) => h.owner === "global-edit-lint");
      expect(lint).toMatchObject({
        event: "PostToolUse",
        matcher: "edit_file|write_file",
        command: "./lint.sh",
        timeoutSeconds: 10,
        firesOnEdit: true,
        layer: "user",
      });

      const safety = ctx.hooks.find((h) => h.owner === "safety-gate");
      expect(safety?.firesOnEdit).toBe(false);
      expect(safety?.disabled).toContain("safety-gate");

      const init = ctx.hooks.find((h) => h.event === "SessionStart");
      expect(init).toMatchObject({ command: "./init.sh", firesOnEdit: false, layer: "project" });

      const stop = ctx.hooks.find((h) => h.event === "Stop");
      expect(stop).toMatchObject({ command: "./verify.sh", timeoutSeconds: 15, firesOnEdit: false });

      const pluginHook = ctx.hooks.find((h) => h.plugin === "guard");
      expect(pluginHook).toMatchObject({
        source: "plugin",
        plugin: "guard",
        firesOnEdit: true,
      });
    });
  });

  describe("plugins & MCP servers", () => {
    it("respects config.json enabled overrides over plugin.json disabled and expands plugin components", async () => {
      const ctx = await run({
        [`${HOME}/.gemini/config/config.json`]: JSON.stringify({
          plugins: {
            "alpha": {
              enabled: true,
              installedFrom: { marketplace: "antigravity-plugins-official", version: "2.0.0" },
            },
            "beta": { enabled: false },
          },
        }),
        [`${HOME}/.gemini/config/plugins/alpha/.antigravity-plugin/plugin.json`]: JSON.stringify({
          name: "alpha",
          disabled: true,
          description: "Enabled by user override",
        }),
        [`${HOME}/.gemini/config/plugins/alpha/mcp_config.json`]: JSON.stringify({
          mcpServers: {
            tools: { command: "node", args: ["${PLUGIN_ROOT}/server.mjs"] },
          },
        }),
        [`${HOME}/.gemini/config/plugins/alpha/rules/AGENTS.md`]: "Alpha rule",
        [`${HOME}/.gemini/config/plugins/beta/plugin.json`]: JSON.stringify({
          name: "beta",
        }),
        [`${HOME}/.gemini/config/plugins/beta/skills/hidden/SKILL.md`]:
          "---\nname: hidden\ndescription: From disabled plugin\n---\n",
        [`${HOME}/.gemini/config/mcp_config.json`]: JSON.stringify({
          mcpServers: {
            remote: { serverUrl: "https://mcp.example.com/mcp", headers: { Authorization: "Bearer x" } },
            off: { command: "echo", disabled: true },
          },
        }),
        [`${FOLDER}/.agents/mcp_config.json`]: JSON.stringify({
          mcpServers: {
            localdb: { command: "sqlite-mcp", args: ["dev.db"] },
          },
        }),
      });

      const alpha = ctx.plugins.find((p) => p.name === "alpha");
      expect(alpha).toMatchObject({
        enabled: true,
        origin: "marketplace",
        marketplace: "antigravity-plugins-official",
        version: "2.0.0",
      });
      const beta = ctx.plugins.find((p) => p.name === "beta");
      expect(beta?.enabled).toBe(false);
      // Disabled plugin's skills do not load.
      expect(ctx.skills.find((s) => s.plugin === "beta")).toBeUndefined();
      // Enabled plugin's rule loads.
      expect(ctx.memory.find((m) => m.plugin === "alpha")).toBeDefined();

      expect(ctx.mcpServers.map((s) => [s.name, s.transport, s.state, s.target])).toEqual([
        ["remote", "http", "enabled", "https://mcp.example.com/mcp"],
        ["off", "stdio", "disabled", "echo"],
        ["localdb", "stdio", "enabled", "sqlite-mcp dev.db"],
        [
          "alpha_tools",
          "stdio",
          "enabled",
          `node ${HOME}/.gemini/config/plugins/alpha/server.mjs`,
        ],
      ]);
    });
  });

  describe("permissions & terminal sandbox", () => {
    it("merges shared, CLI, and matched project grants with Deny > Ask > Allow and implicit read deny", async () => {
      const ctx = await run(
        {
          [`${HOME}/.gemini/config/config.json`]: JSON.stringify({
            userSettings: {
              permissionPreset: "AGENT_PERMISSION_PRESET_AUTO",
              globalPermissionGrants: {
                allow: ["read_url(antigravity.google)", "write_file(/projects/acme)"],
                deny: ["command(rm -rf)"],
              },
            },
          }),
          [`${HOME}/.gemini/antigravity-cli/settings.json`]: JSON.stringify({
            agentMode: "auto",
            permissions: {
              allow: ["command(git)", "read_file(/var/log/app)"],
              deny: ["read_file(.env)"],
            },
          }),
          [`${HOME}/.gemini/config/projects/proj-1.json`]: JSON.stringify({
            id: "proj-1",
            name: "acme",
            projectResources: {
              resources: [{ gitFolder: { folderUri: `file://${FOLDER}` } }],
            },
            permissionGrants: {
              ask: ["command(git)"],
              allow: ["write_file(.env)"],
            },
          }),
        },
        ".env",
      );

      expect(ctx.effective.permissionMode.value).toBe("auto");

      // `deny read_file(.env)` overrides `allow write_file(.env)` and `allow write_file(/projects/acme)`.
      const writeEnv = ctx.permissions.find((r) => r.rule === "write_file(.env)");
      expect(writeEnv?.matchesFile).toBe(true);
      expect(writeEnv?.overridden).toBe(true);
      expect(writeEnv?.overriddenBy).toBe("user");

      // `ask command(git)` in project overrides `allow command(git)` in CLI settings.
      const allowGit = ctx.permissions.find(
        (r) => r.rule === "command(git)" && r.decision === "allow",
      );
      expect(allowGit?.overridden).toBe(true);
      expect(allowGit?.overriddenBy).toBe("local");

      // Sandbox is enabled in auto mode, blocks `.env`, and includes `read_url` domain.
      expect(ctx.sandbox.enabled.value).toBe(true);
      expect(ctx.sandbox.allowedDomains.map((d) => d.value)).toEqual(["antigravity.google"]);
      expect(ctx.sandbox.target?.read).toBe("denied");
      expect(ctx.sandbox.target?.write).toBe("denied");
    });

    it("matches a worktree checkout against its Antigravity project environment URI", async () => {
      const worktree = "/Users/dev/.gemini/antigravity/worktrees/acme/feat";
      const ctx = await resolveContext(worktree, "src/index.ts", {
        agent: "antigravity",
        fs: memfs({
          [`${HOME}/.gemini/config/projects/proj-wt.json`]: JSON.stringify({
            id: "proj-wt",
            name: "acme",
            projectResources: {
              resources: [{ gitFolder: { folderUri: "file:///projects/acme" } }],
            },
            environments: {
              environments: [
                {
                  id: "env-1",
                  name: "feat",
                  resources: { resources: [{ folderUri: `file://${worktree}` }] },
                },
              ],
            },
            settings: { permissionPreset: "AGENT_PERMISSION_PRESET_TURBO" },
            permissionGrants: { allow: ["command(pnpm test)"] },
          }),
        }),
        homeDir: HOME,
        platform: "darwin",
      });

      expect(ctx.effective.permissionMode.value).toBe("turbo");
      expect(ctx.sandbox.enabled.value).toBe(false);
      expect(ctx.sandbox.target).toBeNull();
      expect(ctx.permissions.map((r) => r.rule)).toEqual(["command(pnpm test)"]);
    });

    it("blocks default sensitive paths (.env, ~/.ssh, ~/.git-credentials) without explicit deny rules", async () => {
      const envCtx = await run({ [`${FOLDER}/.env.local`]: "SECRET=1\n" }, ".env.local");
      expect(envCtx.sandbox.enabled.value).toBe(true);
      expect(envCtx.sandbox.target?.read).toBe("denied");
      expect(envCtx.sandbox.target?.write).toBe("denied");
      expect(envCtx.sandbox.target?.reason).toContain("sensitive path blocked by sandbox default");

      const sshCtx = await resolveContext(FOLDER, `${HOME}/.ssh/id_ed25519`, {
        agent: "antigravity",
        fs: memfs({ [`${HOME}/.ssh/id_ed25519`]: "PRIVATE" }),
        homeDir: HOME,
        platform: "darwin",
      });
      expect(sshCtx.sandbox.target?.read).toBe("denied");
      expect(sshCtx.sandbox.target?.write).toBe("denied");

      // Allowing write_file(.env) does not implicitly unlock sandbox read on sensitive .env.
      const writeOnlyEnv = await run(
        {
          [`${HOME}/.gemini/antigravity-cli/settings.json`]: JSON.stringify({
            permissions: { allow: ["write_file(.env)"] },
          }),
          [`${FOLDER}/.env`]: "SECRET=1\n",
        },
        ".env",
      );
      expect(writeOnlyEnv.sandbox.target?.read).toBe("denied");
      expect(writeOnlyEnv.sandbox.target?.write).toBe("allowed");
    });

    it("keeps a project write_file deny on a sensitive path over a user allow", async () => {
      const ctx = await run(
        {
          [`${HOME}/.gemini/antigravity-cli/settings.json`]: JSON.stringify({
            permissions: { allow: ["write_file(.env)"] },
          }),
          [`${HOME}/.gemini/config/projects/proj-1.json`]: JSON.stringify({
            id: "proj-1",
            name: "acme",
            projectResources: {
              resources: [{ gitFolder: { folderUri: `file://${FOLDER}` } }],
            },
            permissionGrants: { deny: ["write_file(.env)"] },
          }),
          [`${FOLDER}/.env`]: "SECRET=1\n",
        },
        ".env",
      );
      expect(ctx.sandbox.enabled.value).toBe(true);
      expect(ctx.sandbox.target?.read).toBe("denied");
      expect(ctx.sandbox.target?.write).toBe("denied");
      expect(ctx.sandbox.target?.reason).toContain("write denied by write_file(.env)");
    });

    it("handles Windows paths in permissions, sandbox containment, and globs", async () => {
      const winHome = "C:\\Users\\alice";
      const winFolder = "C:\\repo";
      const ctx = await resolveContext(winFolder, "src\\api\\handler.ts", {
        agent: "antigravity",
        fs: memfs({
          "C:\\repo\\.agents\\rules\\ts.md":
            "---\ntrigger: glob\nglobs: src/**/*.{ts,tsx}\n---\n# TS rule\n",
          "C:\\Users\\alice\\.gemini\\antigravity-cli\\settings.json": JSON.stringify({
            permissions: {
              allow: ["read_file(src)"],
              deny: ["read_file(.env)"],
            },
          }),
          "C:\\repo\\src\\api\\handler.ts": "export const ok = true;\n",
        }),
        homeDir: winHome,
        platform: "win32",
      });

      expect(ctx.memory.map((m) => m.path)).toEqual(["C:\\repo\\.agents\\rules\\ts.md"]);
      expect(ctx.permissions.find((r) => r.rule === "read_file(src)")?.matchesFile).toBe(true);
      expect(ctx.permissions.find((r) => r.rule === "read_file(.env)")?.matchesFile).toBe(false);
      expect(ctx.sandbox.enabled.value).toBe(true);
      expect(ctx.sandbox.target?.read).toBe("allowed");
      expect(ctx.sandbox.target?.write).toBe("allowed");
    });

    it("does not let nested deny rules override unrelated rules or deny the whole workspace on directory targets", async () => {
      const ctx = await resolveContext(FOLDER, FOLDER, {
        agent: "antigravity",
        targetKind: "directory",
        fs: memfs({
          [`${HOME}/.gemini/antigravity-cli/settings.json`]: JSON.stringify({
            permissions: {
              allow: ["read_file(src/api)", "write_file(.env)"],
              deny: ["read_file(.env)"],
            },
          }),
          [`${FOLDER}/src/api/index.ts`]: "",
        }),
        homeDir: HOME,
        platform: "darwin",
      });

      // Unrelated `allow read_file(src/api)` is NOT overridden by `deny read_file(.env)`.
      const allowSrc = ctx.permissions.find((r) => r.rule === "read_file(src/api)");
      expect(allowSrc?.matchesFile).toBe(true);
      expect(allowSrc?.overridden).toBe(false);

      // `allow write_file(.env)` IS still overridden by `deny read_file(.env)`.
      const allowWriteEnv = ctx.permissions.find((r) => r.rule === "write_file(.env)");
      expect(allowWriteEnv?.overridden).toBe(true);

      // Workspace root directory remains allowed in sandbox despite nested `.env` deny.
      expect(ctx.sandbox.target?.read).toBe("allowed");
      expect(ctx.sandbox.target?.write).toBe("allowed");
    });

    it("respects explicit enableTerminalSandbox: false and toolPermission overrides over agentMode", async () => {
      const disabledExplicit = await run(
        {
          [`${HOME}/.gemini/antigravity-cli/settings.json`]: JSON.stringify({
            agentMode: "auto",
            enableTerminalSandbox: false,
          }),
        },
        "src/index.ts",
      );
      expect(disabledExplicit.sandbox.enabled.value).toBe(false);
      expect(disabledExplicit.sandbox.target).toBeNull();

      const alwaysProceed = await run(
        {
          [`${HOME}/.gemini/antigravity-cli/settings.json`]: JSON.stringify({
            agentMode: "auto",
            toolPermission: "always-proceed",
          }),
        },
        "src/index.ts",
      );
      expect(alwaysProceed.effective.permissionMode.value).toBe("always-proceed");
      expect(alwaysProceed.sandbox.enabled.value).toBe(false);
    });
  });

  describe("manifests, purity, budgets & diagnostics", () => {
    it("supports single-directory entries, diamond inherits, regex excludes, and scoped global excludes", async () => {
      const ctx = await run(
        {
          [`${FOLDER}/.git/HEAD`]: "ref: refs/heads/main\n",
          // Global exclude must NOT hide workspace skills, only global ones.
          [`${HOME}/.gemini/config/skills.json`]: JSON.stringify({
            exclude: ["shared-name", "experimental-.*"],
          }),
          [`${HOME}/.gemini/config/skills/shared-name/SKILL.md`]: "---\nname: shared-name\n---\n",
          [`${HOME}/.gemini/config/skills/experimental-v1/SKILL.md`]:
            "---\nname: experimental-v1\n---\n",
          [`${FOLDER}/.agents/skills/shared-name/SKILL.md`]:
            "---\nname: shared-name\ndescription: workspace survives global exclude\n---\n",
          // Single-directory entry pointing directly to a skill dir containing SKILL.md.
          [`${FOLDER}/vendor/solo-skill/SKILL.md`]:
            "---\nname: solo-skill\ndescription: single skill dir\n---\n",
          // Diamond inheritance: project -> A and B -> both inherit common.json with different filters.
          [`${FOLDER}/shared/common.json`]: JSON.stringify({
            entries: [{ path: "shared/pool" }],
          }),
          [`${FOLDER}/shared/pool/alpha/SKILL.md`]: "---\nname: alpha\n---\n",
          [`${FOLDER}/shared/pool/beta/SKILL.md`]: "---\nname: beta\n---\n",
          [`${FOLDER}/shared/branch-a.json`]: JSON.stringify({
            inherits: [{ path: "shared/common.json", include_only: ["alpha"] }],
          }),
          [`${FOLDER}/shared/branch-b.json`]: JSON.stringify({
            inherits: [{ path: "shared/common.json", include_only: ["beta"] }],
          }),
          [`${FOLDER}/.agents/skills.json`]: JSON.stringify({
            inherits: [
              { path: "shared/branch-a.json" },
              { path: "shared/branch-b.json" },
            ],
            entries: [{ path: "vendor/solo-skill" }],
          }),
        },
        "src/index.ts",
      );

      const names = ctx.skills.map((s) => s.shortName);
      expect(names).toContain("shared-name");
      expect(ctx.skills.filter((s) => s.shortName === "shared-name")).toHaveLength(1);
      expect(names).not.toContain("experimental-v1");
      expect(names).toContain("solo-skill");
      expect(names).toContain("alpha");
      expect(names).toContain("beta");
    });

    it("keeps backslashes in regex excludes and still reads backslash paths", async () => {
      expect(matchesManifestFilter("draft-12", "draft-12", ["draft-\\d+"])).toBe(true);
      expect(matchesManifestFilter("draft-x", "draft-x", ["draft-\\d+"])).toBe(false);
      expect(
        matchesManifestFilter("api-keys.md", "security/api-keys.md", ["security\\api-keys.md"]),
      ).toBe(true);

      const ctx = await run(
        {
          [`${FOLDER}/.git/HEAD`]: "ref: refs/heads/main\n",
          [`${FOLDER}/.agents/skills.json`]: JSON.stringify({
            entries: [{ path: "pool", exclude: ["draft-\\d+"] }],
          }),
          [`${FOLDER}/pool/draft-12/SKILL.md`]: "---\nname: draft-12\n---\n",
          [`${FOLDER}/pool/keeper/SKILL.md`]: "---\nname: keeper\n---\n",
        },
        "src/index.ts",
      );
      const names = ctx.skills.map((s) => s.shortName);
      expect(names).toContain("keeper");
      expect(names).not.toContain("draft-12");
    });

    it("does not read host process.env.USER when options.user is omitted and isolates configDir", async () => {
      const prevUser = process.env["USER"];
      process.env["USER"] = "local-laptop-user";
      try {
        const ctx = await resolveContext(FOLDER, "src/index.ts", {
          agent: "antigravity",
          configDir: "/isolated/agy-config",
          fs: memfs({
            [`${FOLDER}/.git/HEAD`]: "ref: refs/heads/main\n",
            [`${FOLDER}/.gemini/config.json`]: JSON.stringify({
              personal_customization_dir: "people/{user}",
            }),
            [`${FOLDER}/people/local-laptop-user/.agents/skills/wrong/SKILL.md`]:
              "---\nname: wrong\n---\n",
            // Parent of configDir must NOT be scanned as geminiDir.
            "/isolated/AGENTS.md": "# Should NOT leak from dirname(configDir)\n",
            "/isolated/agy-config/AGENTS.md": "# Isolated global AGENTS\n",
          }),
          homeDir: HOME,
          platform: "darwin",
        });

        expect(ctx.skills.find((s) => s.shortName === "wrong")).toBeUndefined();
        expect(ctx.memory.map((m) => m.path)).toEqual(["/isolated/agy-config/AGENTS.md"]);
        expect(ctx.diagnostics.some((d) => d.includes("expand {user}"))).toBe(true);
      } finally {
        if (prevUser === undefined) delete process.env["USER"];
        else process.env["USER"] = prevUser;
      }
    });

    it("checks 24 KB rule cap after inline includes, preserves numeric MCP env, splits comma lists, and diagnoses malformed entries", async () => {
      const ctx = await run(
        {
          [`${FOLDER}/AGENTS.md`]: "See @[big](./big.md)\n",
          [`${FOLDER}/big.md`]: "x".repeat(24_100),
          [`${FOLDER}/.agents/agents/reviewer.md`]:
            "---\nname: reviewer\ntools: read_file, run_command\n---\n",
          [`${HOME}/.gemini/config/mcp_config.json`]: JSON.stringify({
            mcpServers: {
              svc: { command: "node", args: ["s.js"], env: { PORT: 3000, DEBUG: true } },
            },
          }),
          [`${FOLDER}/.agents/hooks.json`]: JSON.stringify({
            ideHook: {
              PreToolUse: [
                {
                  matcher: "replace_file_content",
                  hooks: [{ command: "./check.sh" }],
                },
                {
                  matcher: "file",
                  hooks: [{ command: "./no-partial.sh" }],
                },
              ],
              BogusEvent: [],
            },
          }),
          [`${HOME}/.gemini/antigravity-cli/settings.json`]: JSON.stringify({
            permissions: { allow: ["not-a-valid-rule"] },
          }),
        },
        "src/index.ts",
      );

      expect(ctx.effective.instructionFiles.value).toBe("gemini-md-and-agents-md");
      expect(ctx.diagnostics.some((d) => d.includes("including inline includes"))).toBe(true);
      expect(ctx.agents[0]?.tools).toEqual(["read_file", "run_command"]);
      expect(ctx.mcpServers[0]?.env).toEqual({ PORT: "3000", DEBUG: "true" });

      const ideHook = ctx.hooks.find((h) => h.command === "./check.sh");
      const nonPartial = ctx.hooks.find((h) => h.command === "./no-partial.sh");
      expect(ideHook?.firesOnEdit).toBe(true);
      expect(ideHook?.note).toContain("requires workspace trust");
      expect(nonPartial?.firesOnEdit).toBe(false);

      expect(ctx.diagnostics.some((d) => d.includes('unknown event "BogusEvent"'))).toBe(true);
      expect(ctx.diagnostics.some((d) => d.includes('malformed permission rule "not-a-valid-rule"'))).toBe(true);
    });
  });
});
