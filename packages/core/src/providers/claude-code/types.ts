import type {
  ConfigLayer,
  ConfigSource,
  FileSystemReader,
  RuleNote,
  RuleRef,
  SandboxText,
  SessionChip,
  SettingRowConclusion,
  TargetKind,
  VerdictRow,
} from "../../kernel/types.js";

export type MemoryKind =
  | "claude-md"
  /**
   * An `AGENTS.md` / `.claude/AGENTS.md` / `.agents/AGENTS.md` read directly,
   * not through an `@import`.
   */
  | "agents-md"
  /** Text from the managed `claudeMd` setting; `path` is the settings file. */
  | "inline"
  /** A `.claude/rules/*.md` or `.agents/rules/*.md` file. */
  | "rule"
  | "import"
  | "memory-index"
  | "memory-file";

/**
 * How Claude Code pulls the file into context.
 *
 * - `always`: in context from the start of every session.
 * - `on-read`: pulled in when a file at or under its directory is read.
 * - `on-demand`: only recalled when something asks for it.
 */
export type MemoryLoading = "always" | "on-read" | "on-demand";

/** Where an `AGENTS.md` stands to CLAUDE.md (see `MemoryEntry.agentsMd`). */
export type AgentsMdPlacement = "instead-of-claude-md" | "after-claude-md";

/** A CLAUDE.md / memory file that applies to the resolved target. */
export interface MemoryEntry extends ConfigSource {
  kind: MemoryKind;
  /** Raw markdown content, if it was read. */
  content?: string;
  /** Size in bytes, if known. */
  bytes?: number;
  /**
   * One line saying what the file is: its frontmatter `description`, else its
   * first non-blank line after the frontmatter.
   */
  summary?: string;
  /**
   * For `rule`: the `paths:` globs it declares, as written (project-relative,
   * before brace expansion). Absent when the rule always loads.
   */
  appliesToGlobs?: string[];
  /** For `import`: absolute path of the CLAUDE.md, AGENTS.md or rule that imported it. */
  importedBy?: string;
  /** For `import`: 1-based line of the `@path` reference in the parent. */
  importedAtLine?: number;
  /**
   * For `agents-md`: how it stands to CLAUDE.md. `instead-of-claude-md` for
   * one read at launch because no CLAUDE.md loads (`claude-md-or-agents-md`);
   * `after-claude-md` for one read after the CLAUDE.md files
   * (`claude-md-and-agents-md`, at launch or in a nested folder). Absent for
   * a nested AGENTS.md read because that folder has no CLAUDE.md.
   */
  agentsMd?: AgentsMdPlacement;
  /** Why it is in context, e.g. "always loaded", "loaded when this file is read". */
  reason: string;
  /** Machine-readable form of `reason`: how the file reaches context. */
  loading: MemoryLoading;
  /**
   * True when it is only in context because of where the target sits: a
   * `CLAUDE.md` in the target's own directory chain rather than a layer that
   * always loads.
   */
  scopedToFile: boolean;
  /** For a rule bundled in an enabled plugin: the plugin name. */
  plugin?: string;
}

export type PermissionDecision = "allow" | "ask" | "deny";

/** One permission rule, e.g. `Bash(git push:*)` → deny. */
export interface PermissionRule extends ConfigSource {
  /** Rule text as written in settings, e.g. `Read(./.env)`. */
  rule: string;
  /** Tool name portion of the rule, e.g. `Read`. */
  tool: string;
  /** Specifier inside the parentheses, if any, e.g. `./.env`. */
  specifier?: string;
  decision: PermissionDecision;
  /**
   * True when this rule hits the resolved target: for a file, its specifier
   * matches the file's path; for a directory, the specifier could cover
   * something at or below that directory (not necessarily all of it, so two
   * rules that both hit a directory may cover different paths inside it).
   */
  matchesFile: boolean;
  /**
   * True when a rule with a stronger decision (deny > ask > allow) decides
   * every call this one would match on the target. For a file, both hit the
   * file; for a directory, the stronger rule covers everything this one
   * covers inside it (a bare tool rule, a rule covering the whole folder, or
   * one whose scope contains this rule's). Rules that don't both hit the
   * target fall back to identical rule text.
   */
  overridden: boolean;
  /** Layer of the overriding rule from the highest layer, when overridden. */
  overriddenBy?: ConfigLayer;
  /** Strongest decision among the rules that override this one, when overridden. */
  overriddenByDecision?: PermissionDecision;
  /**
   * Set when Claude Code drops the rule entirely, e.g. a non-managed rule
   * under managed `allowManagedPermissionRulesOnly`, or a `Write(path)` rule
   * Claude Code never consults. Says why. An ignored rule never overrides
   * another and is never marked overridden; `matchesFile` still says whether
   * its specifier would hit the target.
   */
  ignored?: string;
  /**
   * Rule text of the later `!` deny/ask pattern in the same list that carves
   * the target out of this rule (gitignore negation). `matchesFile` is false
   * when set.
   */
  carvedOutBy?: string;
}

/**
 * Where a hook was declared.
 *
 * - `settings`: a settings file's `hooks` key (`path` is the settings file)
 * - `plugin`: an enabled plugin's `hooks/hooks.json` or manifest `hooks`
 * - `skill`: a skill's frontmatter `hooks:`; active once the skill is invoked
 * - `agent`: a subagent's frontmatter `hooks:`; active only while it runs
 */
export type HookSource = "settings" | "plugin" | "skill" | "agent";

/** A hook registered for some lifecycle event. */
export interface HookEntry extends ConfigSource {
  /** e.g. `PreToolUse`, `PostToolUse`, `SessionStart`. */
  event: string;
  /** Tool matcher the hook is scoped to, if any, e.g. `Edit|Write`. */
  matcher?: string;
  /**
   * What runs: the shell command for `command` hooks, the URL for `http`
   * hooks, the prompt text for `prompt`/`agent` hooks.
   */
  command: string;
  /** Handler `type` as written: `command`, `http`, `prompt`, `agent`, ... */
  type?: string;
  timeoutSeconds?: number;
  /** True when the matcher would fire for an Edit/Write of the target. */
  firesOnEdit: boolean;
  /** Where it was declared; absent means `settings`. */
  source?: HookSource;
  /** For `plugin` hooks: the plugin name. */
  plugin?: string;
  /** For `skill` / `agent` hooks: the skill or subagent that declares it. */
  owner?: string;
  /**
   * When it is registered, for hooks that aren't always on: a skill's hooks
   * once the skill is invoked, a subagent's only while it runs (and a `Stop`
   * written there is registered as `SubagentStop`).
   */
  note?: string;
  /**
   * Set when Claude Code would not run it (`disableAllHooks`,
   * `allowManagedHooksOnly`, `strictPluginOnlyCustomization`, ...). Says why.
   */
  disabled?: string;
}

/**
 * Where a skill came from.
 *
 * - `managed`: `.claude/skills/<name>/SKILL.md` inside the managed settings
 *   directory (enterprise skills)
 * - `personal`: `~/.claude/skills/<name>/SKILL.md`
 * - `synced`: `~/.claude/skills/synced/<id>/<name>/SKILL.md`, synced from
 *   claude.ai; loads like a personal skill.
 * - `project`: `.claude/skills/<name>/SKILL.md` in the project folder or any
 *   folder above it up to the git root
 * - `nested`: `<subdir>/.claude/skills/<name>/SKILL.md` for a directory below
 *   the project root; loads once Claude touches a file there.
 * - `plugin`: `~/.claude/plugins/**​/<plugin>/skills/<name>/SKILL.md`, or a
 *   plugin kept in `~/.claude/skills/<dir>` (one with `.claude-plugin/plugin.json`)
 * - `command`: a legacy `.claude/commands/<name>.md`, user or project
 */
export type SkillSource =
  | "managed"
  | "personal"
  | "synced"
  | "project"
  | "nested"
  | "plugin"
  | "command";

/** The file that won a name collision, and the layer it came from. */
export type ShadowedBy = ConfigSource;

export interface SkillEntry extends ConfigSource {
  /** Display name: frontmatter `name`, namespaced for plugin/nested skills. */
  name: string;
  /**
   * The name the skill is invoked by, before namespacing — the skill's own
   * directory name. Docs: for personal and project skills the command name
   * comes from the directory, and frontmatter `name` is only a display label.
   * Collisions are decided on this.
   */
  shortName: string;
  description?: string;
  /** Frontmatter `allowed-tools`, as a list (comma/space string or YAML list). */
  allowedTools?: string[];
  source: SkillSource;
  /** For `plugin`: the plugin directory name used as the namespace. */
  plugin?: string;
  /** For `nested`: the subdirectory, relative to the project root. */
  subdir?: string;
  /**
   * Set when a higher-precedence skill of the same `shortName` wins, so the UI
   * can strike this one through. Precedence: enterprise/managed > personal >
   * project > bundled.
   */
  shadowedBy?: ShadowedBy;
  /**
   * Set when Claude Code would not offer it at all (`skillOverrides`,
   * `strictPluginOnlyCustomization`, ...). Says why.
   */
  disabled?: string;
}

export interface AgentEntry extends ConfigSource {
  name: string;
  description?: string;
  /** Frontmatter `tools` (comma-separated string or YAML list). */
  tools?: string[];
  /** Frontmatter `disallowedTools`. */
  disallowedTools?: string[];
  /** `sonnet`, `opus`, `haiku`, `fable`, a full model id, or `inherit`. */
  model?: string;
  /** `default`, `acceptEdits`, `auto`, `dontAsk`, `bypassPermissions`, `plan`, `manual`. */
  permissionMode?: string;
  maxTurns?: number;
  /** Skills preloaded into the subagent at startup. */
  skills?: string[];
  /** MCP servers exposed to the subagent. */
  mcpServers?: string[];
  /** Persistent memory scope: `user`, `project`, or `local`. */
  memory?: string;
  background?: boolean;
  /** `low`, `medium`, `high`, `xhigh`, `max`. */
  effort?: string;
  /** e.g. `worktree`. */
  isolation?: string;
  color?: string;
  /**
   * Set when a higher-precedence subagent of the same name wins. Docs:
   * `.claude/agents/` (project) outranks `~/.claude/agents/` (user).
   */
  shadowedBy?: ShadowedBy;
  /** For a plugin subagent: the plugin name (its namespace). */
  plugin?: string;
  /** Set when Claude Code would not offer it (`strictPluginOnlyCustomization`, ...). Says why. */
  disabled?: string;
}

/**
 * Whether Claude Code would actually expose a `.mcp.json` server.
 *
 * - `enabled`: approved, via `enableAllProjectMcpServers` or
 *   `enabledMcpjsonServers` (or it comes from user config, always enabled).
 * - `disabled`: listed in `disabledMcpjsonServers` in some layer.
 * - `unapproved`: nothing approved it, so the CLI would prompt on first run.
 * - `blocked`: managed policy keeps it out whatever the approval says
 *   (`managed-mcp.json` exclusive control, `deniedMcpServers`,
 *   `allowedMcpServers`, `strictPluginOnlyCustomization`).
 */
export type McpServerState = "enabled" | "disabled" | "unapproved" | "blocked";

export interface McpServerEntry extends ConfigSource {
  name: string;
  transport: "stdio" | "http" | "sse" | "unknown";
  /** Command (stdio) or URL (http/sse). */
  target?: string;
  /** The declared `type` field, when the entry has one. */
  type?: "stdio" | "http" | "sse";
  /** Environment overrides declared for a stdio server. */
  env?: Record<string, string>;
  /** Headers declared for an http/sse server. */
  headers?: Record<string, string>;
  state: McpServerState;
  /** Why `state` is what it is, naming the settings file and key that decided. */
  reason: string;
  /** Absolute path of the settings file that decided `state`, when one did. */
  stateSource?: string;
  /** The settings key that decided `state`, when one did. */
  stateKey?: string;
  /** For a plugin server: the plugin name. Its display `name` is `plugin:<plugin>:<server>`. */
  plugin?: string;
}

/**
 * Where a plugin was found. The id is `<name>@<origin>`, where origin is the
 * marketplace name for `marketplace` plugins, and `skills-dir` or `synced`
 * for Claude Code's other origins.
 */
export type PluginOrigin = "marketplace" | "skills-dir" | "synced";

/** A plugin Claude Code knows about, enabled or not. */
export interface PluginEntry extends ConfigSource {
  /** `<name>@<marketplace>`, `<name>@skills-dir` or `<name>@synced`. */
  id: string;
  /** Namespace its components use: the manifest `name`, else the id's name part. */
  name: string;
  origin: PluginOrigin;
  /** Marketplace name, for `marketplace` plugins. */
  marketplace?: string;
  /** Plugin root on disk (`${CLAUDE_PLUGIN_ROOT}`), when it was found. */
  root?: string;
  version?: string;
  description?: string;
  enabled: boolean;
  /**
   * The on/off switch is not in the files this row was read from. The row
   * stays listed, and the UI says activation is unknown instead of treating
   * `enabled` as a confirmed session state.
   */
  uncertain?: boolean;
  /** Why `enabled` is what it is, naming the settings file or manifest key. */
  reason: string;
  /** Settings file whose `enabledPlugins` entry decided it, when one did. */
  stateSource?: string;
}

/** An output style (`.claude/output-styles/*.md` or a plugin's). */
export interface OutputStyleEntry extends ConfigSource {
  /** Frontmatter `name`, else the file name; `<plugin>:<name>` for plugins. */
  name: string;
  description?: string;
  /** Frontmatter `keep-coding-instructions`. */
  keepCodingInstructions?: boolean;
  /** For a plugin style: the plugin name. */
  plugin?: string;
  /** Frontmatter `force-for-plugin` (plugins only): applies whatever `outputStyle` says. */
  forceForPlugin?: boolean;
  /** True for the style the session would use. */
  active: boolean;
  /** Set when a closer or higher-precedence style of the same name wins. */
  shadowedBy?: ShadowedBy;
}

/** A saved workflow (`.claude/workflows/*.js` or a plugin's `workflows/`). */
export interface WorkflowEntry extends ConfigSource {
  /** `meta.name`, else the file name; `<plugin>:<name>` for plugins. */
  name: string;
  description?: string;
  plugin?: string;
  shadowedBy?: ShadowedBy;
  /** Set when workflows are turned off (`disableWorkflows`, ...). Says why. */
  disabled?: string;
}

/**
 * A single setting's effective value and where it came from. `source` is
 * absent when nothing set it and `value` is Claude Code's default.
 */
export interface EffectiveValue<T> {
  value: T;
  /** Settings key path as documented, e.g. `permissions.defaultMode`. */
  key: string;
  source?: ConfigSource;
  /** Anything non-obvious about how the value was decided. */
  note?: string;
}

/** `pluginConfigs["cc-plugin-agents-md@builtin"].options.instructionFiles` (or the legacy `agents-md@builtin`). */
export type InstructionFilesMode =
  | "claude-md-or-agents-md"
  | "claude-md-and-agents-md"
  | "claude-md"
  | "managed-only";

/** Session-wide switches that change what the lists in `ResolvedContext` mean. */
export interface EffectiveSettings {
  /** `permissions.defaultMode`; `auto`/`bypassPermissions` are ignored in project and local files. */
  permissionMode: EffectiveValue<string>;
  /** `outputStyle`, default `Default`. */
  outputStyle: EffectiveValue<string>;
  /** Which instruction files load (the built-in `agents-md` plugin's option). */
  instructionFiles: EffectiveValue<InstructionFilesMode>;
  /** `autoMemoryEnabled`, default true. */
  autoMemory: EffectiveValue<boolean>;
  /** `disableAllHooks`. */
  disableAllHooks: EffectiveValue<boolean>;
  /** `allowManagedHooksOnly` (managed only). */
  allowManagedHooksOnly: EffectiveValue<boolean>;
  /** Workflows on: false under `disableWorkflows`. */
  workflows: EffectiveValue<boolean>;
}

/** Which sandbox path list an entry comes from. */
export type SandboxPathKind = "allowWrite" | "denyWrite" | "allowRead" | "denyRead";

/** One path in `sandbox.filesystem.*`, or one a permission rule feeds into it. */
export interface SandboxPathRule extends ConfigSource {
  kind: SandboxPathKind;
  /** As written in settings (or the permission rule's specifier). */
  pattern: string;
  /** Absolute form after the documented prefix rules. */
  resolved: string;
  /** True when it covers the resolved target (or something under a directory target). */
  matchesTarget: boolean;
  /** Set when the entry comes from a permission rule (`Edit(...)`, `Read(...)`), e.g. `Edit(./dist/**)`. */
  fromPermission?: string;
  /** Set when the entry is a `sandbox.credentials.files` entry that blocks reads. */
  fromCredentials?: "deny" | "mask";
  /** Set when Claude Code drops the entry (managed-only lock, Linux wildcard, ...). Says why. */
  ignored?: string;
}

/** A value from a list-valued sandbox key, with the file that added it. */
export interface SandboxListItem extends ConfigSource {
  value: string;
  /** Set when the value comes from a `WebFetch(domain:...)` permission rule. */
  fromPermission?: string;
  /** Set when Claude Code drops the value (e.g. `allowManagedDomainsOnly`). Says why. */
  ignored?: string;
}

/**
 * The Bash sandbox. It restricts only Bash (and PowerShell/Monitor) commands
 * and their children; Read/Edit/Write stay under permission rules.
 */
export interface SandboxSummary {
  enabled: EffectiveValue<boolean>;
  autoAllowBashIfSandboxed: EffectiveValue<boolean>;
  allowUnsandboxedCommands: EffectiveValue<boolean>;
  /** `sandbox.filesystem.disabled` (user or managed only): filesystem isolation off. */
  filesystemDisabled: EffectiveValue<boolean>;
  excludedCommands: SandboxListItem[];
  filesystem: SandboxPathRule[];
  allowedDomains: SandboxListItem[];
  deniedDomains: SandboxListItem[];
  /**
   * What a sandboxed Bash command could do to the target. `null` when the
   * sandbox is off.
   */
  target: {
    read: "allowed" | "denied";
    write: "allowed" | "denied";
    /** One line naming the rule or default that decided each. */
    reason: string;
  } | null;
}

/**
 * What Claude Code's own checks (mode, working directories, protected paths,
 * the `block*OutsideWorkingDirectories` switches) do with a file-tool call on
 * the target, and which permission rules they stand against (`beats`).
 * Without `beats`, the verdict decides only when no rule matches.
 */
export interface DefaultVerdict {
  /** Tool name as shown in the verdict row, e.g. `Read`, `Edit`. */
  tool: string;
  decision: PermissionDecision;
  /** Short reason, e.g. "acceptEdits approves edits in the working directories". */
  reason: string;
  /**
   * What the verdict stands against. `"allow-rules"`: a safety check; deny
   * and ask rules still decide first, but an allow rule can't pre-approve
   * the call. `"all-rules"`: a hard block that stands whatever rules match.
   * Absent: a fallback, used only when no rule matches.
   */
  beats?: "allow-rules" | "all-rules";
}

/** Effective settings merged across all layers, with provenance kept. */
export interface SettingsEntry extends ConfigSource {
  /** Parsed JSON body of the settings file. */
  values: Record<string, unknown>;
}

/** Everything that shapes how an agent sees one file or folder inside a project. */
export interface ResolvedContext {
  /** Which agent this context was resolved for (absent in older saved contexts). */
  agent?: "claude-code";
  /** Absolute path of the project folder the resolution ran against. */
  folder: string;
  /**
   * Absolute path of the resolved target. Named `file` for compatibility, but
   * it is a directory when `targetKind` is `"directory"`.
   */
  file: string;
  /** Whether `file` is a single file or a directory. */
  targetKind: TargetKind;
  memory: MemoryEntry[];
  settings: SettingsEntry[];
  permissions: PermissionRule[];
  hooks: HookEntry[];
  skills: SkillEntry[];
  agents: AgentEntry[];
  mcpServers: McpServerEntry[];
  plugins: PluginEntry[];
  outputStyles: OutputStyleEntry[];
  workflows: WorkflowEntry[];
  sandbox: SandboxSummary;
  effective: EffectiveSettings;
  /**
   * What Claude Code's own checks give each file tool: the outcome when no
   * rule matches, and, where `beats` says so, a safety check or hard block
   * that rules can't lift. Absent means the consumer falls back to its own default.
   */
  defaultVerdicts?: DefaultVerdict[];
  /** Non-fatal problems hit while resolving (unreadable file, bad JSON, ...). */
  diagnostics: string[];
}

export interface ResolveOptions {
  fs: FileSystemReader;
  /** Which agent to resolve context for; only `"claude-code"` here. */
  agent?: "claude-code";
  /**
   * Whether the target is a file or a directory; defaults to `"file"`. The
   * caller decides — the resolver never stats the target itself.
   */
  targetKind?: TargetKind;
  /** Absolute home directory, used for the user layer (`~/.claude`). */
  homeDir: string;
  /**
   * User config directory override, as `CLAUDE_CONFIG_DIR`: replaces
   * `~/.claude` and moves `.claude.json` inside it.
   */
  configDir?: string;
  /** Absolute managed-settings path override; defaults per platform. */
  managedSettingsPath?: string;
  /** Platform, defaults to process.platform. */
  platform?: NodeJS.Platform;
}

/** What `resolveAgentContext` returns for Claude Code. */
export type ClaudeCodeContext = ResolvedContext & {
  agent: "claude-code";
  /** What the context screen shows, decided by `conclusions.ts`. */
  conclusions: ClaudeCodeConclusions;
};

/**
 * What Claude Code's context screen shows that depends on its rules, decided by
 * `conclusions.ts` from the resolved context.
 */
export interface ClaudeCodeConclusions {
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
   * entry on top of what the project root loads (a `directory`-layer file at or under the folder), so the folder view
   * lists it under "added by this folder". Always false for a file target
   * and for the project root.
   */
  addedByFolder: boolean[];
  /** Session-wide switches shown under the target's name. */
  sessionChips: SessionChip[];
  /** The `instructionFiles` setting, when it is not the default. */
  instructionFiles?: SettingRowConclusion;
  sandbox: SandboxText;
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
