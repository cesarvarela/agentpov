import { listDir, readText } from "../context.js";
import { isRecord, parseLenientJson } from "../json.js";
import { tidy } from "../paths.js";
import {
  type ConfigLayer,
  type ConfigSource,
  type EffectiveSettings,
  type EffectiveValue,
  type SettingsEntry,
} from "../types.js";
import { uriToPath, type AgyRun } from "./paths.js";

export interface AgySettingsBundle {
  /** All settings files read, ordered lowest-to-highest precedence. */
  entries: SettingsEntry[];
  /** Parsed `~/.gemini/config/config.json`, when present. */
  globalConfig: { path: string; values: Record<string, unknown> } | null;
  /** Parsed `~/.gemini/antigravity-cli/settings.json`, when present. */
  cliSettings: { path: string; values: Record<string, unknown> } | null;
  /** Matched Antigravity App project config `~/.gemini/config/projects/<id>.json`. */
  projectConfig: { path: string; values: Record<string, unknown> } | null;
  effective: EffectiveSettings;
}

async function readJsonSettings(
  run: AgyRun,
  path: string,
  layer: ConfigLayer,
): Promise<SettingsEntry | null> {
  const raw = await readText(run, path);
  if (raw === null) return null;
  const parsed = parseLenientJson(raw);
  if (!isRecord(parsed)) {
    run.diagnostics.push(`${path}: invalid JSON in settings file`);
    return null;
  }
  return { path, layer, values: parsed };
}

/** Extracts all folder paths registered on an Antigravity project JSON. */
function projectFolderPaths(run: AgyRun, values: Record<string, unknown>): string[] {
  const out: string[] = [];
  const collectResources = (container: unknown): void => {
    if (!isRecord(container) || !Array.isArray(container["resources"])) return;
    for (const res of container["resources"]) {
      if (!isRecord(res)) continue;
      if (typeof res["folderUri"] === "string") {
        out.push(uriToPath(run, res["folderUri"]));
      }
      for (const nestedKey of ["gitFolder", "localFolder"]) {
        const nested = res[nestedKey];
        if (isRecord(nested) && typeof nested["folderUri"] === "string") {
          out.push(uriToPath(run, nested["folderUri"]));
        }
      }
    }
  };

  collectResources(values["projectResources"]);
  const envs = values["environments"];
  if (isRecord(envs) && Array.isArray(envs["environments"])) {
    for (const env of envs["environments"]) {
      if (isRecord(env)) collectResources(env["resources"]);
    }
  }
  return out;
}

/**
 * Finds the `~/.gemini/config/projects/<id>.json` whose registered folders or
 * worktree environments include `run.folder` (or `run.repoRoot`).
 */
async function findMatchedProject(
  run: AgyRun,
): Promise<{ path: string; values: Record<string, unknown> } | null> {
  const projectsDir = run.p.join(run.globalConfigDir, "projects");
  const entries = await listDir(run, projectsDir);
  if (entries.length === 0) return null;

  const targetFolder = tidy(run.p, run.folder);
  const targetRepo = tidy(run.p, run.repoRoot);
  const candidates = entries
    .filter((e) => !e.isDirectory && e.name.endsWith(".json") && e.name !== "default-cli-project.json")
    .sort((a, b) => a.name.localeCompare(b.name));

  let repoMatch: { path: string; values: Record<string, unknown> } | null = null;
  for (const entry of candidates) {
    const filePath = run.p.join(projectsDir, entry.name);
    const raw = await readText(run, filePath);
    if (raw === null) continue;
    const parsed = parseLenientJson(raw);
    if (!isRecord(parsed)) continue;
    const paths = projectFolderPaths(run, parsed);
    if (paths.includes(targetFolder)) {
      return { path: filePath, values: parsed };
    }
    if (!repoMatch && paths.includes(targetRepo)) {
      repoMatch = { path: filePath, values: parsed };
    }
  }
  return repoMatch;
}

const PRESET_LABEL: Record<string, string> = {
  AGENT_PERMISSION_PRESET_REQUEST_REVIEW: "request-review",
  AGENT_PERMISSION_PRESET_DEFAULT: "default",
  AGENT_PERMISSION_PRESET_AUTO: "auto",
  AGENT_PERMISSION_PRESET_TURBO: "turbo",
};

function readablePreset(raw: string): string {
  return PRESET_LABEL[raw] ?? raw;
}

function resolvePermissionMode(
  globalConfig: { path: string; values: Record<string, unknown> } | null,
  cliSettings: { path: string; values: Record<string, unknown> } | null,
  projectConfig: { path: string; values: Record<string, unknown> } | null,
): EffectiveValue<string> {
  // 1. Project-level Antigravity App preset override (highest).
  if (projectConfig && isRecord(projectConfig.values["settings"])) {
    const preset = projectConfig.values["settings"]["permissionPreset"];
    if (typeof preset === "string" && preset.length > 0 && preset !== "AGENT_PERMISSION_PRESET_INHERIT") {
      return {
        value: readablePreset(preset),
        key: "settings.permissionPreset",
        source: { path: projectConfig.path, layer: "local" },
      };
    }
  }

  // 2. CLI `settings.json` `toolPermission` override (`strict` or `always-proceed` beat `agentMode`).
  if (cliSettings) {
    const toolPerm = cliSettings.values["toolPermission"];
    if (toolPerm === "strict" || toolPerm === "always-proceed") {
      return {
        value: toolPerm,
        key: "toolPermission",
        source: { path: cliSettings.path, layer: "user" },
      };
    }
    const agentMode = cliSettings.values["agentMode"];
    if (typeof agentMode === "string") {
      return {
        value: agentMode === "" ? "default" : agentMode,
        key: "agentMode",
        source: { path: cliSettings.path, layer: "user" },
      };
    }
    if (typeof toolPerm === "string" && toolPerm.length > 0) {
      return {
        value: toolPerm,
        key: "toolPermission",
        source: { path: cliSettings.path, layer: "user" },
      };
    }
  }

  // 3. Global Antigravity App `config.json` `userSettings.permissionPreset`.
  if (globalConfig && isRecord(globalConfig.values["userSettings"])) {
    const preset = globalConfig.values["userSettings"]["permissionPreset"];
    if (typeof preset === "string" && preset.length > 0) {
      return {
        value: readablePreset(preset),
        key: "userSettings.permissionPreset",
        source: { path: globalConfig.path, layer: "user" },
      };
    }
  }

  return {
    value: "auto",
    key: "agentMode",
    note: "default when terminal sandbox is available",
  };
}

export async function collectAgySettings(run: AgyRun): Promise<AgySettingsBundle> {
  const entries: SettingsEntry[] = [];

  const globalConfigEntry = await readJsonSettings(
    run,
    run.p.join(run.globalConfigDir, "config.json"),
    "user",
  );
  if (globalConfigEntry) entries.push(globalConfigEntry);

  const cliSettingsEntry = await readJsonSettings(
    run,
    run.p.join(run.cliDir, "settings.json"),
    "user",
  );
  if (cliSettingsEntry) entries.push(cliSettingsEntry);

  const repoRoot = run.gitRoot ?? run.folder;
  const repoConfigEntry = await readJsonSettings(
    run,
    run.p.join(repoRoot, ".gemini", "config.json"),
    "project",
  );
  if (repoConfigEntry) entries.push(repoConfigEntry);

  const projectConfig = await findMatchedProject(run);
  if (projectConfig) {
    entries.push({
      path: projectConfig.path,
      layer: "local",
      values: projectConfig.values,
    });
  }

  const globalConfig = globalConfigEntry
    ? { path: globalConfigEntry.path, values: globalConfigEntry.values }
    : null;
  const cliSettings = cliSettingsEntry
    ? { path: cliSettingsEntry.path, values: cliSettingsEntry.values }
    : null;

  const sourceOrUndefined = (s: ConfigSource | undefined): ConfigSource | undefined => s;
  const effective: EffectiveSettings = {
    permissionMode: resolvePermissionMode(globalConfig, cliSettings, projectConfig),
    outputStyle: { value: "Default", key: "outputStyle" },
    instructionFiles: { value: "claude-md-and-agents-md", key: "instructionFiles" },
    autoMemory: { value: true, key: "autoMemory", source: sourceOrUndefined(undefined) },
    disableAllHooks: { value: false, key: "disableAllHooks" },
    allowManagedHooksOnly: { value: false, key: "allowManagedHooksOnly" },
    workflows: { value: true, key: "workflows" },
  };

  return {
    entries,
    globalConfig,
    cliSettings,
    projectConfig,
    effective,
  };
}
