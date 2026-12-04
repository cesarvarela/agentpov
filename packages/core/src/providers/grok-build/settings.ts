import { readText } from "../../kernel/run.js";
import { isRecord, parseLenientJson } from "../../kernel/json.js";
import { tidy } from "../../kernel/paths.js";
import { type ConfigLayer } from "../../kernel/types.js";
import type {
  GrokBuildEffectiveSettings,
  GrokBuildEffectiveValue,
  GrokBuildPermissionRule,
  GrokBuildSandboxSummary,
  GrokBuildSettingsEntry,
} from "./types.js";
import { expandUser, globMatchesTarget, type GrokRun } from "./paths.js";

export interface GrokSettingsBundle {
  entries: GrokBuildSettingsEntry[];
  effective: GrokBuildEffectiveSettings;
  sandbox: GrokBuildSandboxSummary;
}

/**
 * CLI configuration: `~/.cursor/cli-config.json` and `<project>/.cursor/cli.json`.
 * The editor's run-mode toggle is not in these files. `approvalMode` and
 * `sandbox` are what the CLI records; file allow/deny rules are `permissions`.
 */
export async function collectGrokSettings(run: GrokRun): Promise<GrokSettingsBundle> {
  const entries: GrokBuildSettingsEntry[] = [];
  await readSettings(run, run.p.join(run.cursorHome, "cli-config.json"), "user", entries);
  await readSettings(run, run.p.join(run.projectRoot, ".cursor", "cli.json"), "project", entries);
  return {
    entries,
    effective: effectiveOf(entries),
    sandbox: sandboxOf(entries),
  };
}

async function readSettings(
  run: GrokRun,
  path: string,
  layer: ConfigLayer,
  out: GrokBuildSettingsEntry[],
): Promise<void> {
  const raw = await readText(run, path);
  if (raw === null) return;
  const parsed = parseLenientJson(raw);
  if (!isRecord(parsed)) {
    run.diagnostics.push(`${path}: invalid JSON in CLI config`);
    return;
  }
  out.push({ path: tidy(run.p, path), layer, values: parsed });
}

/** The CLI's file tools: only their specifiers are paths. */
export const FILE_TOOLS: ReadonlySet<string> = new Set(["Read", "Write"]);

export function collectGrokPermissions(
  run: GrokRun,
  bundle: GrokSettingsBundle,
): GrokBuildPermissionRule[] {
  const rules: GrokBuildPermissionRule[] = [];
  for (const entry of bundle.entries) {
    const permissions = isRecord(entry.values["permissions"]) ? entry.values["permissions"] : undefined;
    if (!permissions) continue;
    pushList(run, entry, permissions["allow"], "allow", rules);
    pushList(run, entry, permissions["deny"], "deny", rules);
  }
  markOverrides(rules);
  return rules;
}

function pushList(
  run: GrokRun,
  entry: GrokBuildSettingsEntry,
  value: unknown,
  decision: "allow" | "deny",
  out: GrokBuildPermissionRule[],
): void {
  if (!Array.isArray(value)) return;
  for (const item of value) {
    if (typeof item !== "string") continue;
    const parsed = /^([A-Za-z]+)\((.*)\)\s*$/.exec(item.trim());
    if (!parsed) {
      run.diagnostics.push(`${entry.path}: permission "${item.trim()}" is not Tool(specifier)`);
      continue;
    }
    const tool = parsed[1]!;
    const specifier = parsed[2]!.trim();
    const fileTool = FILE_TOOLS.has(tool);
    out.push({
      rule: item.trim(),
      tool,
      ...(specifier.length > 0 ? { specifier } : {}),
      decision,
      matchesFile: fileTool && specifier.length > 0 && pathMatches(run, specifier),
      overridden: false,
      path: entry.path,
      layer: entry.layer,
    });
  }
}

function pathMatches(run: GrokRun, specifier: string): boolean {
  return globMatchesTarget(run, expandUser(run, specifier));
}

/** A project rule for the same tool and specifier replaces the user rule. */
function markOverrides(rules: GrokBuildPermissionRule[]): void {
  const winners = new Map<string, GrokBuildPermissionRule>();
  for (const rule of rules) {
    const key = `${rule.tool}\0${rule.specifier ?? ""}`;
    const existing = winners.get(key);
    if (!existing) {
      winners.set(key, rule);
      continue;
    }
    if (rank(rule.layer) >= rank(existing.layer)) {
      existing.overridden = true;
      existing.overriddenBy = rule.layer;
      winners.set(key, rule);
    } else {
      rule.overridden = true;
      rule.overriddenBy = existing.layer;
    }
  }
}

function rank(layer: ConfigLayer): number {
  if (layer === "project") return 2;
  if (layer === "user") return 1;
  return 0;
}

function effectiveOf(entries: GrokBuildSettingsEntry[]): GrokBuildEffectiveSettings {
  const mode = pickString(entries, "approvalMode");
  const permissionMode: GrokBuildEffectiveValue<string> = mode
    ? { value: mode.value, key: "approvalMode", source: { path: mode.path, layer: mode.layer } }
    : {
        value: "default",
        key: "approvalMode",
        note: "unset in CLI config; Grok Build asks unless a rule matches",
      };
  return {
    permissionMode,
    outputStyle: { value: "Default", key: "outputStyle" },
    instructionFiles: { value: "claude-md-or-agents-md", key: "instructionFiles" },
    autoMemory: { value: true, key: "autoMemoryEnabled" },
    disableAllHooks: { value: false, key: "disableAllHooks" },
    allowManagedHooksOnly: { value: false, key: "allowManagedHooksOnly" },
    workflows: { value: true, key: "enableWorkflows" },
  };
}

function sandboxOf(entries: GrokBuildSettingsEntry[]): GrokBuildSandboxSummary {
  const picked = pickSandbox(entries);
  const mode = picked?.mode ?? null;
  const enabled = mode !== null && mode !== "disabled";
  const note = picked?.network ? `network ${picked.network}` : undefined;
  return {
    enabled: mode === null
      ? { value: false, key: "sandbox.mode" }
      : {
          value: enabled,
          key: "sandbox.mode",
          source: { path: picked!.path, layer: picked!.layer },
          ...(note ? { note } : {}),
        },
    autoAllowBashIfSandboxed: { value: false, key: "sandbox.autoAllowBashIfSandboxed" },
    allowUnsandboxedCommands: { value: true, key: "sandbox.allowUnsandboxedCommands" },
    filesystemDisabled: { value: !enabled, key: "sandbox.filesystem.disabled" },
    excludedCommands: [],
    filesystem: [],
    allowedDomains: [],
    deniedDomains: [],
    target: null,
  };
}

interface PickedString {
  value: string;
  path: string;
  layer: ConfigLayer;
}

function pickString(entries: GrokBuildSettingsEntry[], key: string): PickedString | null {
  let found: PickedString | null = null;
  for (const entry of entries) {
    const value = entry.values[key];
    if (typeof value !== "string" || value.trim().length === 0) continue;
    if (!found || rank(entry.layer) >= rank(found.layer)) {
      found = { value, path: entry.path, layer: entry.layer };
    }
  }
  return found;
}

function pickSandbox(
  entries: GrokBuildSettingsEntry[],
): { mode: string; network?: string; path: string; layer: ConfigLayer } | null {
  let found: { mode: string; network?: string; path: string; layer: ConfigLayer } | null = null;
  for (const entry of entries) {
    if (!isRecord(entry.values["sandbox"])) continue;
    const mode = entry.values["sandbox"]["mode"];
    if (typeof mode !== "string") continue;
    const network = entry.values["sandbox"]["networkAccess"];
    if (!found || rank(entry.layer) >= rank(found.layer)) {
      found = {
        mode,
        ...(typeof network === "string" ? { network } : {}),
        path: entry.path,
        layer: entry.layer,
      };
    }
  }
  return found;
}
