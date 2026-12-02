import type { FileSystemReader, TargetKind } from "../types.js";

export type AgentId = "claude-code" | "codex";
export type CodexLayer = "system" | "user" | "profile" | "project" | "requirements";
export interface CodexSource { path: string; layer: CodexLayer }
export interface CodexSettingsLayer extends CodexSource {
  values: Record<string, unknown>;
  active: boolean;
  reason?: string;
}
export interface CodexSetting extends CodexSource {
  key: string;
  value: unknown;
}
export interface CodexInstruction extends CodexSource {
  content: string;
  bytes: number;
  includedBytes: number;
  state: "loaded" | "shadowed" | "truncated" | "omitted" | "empty";
  reason: string;
}
export interface CodexCapability extends CodexSource {
  name: string;
  description?: string;
  state: "configured" | "disabled" | "needs-review" | "shadowed" | "invalid";
  reason?: string;
  details?: Record<string, unknown>;
}

/** A disk-based inspection, not a claim about a running Codex chat. */
export interface CodexContext {
  agent: "codex";
  folder: string;
  file: string;
  targetKind: TargetKind;
  workingDirectory: string;
  projectRoot: string;
  codexHome: string;
  profile?: string;
  profiles: string[];
  trust: "trusted" | "untrusted" | "unknown";
  trustPreview: boolean;
  instructions: CodexInstruction[];
  settings: CodexSettingsLayer[];
  effective: Record<string, unknown>;
  effectiveSettings: CodexSetting[];
  requirements: CodexSettingsLayer[];
  skills: CodexCapability[];
  agents: CodexCapability[];
  mcpServers: CodexCapability[];
  hooks: CodexCapability[];
  plugins: CodexCapability[];
  ruleFiles: CodexCapability[];
  diagnostics: string[];
  limitations: string[];
}

export interface CodexSessionOptions {
  workingDirectory?: string;
  profile?: string;
  /** Inspection-only override; never changes Codex's recorded trust. */
  trustOverride?: boolean;
}
export interface CodexResolveOptions extends CodexSessionOptions {
  fs: FileSystemReader;
  homeDir: string;
  platform?: NodeJS.Platform;
  targetKind?: TargetKind;
  codexHome?: string;
  systemConfigDir?: string;
}
