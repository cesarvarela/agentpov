/**
 * Characterization snapshots of what the app knows about config files by
 * name and shape: which viewer opens a path, which tree marks a name gets,
 * how each provider's hooks file is read, and what the MCP viewer shows for
 * each provider's MCP file (a `disabled: true` server included).
 */
import { describe, expect, it } from "vitest";

import {
  FIXTURES,
  marksForName,
  readHooks,
  renderMcpViewer,
  renderSettingsViewer,
  viewerKindFor,
  visibleText,
} from "./harness";
import type { AgentId } from "@agentpov/core";

const fixture = (provider: string) => {
  const found = FIXTURES.find((item) => item.provider === provider);
  if (!found) throw new Error(`no fixture ${provider}`);
  return found;
};
const claude = fixture("claude-code");
const codex = fixture("codex");
const antigravity = fixture("antigravity");
const grok = fixture("grok-build");

/** Paths the fixtures do not carry but the app routes specially. */
const EXTRA_PATHS = [
  "/Library/Application Support/ClaudeCode/managed-settings.d/10-team.json",
  "/Users/dev/projects/acme/.claude/settings.local.json",
  "/Users/dev/.claude/plugins/installed_plugins.json",
  "/Users/dev/.claude/plugins/known_marketplaces.json",
  "/Users/dev/projects/acme/.cursor/cli.json",
  "/Users/dev/.codex/requirements.toml",
  "/Users/dev/projects/acme/AGENTS.override.md",
  "/Users/dev/projects/acme/.cursor/rules/README.markdown",
  "/Users/dev/projects/acme/.env",
];

/** Every fixture path once, in fixture order, then the extras. */
function allPaths(): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const item of FIXTURES) {
    for (const path of Object.keys(item.files)) {
      const key = `${item.provider}:${path}`;
      if (seen.has(key)) continue;
      seen.add(key);
      out.push(path);
    }
  }
  for (const path of EXTRA_PATHS) out.push(path);
  return out;
}

describe("file knowledge characterization", () => {
  it("viewerKindFor routes every provider's config file", async () => {
    const lines = allPaths().map((path) => `${viewerKindFor(path)}\t${path}`);
    await expect(`${lines.join("\n")}\n`).toMatchFileSnapshot("__snapshots__/viewer-kind.txt");
  });

  it("marksForName marks every config file and directory name", async () => {
    const files: string[] = [];
    const dirs: string[] = [];
    for (const path of allPaths()) {
      const parts = path.split("/").filter(Boolean);
      const name = parts.pop()!;
      if (!files.includes(name)) files.push(name);
      for (const dir of parts) if (!dirs.includes(dir)) dirs.push(dir);
    }
    for (const dir of [".claude", ".codex", ".agents", ".agent", ".cursor", ".grok", ".gemini"]) {
      if (!dirs.includes(dir)) dirs.push(dir);
    }
    const lines = [
      ...files.map((name) => `file\t${name}\t${JSON.stringify(marksForName(name, "file"))}`),
      ...dirs.map((name) => `dir\t${name}\t${JSON.stringify(marksForName(name, "dir"))}`),
    ];
    await expect(`${lines.join("\n")}\n`).toMatchFileSnapshot("__snapshots__/tree-marks.txt");
  });

  describe("hooks files", () => {
    const home = "/Users/dev";
    const folder = "/Users/dev/projects/acme";
    const cases: { name: string; agent: AgentId; path: string; content: string }[] = [
      {
        name: "claude-grouped",
        agent: "claude-code",
        path: `${home}/.claude/settings.json`,
        content: claude.files[`${home}/.claude/settings.json`]!,
      },
      {
        name: "claude-malformed-group",
        agent: "claude-code",
        path: `${folder}/.claude/settings.json`,
        content: JSON.stringify(
          {
            hooks: {
              PreToolUse: [{ matcher: "Bash", command: "./scripts/flat.sh" }, "not a group"],
              Stop: "not an array",
            },
          },
          null,
          2,
        ),
      },
      {
        name: "claude-plugin-hooks-json",
        agent: "claude-code",
        path: `${home}/.claude/plugins/cache/official/guard/1.0.0/hooks/hooks.json`,
        content: claude.files[`${home}/.claude/plugins/cache/official/guard/1.0.0/hooks/hooks.json`]!,
      },
      {
        name: "antigravity-flat",
        agent: "antigravity",
        path: `${folder}/.agents/settings.json`,
        content: JSON.stringify(
          {
            hooks: {
              Stop: [{ agent: "reviewer" }],
              PreToolUse: [{ matcher: "run_command", command: "./check.sh" }],
            },
          },
          null,
          2,
        ),
      },
      {
        name: "antigravity-named-groups",
        agent: "antigravity",
        path: `${folder}/.agents/hooks.json`,
        content: antigravity.files[`${folder}/.agents/hooks.json`]!,
      },
      {
        name: "antigravity-plugin-hooks-json",
        agent: "antigravity",
        path: `${home}/.gemini/config/plugins/guard/hooks.json`,
        content: antigravity.files[`${home}/.gemini/config/plugins/guard/hooks.json`]!,
      },
      {
        name: "grok-flat",
        agent: "grok-build",
        path: `${folder}/.cursor/hooks.json`,
        content: grok.files[`${folder}/.cursor/hooks.json`]!,
      },
      {
        name: "grok-plugin-hooks-json",
        agent: "grok-build",
        path: `${home}/.cursor/plugins/local/review/hooks/hooks.json`,
        content: grok.files[`${home}/.cursor/plugins/local/review/hooks/hooks.json`]!,
      },
      {
        name: "codex-hooks-json",
        agent: "codex",
        path: `${home}/.codex/hooks.json`,
        content: codex.files[`${home}/.codex/hooks.json`]!,
      },
    ];

    for (const item of cases) {
      it(item.name, async () => {
        const root = JSON.parse(item.content) as Record<string, unknown>;
        const out = [
          `# ${item.path}`,
          "",
          `## readHooks(root.hooks, "${item.agent}")`,
          JSON.stringify(readHooks(root["hooks"], item.agent), null, 2),
          "",
          "## readHooks(root.hooks) — no agent",
          JSON.stringify(readHooks(root["hooks"]), null, 2),
          "",
          `## SettingsViewer (agent ${item.agent}), visible text`,
          visibleText(renderSettingsViewer(item.agent, item.path, item.content, folder, home)),
        ];
        await expect(out.join("\n")).toMatchFileSnapshot(`__snapshots__/hooks.${item.name}.txt`);
      });
    }
  });

  describe("MCP files", () => {
    const cases: { name: string; agent: AgentId; folder: string; home: string; path: string; content: string }[] = [
      ...[
        ["claude-code.mcp-json", `${claude.folder}/.mcp.json`],
        ["claude-code.claude-json", `${claude.homeDir}/.claude.json`],
        ["claude-code.plugin-mcp-json", `${claude.homeDir}/.claude/plugins/cache/official/guard/1.0.0/.mcp.json`],
      ].map(([name, path]) => ({ name: name!, agent: "claude-code" as const, folder: claude.folder, home: claude.homeDir, path: path!, content: claude.files[path!]! })),
      ...[
        ["antigravity.user-mcp-config", `${antigravity.homeDir}/.gemini/config/mcp_config.json`],
        ["antigravity.project-mcp-config", `${antigravity.folder}/.agents/mcp_config.json`],
        ["antigravity.plugin-mcp-config", `${antigravity.homeDir}/.gemini/config/plugins/alpha/mcp_config.json`],
      ].map(([name, path]) => ({ name: name!, agent: "antigravity" as const, folder: antigravity.folder, home: antigravity.homeDir, path: path!, content: antigravity.files[path!]! })),
      ...[
        ["grok-build.user-mcp-json", `${grok.homeDir}/.cursor/mcp.json`],
        ["grok-build.project-mcp-json", `${grok.folder}/.cursor/mcp.json`],
        ["grok-build.plugin-mcp-json", `${grok.homeDir}/.cursor/plugins/local/review/mcp.json`],
      ].map(([name, path]) => ({ name: name!, agent: "grok-build" as const, folder: grok.folder, home: grok.homeDir, path: path!, content: grok.files[path!]! })),
    ];

    for (const item of cases) {
      it(item.name, async () => {
        const text = visibleText(renderMcpViewer(item.agent, item.path, item.content, item.folder, item.home));
        await expect(`# ${item.path} (agent ${item.agent})\n\n${text}`).toMatchFileSnapshot(
          `__snapshots__/mcp.${item.name}.txt`,
        );
      });
    }
  });
});
