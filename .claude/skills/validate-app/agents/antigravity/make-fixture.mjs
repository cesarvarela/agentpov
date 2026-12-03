#!/usr/bin/env node
// Builds a throwaway Antigravity project that exercises every config surface
// agentpov resolves for `antigravity`, so validate-app (and manual desktop
// checks) have something rich to verify. Build it outside any git repo (the
// scratchpad): it gets its own `git init`, so nothing above it leaks in.
//
// --nested builds an outer repo at <dest> with its own AGENTS.md, GEMINI.md,
// .agents/rules, skills, agents, hooks and mcp_config.json, and the
// kitchen-sink project inside it at <dest>/app with no .git of its own. Open
// <dest>/app: Antigravity walks up to the git root, never down into subfolders.
//
// --config <dir> also builds an isolated Antigravity global config tree at
// <dir> (config.json, antigravity-cli/settings.json, projects/fixture-proj.json,
// global rules/skills/agents/hooks/mcp/plugins) for `--config-dir <dir>` checks
// against `app-view.mjs` and unit/manual verification.
//
// Every hook only appends its event name to .hooks.log, and every MCP server
// points at nothing, so running `agy` here is harmless.
//
// Usage: node make-fixture.mjs <dest> [--nested] [--config <dir>] [--user <name>] [--force]

import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, readdirSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { userInfo } from "node:os";
import { dirname, join, resolve } from "node:path";

const args = process.argv.slice(2);
const force = args.includes("--force");
const nested = args.includes("--nested");
const option = (flag) => {
  const at = args.indexOf(flag);
  return at >= 0 ? args[at + 1] : undefined;
};
const configArg = option("--config");
const userArg = option("--user") ?? safeUsername();
const destArg = args.find(
  (a, i) => !a.startsWith("--") && !["--config", "--user", "--agent"].includes(args[i - 1]),
);
if (!destArg || (args.includes("--config") && !configArg)) {
  console.error(
    "usage: node make-fixture.mjs <dest> [--nested] [--config <dir>] [--user <name>] [--force]",
  );
  process.exit(1);
}

function safeUsername() {
  try {
    return userInfo().username || process.env["USER"] || "alice";
  } catch {
    return process.env["USER"] || "alice";
  }
}

const root = resolve(destArg);
if (existsSync(root) && readdirSync(root).length > 0) {
  if (!force) {
    console.error(`${root} is not empty; pass --force to replace it`);
    process.exit(1);
  }
  rmSync(root, { recursive: true, force: true });
}
const dest = nested ? join(root, "app") : root;

const writeIn = (base) => (rel, body) => {
  const path = join(base, rel);
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, typeof body === "string" ? body : JSON.stringify(body, null, 2) + "\n");
};
const write = writeIn(dest);
const md = (lines) => lines.join("\n") + "\n";
const skill = (name, description, extra = []) =>
  md(["---", `name: ${name}`, `description: ${description}`, ...extra, "---", "", `# ${name}`, "", description]);
const log = (event, target = ".hooks.log") => `echo ${event} >> "${target}"`;

// 1. Standalone rules + @[label](path) inline include (and bare @ negative test).
write("AGENTS.md", md([
  "# antigravity kitchen-sink",
  "",
  "Fixture: workspace AGENTS.md. Always loaded.",
  "",
  "Conventions: @[conventions](./docs/conventions.md)",
  "Bare mention (NOT inlined by Antigravity): @docs/not-inlined.md",
]));
write("GEMINI.md", md([
  "# GEMINI",
  "",
  "Fixture: workspace GEMINI.md. Always loaded alongside AGENTS.md.",
]));
write(".agents/AGENTS.md", md([
  "Fixture: .agents/AGENTS.md inside the customization dot-directory.",
]));
write("docs/conventions.md", md([
  "---",
  "description: Shared conventions inlined via @[label](path).",
  "---",
  "Fixture: inlined into AGENTS.md.",
]));
write("docs/not-inlined.md", md([
  "Fixture: referenced with bare @path, which Antigravity does NOT inline.",
]));

// 2. Modular rules covering all 4 Antigravity trigger modes + diagnostic case.
write(".agents/rules/always.md", md([
  "---",
  "trigger: always_on",
  "description: Always-on modular rule.",
  "---",
  "Fixture: always_on rule in .agents/rules/.",
]));
write(".agents/rules/api.md", md([
  "---",
  "trigger: glob",
  "globs: src/api/**/*.{ts,tsx}",
  "description: API TypeScript rule.",
  "---",
  "Fixture: glob rule matching src/api/**/*.{ts,tsx} (brace expansion).",
]));
write(".agents/rules/model-choice.md", md([
  "---",
  "trigger: model_decision",
  "description: Apply when editing database migrations.",
  "---",
  "Fixture: model_decision rule (loaded on demand).",
]));
write(".agents/rules/manual-checklist.md", md([
  "---",
  "trigger: manual",
  "description: Release checklist invoked by @mention.",
  "---",
  "Fixture: manual rule (loaded on @mention only).",
]));
write(".agents/rules/ignored-rule.md", md([
  "---",
  "trigger: always_on",
  "---",
  "Fixture: excluded by .agents/rules.json.",
]));
write(".agents/rules/missing-trigger.md", md([
  "# No frontmatter trigger",
  "",
  "Fixture: skipped by Antigravity and reported in diagnostics.",
]));

// 3. Discovery manifests (`rules.json`, `skills.json`, `agents.json`, `plugins.json`).
write("shared/rules/security/api-keys.md", md([
  "---",
  "trigger: always_on",
  "description: Nested rule pulled via rules.json include_only.",
  "---",
  "Fixture: included through .agents/rules.json nested include_only.",
]));
write(".agents/rules.json", {
  exclude: ["ignored-rule"],
  entries: [
    { path: "shared/rules", include_only: ["security/api-keys.md"] },
  ],
});

write("vendor/solo-skill/SKILL.md", skill(
  "solo-skill",
  "Fixture: single-directory skill entry referenced directly by skills.json.",
));
write("shared/skill-pool/alpha/SKILL.md", skill("alpha", "Fixture: diamond-inherited skill A."));
write("shared/skill-pool/beta/SKILL.md", skill("beta", "Fixture: diamond-inherited skill B."));
write("shared/common-skills.json", {
  entries: [{ path: "shared/skill-pool" }],
});
write("shared/branch-a.json", {
  inherits: [{ path: "shared/common-skills.json", include_only: ["alpha"] }],
});
write("shared/branch-b.json", {
  inherits: [{ path: "shared/common-skills.json", include_only: ["beta"] }],
});
write(".agents/skills.json", {
  exclude: ["excluded-skill", "experimental-.*"],
  inherits: [
    { path: "shared/branch-a.json" },
    { path: "shared/branch-b.json" },
  ],
  entries: [{ path: "vendor/solo-skill" }],
});

write("vendor/extra-agents/manifest-agent.md", md([
  "---",
  "name: manifest-agent",
  "description: Fixture subagent registered via agents.json.",
  "tools: read_file, grep_search",
  "---",
  "Fixture.",
]));
write(".agents/agents.json", {
  entries: [{ path: "vendor/extra-agents" }],
});

write("vendor/manifest-plugin/plugin.json", {
  name: "manifest-kit",
  version: "0.2.0",
  description: "Fixture plugin registered via plugins.json single-dir entry.",
});
write("vendor/manifest-plugin/skills/mkit-skill/SKILL.md", skill(
  "mkit-skill",
  "Fixture: skill from a plugin registered in plugins.json.",
));
write(".agents/plugins.json", {
  entries: [{ path: "vendor/manifest-plugin" }],
});

// 4. Personal repo customization dir (`.gemini/config.json` with `{user}`).
const repoCfgWriter = writeIn(root);
repoCfgWriter(".gemini/config.json", {
  personal_customization_dir: "people/{user}",
});
repoCfgWriter(`people/${userArg}/.agents/rules/personal.md`, md([
  "---",
  "trigger: always_on",
  "description: Personal repo rule for {user}.",
  "---",
  `Fixture: personal repo rule for ${userArg}.`,
]));
repoCfgWriter(`people/${userArg}/.agents/skills/personal-skill/SKILL.md`, skill(
  "personal-skill",
  `Fixture: personal repo skill for ${userArg}.`,
));

// 5. Skills (workspace, symlinked, excluded by exact & regex).
write(".agents/skills/proj-skill/SKILL.md", skill(
  "proj-skill",
  "Fixture: workspace skill with allowed-tools.",
  ["allowed-tools: read_file, edit_file"],
));
write(".agents/skills/excluded-skill/SKILL.md", skill(
  "excluded-skill",
  "Fixture: excluded by .agents/skills.json.",
));
write(".agents/skills/experimental-draft/SKILL.md", skill(
  "experimental-draft",
  "Fixture: excluded by regex pattern experimental-.* in skills.json.",
));
write("shared-skills/linked-skill/SKILL.md", skill(
  "linked-skill",
  "Fixture: reached through a symlinked directory in .agents/skills.",
));
symlinkSync("../../shared-skills/linked-skill", join(dest, ".agents/skills/linked-skill"));

// 6. Subagents (`<name>.md` and `<name>/agent.md`).
write(".agents/agents/reviewer.md", md([
  "---",
  "name: reviewer",
  "description: Fixture flat subagent with comma-separated tools.",
  "tools: read_file, run_command",
  "model: gemini-pro",
  "commandExecutionPolicy: request-review",
  "skills: proj-skill",
  "---",
  "Fixture: flat subagent.",
]));
write(".agents/agents/migrator/agent.md", md([
  "---",
  "name: migrator",
  "description: Fixture directory subagent (<name>/agent.md).",
  "tools:",
  "  - read_file",
  "  - edit_file",
  "---",
  "Fixture: directory subagent.",
]));

// 7. Workspace plugins (enabled `.antigravity-plugin/plugin.json` + disabled `plugin.json`).
write(".agents/plugins/kit/.antigravity-plugin/plugin.json", {
  name: "kit",
  version: "1.0.0",
  description: "Fixture workspace plugin with rules, skills, agents, hooks and MCP.",
});
write(".agents/plugins/kit/rules/AGENTS.md", md(["Fixture: plugin kit rule."]));
write(".agents/plugins/kit/skills/kit-skill/SKILL.md", skill("kit-skill", "Fixture: plugin kit skill."));
write(".agents/plugins/kit/agents/kit-agent.md", md([
  "---",
  "name: kit-agent",
  "description: Fixture plugin subagent.",
  "---",
  "Fixture.",
]));
write(".agents/plugins/kit/hooks.json", {
  "kit-audit": {
    SessionStart: [
      { type: "command", command: log("Plugin:SessionStart", "${PLUGIN_ROOT:-.}/.hooks.log") },
    ],
  },
});
write(".agents/plugins/kit/mcp_config.json", {
  mcpServers: {
    "kit-server": {
      command: "node",
      args: ["${PLUGIN_ROOT}/never.js"],
      env: { PORT: 3000, FIXTURE: true },
    },
  },
});

write(".agents/plugins/off-kit/plugin.json", {
  name: "off-kit",
  version: "1.0.0",
  disabled: true,
});
write(".agents/plugins/off-kit/skills/off-skill/SKILL.md", skill(
  "off-skill",
  "Fixture: from a disabled workspace plugin, never loads.",
));

// 8. Workspace hooks (named groups, grouped + flat, disabled group).
write(".agents/hooks.json", {
  audit: {
    SessionStart: [{ type: "command", command: log("SessionStart") }],
    PreToolUse: [
      {
        matcher: "edit_file|write_file|replace_file_content",
        hooks: [{ type: "command", command: log("PreToolUse:edit"), timeout: 5 }],
      },
    ],
    PostToolUse: [
      { matcher: "*", hooks: [{ type: "command", command: log("PostToolUse:*") }] },
    ],
    Stop: [{ type: "command", command: log("Stop") }],
  },
  "disabled-guard": {
    enabled: false,
    PreToolUse: [{ matcher: "run_command", hooks: [{ command: log("Disabled") }] }],
  },
});

// 9. Workspace MCP servers (stdio, Streamable HTTP via serverUrl, disabled).
write(".agents/mcp_config.json", {
  mcpServers: {
    "local-stdio": {
      command: "node",
      args: ["-e", "process.exit(0)"],
      env: { FIXTURE: "1", PORT: 8080 },
    },
    "remote-http": {
      serverUrl: "http://127.0.0.1:9/mcp",
      headers: { "X-Fixture": "1" },
    },
    "disabled-srv": {
      command: "node",
      args: ["-e", "process.exit(0)"],
      disabled: true,
    },
  },
});

// 10. Target files (including subfolder AGENTS.md that Antigravity must NOT load).
write("src/api/AGENTS.md", md([
  "Fixture: subfolder AGENTS.md below workspace root. Antigravity does NOT walk subfolders.",
]));
write("src/api/handler.ts", "// Fixture target: matches api.md glob; src/api/AGENTS.md must NOT load.\nexport const handler = () => 'ok';\n");
write("src/web/page.ts", "// Fixture target: outside src/api; api.md glob must NOT match.\nexport const page = 1;\n");
write(".env", "FIXTURE_SECRET=1\n");
write(".gitignore", ".hooks.log\n");

write("FIXTURE.md", md([
  "# antigravity kitchen-sink fixture",
  "",
  "Generated by .claude/skills/validate-app/agents/antigravity/make-fixture.mjs.",
  `Personal repo user: ${userArg} (from .gemini/config.json personal_customization_dir).`,
  "Good targets: the folder itself (--dir), src/api/handler.ts, src/web/page.ts, .env.",
  "Hooks append their event name to .hooks.log.",
]));

if (nested) {
  const outer = writeIn(root);
  outer("AGENTS.md", md(["Fixture: outer repo AGENTS.md above app/."]));
  outer("GEMINI.md", md(["Fixture: outer repo GEMINI.md above app/."]));
  outer(".agents/rules/outer-rule.md", md([
    "---",
    "trigger: always_on",
    "---",
    "Fixture: outer repo modular rule above app/.",
  ]));
  outer(".agents/skills/outer-skill/SKILL.md", skill("outer-skill", "Fixture: outer repo skill above app/."));
  outer(".agents/agents/outer-agent.md", md([
    "---",
    "name: outer-agent",
    "description: Fixture outer repo subagent.",
    "---",
    "Fixture.",
  ]));
  outer(".agents/hooks.json", {
    "outer-audit": {
      SessionStart: [{ type: "command", command: log("Outer:SessionStart") }],
    },
  });
  outer(".agents/mcp_config.json", {
    mcpServers: {
      "outer-server": { url: "http://127.0.0.1:9/outer" },
    },
  });
  outer(".gitignore", ".hooks.log\n**/.hooks.log\n");
  outer("FIXTURE.md", md([
    "# nested antigravity fixture",
    "",
    "Outer repo with the kitchen-sink project in app/. Open app/, not this folder.",
  ]));
}

execFileSync("git", ["init", "-q"], { cwd: root });
if (configArg) buildConfig(resolve(configArg), dest);
console.log(dest);

/**
 * Isolated Antigravity config tree for `--config-dir <dir>` checks against
 * `app-view.mjs` (live `agy` does not support `--config-dir` yet).
 */
function buildConfig(config, projectFolder) {
  if (existsSync(config)) {
    if (!force) {
      console.error(`${config} exists; pass --force to replace it`);
      process.exit(1);
    }
    rmSync(config, { recursive: true, force: true });
  }
  const c = writeIn(config);
  c("AGENTS.md", md(["Fixture: isolated global AGENTS.md."]));
  c("GEMINI.md", md(["Fixture: isolated global GEMINI.md."]));
  c("rules/global-rule.md", md([
    "---",
    "trigger: always_on",
    "---",
    "Fixture: isolated global modular rule.",
  ]));
  c("skills/global-skill/SKILL.md", skill("global-skill", "Fixture: isolated global skill."));
  c("antigravity-cli/skills/cli-skill/SKILL.md", skill("cli-skill", "Fixture: CLI personal skill."));
  c("agents/global-agent.md", md([
    "---",
    "name: global-agent",
    "description: Fixture global subagent.",
    "---",
    "Fixture.",
  ]));
  c("hooks.json", {
    "global-audit": {
      Stop: [{ type: "command", command: log("Global:Stop") }],
    },
  });
  c("mcp_config.json", {
    mcpServers: {
      "global-mcp": { url: "http://127.0.0.1:9/global" },
    },
  });
  c("plugins/global-kit/plugin.json", {
    name: "global-kit",
    version: "1.0.0",
    description: "Fixture global plugin.",
  });
  c("plugins/global-kit/skills/gkit-skill/SKILL.md", skill("gkit-skill", "Fixture: global plugin skill."));
  c("config.json", {
    userSettings: {
      permissionPreset: "AGENT_PERMISSION_PRESET_AUTO",
      globalPermissionGrants: {
        allow: ["read_url(antigravity.google)"],
        deny: ["command(rm -rf)"],
      },
    },
    plugins: {
      "global-kit": { enabled: true },
    },
  });
  c("antigravity-cli/settings.json", {
    agentMode: "auto",
    permissions: {
      allow: ["read_file(src)"],
      deny: ["read_file(.env)"],
    },
  });
  c("projects/fixture-proj.json", {
    id: "fixture-proj",
    name: "fixture",
    projectResources: {
      resources: [{ gitFolder: { folderUri: `file://${projectFolder}` } }],
    },
    permissionGrants: {
      ask: ["command(git push)"],
    },
  });
}
