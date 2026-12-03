import { describe, expect, it } from "vitest";
import type {
  EffectiveSettings,
  MemoryEntry,
  PermissionRule,
  ResolvedContext,
} from "@agentpov/core";

import {
  contextMarkdown,
  effectiveItems,
  explainLines,
  hookScope,
  instructionEntries,
  matchingDenyRules,
  noInstructionsText,
  overridingDecisionFor,
  pluginContributions,
  sessionSettings,
  verdictFor,
  winningRuleFor,
} from "../../src/renderer/src/lib/derive";

const HOME = "/Users/me";
const FOLDER = "/Users/me/app";
const SETTINGS = `${FOLDER}/.claude/settings.json`;

function effective(overrides: Partial<EffectiveSettings> = {}): EffectiveSettings {
  return {
    permissionMode: { value: "default", key: "permissions.defaultMode" },
    outputStyle: { value: "Default", key: "outputStyle" },
    instructionFiles: {
      value: "claude-md-or-agents-md",
      key: 'pluginConfigs["agents-md@builtin"].options.instructionFiles',
    },
    autoMemory: { value: true, key: "autoMemoryEnabled" },
    disableAllHooks: { value: false, key: "disableAllHooks" },
    allowManagedHooksOnly: { value: false, key: "allowManagedHooksOnly" },
    workflows: { value: true, key: "disableWorkflows" },
    ...overrides,
  };
}

function context(overrides: Partial<ResolvedContext> = {}): ResolvedContext {
  const off = { value: false, key: "sandbox.enabled" };
  return {
    folder: FOLDER,
    file: `${FOLDER}/src/a.ts`,
    targetKind: "file",
    memory: [],
    settings: [],
    permissions: [],
    hooks: [],
    skills: [],
    agents: [],
    mcpServers: [],
    plugins: [],
    outputStyles: [],
    workflows: [],
    sandbox: {
      enabled: off,
      autoAllowBashIfSandboxed: off,
      allowUnsandboxedCommands: off,
      filesystemDisabled: off,
      excludedCommands: [],
      filesystem: [],
      allowedDomains: [],
      deniedDomains: [],
      target: null,
    },
    effective: effective(),
    diagnostics: [],
    ...overrides,
  };
}

function rule(text: string, decision: PermissionRule["decision"], extra: Partial<PermissionRule> = {}): PermissionRule {
  const match = /^([^(]+)(?:\((.*)\))?$/.exec(text)!;
  return {
    path: SETTINGS,
    layer: "project",
    rule: text,
    tool: match[1]!,
    ...(match[2] ? { specifier: match[2] } : {}),
    decision,
    matchesFile: true,
    overridden: false,
    ...extra,
  };
}

function memory(kind: MemoryEntry["kind"], path: string, extra: Partial<MemoryEntry> = {}): MemoryEntry {
  return {
    path,
    layer: "project",
    kind,
    reason: "always loaded",
    loading: "always",
    scopedToFile: false,
    ...extra,
  };
}

describe("instructionEntries", () => {
  it("includes AGENTS.md and the managed claudeMd text, not memory", () => {
    const ctx = context({
      memory: [
        memory("inline", "/Library/managed-settings.json", { layer: "managed" }),
        memory("agents-md", `${FOLDER}/AGENTS.md`),
        memory("memory-index", `${HOME}/.claude/projects/x/memory/MEMORY.md`, { layer: "user" }),
      ],
    });
    expect(instructionEntries(ctx).map((entry) => entry.kind)).toEqual([
      "inline",
      "agents-md",
    ]);
  });

  it("names AGENTS.md in the empty state unless the mode ignores it", () => {
    expect(noInstructionsText(context(), "file")).toBe(
      "No CLAUDE.md or AGENTS.md applies to this file.",
    );
    const claudeOnly = context({
      effective: effective({
        instructionFiles: { value: "claude-md", key: "instructionFiles" },
      }),
    });
    expect(noInstructionsText(claudeOnly, "folder")).toBe(
      "No CLAUDE.md applies to this folder.",
    );
  });
});

describe("verdicts", () => {
  it("skips ignored rules", () => {
    const ctx = context({
      permissions: [
        rule("Edit(src/**)", "deny", { ignored: "allowManagedPermissionRulesOnly" }),
        rule("Edit(src/**)", "allow", { layer: "managed" }),
      ],
    });
    expect(verdictFor(ctx, "Edit")).toBe("allow");
    expect(winningRuleFor(ctx, "Edit")?.layer).toBe("managed");
    expect(matchingDenyRules(ctx)).toEqual([]);
  });

  it("lets a Read(path) deny block Edit and Write on the same path", () => {
    const allow = rule("Edit(src/**)", "allow", {
      overridden: true,
      overriddenBy: "user",
    });
    const deny = rule("Read(src/a.ts)", "deny", { layer: "user" });
    const ctx = context({ permissions: [allow, deny] });
    expect(verdictFor(ctx, "Edit")).toBe("deny");
    expect(verdictFor(ctx, "Write")).toBe("deny");
    expect(winningRuleFor(ctx, "Edit")).toBe(deny);
    expect(overridingDecisionFor(ctx.permissions, allow)).toBe("deny");
  });

  it("decides Write from Edit(path) rules, since Write(path) rules are ignored", () => {
    const ctx = context({
      permissions: [
        rule("Write(src/**)", "deny", { ignored: "Write(path) rules are never consulted" }),
        rule("Edit(src/**)", "allow"),
      ],
    });
    expect(verdictFor(ctx, "Write")).toBe("allow");
    expect(verdictFor(ctx, "Read")).toBe("ask");
  });

  it("falls back to the resolver's no-rule verdicts, and a matching rule still wins", () => {
    const defaults = [
      { tool: "Read", decision: "allow" as const, reason: "reads inside the working directories don't prompt" },
      { tool: "Edit", decision: "allow" as const, reason: "acceptEdits approves edits in the working directories" },
      { tool: "Write", decision: "allow" as const, reason: "acceptEdits approves edits in the working directories" },
    ];
    const ctx = context({ defaultVerdicts: defaults });
    expect(verdictFor(ctx, "Edit")).toBe("allow");
    expect(verdictFor(ctx, "Read")).toBe("allow");
    expect(contextMarkdown(ctx, HOME)).toContain("Edit(src/a.ts): ALLOW");

    const denied = context({ defaultVerdicts: defaults, permissions: [rule("Edit(src/**)", "deny")] });
    expect(verdictFor(denied, "Edit")).toBe("deny");
    expect(verdictFor(denied, "Write")).toBe("deny");
  });
});

describe("plugins and session", () => {
  it("counts what a plugin contributes by its name", () => {
    const base = { path: "/p", layer: "user" as const };
    const ctx = context({
      skills: [
        { ...base, name: "tools:a", shortName: "a", source: "plugin", plugin: "tools" },
        { ...base, name: "b", shortName: "b", source: "personal" },
      ],
      hooks: [
        { ...base, event: "PreToolUse", command: "x", firesOnEdit: true, source: "plugin", plugin: "tools" },
      ],
      mcpServers: [
        { ...base, name: "plugin:tools:db", transport: "stdio", state: "enabled", reason: "", plugin: "tools" },
      ],
    });
    expect(pluginContributions(ctx, "tools")).toEqual({
      rules: 0,
      skills: 1,
      agents: 0,
      hooks: 1,
      mcpServers: 1,
      outputStyles: 0,
      workflows: 0,
    });
  });

  it("lets a Grok project allow replace a user deny for the same Read rule", () => {
    const userPath = "/Users/me/.cursor/cli-config.json";
    const projectPath = `${FOLDER}/.cursor/cli.json`;
    const ctx = context({
      agent: "grok-build",
      permissions: [
        rule("Read(src/**)", "deny", {
          path: userPath,
          layer: "user",
          matchesFile: true,
          overridden: true,
          overriddenBy: "project",
        }),
        rule("Read(src/**)", "allow", {
          path: projectPath,
          layer: "project",
          matchesFile: true,
        }),
        rule("Write(src/**)", "deny", {
          path: projectPath,
          layer: "project",
          matchesFile: true,
        }),
      ],
    });
    expect(verdictFor(ctx, "Read")).toBe("allow");
    expect(verdictFor(ctx, "Edit")).toBe("ask");
    expect(verdictFor(ctx, "Write")).toBe("deny");
    expect(winningRuleFor(ctx, "Read")?.path).toBe(projectPath);
    expect(winningRuleFor(ctx, "Read")?.decision).toBe("allow");
    expect(sessionSettings(ctx).map((item) => item.label)).toEqual(["CLI mode"]);
  });

  it("keeps a Grok user deny over a project allow that names a different path", () => {
    const userPath = "/Users/me/.cursor/cli-config.json";
    const projectPath = `${FOLDER}/.cursor/cli.json`;
    const ctx = context({
      agent: "grok-build",
      file: `${FOLDER}/src/api/handler.ts`,
      permissions: [
        rule("Read(src/**)", "deny", { path: userPath, layer: "user", matchesFile: true }),
        rule("Read(src/api/**)", "allow", { path: projectPath, layer: "project", matchesFile: true }),
      ],
    });
    expect(verdictFor(ctx, "Read")).toBe("deny");
    expect(winningRuleFor(ctx, "Read")?.rule).toBe("Read(src/**)");
    expect(matchingDenyRules(ctx).map((item) => item.rule)).toEqual(["Read(src/**)"]);
    expect(explainLines(ctx, HOME)[0]?.text).not.toContain("highest-layer");
  });

  it("handles Antigravity verdicts, gemini-md instructions and empty copy", () => {
    const agyCtx = context({
      agent: "antigravity",
      memory: [
        memory("gemini-md", `${FOLDER}/GEMINI.md`),
        memory("agents-md", `${FOLDER}/AGENTS.md`),
      ],
      permissions: [
        rule("read_file(.env)", "deny", {
          tool: "read_file",
          specifier: ".env",
          matchesFile: true,
        }),
        rule("write_file(.env)", "allow", {
          tool: "write_file",
          specifier: ".env",
          matchesFile: true,
          overridden: true,
          overriddenBy: "user",
        }),
      ],
    });
    expect(instructionEntries(agyCtx)).toHaveLength(2);
    expect(verdictFor(agyCtx, "read_file")).toBe("deny");
    expect(verdictFor(agyCtx, "write_file")).toBe("deny");

    // Workspace file with no matching rule defaults to allow in Antigravity,
    // except under strict mode where it asks.
    const defaultAgy = context({
      agent: "antigravity",
      effective: effective({
        permissionMode: { value: "auto", key: "agentMode" },
        instructionFiles: { value: "gemini-md-and-agents-md", key: "instructionFiles" },
        autoMemory: { value: false, key: "autoMemory" },
        workflows: { value: false, key: "workflows" },
      }),
    });
    expect(verdictFor(defaultAgy, "read_file")).toBe("allow");
    expect(verdictFor(defaultAgy, "write_file")).toBe("allow");
    expect(noInstructionsText(defaultAgy, "file")).toBe(
      "No AGENTS.md or GEMINI.md applies to this file.",
    );
    // Antigravity sessionSettings only shows mode (no Claude autoMemory/workflows leaks).
    expect(sessionSettings(defaultAgy).map((item) => item.id)).toEqual(["permissionMode"]);
    expect(sessionSettings(defaultAgy).map((item) => item.label)).toEqual(["mode"]);

    const strictAgy = context({
      agent: "antigravity",
      effective: effective({ permissionMode: { value: "strict", key: "toolPermission" } }),
    });
    expect(verdictFor(strictAgy, "read_file")).toBe("ask");
    expect(verdictFor(strictAgy, "write_file")).toBe("ask");

    const md = contextMarkdown(defaultAgy, HOME);
    expect(md).toContain("- read_file(src/a.ts): ALLOW");
    expect(md).toContain("- write_file(src/a.ts): ALLOW");
    expect(md).not.toContain("- Edit(");
  });

  it("lists the mode always and other switches only when not default", () => {
    expect(sessionSettings(context()).map((item) => item.id)).toEqual(["permissionMode"]);
    const ctx = context({
      effective: effective({
        disableAllHooks: { value: true, key: "disableAllHooks" },
        autoMemory: { value: false, key: "autoMemoryEnabled" },
        outputStyle: { value: "terse", key: "outputStyle" },
      }),
    });
    expect(sessionSettings(ctx).map((item) => `${item.label}=${item.value}`)).toEqual([
      "mode=default",
      "output style=terse",
      "auto memory=off",
      "hooks=all disabled",
    ]);
  });

  it("words when a skill's or subagent's hook is registered", () => {
    const base = { path: "/p", layer: "project" as const, event: "Stop", command: "x", firesOnEdit: false };
    expect(hookScope({ ...base, source: "skill", owner: "deploy" })).toBe(
      "while skill deploy is running",
    );
    expect(hookScope({ ...base, source: "agent", owner: "rev", note: "as SubagentStop" })).toBe(
      "as SubagentStop",
    );
    expect(hookScope(base)).toBeNull();
  });
});

describe("summaries", () => {
  it("leaves out-of-play entries off the tool surface count", () => {
    const base = { path: "/p", layer: "project" as const };
    const ctx = context({
      skills: [
        { ...base, name: "a", shortName: "a", source: "project" },
        { ...base, name: "b", shortName: "b", source: "project", disabled: "skillOverrides" },
      ],
      mcpServers: [
        { ...base, name: "db", transport: "stdio", state: "blocked", reason: "deniedMcpServers" },
      ],
    });
    const surface = effectiveItems(ctx, HOME).find((item) =>
      item.title.startsWith("Tool surface"),
    );
    expect(surface?.title).toBe(
      "Tool surface: 1 skill, 0 subagents, 0 MCP servers (2 more shadowed, disabled or blocked)",
    );
  });

  it("exports plugins, ignored rules and blocked servers", () => {
    const ctx = context({
      permissions: [rule("Write(src/**)", "deny", { ignored: "never consulted" })],
      plugins: [
        {
          path: "/c/plugins/installed_plugins.json",
          layer: "user",
          id: "tools@market",
          name: "tools",
          origin: "marketplace",
          enabled: false,
          reason: "disabled by enabledPlugins",
        },
      ],
      mcpServers: [
        { path: "/p", layer: "managed", name: "db", transport: "stdio", state: "blocked", reason: "deniedMcpServers" },
      ],
    });
    const markdown = contextMarkdown(ctx, HOME);
    expect(markdown).toContain("(ignored: never consulted; matches this file)");
    expect(markdown).toContain("- OFF tools@market — disabled by enabledPlugins");
    expect(markdown).toContain("- MCP db blocked: deniedMcpServers");
    expect(markdown).toContain("- Write(src/a.ts): ASK");
  });
});
