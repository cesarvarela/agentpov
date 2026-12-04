/**
 * Codex's config files by name and place, for the file tree and the source
 * viewers. Pure and disk-free: bundled into the renderer through
 * `@agentpov/core/files`.
 */
import type { TreeMark, ViewerKind } from "../../kernel/types.js";
import type { ProviderFiles } from "../provider.js";

const INSTRUCTION_FILES = new Set([
  "AGENTS.md",
  "AGENTS.override.md",
  "hooks.json",
  "config.toml",
  "requirements.toml",
]);

function marks(name: string, kind: "file" | "dir"): TreeMark[] {
  if (kind === "dir") return name === ".codex" || name === ".agents" ? ["instructions"] : [];
  if (INSTRUCTION_FILES.has(name) || name.endsWith(".config.toml") || name.endsWith(".rules")) {
    return ["instructions"];
  }
  return [];
}

function nameAndParents(path: string): { name: string; parent: string; grandparent: string } {
  const segments = path.split("/");
  return {
    name: (segments[segments.length - 1] ?? "").toLowerCase(),
    parent: segments[segments.length - 2] ?? "",
    grandparent: segments[segments.length - 3] ?? "",
  };
}

/** Codex's own view: a hooks file keyed by event, drawn by Codex's screen. */
export type CodexFileKind = "codex-hooks";

/**
 * `hooks.json` in a config directory: a project's `.codex/`, `~/.codex/` and
 * the system `/etc/codex/`. It gets the Codex hooks view, keyed by event.
 */
function claim(path: string): ViewerKind | CodexFileKind | null {
  const { name, parent, grandparent } = nameAndParents(path);
  if (name !== "hooks.json") return null;
  if (parent === ".codex" || (parent === "codex" && grandparent === "etc")) return "codex-hooks";
  return null;
}

/** `CODEX_HOME` (and a configured system directory) can be any folder. */
function claimWhenActive(path: string): ViewerKind | CodexFileKind | null {
  return nameAndParents(path).name === "hooks.json" ? "codex-hooks" : null;
}

export const codexFiles: ProviderFiles<"codex", CodexFileKind> = {
  id: "codex",
  hint: "AGENTS.md · .codex/",
  marks,
  claim,
  claimWhenActive,
};
