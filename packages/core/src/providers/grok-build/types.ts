import type {
  ConfigLayer,
  ConfigSource,
  RuleNote,
  RuleRef,
  SandboxText,
  SessionChip,
  TargetKind,
  VerdictRow,
} from "../../kernel/types.js";

/**
 * What an instruction entry is.
 *
 * - `agents-md`: an `AGENTS.md` in the target's directory or an ancestor
 * - `rule`: a `.cursor/rules/**\/*.mdc` file, or a rule a local plugin ships
 */
export type GrokBuildMemoryKind = "agents-md" | "rule";

/**
 * How the Agents Window pulls the file into context.
 *
 * - `always`: every session (`alwaysApply`, `AGENTS.md`).
 * - `on-read`: a rule whose `globs` match the target.
 * - `on-demand`: a rule the agent pulls in by its description, or by `@`-mention.
 */
export type GrokBuildMemoryLoading = "always" | "on-read" | "on-demand";

/** An `AGENTS.md` or rule that applies to the resolved target. */
export interface GrokBuildMemoryEntry extends ConfigSource {
  kind: GrokBuildMemoryKind;
  /** Raw markdown content, if it was read. */
  content?: string;
  /** Size in bytes, if known. */
  bytes?: number;
  /**
   * One line saying what the file is: its frontmatter `description`, else its
   * first non-blank line after the frontmatter.
   */
  summary?: string;
  /** For a glob rule: its `globs`, as written. */
  appliesToGlobs?: string[];
  importedBy?: string;
  importedAtLine?: number;
  /** Why it is in context, e.g. "always applied". */
  reason: string;
  /** Machine-readable form of `reason`: how the file reaches context. */
  loading: GrokBuildMemoryLoading;
  /**
   * True when it is only in context because of where the target sits: a
   * nested `AGENTS.md` or rule, or a matching glob rule.
   */
  scopedToFile: boolean;
  /** For a rule shipped by a local plugin: the plugin name. */
  plugin?: string;
}

/** A CLI permission's decision: `permissions.allow` or `permissions.deny`. */
export type GrokBuildPermissionDecision = "allow" | "deny";

/** One CLI permission, e.g. `Read(src/**)` → deny. */
export interface GrokBuildPermissionRule extends ConfigSource {
  /** Rule text as written, e.g. `Read(.env)`. */
  rule: string;
  /** Tool name portion of the rule, e.g. `Read`. */
  tool: string;
  /** Specifier inside the parentheses, if any. */
  specifier?: string;
  decision: GrokBuildPermissionDecision;
  /** True when a `Read` / `Write` rule's specifier matches the target. */
  matchesFile: boolean;
  /** True when a project rule for the same tool and specifier replaced it. */
  overridden: boolean;
  /** Layer of the rule that replaced this one, when overridden. */
  overriddenBy?: ConfigLayer;
  /** Set when the rule is dropped. Says why. */
  ignored?: string;
  /** Rule text of a later pattern that carves the target out of this rule. */
  carvedOutBy?: string;
}

/**
 * Where a hook was declared.
 *
 * - `settings`: a `hooks.json` (managed, project `.cursor/` or `~/.cursor/`)
 * - `plugin`: a local plugin's hooks file or manifest `hooks`
 */
export type GrokBuildHookSource = "settings" | "plugin";

/** A hook registered for some lifecycle event. */
export interface GrokBuildHookEntry extends ConfigSource {
  /** e.g. `preToolUse`, `afterFileEdit`. */
  event: string;
  /** Tool matcher the hook is scoped to, if any. */
  matcher?: string;
  /** What runs: the shell command, or the prompt text for a prompt hook. */
  command: string;
  /** Handler `type` as written, else `prompt` for a prompt-only handler. */
  type?: string;
  timeoutSeconds?: number;
  /** True when the hook would fire for an edit of the target. */
  firesOnEdit: boolean;
  /** Where it was declared. */
  source?: GrokBuildHookSource;
  /** For `plugin` hooks: the plugin name. */
  plugin?: string;
  owner?: string;
  /** Handler flags worth showing, e.g. "fails closed", "model …". */
  note?: string;
  /** Set when the hook would not run. Says why. */
  disabled?: string;
}

/**
 * Where a skill came from.
 *
 * - `personal`: a user-level `skills/` folder (`~/.cursor`, `~/.agents`,
 *   `~/.claude`, `~/.codex`)
 * - `managed`: `~/.cursor/skills-cursor/`
 * - `project`: a `skills/` folder at the project root
 * - `nested`: a `skills/` folder below the project root
 * - `plugin`: a local plugin's skills
 * - `command`: a `commands/` file (user, project or a plugin's)
 */
export type GrokBuildSkillSource =
  | "personal"
  | "managed"
  | "project"
  | "nested"
  | "plugin"
  | "command";

export interface GrokBuildSkillEntry extends ConfigSource {
  /** Display name: frontmatter `name`, else the folder (or command file) name. */
  name: string;
  /** The folder (or command file) name; collisions are decided on this. */
  shortName: string;
  description?: string;
  allowedTools?: string[];
  source: GrokBuildSkillSource;
  /** For a plugin's skill or command: the plugin name. */
  plugin?: string;
  /** For `nested`: the subdirectory, relative to the project root. */
  subdir?: string;
  /** Set when a higher-precedence skill of the same `shortName` wins. */
  shadowedBy?: ConfigSource;
  /** Set when it is not surfaced for this target (scoped elsewhere, `paths` miss). Says why. */
  disabled?: string;
}

/** A subagent (`agents/*.md`). */
export interface GrokBuildAgentEntry extends ConfigSource {
  name: string;
  description?: string;
  tools?: string[];
  disallowedTools?: string[];
  /** Frontmatter `model`. */
  model?: string;
  permissionMode?: string;
  maxTurns?: number;
  skills?: string[];
  mcpServers?: string[];
  memory?: string;
  /** Frontmatter `is_background`. */
  background?: boolean;
  effort?: string;
  isolation?: string;
  color?: string;
  /** Set when a higher-precedence subagent of the same name wins. */
  shadowedBy?: ConfigSource;
  /** For a plugin's subagent: the plugin name. */
  plugin?: string;
  /** Set when it is not surfaced for this target (scoped elsewhere). Says why. */
  disabled?: string;
}

/** Whether a server in an `mcp.json` is on (`"disabled": true` turns it off). */
export type GrokBuildMcpServerState = "enabled" | "disabled";

export interface GrokBuildMcpServerEntry extends ConfigSource {
  name: string;
  transport: "stdio" | "http" | "sse" | "unknown";
  /** Command and arguments (stdio) or URL (http/sse). */
  target?: string;
  /** The declared or inferred transport, when known. */
  type?: "stdio" | "http" | "sse";
  /** Environment overrides declared for a stdio server. */
  env?: Record<string, string>;
  /** Headers declared for an http/sse server. */
  headers?: Record<string, string>;
  state: GrokBuildMcpServerState;
  /** Why `state` is what it is. */
  reason: string;
  stateSource?: string;
  stateKey?: string;
  /** For a plugin server: the plugin name. */
  plugin?: string;
}

/** Where a plugin was found: a local plugin folder (`~/.cursor/plugins/local/`). */
export type GrokBuildPluginOrigin = "directory";

/** A local plugin. */
export interface GrokBuildPluginEntry extends ConfigSource {
  /** `<name>@directory`. */
  id: string;
  /** Manifest `name`, else the folder name. */
  name: string;
  origin: GrokBuildPluginOrigin;
  marketplace?: string;
  /** Plugin root on disk. */
  root?: string;
  version?: string;
  description?: string;
  enabled: boolean;
  /**
   * The on/off switch is not in the files this row was read from (the local
   * plugin import switch is not on disk).
   */
  uncertain?: boolean;
  /** Why `enabled` is what it is. */
  reason: string;
  stateSource?: string;
}

/**
 * A single setting's effective value and where it came from. `source` is
 * absent when nothing set it and `value` is the default.
 */
export interface GrokBuildEffectiveValue<T> {
  value: T;
  /** Settings key the value is read from. */
  key: string;
  source?: ConfigSource;
  /** Anything non-obvious about how the value was decided. */
  note?: string;
}

/** Which instruction files the Agents Window loads. */
export type GrokBuildInstructionFilesMode = "claude-md-or-agents-md";

/** Session-wide switches, in the same shape the other screens read. */
export interface GrokBuildEffectiveSettings {
  /** The CLI config's `approvalMode`. */
  permissionMode: GrokBuildEffectiveValue<string>;
  outputStyle: GrokBuildEffectiveValue<string>;
  instructionFiles: GrokBuildEffectiveValue<GrokBuildInstructionFilesMode>;
  autoMemory: GrokBuildEffectiveValue<boolean>;
  disableAllHooks: GrokBuildEffectiveValue<boolean>;
  allowManagedHooksOnly: GrokBuildEffectiveValue<boolean>;
  workflows: GrokBuildEffectiveValue<boolean>;
}

/**
 * The CLI sandbox (`sandbox.mode`). Only its on/off state is read; the path,
 * domain and command lists are always empty and there is no target verdict.
 */
export interface GrokBuildSandboxSummary {
  enabled: GrokBuildEffectiveValue<boolean>;
  autoAllowBashIfSandboxed: GrokBuildEffectiveValue<boolean>;
  allowUnsandboxedCommands: GrokBuildEffectiveValue<boolean>;
  filesystemDisabled: GrokBuildEffectiveValue<boolean>;
  excludedCommands: never[];
  filesystem: never[];
  allowedDomains: never[];
  deniedDomains: never[];
  target: null;
}

/** A CLI config file read, with its parsed body. */
export interface GrokBuildSettingsEntry extends ConfigSource {
  /** Parsed JSON body of the file. */
  values: Record<string, unknown>;
}

/** What `resolveAgentContext` returns for Grok Build. */
export interface GrokBuildContext {
  agent: "grok-build";
  /** Absolute path of the project folder the resolution ran against. */
  folder: string;
  /** Absolute path of the resolved target (a directory when `targetKind` is `"directory"`). */
  file: string;
  targetKind: TargetKind;
  memory: GrokBuildMemoryEntry[];
  settings: GrokBuildSettingsEntry[];
  permissions: GrokBuildPermissionRule[];
  hooks: GrokBuildHookEntry[];
  skills: GrokBuildSkillEntry[];
  agents: GrokBuildAgentEntry[];
  mcpServers: GrokBuildMcpServerEntry[];
  plugins: GrokBuildPluginEntry[];
  /** Grok Build has no output styles: always empty. */
  outputStyles: never[];
  /** Grok Build has no saved workflows: always empty. */
  workflows: never[];
  sandbox: GrokBuildSandboxSummary;
  effective: GrokBuildEffectiveSettings;
  /** Not modelled for Grok Build: always absent. */
  defaultVerdicts?: never;
  /** Non-fatal problems hit while resolving (unreadable file, bad JSON, ...). */
  diagnostics: string[];
  /** What the context screen shows, decided by `conclusions.ts`. */
  conclusions: GrokBuildConclusions;
}

/**
 * What Grok Build's context screen shows that depends on its rules, decided by
 * `conclusions.ts` from the resolved context.
 * Grok Build has no instruction-files setting, and its sandbox panel has
 * no switches of its own.
 */
export interface GrokBuildConclusions {
  /** File verdict rows, in display order. */
  verdicts: VerdictRow[];
  /**
   * Deny rows shown after the verdicts: deny rules that still hit the target
   * (live, not overridden) and are not already the rule behind one of
   * `verdicts` (the same file, layer and rule text).
   */
  denyRules: RuleRef[];
  /** The note beside each permission rule: one per `permissions` entry, same order. */
  ruleNotes: RuleNote[];
  /**
   * One per `permissions` entry, same order: the rule aims at the target
   * folder itself rather than at the whole project, so the folder view lists
   * it under "this folder". Always false for a file target and for the
   * project root.
   */
  ruleAimsAtFolder: boolean[];
  /**
   * One per `memory` entry, same order: the selected folder itself adds this
   * entry on top of what the project root loads (a nested `AGENTS.md` or `.cursor/rules` file loaded from a directory at or under the folder), so the folder view
   * lists it under "added by this folder". Always false for a file target
   * and for the project root.
   */
  addedByFolder: boolean[];
  /** Session-wide switches shown under the target's name. */
  sessionChips: SessionChip[];
  sandbox: Omit<SandboxText, "flags"> & { flags: [] };
  /** Whether the Memory panel shows when there is no memory file. */
  showEmptyMemory: true;
  text: {
    /** Empty Instructions panel, for a file target and for a folder target. */
    noInstructions: { file: string; folder: string };
    /** Tooltip of the trust chip. */
    trust: string;
    /** The line under the project root's name. */
    folderIntro: string;
    /** Note of the file view's Hooks panel: which hooks are listed. */
    editHooks: string;
    /** Empty file-view Hooks panel. */
    noEditHooks: string;
  };
}
