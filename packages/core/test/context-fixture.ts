/**
 * Hand-built resolved contexts for the conclusion tests: the shape a
 * provider's resolver returns, before its conclusions are drawn.
 */
import type {
  AntigravityContext,
  AntigravityEffectiveSettings,
  EffectiveSettings,
  MemoryEntry,
  PermissionRule,
  ResolvedContext,
} from "../src/index.js";

/** Antigravity's resolved context, before its conclusions are drawn. */
type AntigravityResolved = Omit<AntigravityContext, "conclusions">;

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

/** `effective()`, with the instruction files Antigravity always loads. */
export function antigravityEffective(
  overrides: Partial<AntigravityEffectiveSettings> = {},
): AntigravityEffectiveSettings {
  const { instructionFiles: _claudeOnly, ...shared } = effective();
  return {
    ...shared,
    instructionFiles: { value: "gemini-md-and-agents-md", key: "instructionFiles" },
    ...overrides,
  };
}

export function context(
  agent: "antigravity",
  overrides?: Partial<AntigravityResolved>,
): AntigravityResolved;
export function context<Agent extends "claude-code" | "grok-build">(
  agent: Agent,
  overrides?: Partial<ResolvedContext>,
): ResolvedContext & { agent: Agent };
export function context(
  agent: NonNullable<ResolvedContext["agent"]>,
  overrides: Partial<ResolvedContext> | Partial<AntigravityResolved> = {},
): ResolvedContext | AntigravityResolved {
  const off = { value: false, key: "sandbox.enabled" };
  const base = {
    folder: FOLDER,
    file: `${FOLDER}/src/a.ts`,
    targetKind: "file" as const,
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
    diagnostics: [],
  };
  if (agent === "antigravity") {
    return { ...base, effective: antigravityEffective(), ...overrides, agent };
  }
  return { ...base, effective: effective(), ...overrides, agent };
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
