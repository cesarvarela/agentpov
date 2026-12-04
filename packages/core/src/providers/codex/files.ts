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

/**
 * Codex's own views: a hooks file keyed by event, and a configuration file as
 * a tree with its payloads masked. Both are drawn by Codex's screen.
 */
export type CodexFileKind = "codex-hooks" | "codex-config";

/** A `<name>.config.toml` profile, named the way the resolver lists them. */
const PROFILE = /^[\w-]+\.config\.toml$/i;

/**
 * The TOML files Codex reads as configuration, by name and the directory it
 * reads each from (`index.ts`):
 *
 * - `config.toml`: a project's `.codex/`, `CODEX_HOME` (`~/.codex/`) and the
 *   system directory (`/etc/codex/`);
 * - `managed_config.toml`: the system directory, or `CODEX_HOME` without one;
 * - `<name>.config.toml` profiles: `CODEX_HOME` only;
 * - `requirements.toml`: the system directory only.
 *
 * A path alone cannot tell `~/.codex/` from a project's `.codex/`, so a
 * `.codex/` directory gets the `CODEX_HOME` names too.
 */
function configKind(name: string, inCodexDir: boolean, inSystemDir: boolean): CodexFileKind | null {
  if (name === "config.toml" || name === "managed_config.toml") {
    return inCodexDir || inSystemDir ? "codex-config" : null;
  }
  if (PROFILE.test(name)) return inCodexDir ? "codex-config" : null;
  if (name === "requirements.toml") return inSystemDir ? "codex-config" : null;
  return null;
}

/**
 * Files in a config directory: a project's `.codex/`, `~/.codex/` and the
 * system `/etc/codex/`. `hooks.json` gets the Codex hooks view, keyed by
 * event; a configuration file gets the masked configuration view.
 */
function claim(path: string): ViewerKind | CodexFileKind | null {
  const { name, parent, grandparent } = nameAndParents(path);
  const inCodexDir = parent === ".codex";
  const inSystemDir = parent === "codex" && grandparent === "etc";
  if (name === "hooks.json") return inCodexDir || inSystemDir ? "codex-hooks" : null;
  return configKind(name, inCodexDir, inSystemDir);
}

/**
 * `CODEX_HOME` and a configured system directory can be any folder: while
 * Codex's view is open, the same names are its own wherever they sit.
 */
function claimWhenActive(path: string): ViewerKind | CodexFileKind | null {
  const { name } = nameAndParents(path);
  if (name === "hooks.json") return "codex-hooks";
  return configKind(name, true, true);
}

export const codexFiles: ProviderFiles<"codex", CodexFileKind> = {
  id: "codex",
  hint: "AGENTS.md · .codex/",
  marks,
  claim,
  claimWhenActive,
};
