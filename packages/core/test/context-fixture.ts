/**
 * Hand-built resolved contexts for the conclusion tests: the shape a
 * provider's resolver returns, before its conclusions are drawn.
 */
import type {
  EffectiveSettings,
  MemoryEntry,
  PermissionRule,
  ResolvedContext,
} from "../src/index.js";

export const HOME = "/Users/me";
export const FOLDER = "/Users/me/app";
const SETTINGS = `${FOLDER}/.claude/settings.json`;

export function effective(overrides: Partial<EffectiveSettings> = {}): EffectiveSettings {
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

export function context<Agent extends NonNullable<ResolvedContext["agent"]>>(
  agent: Agent,
  overrides: Partial<ResolvedContext> = {},
): ResolvedContext & { agent: Agent } {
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
    agent,
  };
}

export function rule(
  text: string,
  decision: PermissionRule["decision"],
  extra: Partial<PermissionRule> = {},
): PermissionRule {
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

export function memory(
  kind: MemoryEntry["kind"],
  path: string,
  extra: Partial<MemoryEntry> = {},
): MemoryEntry {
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
