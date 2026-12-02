import { listDir, readText } from "../context.js";
import { isRecord, parseLenientJson } from "../json.js";
import { tidy } from "../paths.js";
import {
  type ConfigLayer,
  type PluginEntry,
  type PluginOrigin,
} from "../types.js";
import {
  dotDirsIn,
  expandManifest,
  matchesManifestFilter,
  type AgyRun,
} from "./paths.js";
import { type AgySettingsBundle } from "./settings.js";

export interface LoadedAgyPlugin {
  entry: PluginEntry;
  /** Plugin directory on disk. */
  root: string;
  /** Parsed `plugin.json` manifest. */
  manifest: Record<string, unknown>;
}

/**
 * Antigravity checks `.antigravity-plugin/plugin.json` first, then
 * `.gemini-plugin/plugin.json`, then `<root>/plugin.json`.
 */
async function readPluginManifest(
  run: AgyRun,
  root: string,
): Promise<{ path: string; manifest: Record<string, unknown> } | null> {
  const candidates = [
    run.p.join(root, ".antigravity-plugin", "plugin.json"),
    run.p.join(root, ".gemini-plugin", "plugin.json"),
    run.p.join(root, "plugin.json"),
  ];
  for (const path of candidates) {
    const raw = await readText(run, path);
    if (raw === null) continue;
    const parsed = parseLenientJson(raw);
    if (!isRecord(parsed)) {
      run.diagnostics.push(`${path}: invalid JSON in plugin manifest`);
      continue;
    }
    return { path, manifest: parsed };
  }
  return null;
}

interface ConfigPluginState {
  enabled?: boolean;
  marketplace?: string;
  id?: string;
  version?: string;
}

function readConfigPluginMap(
  settings: AgySettingsBundle,
): { map: Map<string, ConfigPluginState>; sourcePath?: string } {
  const map = new Map<string, ConfigPluginState>();
  const globalConfig = settings.globalConfig;
  if (!globalConfig) return { map };
  const rawPlugins = globalConfig.values["plugins"];
  if (!isRecord(rawPlugins)) return { map, sourcePath: globalConfig.path };

  for (const [key, raw] of Object.entries(rawPlugins)) {
    if (!isRecord(raw)) continue;
    const state: ConfigPluginState = {};
    if (typeof raw["enabled"] === "boolean") state.enabled = raw["enabled"];
    const installedFrom = raw["installedFrom"];
    if (isRecord(installedFrom)) {
      if (typeof installedFrom["marketplace"] === "string") {
        state.marketplace = installedFrom["marketplace"];
      }
      if (typeof installedFrom["id"] === "string") {
        state.id = installedFrom["id"];
      }
      if (typeof installedFrom["version"] === "string") {
        state.version = installedFrom["version"];
      }
    }
    map.set(key, state);
  }
  return { map, sourcePath: globalConfig.path };
}

/**
 * Discovers Antigravity plugins across workspace `.agents/plugins/`,
 * `plugins.json` manifests, and `~/.gemini/config/plugins/`.
 */
export async function collectAgyPlugins(
  run: AgyRun,
  settings: AgySettingsBundle,
): Promise<LoadedAgyPlugin[]> {
  const { map: configMap, sourcePath: configPath } = readConfigPluginMap(settings);
  const candidates: { root: string; layer: ConfigLayer }[] = [];
  const excludes: string[] = [];
  const seenRoots = new Set<string>();
  const fallbackBase = run.gitRoot ?? run.folder;

  const pushDir = async (dir: string, layer: ConfigLayer): Promise<void> => {
    const entries = await listDir(run, dir);
    for (const entry of entries.sort((a, b) => a.name.localeCompare(b.name))) {
      if (!entry.isDirectory || entry.name.startsWith(".")) continue;
      const root = tidy(run.p, run.p.join(dir, entry.name));
      if (seenRoots.has(root)) continue;
      seenRoots.add(root);
      candidates.push({ root, layer });
    }
  };

  const pushManifest = async (
    manifestPath: string,
    layer: ConfigLayer,
    primaryBaseOverride?: string,
  ): Promise<void> => {
    const expanded = await expandManifest(run, manifestPath, {
      kind: "dir",
      fallbackBase: layer === "user" ? null : fallbackBase,
      ...(primaryBaseOverride ? { primaryBaseOverride } : {}),
    });
    excludes.push(...expanded.excludes);
    for (const item of expanded.items) {
      const root = tidy(run.p, item.path);
      if (seenRoots.has(root)) continue;
      seenRoots.add(root);
      candidates.push({ root, layer });
    }
  };

  // 1. Personal folder in a shared repo (highest priority).
  if (run.personalRepoDir) {
    for (const dotDir of await dotDirsIn(run, run.personalRepoDir)) {
      await pushDir(run.p.join(dotDir, "plugins"), "local");
      await pushManifest(run.p.join(dotDir, "plugins.json"), "local", fallbackBase);
    }
  }

  // 2. Workspace folder and ancestors up to git root (nearest first).
  for (const dir of run.workspaceDirs) {
    for (const dotDir of await dotDirsIn(run, dir)) {
      await pushDir(run.p.join(dotDir, "plugins"), "project");
      await pushManifest(run.p.join(dotDir, "plugins.json"), "project");
    }
  }

  // 3. Global `~/.gemini/config/plugins/` and `plugins.json`.
  await pushDir(run.p.join(run.globalConfigDir, "plugins"), "user");
  await pushManifest(run.p.join(run.globalConfigDir, "plugins.json"), "user");

  const loaded: LoadedAgyPlugin[] = [];
  const seenNames = new Set<string>();

  for (const candidate of candidates) {
    const dirName = run.p.basename(candidate.root);
    if (excludes.length > 0 && matchesManifestFilter(dirName, dirName, excludes)) {
      continue;
    }

    const found = await readPluginManifest(run, candidate.root);
    if (!found) continue;

    const { path: manifestPath, manifest } = found;
    const name =
      typeof manifest["name"] === "string" && manifest["name"].trim().length > 0
        ? manifest["name"].trim()
        : dirName;
    if (seenNames.has(name)) continue;
    seenNames.add(name);

    const cfg = configMap.get(dirName) ?? configMap.get(name);
    const origin: PluginOrigin = cfg?.marketplace ? "marketplace" : "directory";
    const id = cfg?.marketplace ? `${name}@${cfg.marketplace}` : `${name}@${candidate.layer}`;
    const version =
      typeof manifest["version"] === "string"
        ? manifest["version"]
        : cfg?.version;
    const description =
      typeof manifest["description"] === "string"
        ? manifest["description"]
        : undefined;

    let enabled = true;
    let reason = "enabled by default";
    let stateSource: string | undefined;

    if (typeof cfg?.enabled === "boolean") {
      enabled = cfg.enabled;
      reason = enabled
        ? `enabled in config.json (plugins.${dirName}.enabled)`
        : `disabled in config.json (plugins.${dirName}.enabled)`;
      stateSource = configPath;
    } else if (manifest["disabled"] === true) {
      enabled = false;
      reason = 'disabled by plugin.json ("disabled": true)';
      stateSource = manifestPath;
    }

    loaded.push({
      root: candidate.root,
      manifest,
      entry: {
        id,
        name,
        origin,
        ...(cfg?.marketplace ? { marketplace: cfg.marketplace } : {}),
        root: candidate.root,
        ...(version ? { version } : {}),
        ...(description ? { description } : {}),
        enabled,
        reason,
        ...(stateSource ? { stateSource } : {}),
        path: manifestPath,
        layer: candidate.layer,
      },
    });
  }

  return loaded;
}

/** Replaces `${PLUGIN_ROOT}` in Antigravity plugin MCP configs. */
export function expandAgyPluginRoot(text: string, root: string): string {
  return text.replace(/\$\{PLUGIN_ROOT\}/g, root);
}
