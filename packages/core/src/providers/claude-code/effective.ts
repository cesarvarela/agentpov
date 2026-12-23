import { enabledPluginsSetting } from "./plugins.js";
import {
  asBoolean,
  asString,
  effectiveSetting,
  settingsByPriority,
  valueAt,
} from "./settings.js";
import {
  type EffectiveSettings,
  type EffectiveValue,
  type InstructionFilesMode,
  type SettingsEntry,
} from "./types.js";

const PERMISSION_MODES = new Set([
  "default",
  "acceptEdits",
  "plan",
  "auto",
  "dontAsk",
  "bypassPermissions",
  "manual",
]);

const INSTRUCTION_FILES = new Set<InstructionFilesMode>([
  "claude-md-or-agents-md",
  "claude-md-and-agents-md",
  "claude-md",
  "managed-only",
]);

/**
 * The built-in plugin that reads `AGENTS.md` (Claude Code 2.1.277+). Its ID
 * became `cc-plugin-agents-md@builtin` in v2.1.285; from then on an entry
 * under either ID is read (docs: /memory, "Choose which instruction files
 * load"). `enabledPlugins` is read under both IDs too (checked against
 * Claude Code 2.1.329).
 */
export const AGENTS_MD_PLUGIN = "cc-plugin-agents-md@builtin";
/** The ID before v2.1.285, still accepted. */
export const LEGACY_AGENTS_MD_PLUGIN = "agents-md@builtin";
/** Both IDs, the current one first: it wins inside one settings file. */
const AGENTS_MD_PLUGIN_IDS = [AGENTS_MD_PLUGIN, LEGACY_AGENTS_MD_PLUGIN] as const;

/**
 * Session-wide switches, each with the settings file that decided it.
 * Docs: /settings-reference (each key), /memory#agents-md (`instructionFiles`).
 */
export function collectEffective(settings: SettingsEntry[]): EffectiveSettings {
  const permissionMode = effectiveSetting(settings, "permissions.defaultMode", {
    parse: (raw) => {
      const value = asString(raw);
      return value && PERMISSION_MODES.has(value) ? value : undefined;
    },
    default: "auto",
    // Docs: `auto` and `bypassPermissions` are ignored in project and local settings.
    reject: (value, entry) =>
      (value === "auto" || value === "bypassPermissions") &&
      (entry.layer === "project" || entry.layer === "local")
        ? `${value} can't be set from ${entry.layer} settings`
        : undefined,
  });
  if (!permissionMode.source) startingMode(settings, permissionMode);
  if (permissionMode.value === "auto") {
    const lock = autoModeDisabledBy(settings);
    if (lock) {
      permissionMode.value = "default";
      permissionMode.note = `auto mode is turned off by disableAutoMode in ${lock}`;
    }
  }
  if (permissionMode.value === "bypassPermissions") {
    const lock = effectiveSetting(settings, "permissions.disableBypassPermissionsMode", {
      parse: (raw) => (raw === "disable" ? "disable" : undefined),
      default: undefined as "disable" | undefined,
    });
    if (lock.value === "disable" && lock.source) {
      permissionMode.value = "default";
      permissionMode.note = `bypassPermissions is disabled by permissions.disableBypassPermissionsMode in ${lock.source.path}`;
    }
  }

  const instructionFiles = instructionFilesSetting(settings);
  // The plugin's two IDs are one plugin: the strongest settings file that
  // mentions either ID decides, and inside that file the current ID wins
  // (checked against Claude Code 2.1.329: user `legacy: false` plus project
  // `current: true` leaves it on). Off, only CLAUDE.md files load, whatever
  // `instructionFiles` says, `managed-only` included (checked against 2.1.329).
  const agentsMdPlugin = enabledPluginsSetting(AGENTS_MD_PLUGIN_IDS, settings);
  if (agentsMdPlugin && !agentsMdPlugin.value) {
    const how = agentsMdPlugin.versionList ? "left off by a version list" : "disabled";
    instructionFiles.value = "claude-md";
    instructionFiles.note = `the built-in agents-md plugin is ${how} in ${agentsMdPlugin.path}, so only CLAUDE.md files load`;
  }

  return {
    permissionMode,
    outputStyle: effectiveSetting(settings, "outputStyle", { parse: asString, default: "Default" }),
    instructionFiles,
    autoMemory: effectiveSetting(settings, "autoMemoryEnabled", { parse: asBoolean, default: true }),
    disableAllHooks: effectiveSetting(settings, "disableAllHooks", { parse: asBoolean, default: false }),
    allowManagedHooksOnly: effectiveSetting(settings, "allowManagedHooksOnly", {
      parse: asBoolean,
      default: false,
      layers: ["managed"],
    }),
    workflows: workflowsOn(settings),
  };
}

/**
 * The mode when no usable `permissions.defaultMode` is set. Docs
 * (/permission-modes, "Which mode a session starts in"): since Claude Code
 * 2.1.283 interactive terminal and VS Code sessions start in `auto`; a
 * project or local file asking for `bypassPermissions` with no other
 * `defaultMode` starts in Manual (`default`). Which account and model auto
 * mode is available for can't be read from files, so the note says so.
 */
function startingMode(settings: SettingsEntry[], mode: EffectiveValue<string>): void {
  const asksForBypass = settings.some(
    (entry) => valueAt(entry.values, "permissions.defaultMode") === "bypassPermissions",
  );
  if (asksForBypass) {
    mode.value = "default";
    return;
  }
  const builtIn = "built-in since 2.1.283; default mode if your model or account has no auto mode";
  mode.note = mode.note ? `${mode.note}; ${builtIn}` : builtIn;
}

/**
 * The settings file that turns auto mode off, if one does. Docs
 * (/settings-reference#disableautomode): `"disable"` in any file, at the top
 * level or under `permissions`; sessions that would start in auto start in
 * `default`.
 */
function autoModeDisabledBy(settings: SettingsEntry[]): string | undefined {
  return settingsByPriority(settings).find((entry) =>
    ["disableAutoMode", "permissions.disableAutoMode"].some(
      (key) => valueAt(entry.values, key) === "disable",
    ),
  )?.path;
}

const DEFAULT_INSTRUCTION_FILES: InstructionFilesMode = "claude-md-or-agents-md";

/**
 * `pluginConfigs.<id>.options.instructionFiles` for the built-in AGENTS.md
 * plugin, read under both of its IDs (docs: /settings-reference
 * `pluginConfigs`: "Before v2.1.285, the plugin's ID was `agents-md@builtin`.
 * Later versions read an entry under either ID.").
 *
 * Claude Code merges before it validates: layer by layer, weakest first, it
 * spreads the legacy ID's options and then the current ID's over the result.
 * So the raw value comes from the strongest file that sets it under either
 * ID, the current ID winning inside one file, and only then is it checked: a
 * value that isn't one of the four modes reads as the default, without
 * falling back to the other ID or a weaker file (checked against Claude Code
 * 2.1.329 for user settings; managed over user is from the 2.1.329 binary,
 * since managed settings couldn't be exercised).
 *
 * Docs (/memory#agents-md): ignored in project and local settings files.
 */
function instructionFilesSetting(settings: SettingsEntry[]): EffectiveValue<InstructionFilesMode> {
  const keyFor = (id: string) => `pluginConfigs.${id}.options.instructionFiles`;
  const notes: string[] = [];
  const withNotes = (out: EffectiveValue<InstructionFilesMode>) => {
    if (notes.length > 0) out.note = notes.join("; ");
    return out;
  };
  for (const entry of settingsByPriority(settings)) {
    const id = AGENTS_MD_PLUGIN_IDS.find((candidate) => valueAt(entry.values, keyFor(candidate)) !== undefined);
    if (!id) continue;
    if (entry.layer !== "managed" && entry.layer !== "user") {
      notes.push(`ignored in ${entry.path} (${entry.layer} settings can't set it)`);
      continue;
    }
    const raw = valueAt(entry.values, keyFor(id));
    if (typeof raw === "string" && INSTRUCTION_FILES.has(raw as InstructionFilesMode)) {
      return withNotes({
        value: raw as InstructionFilesMode,
        key: keyFor(id),
        source: { path: entry.path, layer: entry.layer },
      });
    }
    // No `source`: the value shown is Claude Code's default, not this file's.
    notes.push(
      `${JSON.stringify(raw)} in ${entry.path} isn't an instructionFiles mode, so the default applies`,
    );
    return withNotes({ value: DEFAULT_INSTRUCTION_FILES, key: keyFor(id) });
  }
  return withNotes({ value: DEFAULT_INSTRUCTION_FILES, key: keyFor(AGENTS_MD_PLUGIN) });
}

/**
 * Whether saved workflows are on. Docs (/settings-reference): `disableWorkflows:
 * true` in any file turns them off and nothing turns them back on; otherwise
 * `enableWorkflows` decides by the usual precedence; unset means on, except on
 * the Pro plan (which agentpov can't see).
 */
function workflowsOn(settings: SettingsEntry[]): EffectiveValue<boolean> {
  const disabler = settingsByPriority(settings).find(
    (entry) => entry.values["disableWorkflows"] === true,
  );
  if (disabler) {
    return {
      value: false,
      key: "disableWorkflows",
      source: { path: disabler.path, layer: disabler.layer },
    };
  }
  const enable = effectiveSetting(settings, "enableWorkflows", { parse: asBoolean, default: true });
  if (!enable.source) enable.note = "on by default, except on the Pro plan";
  return enable;
}
