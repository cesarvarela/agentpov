import { listDir, readText } from "../../kernel/run.js";
import { isRecord, parseLenientJson } from "../../kernel/json.js";
import { tidy } from "../../kernel/paths.js";
import { type ConfigLayer } from "../../kernel/types.js";
import type {
  AntigravityEffectiveSettings,
  AntigravityEffectiveValue,
  AntigravitySettingsEntry,
} from "./types.js";
import { compareCodepoint, uriToPath, type AgyRun } from "./paths.js";

export interface AgySettingsBundle {
  /** All settings files read, ordered lowest-to-highest precedence. */
  entries: AntigravitySettingsEntry[];
  /** Parsed `~/.gemini/config/config.json`, when present. */
  globalConfig: { path: string; values: Record<string, unknown> } | null;
  /** Parsed `~/.gemini/antigravity-cli/settings.json`, when present. */
  cliSettings: { path: string; values: Record<string, unknown> } | null;
  /** Matched Antigravity App project config `~/.gemini/config/projects/<id>.json`. */
  projectConfig: { path: string; values: Record<string, unknown> } | null;
  effective: AntigravityEffectiveSettings;
}

async function readJsonSettings(
  run: AgyRun,
  path: string,
  layer: ConfigLayer,
): Promise<AntigravitySettingsEntry | null> {
  const clean = tidy(run.p, path);
  const raw = await readText(run, clean);
  if (raw === null) return null;
  const parsed = parseLenientJson(raw);
  if (!isRecord(parsed)) {
    run.diagnostics.push(`${clean}: invalid JSON in settings file`);
    return null;
  }
  return { path: clean, layer, values: parsed };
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

function pathsEqual(run: AgyRun, a: string, b: string): boolean {
  if (run.platform === "win32") return a.toLowerCase() === b.toLowerCase();
  return a === b;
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
    .sort((a, b) => compareCodepoint(a.name, b.name));

  let repoMatch: { path: string; values: Record<string, unknown> } | null = null;
  for (const entry of candidates) {
    const filePath = tidy(run.p, run.p.join(projectsDir, entry.name));
    const raw = await readText(run, filePath);
    if (raw === null) continue;
    const parsed = parseLenientJson(raw);
    if (!isRecord(parsed)) {
      run.diagnostics.push(`${filePath}: invalid JSON in Antigravity project config`);
      continue;
    }
    const paths = projectFolderPaths(run, parsed);
    if (paths.some((p) => pathsEqual(run, p, targetFolder))) {
      return { path: filePath, values: parsed };
    }
    if (!repoMatch && paths.some((p) => pathsEqual(run, p, targetRepo))) {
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
): AntigravityEffectiveValue<string> {
  // 1. Project-level Antigravity App preset override.
  if (projectConfig && isRecord(projectConfig.values["settings"])) {
    const preset = projectConfig.values["settings"]["permissionPreset"];
    if (typeof preset === "string" && preset.length > 0 && preset !== "AGENT_PERMISSION_PRESET_INHERIT") {
      return {
        value: readablePreset(preset),
        key: "settings.permissionPreset",
        source: { path: projectConfig.path, layer: "local" },
        note: "Antigravity App project override",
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
        note: "Antigravity CLI setting",
      };
    }
    const agentMode = cliSettings.values["agentMode"];
    if (typeof agentMode === "string") {
      return {
        value: agentMode === "" ? "default" : agentMode,
        key: "agentMode",
        source: { path: cliSettings.path, layer: "user" },
        note: "Antigravity CLI setting",
      };
    }
    if (typeof toolPerm === "string" && toolPerm.length > 0) {
      return {
        value: toolPerm,
        key: "toolPermission",
        source: { path: cliSettings.path, layer: "user" },
        note: "Antigravity CLI setting",
      };
    }
  }

  // 3. Global Antigravity App `config.json` `userSettings.permissionPreset`.
  if (globalConfig && isRecord(globalConfig.values["userSettings"])) {
    const preset = globalConfig.values["userSettings"]["permissionPreset"];
    if (typeof preset === "string" && preset.length > 0 && preset !== "AGENT_PERMISSION_PRESET_INHERIT") {
      return {
        value: readablePreset(preset),
        key: "userSettings.permissionPreset",
        source: { path: globalConfig.path, layer: "user" },
        note: "Antigravity App global setting",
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
  const entries: AntigravitySettingsEntry[] = [];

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

  if (run.repoConfig) {
    entries.push({
      path: run.repoConfig.path,
      layer: "project",
      values: run.repoConfig.values,
    });
  }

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

  const effective: AntigravityEffectiveSettings = {
    permissionMode: resolvePermissionMode(globalConfig, cliSettings, projectConfig),
    outputStyle: { value: "Default", key: "outputStyle" },
    instructionFiles: { value: "gemini-md-and-agents-md", key: "instructionFiles" },
    autoMemory: { value: false, key: "autoMemory" },
    disableAllHooks: { value: false, key: "disableAllHooks" },
    allowManagedHooksOnly: { value: false, key: "allowManagedHooksOnly" },
    workflows: { value: false, key: "workflows" },
  };

  return {
    entries,
    globalConfig,
    cliSettings,
    projectConfig,
    effective,
  };
}
