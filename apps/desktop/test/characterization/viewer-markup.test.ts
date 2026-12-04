/**
 * Characterization snapshots of the source pane's rendered viewers: the full
 * static markup (normalized like `markup.test.ts`, one tag or text run per
 * line) of the viewer the pane shows for a file.
 *
 * - `viewer.<view>.html`: every fixture file that has a rendered view, under
 *   each provider's view, with its real content, opened from the file tree.
 *   One section per fixture and path, headed with the route (`kind@owner`).
 * - `viewer.codex-rows.html`: Codex's TOML files and hooks files as a row of
 *   Codex's screen opens them: the TOML files with no key, a plain key, a
 *   quoted key and a missing key; the hooks files with no event and with the
 *   first event in the file.
 * - `viewer.settings-matches.html`: every fixture `settings` file opened by a
 *   row naming things in it (a rule, a hook command, setting keys, a plugin, a
 *   dotted sandbox key), so the highlight markup is pinned.
 * - `viewer.synthetic-settings.<owner>.html`: one made-up settings file per
 *   provider that owns `settings` files, at a path that provider claims,
 *   holding every key the settings viewer has a place for, plus one file whose
 *   keys have the wrong shape. Each is rendered as opened from the tree and as
 *   opened by a row naming several of its parts.
 */
import { describe, expect, it } from "vitest";
import type { AgentId } from "@agentpov/core";

import {
  FIXTURES,
  markupLines,
  providerFiles,
  renderSourceViewer,
  routeFile,
  type OpenedWith,
} from "./harness";

const AGENTS = Object.keys(providerFiles) as AgentId[];
const HOME = "/Users/dev";
const FOLDER = "/Users/dev/projects/acme";

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

function section(title: string, agent: AgentId, path: string, content: string, opened: OpenedWith = {}): string {
  const route = routeFile(path, agent);
  const markup = renderSourceViewer(agent, path, content, FOLDER, HOME, opened);
  return `## ${title} → ${route.kind}@${route.owner ?? "-"}\n${markupLines(markup)}`;
}

describe("source viewer markup characterization", () => {
  for (const agent of AGENTS) {
    it(`${agent} view`, async () => {
      const out: string[] = [];
      for (const fixture of FIXTURES) {
        for (const [path, content] of Object.entries(fixture.files)) {
          if (routeFile(path, agent).kind === "text") continue;
          out.push(section(`${fixture.provider} ${path}`, agent, path, content));
        }
      }
      await expect(out.join("\n")).toMatchFileSnapshot(`__snapshots__/viewer.${agent}.html`);
    });
  }

  it("files opened from Codex rows", async () => {
    const codex = FIXTURES.find((fixture) => fixture.agent === "codex")!;
    /** A plain key and a key with a quoted segment for each TOML file that has them. */
    const KEYS: Record<string, string[]> = {
      "/etc/codex/config.toml": ["model", "mcp_servers.demo.args"],
      "/etc/codex/requirements.toml": ["allowed_sandbox_modes"],
      [`${HOME}/.codex/config.toml`]: [
        "sandbox_workspace_write.network_access",
        `projects.${JSON.stringify(FOLDER)}.trust_level`,
        'plugins."linear@openai".enabled',
        "shell_environment_policy.set.DB_PASS",
      ],
      [`${HOME}/.codex/review.config.toml`]: ["mcp_servers.demo.args"],
      [`${FOLDER}/.codex/config.toml`]: ["mcp_servers.projectdb.command"],
    };
    const out: string[] = [];
    for (const [path, content] of Object.entries(codex.files)) {
      const kind = routeFile(path, "codex").kind;
      if (kind === "toml" || kind === "codex-config") {
        out.push(section(`${path} (row, no key)`, "codex", path, content, { fromCodexRow: true }));
        for (const tomlKey of [...(KEYS[path] ?? []), "missing.key"]) {
          out.push(section(`${path} (row, key ${tomlKey})`, "codex", path, content, { fromCodexRow: true, tomlKey }));
        }
      } else if (kind === "codex-hooks") {
        const hooks = (JSON.parse(content) as { hooks?: Record<string, unknown> }).hooks ?? {};
        const event = Object.keys(hooks)[0]!;
        out.push(section(`${path} (row, no event)`, "codex", path, content, { fromCodexRow: true }));
        out.push(section(`${path} (row, event ${event})`, "codex", path, content, { fromCodexRow: true, matches: [event] }));
      }
    }
    await expect(out.join("\n")).toMatchFileSnapshot("__snapshots__/viewer.codex-rows.html");
  });

  it("settings files opened by a row that names something in them", async () => {
    const out: string[] = [];
    for (const fixture of FIXTURES) {
      for (const [path, content] of Object.entries(fixture.files)) {
        const route = routeFile(path, fixture.agent);
        if (route.kind !== "settings" || !route.owner) continue;
        let root: unknown;
        try {
          root = JSON.parse(content);
        } catch {
          continue;
        }
        if (!isRecord(root)) continue;
        const matches = matchesFor(root, route.readHooks);
        out.push(section(`${fixture.provider} ${path} (matches ${JSON.stringify(matches)})`, route.owner, path, content, { matches }));
      }
    }
    await expect(out.join("\n")).toMatchFileSnapshot("__snapshots__/viewer.settings-matches.html");
  });

  const SYNTHETIC: [AgentId, string][] = [
    ["claude-code", `${FOLDER}/.claude/settings.json`],
    ["antigravity", `${HOME}/.gemini/antigravity-cli/settings.json`],
    ["grok-build", `${FOLDER}/.cursor/hooks.json`],
  ];

  for (const [owner, path] of SYNTHETIC) {
    it(`synthetic settings file owned by ${owner}`, async () => {
      for (const agent of AGENTS) expect(routeFile(path, agent)).toMatchObject({ kind: "settings", owner });
      const full = JSON.stringify(EVERY_KEY, null, 2);
      const wrong = JSON.stringify(WRONG_SHAPES, null, 2);
      const out = [
        section(`${path} (every key)`, owner, path, full),
        section(`${path} (every key, matches ${JSON.stringify(SYNTHETIC_MATCHES)})`, owner, path, full, {
          matches: SYNTHETIC_MATCHES,
        }),
        section(`${path} (wrong shapes)`, owner, path, wrong),
        section(`${path} (wrong shapes, matches ${JSON.stringify(SYNTHETIC_MATCHES)})`, owner, path, wrong, {
          matches: SYNTHETIC_MATCHES,
        }),
      ];
      await expect(out.join("\n")).toMatchFileSnapshot(`__snapshots__/viewer.synthetic-settings.${owner}.html`);
    });
  }
});

/**
 * What a row could name in `root`: its first permission rule, its first hook
 * command, a few setting keys, its first plugin and its first dotted sandbox
 * key.
 */
function matchesFor(
  root: Record<string, unknown>,
  readHooks: ((root: Record<string, unknown>) => { events: { groups: { entries: Record<string, unknown>[] }[] }[] }) | undefined,
): string[] {
  const out: string[] = [];
  const permissions = isRecord(root["permissions"]) ? root["permissions"] : {};
  for (const decision of ["allow", "ask", "deny"]) {
    const list = permissions[decision];
    if (Array.isArray(list) && typeof list[0] === "string") {
      out.push(list[0]);
      break;
    }
  }
  const entry = readHooks?.(root).events[0]?.groups[0]?.entries[0];
  const body = entry && ["command", "prompt", "agent"].map((field) => entry[field]).find((value) => typeof value === "string");
  if (typeof body === "string") out.push(body);
  out.push("outputStyle", "agentMode", "claudeMd", "defaultMode");
  if (isRecord(root["enabledPlugins"])) {
    const id = Object.keys(root["enabledPlugins"])[0];
    if (id) out.push(id);
  }
  if (isRecord(root["sandbox"])) {
    const [first, inner] = Object.entries(root["sandbox"])[0] ?? [];
    if (first) out.push(isRecord(inner) && Object.keys(inner)[0] ? `${first}.${Object.keys(inner)[0]}` : first);
  }
  return out;
}

/** Every key the settings viewer has a place for, in a shape every owner's hooks reader reads. */
const EVERY_KEY = {
  hooks: {
    PreToolUse: [
      {
        matcher: "Bash",
        hooks: [
          { type: "command", command: "$CLAUDE_PROJECT_DIR/x.sh" },
          { type: "command", command: "${CLAUDE_PROJECT_DIR}/x.sh", timeout: 5 },
          { type: "command", command: "~/x.sh" },
          { type: "command", command: "./x.sh" },
          { type: "command", command: "bash ./x.sh --flag" },
          { type: "command", command: "jq -r .tool_input | ./x.sh" },
        ],
      },
    ],
    Stop: [{ hooks: [{ type: "prompt", prompt: "Was this finished?", model: "fast" }] }],
  },
  permissions: {
    allow: ["Bash(git status)"],
    ask: ["Edit(./src/**)"],
    deny: ["Read(./.env)"],
    defaultMode: "acceptEdits",
    additionalDirectories: ["../shared", "/opt/data"],
    disableBypassPermissionsMode: "disable",
    extraPermissionKey: { nested: true },
  },
  env: { NODE_ENV: "development", API_TOKEN: "do-not-show" },
  claudeMd: "Managed guidance\nfor everyone",
  sandbox: { enabled: true, filesystem: { allowWrite: ["./build"] }, network: {} },
  enabledPlugins: { "guard@official": true, "old@official": false, "odd@official": "maybe" },
  pluginConfigs: { "guard@official": { options: { level: 2 } } },
  enableAllProjectMcpServers: true,
  enabledMcpjsonServers: ["github"],
  disabledMcpjsonServers: ["legacy"],
  allowedMcpServers: [{ serverName: "github" }],
  deniedMcpServers: [{ serverName: "evil" }],
  outputStyle: "terse",
  autoMemoryEnabled: false,
  disableAllHooks: false,
  allowManagedHooksOnly: true,
  disableWorkflows: true,
  strictPluginOnlyCustomization: ["skills"],
  agentMode: "auto",
  toolPermission: "strict",
  enableTerminalSandbox: true,
  personal_customization_dir: "~/agents/{user}",
  unknownKey: { nested: 1 },
};

/** Handled keys whose values are not the shape the viewer draws: they fall through to Other. */
const WRONG_SHAPES = {
  hooks: "none",
  permissions: ["allow"],
  env: "NODE_ENV=production",
  claudeMd: 42,
  sandbox: "on",
  enabledPlugins: ["guard@official"],
  pluginConfigs: "plain",
  outputStyle: "terse",
};

const SYNTHETIC_MATCHES = [
  "./x.sh",
  "Read(./.env)",
  "outputStyle",
  "agentMode",
  "claudeMd",
  "defaultMode",
  "guard@official",
  "filesystem.allowWrite",
  "enableAllProjectMcpServers",
];
