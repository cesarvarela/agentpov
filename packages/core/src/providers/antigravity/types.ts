import type {
  BaseResolveOptions,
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
 * - `gemini-md`: a `GEMINI.md` rule file
 * - `agents-md`: an `AGENTS.md` rule file
 * - `rule`: a modular `rules/*.md` file with a `trigger:` frontmatter
 * - `import`: a file pulled in by an `@[label](path)` inline include
 */
export type AntigravityMemoryKind = "gemini-md" | "agents-md" | "rule" | "import";

/**
 * How Antigravity pulls the file into context.
 *
 * - `always`: in context from the start of every session (`always_on`).
 * - `on-read`: a `glob` rule whose globs match the target.
 * - `on-demand`: a `model_decision` or `manual` rule.
 */
export type AntigravityMemoryLoading = "always" | "on-read" | "on-demand";

/** A rule or instruction file that applies to the resolved target. */
export interface AntigravityMemoryEntry extends ConfigSource {
  kind: AntigravityMemoryKind;
  /** Raw markdown content, if it was read. */
  content?: string;
  /** Size in bytes, if known. */
  bytes?: number;
  /**
   * One line saying what the file is: its frontmatter `description`, else its
   * first non-blank line after the frontmatter.
   */
  summary?: string;
  /** For a `glob` rule: the globs it declares, as written. */
  appliesToGlobs?: string[];
  /** For `import`: absolute path of the file that included it. */
  importedBy?: string;
  /** For `import`: 1-based line of the include in the parent. */
  importedAtLine?: number;
  /** Why it is in context, e.g. "always_on rule". */
  reason: string;
  /** Machine-readable form of `reason`: how the file reaches context. */
  loading: AntigravityMemoryLoading;
  /** True when it is only in context because of where the target sits (a matching `glob` rule). */
  scopedToFile: boolean;
  /** For a rule bundled in an enabled plugin: the plugin name. */
  plugin?: string;
}

/** A permission grant's decision; Antigravity reads them deny → ask → allow. */
export type AntigravityPermissionDecision = "allow" | "ask" | "deny";

/** One permission grant, e.g. `read_file(.env)` → deny. */
export interface AntigravityPermissionRule extends ConfigSource {
  /** Grant text as written, e.g. `read_file(.env)`. */
  rule: string;
  /** Action portion of the grant, e.g. `read_file`. */
  tool: string;
  /** Target inside the parentheses, e.g. `.env`. */
  specifier?: string;
  decision: AntigravityPermissionDecision;
  /** True when a `read_file` / `write_file` grant covers the resolved target. */
  matchesFile: boolean;
  /** True when a competing grant with a stronger decision overrode this one. */
  overridden: boolean;
  /** Layer of the grant that overrode this one, when overridden. */
  overriddenBy?: ConfigLayer;
  /** Set when Antigravity would drop the grant. Says why. */
  ignored?: string;
  /** Rule text of a later pattern that carves the target out of this grant. */
  carvedOutBy?: string;
}

/**
 * Where a hook was declared, when it is not a `hooks.json` in a config
 * folder (absent): `plugin` for an enabled plugin's `hooks.json`.
 */
export type AntigravityHookSource = "plugin";

/** A hook registered for some lifecycle event in a `hooks.json`. */
export interface AntigravityHookEntry extends ConfigSource {
  /** e.g. `PreToolUse`, `PostToolUse`, `SessionStart`. */
  event: string;
  /** Tool matcher the hook is scoped to, if any. */
  matcher?: string;
  /** The shell command that runs. */
  command: string;
  /** Handler `type` as written (Antigravity runs only `command`). */
  type?: string;
  timeoutSeconds?: number;
  /** True when the matcher would fire for an edit of the target. */
  firesOnEdit: boolean;
  /** Where it was declared; absent means a config folder's `hooks.json`. */
  source?: AntigravityHookSource;
  /** For `plugin` hooks: the plugin name. */
  plugin?: string;
  /** The hook's name in `hooks.json`. */
  owner?: string;
  /** The hook's name, and whether it needs workspace trust. */
  note?: string;
  /** Set when the hook is turned off (`"enabled": false`). Says why. */
  disabled?: string;
}

/**
 * Where a skill came from.
 *
 * - `personal`: a user-level folder (`~/.gemini/antigravity-cli/skills/`,
 *   `~/.gemini/skills/`, `~/.gemini/config/skills/`, `~/.agents/skills/`) or
 *   the global `skills.json`
 * - `project`: a workspace folder's `skills/` or `skills.json`, or the
 *   personal folder in a shared repo
 * - `plugin`: an enabled plugin's skills
 */
export type AntigravitySkillSource = "personal" | "project" | "plugin";

export interface AntigravitySkillEntry extends ConfigSource {
  /** Display name: frontmatter `name`, else the folder name. */
  name: string;
  /** The name collisions are decided on. */
  shortName: string;
  description?: string;
  /** Frontmatter `allowed-tools`, as a list. */
  allowedTools?: string[];
  source: AntigravitySkillSource;
  /** For `plugin`: the plugin name. */
  plugin?: string;
  /** The subdirectory a nested skill is scoped to. */
  subdir?: string;
  /** Set when a higher-priority skill of the same name wins. */
  shadowedBy?: ConfigSource;
  /** Set when Antigravity would not offer it. Says why. */
  disabled?: string;
}

/** A custom agent or subagent (`agents/<name>.md` or `agents/<name>/agent.md`). */
export interface AntigravityAgentEntry extends ConfigSource {
  name: string;
  description?: string;
  /** Frontmatter `tools`. */
  tools?: string[];
  disallowedTools?: string[];
  /** Frontmatter `model`. */
  model?: string;
  /** Frontmatter `commandExecutionPolicy`. */
  permissionMode?: string;
  maxTurns?: number;
  /** Frontmatter `skills`. */
  skills?: string[];
  /** Frontmatter `mcpServers`. */
  mcpServers?: string[];
  memory?: string;
  background?: boolean;
  effort?: string;
  isolation?: string;
  color?: string;
  /** Set when a higher-priority agent of the same name wins. */
  shadowedBy?: ConfigSource;
  /** For a plugin agent: the plugin name. */
  plugin?: string;
  /** Set when Antigravity would not offer it. Says why. */
  disabled?: string;
}

/** Whether a server in an `mcp_config.json` is on (`"disabled": true` turns it off). */
export type AntigravityMcpServerState = "enabled" | "disabled";

export interface AntigravityMcpServerEntry extends ConfigSource {
  /** Server name; `<plugin>_<server>` for a plugin's. */
  name: string;
  /** `http` for a `serverUrl` / `url`, `stdio` for a `command`. */
  transport: "stdio" | "http" | "unknown";
  /** Command and arguments (stdio) or URL (http). */
  target?: string;
  /** The transport, when it is known. */
  type?: "stdio" | "http";
  /** Environment overrides declared for a stdio server. */
  env?: Record<string, string>;
  /** Headers declared for an http server. */
  headers?: Record<string, string>;
  state: AntigravityMcpServerState;
  /** Why `state` is what it is. */
  reason: string;
  /** Absolute path of the file that decided `state`, when one did. */
  stateSource?: string;
  /** The key that decided `state`, when one did. */
  stateKey?: string;
  /** For a plugin server: the plugin name. */
  plugin?: string;
}

/**
 * Where a plugin was found: `marketplace` when its `config.json` entry names
 * a marketplace, else `directory` (a local, workspace or global plugin folder).
 */
export type AntigravityPluginOrigin = "marketplace" | "directory";

/** A plugin Antigravity knows about, enabled or not. */
export interface AntigravityPluginEntry extends ConfigSource {
  /** `<name>@<marketplace>`, or `<name>@<layer>` for a directory plugin. */
  id: string;
  /** Manifest `name`, else the folder name. */
  name: string;
  origin: AntigravityPluginOrigin;
  /** Marketplace name, for `marketplace` plugins. */
  marketplace?: string;
  /** Plugin root on disk. */
  root?: string;
  version?: string;
  description?: string;
  enabled: boolean;
  /** The on/off switch is not in the files this row was read from. */
  uncertain?: boolean;
  /** Why `enabled` is what it is. */
  reason: string;
  /** The file that decided `enabled`, when one did. */
  stateSource?: string;
}

/**
 * A single setting's effective value and where it came from. `source` is
 * absent when nothing set it and `value` is the default.
 */
export interface AntigravityEffectiveValue<T> {
  value: T;
  /** Settings key the value is read from. */
  key: string;
  source?: ConfigSource;
  /** Anything non-obvious about how the value was decided. */
  note?: string;
}

/** Which instruction files Antigravity loads: `GEMINI.md` and `AGENTS.md`. */
export type AntigravityInstructionFilesMode = "gemini-md-and-agents-md";

/** Session-wide switches, in the same shape the other screens read. */
export interface AntigravityEffectiveSettings {
  /** The permission preset or CLI mode (`toolPermission`, `agentMode`, `permissionPreset`). */
  permissionMode: AntigravityEffectiveValue<string>;
  outputStyle: AntigravityEffectiveValue<string>;
  instructionFiles: AntigravityEffectiveValue<AntigravityInstructionFilesMode>;
  autoMemory: AntigravityEffectiveValue<boolean>;
  disableAllHooks: AntigravityEffectiveValue<boolean>;
  allowManagedHooksOnly: AntigravityEffectiveValue<boolean>;
  workflows: AntigravityEffectiveValue<boolean>;
}

/** Which terminal-sandbox path list an entry comes from. */
export type AntigravitySandboxPathKind = "allowWrite" | "denyWrite" | "allowRead" | "denyRead";

/** One path a `read_file` / `write_file` grant feeds into the terminal sandbox. */
export interface AntigravitySandboxPathRule extends ConfigSource {
  kind: AntigravitySandboxPathKind;
  /** The grant's specifier, as written. */
  pattern: string;
  /** Absolute form. */
  resolved: string;
  /** True when it covers the resolved target. */
  matchesTarget: boolean;
  /** The grant it comes from, e.g. `read_file(.env)`. */
  fromPermission?: string;
  fromCredentials?: "deny" | "mask";
  /** Set when the entry is dropped. Says why. */
  ignored?: string;
}

/** A value a grant adds to a terminal-sandbox list, with the file that added it. */
export interface AntigravitySandboxListItem extends ConfigSource {
  value: string;
  /** The grant it comes from, e.g. `read_url(example.com)`. */
  fromPermission?: string;
  /** Set when the value is dropped. Says why. */
  ignored?: string;
}

/** The terminal sandbox. */
export interface AntigravitySandboxSummary {
  enabled: AntigravityEffectiveValue<boolean>;
  autoAllowBashIfSandboxed: AntigravityEffectiveValue<boolean>;
  allowUnsandboxedCommands: AntigravityEffectiveValue<boolean>;
  filesystemDisabled: AntigravityEffectiveValue<boolean>;
  /** `unsandboxed(...)` allow grants. */
  excludedCommands: AntigravitySandboxListItem[];
  filesystem: AntigravitySandboxPathRule[];
  /** `read_url(...)` allow grants. */
  allowedDomains: AntigravitySandboxListItem[];
  /** `read_url(...)` deny grants. */
  deniedDomains: AntigravitySandboxListItem[];
  /** What a sandboxed command could do to the target. `null` when the sandbox is off. */
  target: {
    read: "allowed" | "denied";
    write: "allowed" | "denied";
    /** One line naming the grant or default that decided each. */
    reason: string;
  } | null;
}

/** A settings or config file read, with its parsed body. */
export interface AntigravitySettingsEntry extends ConfigSource {
  /** Parsed JSON body of the file. */
  values: Record<string, unknown>;
}

/** What `resolveAgentContext` returns for Antigravity. */
export interface AntigravityContext {
  agent: "antigravity";
  /** Absolute path of the project folder the resolution ran against. */
  folder: string;
  /** Absolute path of the resolved target (a directory when `targetKind` is `"directory"`). */
  file: string;
  targetKind: TargetKind;
  memory: AntigravityMemoryEntry[];
  settings: AntigravitySettingsEntry[];
  permissions: AntigravityPermissionRule[];
  hooks: AntigravityHookEntry[];
  skills: AntigravitySkillEntry[];
  agents: AntigravityAgentEntry[];
  mcpServers: AntigravityMcpServerEntry[];
  plugins: AntigravityPluginEntry[];
  /** Antigravity has no output styles: always empty. */
  outputStyles: never[];
  /** Antigravity has no saved workflows: always empty. */
  workflows: never[];
  sandbox: AntigravitySandboxSummary;
  effective: AntigravityEffectiveSettings;
  /** Not modelled for Antigravity: always absent. */
  defaultVerdicts?: never;
  /** Non-fatal problems hit while resolving (unreadable file, bad JSON, ...). */
  diagnostics: string[];
  /** What the context screen shows, decided by `conclusions.ts`. */
  conclusions: AntigravityConclusions;
}

export interface AntigravityResolveOptions extends BaseResolveOptions {
  /**
   * Replaces `~/.gemini/config` (and the CLI settings under it); relative to
   * the folder when not absolute.
   */
  configDir?: string;
  /**
   * OS username for `{user}` expansion in `.gemini/config.json`
   * `personal_customization_dir`.
   */
  user?: string;
}

/**
 * What Antigravity's context screen shows that depends on its rules, decided by
 * `conclusions.ts` from the resolved context.
 * Antigravity has no instruction-files setting and no memory files.
 */
export interface AntigravityConclusions {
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
   * entry on top of what the project root loads (never: Antigravity loads nothing because of where the target sits below the workspace), so the folder view
   * lists it under "added by this folder". Always false for a file target
   * and for the project root.
   */
  addedByFolder: boolean[];
  /** Session-wide switches shown under the target's name. */
  sessionChips: SessionChip[];
  sandbox: SandboxText;
  /** Whether the Memory panel shows when there is no memory file. */
  showEmptyMemory: false;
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
    /** The note beside an AGENTS.md instruction row (its reason is the tooltip). */
    agentsMdNote: string;
  };
}
