/**
 * Hand-built resolved contexts for the conclusion tests: the shape a
 * provider's resolver returns, before its conclusions are drawn.
 */
import type {
  AntigravityContext,
  AntigravityEffectiveSettings,
  EffectiveSettings,
  GrokBuildContext,
  GrokBuildEffectiveSettings,
  MemoryEntry,
  PermissionRule,
  ResolvedContext,
} from "../src/index.js";

/** Antigravity's resolved context, before its conclusions are drawn. */
type AntigravityResolved = Omit<AntigravityContext, "conclusions">;
/** Grok Build's resolved context, before its conclusions are drawn. */
type GrokBuildResolved = Omit<GrokBuildContext, "conclusions">;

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

/** `effective()`, with the instruction files Grok Build always loads. */
function grokBuildEffective(): GrokBuildEffectiveSettings {
  const { instructionFiles, ...shared } = effective();
  return { ...shared, instructionFiles: { ...instructionFiles, value: "claude-md-or-agents-md" } };
}

export function context(
  agent: "antigravity",
  overrides?: Partial<AntigravityResolved>,
): AntigravityResolved;
export function context(
  agent: "grok-build",
  overrides?: Partial<GrokBuildResolved>,
): GrokBuildResolved;
export function context(
  agent: "claude-code",
  overrides?: Partial<ResolvedContext>,
): ResolvedContext & { agent: "claude-code" };
export function context(
  agent: "claude-code" | "antigravity" | "grok-build",
  overrides:
    | Partial<ResolvedContext>
    | Partial<AntigravityResolved>
    | Partial<GrokBuildResolved> = {},
): ResolvedContext | AntigravityResolved | GrokBuildResolved {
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
  // The overloads pair each agent with its own overrides.
  if (agent === "antigravity") {
    const own = overrides as Partial<AntigravityResolved>;
    return { ...base, effective: antigravityEffective(), ...own, agent };
  }
  if (agent === "grok-build") {
    const own = overrides as Partial<GrokBuildResolved>;
    return { ...base, effective: grokBuildEffective(), ...own, agent };
  }
  const own = overrides as Partial<ResolvedContext>;
  return { ...base, effective: effective(), ...own, agent };
}

export function rule<Decision extends PermissionRule["decision"]>(
  text: string,
  decision: Decision,
  extra: Partial<Omit<PermissionRule, "decision">> = {},
): PermissionRule & { decision: Decision } {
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
