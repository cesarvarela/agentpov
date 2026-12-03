/** Shape shared by every characterization fixture. Type-only, no imports. */
export interface CharacterizationTarget {
  /** Snapshot file stem, e.g. `file-src-api-handler`. */
  name: string;
  /** Absolute path of the target. */
  target: string;
  targetKind: "file" | "directory";
  /** Per-target resolver options, merged over the fixture's (Codex startup directory). */
  options?: { workingDirectory?: string };
}

export interface CharacterizationFixture {
  /** Snapshot file prefix. */
  provider: string;
  agent: "claude-code" | "codex" | "antigravity" | "grok-build";
  homeDir: string;
  folder: string;
  /** Extra resolver options (Codex session: profile, workingDirectory). */
  options: { profile?: string; workingDirectory?: string; user?: string };
  targets: CharacterizationTarget[];
  /** Absolute POSIX path → contents. */
  files: Record<string, string>;
}
