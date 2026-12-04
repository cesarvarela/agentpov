import { describe, expect, it } from "vitest";

import {
  resolveAgentContext,
  resolveContext,
  type BaseResolveOptions,
} from "../src/index.js";
import { memfs } from "./memfs.js";

const HOME = "/Users/dev";
const FOLDER = "/projects/acme";

function run(
  files: Record<string, string>,
  target = "src/api/handler.ts",
  extra: Partial<BaseResolveOptions> = {},
) {
  return resolveContext(FOLDER, target, {
    agent: "grok-build",
    fs: memfs(files),
    homeDir: HOME,
    platform: "darwin",
    ...extra,
  });
}

describe("Grok Build resolver", () => {
  it("resolves through resolveAgentContext", async () => {
    const ctx = await resolveAgentContext("grok-build", FOLDER, "src/api/handler.ts", {
      fs: memfs({}),
      homeDir: HOME,
      platform: "darwin",
    });
    expect(ctx.agent).toBe("grok-build");
  });

  describe("instructions", () => {
    it("loads ancestor AGENTS.md and matching rules, and skips the rest", async () => {
      const ctx = await run({
        "/AGENTS.md": "above the project",
        [`${FOLDER}/AGENTS.md`]: "project instructions",
        [`${FOLDER}/src/api/AGENTS.md`]: "api instructions",
        [`${FOLDER}/src/web/AGENTS.md`]: "a sibling directory",
        [`${FOLDER}/.cursor/rules/always.mdc`]: "---\nalwaysApply: true\n---\nAlways on",
        [`${FOLDER}/.cursor/rules/ignored.md`]: "plain markdown is not a rule",
        [`${FOLDER}/.cursor/rules/ts.mdc`]:
          "---\nglobs: src/api/**/*.ts\nalwaysApply: false\n---\nStrict TS",
        [`${FOLDER}/.cursor/rules/py.mdc`]:
          "---\nglobs: **/*.py\nalwaysApply: false\n---\nPython only",
        [`${FOLDER}/.cursor/rules/migrations.mdc`]:
          "---\ndescription: Database migrations\nalwaysApply: false\n---\nUse expand",
        [`${FOLDER}/.cursor/rules/manual.mdc`]: "---\nalwaysApply: false\n---\nMention me",
        [`${FOLDER}/src/web/.cursor/rules/web.mdc`]: "---\nalwaysApply: true\n---\nWeb only",
      });

      expect(ctx.memory.map((entry) => [entry.path, entry.kind, entry.loading])).toEqual([
        [`${FOLDER}/AGENTS.md`, "agents-md", "always"],
        [`${FOLDER}/.cursor/rules/always.mdc`, "rule", "always"],
        [`${FOLDER}/.cursor/rules/manual.mdc`, "rule", "on-demand"],
        [`${FOLDER}/.cursor/rules/migrations.mdc`, "rule", "on-demand"],
        [`${FOLDER}/.cursor/rules/ts.mdc`, "rule", "on-read"],
        [`${FOLDER}/src/api/AGENTS.md`, "agents-md", "always"],
      ]);
      const ts = ctx.memory.find((entry) => entry.path.endsWith("ts.mdc"));
      expect(ts?.scopedToFile).toBe(true);
      expect(ts?.appliesToGlobs).toEqual(["src/api/**/*.ts"]);
      expect(ctx.memory.find((entry) => entry.path.endsWith("manual.mdc"))?.reason).toMatch(
        /@-mentioned/,
      );
    });

    it("stops at the git root when the folder is a subdirectory", async () => {
      const ctx = await resolveContext("/repo/services/api", "index.ts", {
        agent: "grok-build",
        fs: memfs({
          "/repo/.git/HEAD": "ref: refs/heads/main\n",
          "/repo/AGENTS.md": "repo",
          "/repo/services/api/AGENTS.md": "api",
          "/AGENTS.md": "outside",
        }),
        homeDir: HOME,
        platform: "darwin",
      });
      expect(ctx.memory.map((entry) => entry.path)).toEqual([
        "/repo/AGENTS.md",
        "/repo/services/api/AGENTS.md",
      ]);
    });
  });

  describe("skills, commands and subagents", () => {
    it("scopes nested skills, shadows by precedence, and nests subagents", async () => {
      const ctx = await run({
        [`${FOLDER}/.cursor/skills/ship/SKILL.md`]:
          "---\nname: ship\ndescription: Ship the project\n---\nDo it",
        [`${HOME}/.cursor/skills/ship/SKILL.md`]:
          "---\nname: ship\ndescription: User copy\n---\nUser",
        [`${FOLDER}/apps/web/.cursor/skills/deploy-web/SKILL.md`]:
          "---\nname: deploy-web\ndescription: Deploy web\n---\nDeploy",
        [`${FOLDER}/.cursor/skills/typed/SKILL.md`]:
          "---\nname: typed\ndescription: TS only\npaths: \"**/*.ts\"\n---\nTypes",
        [`${FOLDER}/.cursor/commands/ship.md`]: "Ship from a command",
        [`${FOLDER}/.cursor/agents/review.md`]:
          "---\nname: review\ndescription: Review changes\nmodel: inherit\n---\nLook hard",
        [`${FOLDER}/.claude/agents/review.md`]:
          "---\nname: review\ndescription: Claude copy\n---\nOther",
        [`${FOLDER}/apps/web/.cursor/agents/review.md`]:
          "---\nname: review\ndescription: Web only\n---\nWeb",
        [`${HOME}/.cursor/skills-cursor/create-rule/SKILL.md`]:
          "---\nname: create-rule\ndescription: Built in\n---\nRules",
      });

      const ship = ctx.skills.filter((skill) => skill.shortName === "ship");
      const projectShip = `${FOLDER}/.cursor/skills/ship/SKILL.md`;
      expect(ship.map((skill) => [skill.source, skill.shadowedBy?.path ?? null])).toEqual([
        ["project", null],
        ["command", projectShip],
        ["personal", projectShip],
      ]);

      const deploy = ctx.skills.find((skill) => skill.shortName === "deploy-web");
      expect(deploy?.source).toBe("nested");
      expect(deploy?.disabled).toMatch(/scoped to apps\/web/);

      const typed = ctx.skills.find((skill) => skill.shortName === "typed");
      expect(typed?.disabled).toBeUndefined();

      expect(ctx.skills.some((skill) => skill.shortName === "create-rule" && skill.source === "managed")).toBe(
        true,
      );

      const review = ctx.agents.filter((agent) => agent.name === "review");
      const rootReview = review.find((agent) => agent.path === `${FOLDER}/.cursor/agents/review.md`);
      const webReview = review.find((agent) => agent.path.endsWith("apps/web/.cursor/agents/review.md"));
      const claudeReview = review.find((agent) => agent.path.endsWith(".claude/agents/review.md"));
      expect(rootReview?.shadowedBy).toBeUndefined();
      expect(rootReview?.disabled).toBeUndefined();
      expect(webReview?.disabled).toMatch(/scoped to apps\/web/);
      expect(webReview?.shadowedBy).toBeUndefined();
      expect(claudeReview?.shadowedBy?.path).toBe(`${FOLDER}/.cursor/agents/review.md`);
    });
  });

  describe("hooks, mcp and permissions", () => {
    it("reads every hook file and marks edit hooks", async () => {
      const ctx = await run({
        "/Library/Application Support/Cursor/hooks.json": JSON.stringify({
          version: 1,
          hooks: { sessionStart: [{ command: "./audit.sh" }] },
        }),
        [`${FOLDER}/.cursor/hooks.json`]: JSON.stringify({
          version: 1,
          hooks: {
            afterFileEdit: [{ command: ".cursor/hooks/format.sh" }],
            preToolUse: [{ command: "./hooks/check.sh", matcher: "Write|Edit" }],
            beforeShellExecution: [{ command: "./hooks/shell.sh", matcher: "rm" }],
          },
        }),
        [`${HOME}/.cursor/hooks.json`]: JSON.stringify({
          version: 1,
          hooks: { stop: [{ type: "prompt", prompt: "Was this finished?", timeout: 10 }] },
        }),
      });

      expect(ctx.hooks.map((hook) => [hook.layer, hook.event, hook.firesOnEdit])).toEqual([
        ["managed", "sessionStart", false],
        ["project", "afterFileEdit", true],
        ["project", "preToolUse", true],
        ["project", "beforeShellExecution", false],
        ["user", "stop", false],
      ]);
      expect(ctx.hooks.find((hook) => hook.event === "stop")?.type).toBe("prompt");
      expect(ctx.hooks.find((hook) => hook.event === "stop")?.timeoutSeconds).toBe(10);
    });

    it("lists mcp servers from both files and reports a shared name", async () => {
      const ctx = await run({
        [`${HOME}/.cursor/mcp.json`]: JSON.stringify({
          mcpServers: { github: { command: "npx", args: ["-y", "github-mcp"] } },
        }),
        [`${FOLDER}/.cursor/mcp.json`]: JSON.stringify({
          mcpServers: {
            github: { url: "https://example.com/mcp" },
            docs: { url: "https://example.com/sse", type: "sse", disabled: true },
          },
        }),
      });

      expect(ctx.mcpServers.map((server) => [server.name, server.layer, server.transport, server.state])).toEqual([
        ["github", "user", "stdio", "enabled"],
        ["github", "project", "http", "enabled"],
        ["docs", "project", "sse", "disabled"],
      ]);
      expect(ctx.mcpServers[0]?.target).toBe("npx -y github-mcp");
      expect(ctx.diagnostics.some((line) => line.includes("github"))).toBe(true);
    });

    it("matches CLI Read and Write rules and lets the project replace the user", async () => {
      const ctx = await run(
        {
          [`${HOME}/.cursor/cli-config.json`]: JSON.stringify({
            approvalMode: "allowlist",
            sandbox: { mode: "disabled", networkAccess: "user_config_with_defaults" },
            permissions: { deny: ["Read(src/**)", "Read(.env*)"] },
          }),
          [`${FOLDER}/.cursor/cli.json`]: JSON.stringify({
            approvalMode: "unrestricted",
            permissions: { allow: ["Read(src/**)"], deny: ["Write(src/api/**)"] },
          }),
        },
        "src/api/handler.ts",
      );

      expect(ctx.effective.permissionMode.value).toBe("unrestricted");
      expect(ctx.effective.permissionMode.source?.layer).toBe("project");
      expect(ctx.sandbox.enabled.value).toBe(false);
      expect(ctx.sandbox.enabled.source?.path).toBe(`${HOME}/.cursor/cli-config.json`);
      expect(ctx.sandbox.enabled.key).toBe("sandbox.mode");

      const userRead = ctx.permissions.find(
        (rule) => rule.rule === "Read(src/**)" && rule.layer === "user",
      );
      const projectRead = ctx.permissions.find(
        (rule) => rule.rule === "Read(src/**)" && rule.layer === "project",
      );
      const env = ctx.permissions.find((rule) => rule.rule === "Read(.env*)");
      const write = ctx.permissions.find((rule) => rule.rule === "Write(src/api/**)");
      expect(userRead?.matchesFile).toBe(true);
      expect(userRead?.decision).toBe("deny");
      expect(userRead?.overridden).toBe(true);
      expect(userRead?.overriddenBy).toBe("project");
      expect(projectRead?.matchesFile).toBe(true);
      expect(projectRead?.decision).toBe("allow");
      expect(projectRead?.overridden).toBe(false);
      expect(projectRead?.path).toBe(`${FOLDER}/.cursor/cli.json`);
      expect(env?.matchesFile).toBe(false);
      expect(write?.matchesFile).toBe(true);
      expect(write?.decision).toBe("deny");
      expect(write?.overridden).toBe(false);
    });

    it("keeps a project-root directory glob that could match a file inside", async () => {
      const ctx = await run(
        {
          [`${FOLDER}/.cursor/rules/ts.mdc`]:
            "---\nglobs: src/**/*.ts\n---\nTypeScript files",
        },
        FOLDER,
        { targetKind: "directory" },
      );
      expect(ctx.memory.map((entry) => entry.path)).toContain(`${FOLDER}/.cursor/rules/ts.mdc`);
    });

    it("expands a home glob before matching", async () => {
      const ctx = await resolveContext("/Users/dev/app", "src/a.ts", {
        agent: "grok-build",
        fs: memfs({
          ["/Users/dev/.cursor/cli-config.json"]: JSON.stringify({
            permissions: { allow: ["Read(~/app/src/**)"] },
          }),
        }),
        homeDir: HOME,
        platform: "darwin",
      });
      const rule = ctx.permissions.find((item) => item.rule === "Read(~/app/src/**)");
      expect(rule?.matchesFile).toBe(true);
    });

    it("reports a malformed hooks file and still returns a context", async () => {
      const ctx = await run({
        [`${FOLDER}/.cursor/hooks.json`]: "{ not json",
      });
      expect(ctx.hooks).toEqual([]);
      expect(ctx.diagnostics[0]).toMatch(/invalid JSON/);
    });
  });

  describe("local plugins", () => {
    it("loads rules, skills, hooks and mcp from ~/.cursor/plugins/local", async () => {
      const root = `${HOME}/.cursor/plugins/local/review`;
      const ctx = await run({
        [`${root}/.cursor-plugin/plugin.json`]: JSON.stringify({
          name: "review",
          version: "1.2.0",
          description: "Review plugin",
        }),
        [`${root}/skills/review-pr/SKILL.md`]:
          "---\nname: review-pr\ndescription: Review a pull request\n---\nRead the diff",
        [`${root}/rules/style.mdc`]: "---\nalwaysApply: true\n---\nNo semicolons",
        [`${root}/agents/security-reviewer.md`]:
          "---\nname: security-reviewer\ndescription: Security\n---\nCheck it",
        [`${root}/hooks/hooks.json`]: JSON.stringify({
          hooks: { afterFileEdit: [{ command: "./scripts/format.py" }] },
        }),
        [`${root}/mcp.json`]: JSON.stringify({
          mcpServers: { review: { command: "review-mcp" } },
        }),
        [`${HOME}/.cursor/plugins/local/notes/README.md`]: "not a plugin",
      });

      expect(ctx.plugins.map((plugin) => plugin.id)).toEqual(["review@directory"]);
      expect(ctx.plugins[0]?.uncertain).toBe(true);
      expect(ctx.plugins[0]?.reason).toMatch(/activation unknown/);
      expect(ctx.skills.some((skill) => skill.shortName === "review-pr" && skill.plugin === "review")).toBe(
        true,
      );
      expect(ctx.memory.some((entry) => entry.plugin === "review" && entry.kind === "rule")).toBe(true);
      expect(ctx.agents.map((agent) => agent.name)).toContain("security-reviewer");
      expect(ctx.hooks.some((hook) => hook.plugin === "review" && hook.firesOnEdit)).toBe(true);
      expect(ctx.mcpServers.some((server) => server.name === "review" && server.plugin === "review")).toBe(
        true,
      );
    });
  });
});
