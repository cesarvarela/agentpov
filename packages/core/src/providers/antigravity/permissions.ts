import { asStringArray, isRecord } from "../../kernel/json.js";
import { tidy, toAbsolute } from "../../kernel/paths.js";
import { type ConfigLayer } from "../../kernel/types.js";
import type {
  AntigravityEffectiveValue,
  AntigravityPermissionDecision,
  AntigravityPermissionRule,
  AntigravitySandboxListItem,
  AntigravitySandboxPathRule,
  AntigravitySandboxSummary,
} from "./types.js";
import { expandHome, type AgyRun } from "./paths.js";
import { type AgySettingsBundle } from "./settings.js";

const DECISION_STRENGTH: readonly AntigravityPermissionDecision[] = ["deny", "ask", "allow"];
/** File operations: only their specifiers are paths. */
export const FILE_ACTIONS: ReadonlySet<string> = new Set(["read_file", "write_file"]);

/** The parts of a run that say how a rule's path is read. */
export type AgyPathRules = Pick<AgyRun, "p" | "platform" | "homeDir" | "folder">;

/** Parses Antigravity's `action(target)` rule syntax (no space before `(`). */
function parseAgyRule(raw: string): { tool: string; specifier?: string } | null {
  const trimmed = raw.trim();
  const match = /^([a-z_][a-z0-9_]*)\((.+)\)$/.exec(trimmed);
  if (!match) return null;
  const tool = match[1]!;
  const specifier = match[2]!.trim();
  if (specifier.length === 0) return null;
  return { tool, specifier };
}

/**
 * Resolves an Antigravity `read_file` / `write_file` target path: `~` and
 * `~/x` against the home directory, an absolute path kept, anything else
 * joined onto the opened folder. `*` stays `*`.
 */
export function resolveFileRulePath(run: AgyPathRules, specifier: string): string {
  if (specifier === "*") return "*";
  const expanded = expandHome(run, specifier);
  return toAbsolute(run.p, run.folder, expanded);
}

/**
 * True when `target` is equal to `root` or sits underneath it.
 * Separator-aware across POSIX (`/`) and Windows (`\`, case-insensitive).
 */
export function isUnderOrEqual(
  run: Pick<AgyRun, "p" | "platform">,
  target: string,
  root: string,
): boolean {
  const cleanTarget = tidy(run.p, target);
  const cleanRoot = tidy(run.p, root);
  const cmpTarget = run.platform === "win32" ? cleanTarget.toLowerCase() : cleanTarget;
  const cmpRoot = run.platform === "win32" ? cleanRoot.toLowerCase() : cleanRoot;
  if (cmpTarget === cmpRoot) return true;
  const sep = run.p.sep;
  if (cmpRoot === "/" || cmpRoot === "\\" || /^[a-z]:\\$/i.test(cmpRoot)) {
    return cmpTarget.startsWith(cmpRoot);
  }
  const prefix = cmpRoot.endsWith(sep) ? cmpRoot : `${cmpRoot}${sep}`;
  return cmpTarget.startsWith(prefix);
}

/**
 * Does a `read_file(...)` or `write_file(...)` specifier cover `run.file`?
 * Antigravity grants recursive access to contained files and folders.
 * For a directory target, also matches when the rule points inside the dir so
 * the folder view can list rules that apply to files underneath it.
 */
function agyPathMatchesTarget(run: AgyRun, specifier: string): boolean {
  if (specifier === "*") return true;
  const resolved = resolveFileRulePath(run, specifier);
  if (isUnderOrEqual(run, run.file, resolved)) return true;
  if (run.targetKind === "directory" && isUnderOrEqual(run, resolved, run.file)) {
    return true;
  }
  return false;
}

/** True when file rule `other` covers `rule`'s path scope. */
function fileRuleCovers(
  run: AgyRun,
  rule: AntigravityPermissionRule,
  other: AntigravityPermissionRule,
): boolean {
  if (!rule.specifier || !other.specifier) return false;
  if (other.specifier === "*") return true;
  if (rule.specifier === "*") return false;
  const ruleResolved = resolveFileRulePath(run, rule.specifier);
  const otherResolved = resolveFileRulePath(run, other.specifier);
  return isUnderOrEqual(run, ruleResolved, otherResolved);
}

function readGrantsFromObject(
  run: AgyRun,
  obj: unknown,
  path: string,
  layer: ConfigLayer,
  out: AntigravityPermissionRule[],
): void {
  if (!isRecord(obj)) return;
  for (const decision of DECISION_STRENGTH) {
    for (const rawRule of asStringArray(obj[decision])) {
      const parsed = parseAgyRule(rawRule);
      if (!parsed) {
        run.diagnostics.push(
          `${path}: ignored malformed permission rule "${rawRule}" (expected action(target))`,
        );
        continue;
      }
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
 * Does `other` compete with (and potentially override) `rule` for the resolved
 * target?
 * - Same action: for a file target, both match the file; for a directory
 *   target, `other` must actually cover `rule`'s path (so `deny read_file(.env)`
 *   does not mark an unrelated `allow read_file(src/api)` as overridden).
 * - Implicit rule: `deny read_file(path)` blocks `write_file(path)`.
 * - Non-file rules: identical rule string.
 */
function agyCompetes(
  run: AgyRun,
  rule: AntigravityPermissionRule,
  other: AntigravityPermissionRule,
): boolean {
  if (rule.ignored || other.ignored) return false;
  if (rule.tool !== other.tool) {
    if (
      other.tool === "read_file" &&
      other.decision === "deny" &&
      other.matchesFile &&
      rule.tool === "write_file" &&
      rule.matchesFile
    ) {
      return run.targetKind === "file" ? true : fileRuleCovers(run, rule, other);
    }
    return false;
  }
  if (FILE_ACTIONS.has(rule.tool) && rule.matchesFile && other.matchesFile) {
    return run.targetKind === "file" ? true : fileRuleCovers(run, rule, other);
  }
  return rule.rule === other.rule;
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
): AntigravityPermissionRule[] {
  const rules: AntigravityPermissionRule[] = [];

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
      if (otherStrength < bestStrength && agyCompetes(run, rule, other)) {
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
): AntigravityEffectiveValue<boolean> {
  // 1. Project-level Antigravity App settings override (explicit boolean beats preset).
  if (settings.projectConfig && isRecord(settings.projectConfig.values["settings"])) {
    const ps = settings.projectConfig.values["settings"];
    if (typeof ps["enableTerminalSandbox"] === "boolean") {
      return {
        value: ps["enableTerminalSandbox"],
        key: "settings.enableTerminalSandbox",
        source: { path: settings.projectConfig.path, layer: "local" },
      };
    }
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
  }

  // 2. CLI `settings.json` (explicit boolean beats mode; `toolPermission` override beats `agentMode`).
  if (settings.cliSettings) {
    const cs = settings.cliSettings.values;
    if (typeof cs["enableTerminalSandbox"] === "boolean") {
      return {
        value: cs["enableTerminalSandbox"],
        key: "enableTerminalSandbox",
        source: { path: settings.cliSettings.path, layer: "user" },
      };
    }
    const toolPerm = cs["toolPermission"];
    if (toolPerm === "always-proceed" || toolPerm === "strict") {
      return {
        value: false,
        key: "toolPermission",
        source: { path: settings.cliSettings.path, layer: "user" },
        note: `${toolPerm} tool permission disables the default sandbox`,
      };
    }
    if (toolPerm === "proceed-in-sandbox") {
      return {
        value: true,
        key: "toolPermission",
        source: { path: settings.cliSettings.path, layer: "user" },
      };
    }
    if (cs["agentMode"] === "auto") {
      return {
        value: true,
        key: "agentMode",
        source: { path: settings.cliSettings.path, layer: "user" },
        note: "auto mode enables the terminal sandbox",
      };
    }
  }

  // 3. Global Antigravity App `config.json` (explicit boolean beats preset).
  if (settings.globalConfig && isRecord(settings.globalConfig.values["userSettings"])) {
    const us = settings.globalConfig.values["userSettings"];
    if (typeof us["enableTerminalSandbox"] === "boolean") {
      return {
        value: us["enableTerminalSandbox"],
        key: "userSettings.enableTerminalSandbox",
        source: { path: settings.globalConfig.path, layer: "user" },
      };
    }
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
  if (isUnderOrEqual(run, target, sshDir) || isUnderOrEqual(run, target, gitCreds)) return true;
  return false;
}

export function collectAgySandbox(
  run: AgyRun,
  settings: AgySettingsBundle,
  permissions: AntigravityPermissionRule[],
): AntigravitySandboxSummary {
  const enabled = resolveSandboxEnabled(settings);
  const mode = settings.effective.permissionMode.value;
  const autoAllow = mode === "auto" || mode === "default" || mode === "proceed-in-sandbox";

  const filesystem: AntigravitySandboxPathRule[] = [];
  const allowedDomains: AntigravitySandboxListItem[] = [];
  const deniedDomains: AntigravitySandboxListItem[] = [];
  const excludedCommands: AntigravitySandboxListItem[] = [];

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

  let target: AntigravitySandboxSummary["target"] = null;
  if (enabled.value) {
    // A rule decides the target's sandbox verdict only when it actually covers
    // `run.file` (for directories, a nested `deny read_file(.env)` applies to
    // `.env` underneath, not to the entire parent directory).
    const coversTarget = (rule: AntigravitySandboxPathRule): boolean =>
      rule.pattern === "*" || isUnderOrEqual(run, run.file, rule.resolved);

    const insideWorkspace = isUnderOrEqual(run, run.file, run.folder);
    const matchingDenyRead = filesystem.find((r) => r.kind === "denyRead" && coversTarget(r));
    const matchingDenyWrite = filesystem.find((r) => r.kind === "denyWrite" && coversTarget(r));
    const matchingAllowRead = filesystem.find((r) => r.kind === "allowRead" && coversTarget(r));
    const matchingAllowWrite = filesystem.find((r) => r.kind === "allowWrite" && coversTarget(r));
    const sensitive = isDefaultBlockedSensitivePath(run, run.file);

    let read: "allowed" | "denied";
    let write: "allowed" | "denied";
    const reasons: string[] = [];

    if (matchingDenyRead) {
      read = "denied";
      write = "denied";
      reasons.push(`read & write denied by ${matchingDenyRead.fromPermission}`);
    } else if (sensitive && !matchingAllowRead) {
      // A write_file deny still beats the allow that would open the write.
      read = "denied";
      write = matchingAllowWrite && !matchingDenyWrite ? "allowed" : "denied";
      reasons.push(
        matchingDenyWrite
          ? `read blocked by sandbox default; write denied by ${matchingDenyWrite.fromPermission}`
          : matchingAllowWrite
            ? `read blocked by sandbox default; write allowed via ${matchingAllowWrite.fromPermission}`
            : "sensitive path blocked by sandbox default",
      );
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
