/** Supported coding agents that `@agentpov/core` can resolve context for. */
export type AgentId = "claude-code" | "codex" | "antigravity" | "grok-build";

/**
 * Config layers, ordered from lowest to highest precedence.
 *
 * Managed → User → Project → Local → Directory
 */
export type ConfigLayer =
  | "managed"
  | "user"
  | "project"
  | "local"
  | "directory";

export const CONFIG_LAYER_PRECEDENCE: readonly ConfigLayer[] = [
  "managed",
  "user",
  "project",
  "local",
  "directory",
] as const;

/** A single file on disk that contributed something to the resolved context. */
export interface ConfigSource {
  /** Absolute path of the file this came from. */
  path: string;
  /** Which precedence layer the file belongs to. */
  layer: ConfigLayer;
}

/** Whether a resolution ran against a single file or a whole directory. */
export type TargetKind = "file" | "directory";

/** Minimal filesystem the resolver needs; injectable for tests and what-if runs. */
export interface FileSystemReader {
  /** Returns file contents as UTF-8, or null when the path does not exist or is not a file. */
  readFile(path: string): Promise<string | null>;
  /** Lists entry names of a directory, or null when it does not exist. */
  readDir(path: string): Promise<{ name: string; isDirectory: boolean }[] | null>;
  /** Byte size of a file, or null when it does not exist. */
  fileSize(path: string): Promise<number | null>;
}

// ---------------------------------------------------------------------------
// Conclusions: what a provider has already decided for the context screen.
// Vocabulary only. Each provider computes these in its own folder; nothing
// here decides anything.

/** What the agent does with a call: let it through, prompt, or refuse it. */
export type VerdictDecision = "allow" | "ask" | "deny";

/** A permission rule as a conclusion names it: its text and the file that holds it. */
export interface RuleRef extends ConfigSource {
  /** Rule text as written, e.g. `Read(./.env)`. */
  rule: string;
}

/** One verdict row: what the agent does with a `tool` call on the target. */
export interface VerdictRow {
  /** Tool or operation name as the agent calls it, e.g. `Read`, `read_file`. */
  tool: string;
  decision: VerdictDecision;
  /** The rule that decides it; absent when no rule does. */
  rule?: RuleRef;
  /** Why, in the agent's terms, when no rule decides (`rule` absent). */
  reason?: string;
}

/** The note beside one permission rule in a rule list. */
export interface RuleNote {
  /** `overridden` for a rule another one beat; `deny` / `allow` for a rule that matches the target. */
  tone: "muted" | "overridden" | "deny" | "allow";
  /** Absent when all there is to say is that the rule matches the target. */
  text?: string;
}

/** Where a setting's value came from. */
export interface SettingOrigin {
  /** Settings key path as documented, e.g. `permissions.defaultMode`. */
  key: string;
  /** Absent when nothing set it and the value is the agent's default. */
  source?: ConfigSource;
  /** Anything non-obvious about how the value was decided. */
  note?: string;
}

/** A switch shown as a chip: label, value, and where it was set. */
export interface SessionChip {
  id: string;
  label: string;
  value: string;
  setting: SettingOrigin;
}

/** A non-default setting shown as a row at the top of the panel it changes. */
export interface SettingRowConclusion {
  value: string;
  setting: SettingOrigin;
}

/** The words of the sandbox panel. */
export interface SandboxText {
  title: string;
  /** Panel note while the sandbox is on. */
  note: string;
  /** The single row while it is configured but off. */
  off: string;
  /** What runs inside it, as the verdict rows name it (`Bash read`). */
  command: string;
  /** Switches shown as chips while it is on, in order. */
  flags: SessionChip[];
}

/**
 * Everything the shared context screen needs that depends on the agent's
 * rules, already decided by the provider that resolved the context.
 */
export interface ContextConclusions {
  /** File verdict rows, in display order. */
  verdicts: VerdictRow[];
  /** Deny rules that still apply to the target, shown as their own rows. */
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
  /** Session-wide switches shown under the target's name. */
  sessionChips: SessionChip[];
  /** The instruction-files setting, when it is not the default. */
  instructionFiles?: SettingRowConclusion;
  sandbox: SandboxText;
  /** Whether the Memory panel shows when there is no memory file. */
  showEmptyMemory: boolean;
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

/** What every provider's resolver needs to start a run. */
export interface BaseResolveOptions {
  fs: FileSystemReader;
  /** Absolute home directory, used for the user layer. */
  homeDir: string;
  /** Platform, defaults to process.platform. */
  platform?: NodeJS.Platform;
  /** Whether the target is a file or a directory; defaults to `"file"`. */
  targetKind?: TargetKind;
}

// ---------------------------------------------------------------------------
// File knowledge: the neutral vocabulary between a provider's `files.ts` and
// the app's file tree and source viewers. Shapes only; every rule that fills
// them lives in the provider's folder.

/**
 * Which rendered view a file gets in the source pane. `text` means the plain
 * numbered-line view only; every other kind also offers a rendered view.
 */
export type ViewerKind = "markdown" | "settings" | "mcp" | "json" | "toml" | "codex-hooks" | "text";

/** A mark a file-tree node carries from its name alone. */
export type TreeMark = "instructions" | "mcp";

/** One matcher group of a hook event, as the hook cards show it. */
export interface FileHookGroup {
  matcher?: string;
  /** Handlers as written in the file; the card reads `type`, `command`, `prompt`, `agent`, `timeout`. */
  entries: Record<string, unknown>[];
}

/** One hook event of a hooks file, in file order. */
export interface FileHookEvent {
  event: string;
  groups: FileHookGroup[];
  /** The event's value was not the list of groups it should be. */
  malformed?: true;
}

/** What a provider reads as hooks from one parsed file. */
export interface HooksReading {
  events: FileHookEvent[];
  /**
   * Top-level keys the events were read from besides `hooks`, so the viewer
   * does not list them again under its other keys.
   */
  consumedKeys: string[];
}

/** One MCP server declared in a file, as the server cards show it. */
export interface McpFileServer {
  /** Unique across the file, so two scopes can declare the same name. */
  id: string;
  name: string;
  /** Which section of the file declared it (a project key); null for the top level. */
  scope: string | null;
  /** `stdio`, `http` or `sse`, when the entry says or implies one. */
  transport: string | null;
  /** The command line or the endpoint the server is reached by. */
  target: string | null;
  env?: Record<string, unknown>;
  headers?: Record<string, unknown>;
  /** Fields the card does not spell out. */
  other: Record<string, unknown>;
  /** The provider skips this server because the file says so. */
  disabled: boolean;
}

/** What a provider reads as MCP servers from one parsed file. */
export interface McpReading {
  servers: McpFileServer[];
  /** Top-level keys besides the servers. */
  other: Record<string, unknown>;
  /** The other keys are noise next to the servers: start them collapsed. */
  collapseOther: boolean;
}
