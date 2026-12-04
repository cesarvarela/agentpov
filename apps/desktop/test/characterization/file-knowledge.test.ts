/**
 * Characterization snapshots of what the app knows about config files by
 * name and shape: which viewer opens a path, which tree marks a name gets,
 * how each provider's hooks file is read, and what the MCP viewer shows for
 * each provider's MCP file (a `disabled: true` server included).
 *
 * The knowledge lives in each provider's `files.ts`, reached through
 * `@agentpov/core/files`; a file is read by the provider that owns its path,
 * asked with the active view's provider first. The older snapshot files keep
 * their section titles, which name the functions this replaced:
 *
 * - `viewer-kind.txt`: `routeFile(path, <the fixture's provider>)`;
 * - `## readHooks(root.hooks, "<id>")`: that provider's own `readHooks`, given
 *   the file's `hooks` value alone (`{ hooks }`);
 * - `## readHooks(root.hooks) — no agent`: the reader `routeFile` picks for
 *   the path while another provider's view is open (the first in registry
 *   order that is not the case's), given `{ hooks }`;
 * - `## SettingsViewer (agent <id>)`: the settings viewer with that
 *   provider's own `readHooks`.
 *
 * `viewer-route.txt` adds the active-view dimension: every path under every
 * provider's view, with the owner that reads it.
 */
import { describe, expect, it } from "vitest";

import {
  FIXTURES,
  marksForName,
  providerFiles,
  renderMcpViewer,
  renderRoutedViewer,
  renderSettingsViewer,
  routeFile,
  visibleText,
} from "./harness";
import type { AgentId } from "@agentpov/core";

const AGENTS = Object.keys(providerFiles) as AgentId[];

const fixture = (provider: string) => {
  const found = FIXTURES.find((item) => item.provider === provider);
  if (!found) throw new Error(`no fixture ${provider}`);
  return found;
};
const claude = fixture("claude-code");
const codex = fixture("codex");
const antigravity = fixture("antigravity");
const grok = fixture("grok-build");

/** Paths the fixtures do not carry but the app routes specially, with the provider whose file each is. */
const EXTRA_PATHS: [string, AgentId][] = [
  ["/Library/Application Support/ClaudeCode/managed-settings.d/10-team.json", "claude-code"],
  ["/Users/dev/projects/acme/.claude/settings.local.json", "claude-code"],
  ["/Users/dev/.claude/plugins/installed_plugins.json", "claude-code"],
  ["/Users/dev/.claude/plugins/known_marketplaces.json", "claude-code"],
  ["/Users/dev/projects/acme/.cursor/cli.json", "grok-build"],
  ["/Users/dev/.codex/requirements.toml", "codex"],
  ["/Users/dev/projects/acme/AGENTS.override.md", "codex"],
  ["/Users/dev/projects/acme/.cursor/rules/README.markdown", "grok-build"],
  ["/Users/dev/projects/acme/.env", "claude-code"],
];

/** Every fixture path once per provider, in fixture order, then the extras. */
function allPaths(): { path: string; agent: AgentId }[] {
  const seen = new Set<string>();
  const out: { path: string; agent: AgentId }[] = [];
  for (const item of FIXTURES) {
    for (const path of Object.keys(item.files)) {
      const key = `${item.provider}:${path}`;
      if (seen.has(key)) continue;
      seen.add(key);
      out.push({ path, agent: item.agent });
    }
  }
  for (const [path, agent] of EXTRA_PATHS) out.push({ path, agent });
  return out;
}

describe("file knowledge characterization", () => {
  it("viewerKindFor routes every provider's config file", async () => {
    const lines = allPaths().map(({ path, agent }) => `${routeFile(path, agent).kind}\t${path}`);
    await expect(`${lines.join("\n")}\n`).toMatchFileSnapshot("__snapshots__/viewer-kind.txt");
  });

  /** Paths only the route matrix lists: the hooks and MCP cases, and files no provider owns. */
  const ROUTE_ONLY_PATHS = [
    "/Users/dev/projects/acme/.agents/settings.json",
    "/Users/dev/projects/acme/.vscode/mcp.json",
    "/Users/dev/projects/acme/.vscode/settings.json",
    "/Users/dev/projects/acme/hooks.json",
    "/Users/dev/projects/acme/tools/hooks/hooks.json",
  ];

  it("routeFile routes every path under every provider's view, to its owner", async () => {
    const paths = [...new Set([...allPaths().map(({ path }) => path), ...ROUTE_ONLY_PATHS])];
    const lines = [
      `# kind@owner under each view: ${AGENTS.join(" | ")}`,
      ...paths.map((path) => {
        const cells = AGENTS.map((agent) => {
          const route = routeFile(path, agent);
          return `${route.kind}@${route.owner ?? "-"}`;
        });
        return `${cells.join("\t")}\t${path}`;
      }),
    ];
    await expect(`${lines.join("\n")}\n`).toMatchFileSnapshot("__snapshots__/viewer-route.txt");
  });

  it("marksForName marks every config file and directory name", async () => {
    const files: string[] = [];
    const dirs: string[] = [];
    for (const { path } of allPaths()) {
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

    const byProvider = [...files.map((name) => ["file", name] as const), ...dirs.map((name) => ["dir", name] as const)]
      .flatMap(([kind, name]) =>
        AGENTS.flatMap((agent) => {
          const marks = providerFiles[agent].marks(name, kind);
          return marks.length > 0 ? [`${kind}\t${name}\t${agent}\t${JSON.stringify(marks)}`] : [];
        }),
      );
    await expect(`${byProvider.join("\n")}\n`).toMatchFileSnapshot("__snapshots__/tree-marks-by-provider.txt");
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

    /** A provider's hooks reader given the file's `hooks` value alone, or why there is none. */
    const readWith = (
      reader: ((root: Record<string, unknown>) => { events: unknown }) | undefined,
      hooks: unknown,
      why: string,
    ) => (reader ? JSON.stringify(reader({ hooks }).events, null, 2) : why);

    for (const item of cases) {
      it(item.name, async () => {
        const root = JSON.parse(item.content) as Record<string, unknown>;
        const own = providerFiles[item.agent].readHooks;
        const other = AGENTS.find((agent) => agent !== item.agent)!;
        const otherRoute = routeFile(item.path, other);
        const ownRoute = routeFile(item.path, item.agent);
        const out = [
          `# ${item.path}`,
          "",
          `## readHooks(root.hooks, "${item.agent}")`,
          readWith(own, root["hooks"], `(${item.agent} has no settings hooks reader: under its view this file opens in the ${ownRoute.kind} viewer)`),
          "",
          "## readHooks(root.hooks) — no agent",
          readWith(
            otherRoute.readHooks,
            root["hooks"],
            `(under the ${other} view this file opens in the ${otherRoute.kind} viewer, owner ${otherRoute.owner ?? "none"}: no hooks reader)`,
          ),
          "",
          ...(own
            ? [
                `## SettingsViewer (agent ${item.agent}), visible text`,
                visibleText(renderSettingsViewer(own, item.path, item.content, folder, home)),
              ]
            : [
                `## ${ownRoute.kind} viewer (agent ${item.agent}), visible text`,
                visibleText(renderRoutedViewer(item.agent, item.path, item.content, folder, home)),
              ]),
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
