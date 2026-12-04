/**
 * `@agentpov/core/files`: what the providers know about their config files by
 * name and place, for the app's file tree and source viewers. Renderer-safe:
 * it reaches each provider only through `providers/<id>/files.ts`, never a
 * resolver, and imports nothing that reads a disk (`boundaries.test.ts`
 * holds it to that).
 *
 * No provider rule lives here: this file only asks the providers, in a fixed
 * order, and falls back to a choice by extension when none answers.
 */
import type { AgentId, TreeMark, ViewerKind, HooksReading, McpReading } from "./kernel/types.js";
import type { ProviderFiles } from "./providers/provider.js";
import { antigravityFiles } from "./providers/antigravity/files.js";
import { claudeCodeFiles } from "./providers/claude-code/files.js";
import { codexFiles } from "./providers/codex/files.js";
import { grokBuildFiles } from "./providers/grok-build/files.js";

export type {
  AgentId,
  FileHookEvent,
  FileHookGroup,
  HooksReading,
  McpFileServer,
  McpReading,
  TreeMark,
  ViewerKind,
} from "./kernel/types.js";
export type { ProviderFiles } from "./providers/provider.js";

/**
 * Every provider's file knowledge, by id, in the same order as
 * `providers/registry.ts` (which cannot be imported here: it reaches the
 * resolvers). The mapped type makes a provider missing here a compile error.
 */
export const providerFiles = {
  "claude-code": claudeCodeFiles,
  codex: codexFiles,
  antigravity: antigravityFiles,
  "grok-build": grokBuildFiles,
} as const satisfies { readonly [Id in AgentId]: ProviderFiles<Id, string> };

/** The views a provider declares on top of the shared ones, by its `claim`. */
type OwnKindOf<Files> = Files extends ProviderFiles<AgentId, infer Kind> ? Kind : never;

/**
 * Which rendered view a file gets in the source pane: one every provider
 * shares (`ViewerKind`) or one a provider declares as its own, which only that
 * provider's screen draws.
 */
export type RouteKind = ViewerKind | { [Id in AgentId]: OwnKindOf<(typeof providerFiles)[Id]> }[AgentId];

/** Any provider's file knowledge, as `routeFile` asks it. */
type AnyProviderFiles = ProviderFiles<AgentId, RouteKind>;

/** Every provider's id, in registry order: the order the app lists them in. */
export const providerIds: readonly AgentId[] = Object.keys(providerFiles) as AgentId[];

/** True when `value` names a provider. */
export function isProviderId(value: unknown): value is AgentId {
  return typeof value === "string" && Object.hasOwn(providerFiles, value);
}

/** Marks a file-tree node carries from its name: every provider's, once each. */
export function marksForName(name: string, kind: "file" | "dir"): TreeMark[] {
  const out: TreeMark[] = [];
  for (const id of providerIds) {
    for (const mark of providerFiles[id].marks(name, kind)) {
      if (!out.includes(mark)) out.push(mark);
    }
  }
  return out;
}

/** How the source pane shows one file. */
export interface FileRoute {
  kind: RouteKind;
  /** The provider whose rules read the file; `null` when no provider claims it. */
  owner: AgentId | null;
  /** The owner's hooks reader, for a `settings` file. */
  readHooks?: (root: Record<string, unknown>) => HooksReading;
  /** The owner's MCP reader, for an `mcp` file. */
  readMcp?: (root: Record<string, unknown>, path: string) => McpReading;
}

function routed(owner: AgentId, kind: RouteKind): FileRoute {
  const files: AnyProviderFiles = providerFiles[owner];
  const route: FileRoute = { kind, owner };
  const { readHooks, readMcp } = files;
  if (kind === "settings" && readHooks) route.readHooks = (root) => readHooks(root);
  if (kind === "mcp" && readMcp) route.readMcp = (root, path) => readMcp(root, path);
  return route;
}

/** No provider claims the path: the view its extension implies. */
function kindByExtension(path: string): ViewerKind {
  const name = path.slice(path.lastIndexOf("/") + 1).toLowerCase();
  if (name.endsWith(".md") || name.endsWith(".markdown") || name.endsWith(".mdc")) {
    return "markdown";
  }
  if (name.endsWith(".toml")) return "toml";
  if (name.endsWith(".json")) return "json";
  return "text";
}

/**
 * The viewer and reader for `path` while `active`'s view is open. A file is
 * read by the provider that owns its path, whichever view is open:
 *
 * 1. the active provider's `claim`;
 * 2. every other provider's `claim`, in registry order;
 * 3. the active provider's `claimWhenActive` (places the user can move);
 * 4. no owner: the view the extension implies.
 */
export function routeFile(path: string, active: AgentId): FileRoute {
  const order = [active, ...providerIds.filter((id) => id !== active)];
  for (const id of order) {
    const kind = providerFiles[id].claim(path);
    if (kind) return routed(id, kind);
  }
  const files: AnyProviderFiles = providerFiles[active];
  const loose = files.claimWhenActive?.(path) ?? null;
  if (loose) return routed(active, loose);
  return { kind: kindByExtension(path), owner: null };
}
