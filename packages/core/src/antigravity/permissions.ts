import { asStringArray, isRecord } from "../json.js";
import { tidy, toAbsolute } from "../paths.js";
import {
  type ConfigLayer,
  type EffectiveValue,
  type PermissionDecision,
  type PermissionRule,
  type SandboxListItem,
  type SandboxPathRule,
  type SandboxSummary,
} from "../types.js";
import { expandHome, type AgyRun } from "./paths.js";
import { type AgySettingsBundle } from "./settings.js";

const DECISION_STRENGTH: readonly PermissionDecision[] = ["deny", "ask", "allow"];
const FILE_ACTIONS = new Set(["read_file", "write_file"]);

/** Parses Antigravity's `action(target)` rule syntax (no space before `(`). */
function parseAgyRule(raw: string): { tool: string; specifier?: string } | null {
  const trimmed = raw.trim();
  const match = /^([a-z_]+)\((.+)\)$/.exec(trimmed);
  if (!match) return null;
  const tool = match[1]!;
  const specifier = match[2]!.trim();
  if (specifier.length === 0) return null;
  return { tool, specifier };
}

/** Resolves an Antigravity `read_file` / `write_file` target path. */
function resolveFileRulePath(run: AgyRun, specifier: string): string {
  if (specifier === "*") return "*";
  const expanded = expandHome(run, specifier);
  return toAbsolute(run.p, run.folder, expanded);
}

/** True when `path` is equal to `root` or sits underneath it. */
function isUnderOrEqual(path: string, root: string): boolean {
  if (root === "/") return path.startsWith("/");
  return path === root || path.startsWith(`${root}/`);
}

/**
 * Does a `read_file(...)` or `write_file(...)` specifier cover `run.file`?
 * Antigravity grants recursive access to contained files and folders.
 * For a directory target, also matches when the rule points inside the dir.
 */
function agyPathMatchesTarget(run: AgyRun, specifier: string): boolean {
  if (specifier === "*") return true;
  const resolved = resolveFileRulePath(run, specifier);
  if (isUnderOrEqual(run.file, resolved)) return true;
  if (run.targetKind === "directory" && isUnderOrEqual(resolved, run.file)) {
    return true;
  }
  return false;
}

function readGrantsFromObject(
  run: AgyRun,
  obj: unknown,
  path: string,
  layer: ConfigLayer,
  out: PermissionRule[],
): void {
  if (!isRecord(obj)) return;
  for (const decision of DECISION_STRENGTH) {
    for (const rawRule of asStringArray(obj[decision])) {
      const parsed = parseAgyRule(rawRule);
      if (!parsed) continue;
      const matchesFile =
        FILE_ACTIONS.has(parsed.tool) && parsed.specifier !== undefined
          ? agyPathMatchesTarget(run, parsed.specifier)
          : false;
      out.push({
        rule: rawRule.trim(),
        tool: parsed.tool,
        ...(parsed.specifier !== undefined ? { specifier: parsed.specifier } : {}),
        decision,
        matchesFile,
        overridden: false,
        path,
        layer,
      });
    }
  }
}

/**
 * Do two Antigravity rules compete for the resolved target?
 * - Same action and both match the file (or identical rule string for non-file rules)
 * - Implicit rule: `deny read_file(path)` blocks `write_file(path)`!
 */
function agyCompetes(a: PermissionRule, b: PermissionRule): boolean {
  if (a.ignored || b.ignored) return false;
  if (a.tool !== b.tool) {
    return (
      b.tool === "read_file" &&
      b.decision === "deny" &&
      b.matchesFile &&
      a.tool === "write_file" &&
      a.matchesFile
    );
  }
  if (a.matchesFile && b.matchesFile) return true;
  return a.rule === b.rule;
}

/**
 * Collects all Antigravity permission rules across:
 * 1. Global shared grants (`~/.gemini/config/config.json` `userSettings.globalPermissionGrants`)
 * 2. CLI global grants (`~/.gemini/antigravity-cli/settings.json` `permissions`)
 * 3. Matched project grants (`~/.gemini/config/projects/<id>.json` `permissionGrants`)
 *
 * Precedence is strictly `deny > ask > allow` across all layers.
 */
export function collectAgyPermissions(
  run: AgyRun,
  settings: AgySettingsBundle,
): PermissionRule[] {
  const rules: PermissionRule[] = [];

  if (settings.globalConfig && isRecord(settings.globalConfig.values["userSettings"])) {
    readGrantsFromObject(
      run,
      settings.globalConfig.values["userSettings"]["globalPermissionGrants"],
      settings.globalConfig.path,
      "user",
      rules,
    );
  }

  if (settings.cliSettings) {
    readGrantsFromObject(
      run,
      settings.cliSettings.values["permissions"],
      settings.cliSettings.path,
      "user",
      rules,
    );
  }

  if (settings.projectConfig) {
    readGrantsFromObject(
      run,
      settings.projectConfig.values["permissionGrants"],
      settings.projectConfig.path,
      "local",
      rules,
    );
  }

  // Mark overridden rules: any competing rule with a strictly stronger decision
  // (`deny` > `ask` > `allow`) overrides this rule.
  for (const rule of rules) {
    const mine = DECISION_STRENGTH.indexOf(rule.decision);
    let bestStrength = mine;
    let winnerLayer: ConfigLayer | undefined;
    for (const other of rules) {
      if (other === rule) continue;
      const otherStrength = DECISION_STRENGTH.indexOf(other.decision);
      if (otherStrength < bestStrength && agyCompetes(rule, other)) {
        bestStrength = otherStrength;
        winnerLayer = other.layer;
      }
    }
    if (winnerLayer !== undefined) {
      rule.overridden = true;
      rule.overriddenBy = winnerLayer;
    }
  }

  return rules;
}

/* -------------------------------------------------------------------------- */
/* Terminal Sandbox                                                           */
/* -------------------------------------------------------------------------- */

function resolveSandboxEnabled(
  settings: AgySettingsBundle,
): EffectiveValue<boolean> {
  // 1. Project-level Antigravity App settings override.
  if (settings.projectConfig && isRecord(settings.projectConfig.values["settings"])) {
    const ps = settings.projectConfig.values["settings"];
    const preset = ps["permissionPreset"];
    if (preset === "AGENT_PERMISSION_PRESET_DEFAULT" || preset === "AGENT_PERMISSION_PRESET_AUTO") {
      return {
        value: true,
        key: "settings.permissionPreset",
        source: { path: settings.projectConfig.path, layer: "local" },
      };
    }
    if (preset === "AGENT_PERMISSION_PRESET_TURBO" || preset === "AGENT_PERMISSION_PRESET_REQUEST_REVIEW") {
      return {
        value: false,
        key: "settings.permissionPreset",
        source: { path: settings.projectConfig.path, layer: "local" },
      };
    }
    if (typeof ps["enableTerminalSandbox"] === "boolean") {
      return {
        value: ps["enableTerminalSandbox"],
        key: "settings.enableTerminalSandbox",
        source: { path: settings.projectConfig.path, layer: "local" },
      };
    }
  }

  // 2. CLI `settings.json`.
  if (settings.cliSettings) {
    const cs = settings.cliSettings.values;
    if (cs["agentMode"] === "auto") {
      return {
        value: true,
        key: "agentMode",
        source: { path: settings.cliSettings.path, layer: "user" },
        note: "auto mode enables the terminal sandbox",
      };
    }
    if (typeof cs["enableTerminalSandbox"] === "boolean") {
      return {
        value: cs["enableTerminalSandbox"],
        key: "enableTerminalSandbox",
        source: { path: settings.cliSettings.path, layer: "user" },
      };
    }
  }

  // 3. Global Antigravity App `config.json`.
  if (settings.globalConfig && isRecord(settings.globalConfig.values["userSettings"])) {
    const us = settings.globalConfig.values["userSettings"];
    const preset = us["permissionPreset"];
    if (preset === "AGENT_PERMISSION_PRESET_DEFAULT" || preset === "AGENT_PERMISSION_PRESET_AUTO") {
      return {
        value: true,
        key: "userSettings.permissionPreset",
        source: { path: settings.globalConfig.path, layer: "user" },
      };
    }
    if (preset === "AGENT_PERMISSION_PRESET_TURBO" || preset === "AGENT_PERMISSION_PRESET_REQUEST_REVIEW") {
      return {
        value: false,
        key: "userSettings.permissionPreset",
        source: { path: settings.globalConfig.path, layer: "user" },
      };
    }
    if (typeof us["enableTerminalSandbox"] === "boolean") {
      return {
        value: us["enableTerminalSandbox"],
        key: "userSettings.enableTerminalSandbox",
        source: { path: settings.globalConfig.path, layer: "user" },
      };
    }
  }

  return {
    value: true,
    key: "agentMode",
    note: "enabled by default in auto/default preset when sandbox is available",
  };
}

/** Sensitive filenames Antigravity's terminal sandbox blocks by default. */
function isDefaultBlockedSensitivePath(run: AgyRun, target: string): boolean {
  const base = run.p.basename(target);
  if (base === ".env" || base.startsWith(".env.")) return true;
  const sshDir = tidy(run.p, run.p.join(run.homeDir, ".ssh"));
  const gitCreds = tidy(run.p, run.p.join(run.homeDir, ".git-credentials"));
  if (isUnderOrEqual(target, sshDir) || target === gitCreds) return true;
  return false;
}

export function collectAgySandbox(
  run: AgyRun,
  settings: AgySettingsBundle,
  permissions: PermissionRule[],
): SandboxSummary {
  const enabled = resolveSandboxEnabled(settings);
  const mode = settings.effective.permissionMode.value;
  const autoAllow = mode === "auto" || mode === "default" || mode === "proceed-in-sandbox";

  const filesystem: SandboxPathRule[] = [];
  const allowedDomains: SandboxListItem[] = [];
  const deniedDomains: SandboxListItem[] = [];
  const excludedCommands: SandboxListItem[] = [];

  for (const rule of permissions) {
    if (!rule.specifier) continue;
    if (rule.tool === "read_file" && (rule.decision === "allow" || rule.decision === "deny")) {
      filesystem.push({
        kind: rule.decision === "allow" ? "allowRead" : "denyRead",
        pattern: rule.specifier,
        resolved: resolveFileRulePath(run, rule.specifier),
        matchesTarget: rule.matchesFile,
        fromPermission: rule.rule,
        path: rule.path,
        layer: rule.layer,
      });
    } else if (rule.tool === "write_file" && (rule.decision === "allow" || rule.decision === "deny")) {
      filesystem.push({
        kind: rule.decision === "allow" ? "allowWrite" : "denyWrite",
        pattern: rule.specifier,
        resolved: resolveFileRulePath(run, rule.specifier),
        matchesTarget: rule.matchesFile,
        fromPermission: rule.rule,
        path: rule.path,
        layer: rule.layer,
      });
    } else if (rule.tool === "read_url") {
      if (rule.decision === "allow") {
        allowedDomains.push({
          value: rule.specifier,
          fromPermission: rule.rule,
          path: rule.path,
          layer: rule.layer,
        });
      } else if (rule.decision === "deny") {
        deniedDomains.push({
          value: rule.specifier,
          fromPermission: rule.rule,
          path: rule.path,
          layer: rule.layer,
        });
      }
    } else if (rule.tool === "unsandboxed" && rule.decision === "allow") {
      excludedCommands.push({
        value: rule.specifier,
        fromPermission: rule.rule,
        path: rule.path,
        layer: rule.layer,
      });
    }
  }

  let target: SandboxSummary["target"] = null;
  if (enabled.value) {
    const insideWorkspace = isUnderOrEqual(run.file, run.folder);
    const matchingDenyRead = filesystem.find((r) => r.kind === "denyRead" && r.matchesTarget);
    const matchingDenyWrite = filesystem.find((r) => r.kind === "denyWrite" && r.matchesTarget);
    const matchingAllowRead = filesystem.find((r) => r.kind === "allowRead" && r.matchesTarget);
    const matchingAllowWrite = filesystem.find((r) => r.kind === "allowWrite" && r.matchesTarget);
    const sensitive = isDefaultBlockedSensitivePath(run, run.file);

    let read: "allowed" | "denied";
    let write: "allowed" | "denied";
    const reasons: string[] = [];

    if (matchingDenyRead) {
      read = "denied";
      write = "denied";
      reasons.push(`read & write denied by ${matchingDenyRead.fromPermission}`);
    } else if (sensitive && !matchingAllowRead && !matchingAllowWrite) {
      read = "denied";
      write = "denied";
      reasons.push("sensitive path blocked by sandbox default");
    } else {
      if (insideWorkspace || matchingAllowRead || matchingAllowWrite) {
        read = "allowed";
      } else {
        read = "denied";
        reasons.push("outside workspace mounts");
      }

      if (matchingDenyWrite) {
        write = "denied";
        reasons.push(`write denied by ${matchingDenyWrite.fromPermission}`);
      } else if (insideWorkspace || matchingAllowWrite) {
        write = "allowed";
      } else {
        write = "denied";
      }
    }

    if (reasons.length === 0) {
      reasons.push(
        insideWorkspace
          ? "inside workspace (mounted read-write)"
          : matchingAllowWrite
            ? `mounted read-write via ${matchingAllowWrite.fromPermission}`
            : `mounted read-only via ${matchingAllowRead?.fromPermission ?? "rule"}`,
      );
    }

    target = { read, write, reason: reasons.join("; ") };
  }

  return {
    enabled,
    autoAllowBashIfSandboxed: {
      value: autoAllow,
      key: settings.effective.permissionMode.key,
      ...(settings.effective.permissionMode.source
        ? { source: settings.effective.permissionMode.source }
        : {}),
    },
    allowUnsandboxedCommands: {
      value: true,
      key: "allowUnsandboxedCommands",
      note: "commands outside the sandbox prompt (or are evaluated in auto mode)",
    },
    filesystemDisabled: {
      value: false,
      key: "enableTerminalSandbox",
    },
    excludedCommands,
    filesystem,
    allowedDomains,
    deniedDomains,
    target,
  };
}
