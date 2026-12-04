import { describe, expect, it } from "vitest";
import type {
  EffectiveSettings,
  MemoryEntry,
  ResolvedContext,
} from "@agentpov/core";

import {
  hookScope,
  instructionEntries,
  pluginContributions,
} from "../../src/renderer/src/screens/claude-code/entries";

const HOME = "/Users/me";
const FOLDER = "/Users/me/app";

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

  it("counts Antigravity's GEMINI.md and AGENTS.md as instructions", () => {
    const agyCtx = context({
      agent: "antigravity",
      memory: [
        memory("gemini-md", `${FOLDER}/GEMINI.md`),
        memory("agents-md", `${FOLDER}/AGENTS.md`),
      ],
    });
    expect(instructionEntries(agyCtx)).toHaveLength(2);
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
