import { userClaudeDir, type ResolveRun } from "./run.js";
import { toPosix } from "../../kernel/paths.js";
import {
  additionalDirectories,
  blockReadsOutsideWorkingDirectories,
  blockWritesOutsideWorkingDirectories,
} from "./permissions.js";
import { type DefaultVerdict, type EffectiveSettings, type SettingsEntry } from "./types.js";

/**
 * Directories whose contents stay protected from unprompted writes, matched
 * as any path segment, case-insensitively. From the Claude Code 2.1.329
 * binary and confirmed by experiment (`.claude/commands`, `agents` and
 * `skills` are protected); the docs (/permission-modes, "Protected paths")
 * list a subset and end in "and others". `.claude/worktrees/` is exempt. The
 * docs also exempt session-specific paths (the session's plan files, a
 * background session's scratch directory, markdown in the auto-memory and
 * subagent-memory directories); those are not modelled.
 */
const PROTECTED_DIRS = new Set([
  ".git",
  ".vscode",
  ".idea",
  ".claude",
  ".husky",
  ".cargo",
  ".devcontainer",
  ".yarn",
  ".mvn",
]);

/** Protected file names, matched on the basename. Same source as above. */
const PROTECTED_FILES = new Set([
  ".gitconfig",
  ".gitmodules",
  ".bashrc",
  ".bash_profile",
  ".zshrc",
  ".zprofile",
  ".profile",
  ".zshenv",
  ".zlogin",
  ".zlogout",
  ".bash_login",
  ".bash_aliases",
  ".bash_logout",
  ".envrc",
  ".ripgreprc",
  ".mcp.json",
  ".claude.json",
  ".npmrc",
  ".yarnrc",
  ".yarnrc.yml",
  ".pnp.cjs",
  ".pnp.loader.mjs",
  ".pnpmfile.cjs",
  "bunfig.toml",
  ".bunfig.toml",
  ".bazelrc",
  ".bazelversion",
  ".bazeliskrc",
  ".pre-commit-config.yaml",
  "lefthook.yml",
  ".lefthook.yml",
  "lefthook.yaml",
  ".lefthook.yaml",
  "gradle-wrapper.properties",
  "maven-wrapper.properties",
  ".devcontainer.json",
  "pyrightconfig.json",
]);

/** Is `path` a protected path for Claude Code's permission prompts? */
export function isProtectedPath(path: string): boolean {
  const segments = toPosix(path).toLowerCase().split("/").filter(Boolean);
  const name = segments[segments.length - 1] ?? "";
  if (PROTECTED_FILES.has(name)) return true;
  for (let i = 0; i < segments.length; i += 1) {
    const segment = segments[i]!;
    if (segment === ".config" && segments[i + 1] === "git") return true;
    if (!PROTECTED_DIRS.has(segment)) continue;
    // The worktrees Claude Code creates under `.claude/` are not protected.
    if (segment === ".claude" && segments[i + 1] === "worktrees") continue;
    // Something inside the directory (the bare directory is not a file).
    if (i < segments.length - 1) return true;
  }
  return false;
}

/** Is `target` at or under `root`? Both absolute. */
function within(run: ResolveRun, root: string, target: string): boolean {
  const rel = run.p.relative(root, target);
  const up = rel === ".." || rel.startsWith(`..${run.p.sep}`);
  return rel === "" || (!up && !run.p.isAbsolute(rel));
}

/**
 * Directories under Claude Code's config directory that
 * `permissions.blockReadsOutsideWorkingDirectories` leaves readable, for the
 * file tools and for sandboxed Bash commands alike. Checked against Claude
 * Code 2.1.329.
 */
export const READ_BLOCK_EXEMPT_DIRS = ["skills", "plugins", "rules", "agents", "commands"] as const;

/**
 * Does `permissions.blockReadsOutsideWorkingDirectories` leave `path` readable
 * by the file tools? The docs (/settings-reference): "Files Claude Code itself
 * needs stay readable, such as your skills, plugins, rules, agents, commands,
 * and the `CLAUDE.md` memory file under `~/.claude/`." Checked against Claude
 * Code 2.1.329: `<config dir>/CLAUDE.md` and everything under
 * `<config dir>/{skills,plugins,rules,agents,commands}`, where the config dir
 * is `CLAUDE_CONFIG_DIR` when set, else `~/.claude`. Such a read is not
 * blocked, but not approved either: it gets what the mode gives any read
 * outside the working directories. Matched case-sensitively.
 */
export function isReadBlockExempt(run: ResolveRun, path: string): boolean {
  const configDir = userClaudeDir(run);
  if (run.p.relative(configDir, path) === "CLAUDE.md") return true;
  return READ_BLOCK_EXEMPT_DIRS.some((name) => within(run, run.p.join(configDir, name), path));
}

/**
 * Is `path` a Claude Code settings file, which
 * `permissions.blockWritesOutsideWorkingDirectories` keeps unwritable? Docs
 * (/permission-modes): "Claude Code refuses `Write`, `Edit`, and
 * `NotebookEdit` writes to settings files in every permission mode". Read as:
 * any `.claude/settings.json` or `.claude/settings.local.json`, the user
 * settings file under the config directory, and the managed settings file
 * with its `managed-settings.d/` drop-ins. Checked against Claude Code
 * 2.1.329 for `.claude/settings.json` inside the project.
 */
export function isClaudeSettingsFile(run: ResolveRun, path: string): boolean {
  const segments = toPosix(path).split("/");
  const last = segments.slice(-2).join("/");
  if (last === ".claude/settings.json" || last === ".claude/settings.local.json") return true;
  if (path === run.p.join(userClaudeDir(run), "settings.json")) return true;
  if (path === run.managedSettingsPath) return true;
  const dropIns = run.p.join(run.p.dirname(run.managedSettingsPath), "managed-settings.d");
  return run.p.dirname(path) === dropIns;
}

/**
 * What Claude Code's own checks do with a Read, Edit or Write call on the
 * target: the permission mode, the working-directory boundary (the opened
 * folder plus `permissions.additionalDirectories`), the protected-path list
 * and the two `block*OutsideWorkingDirectories` switches. `beats` says which
 * rules a verdict stands against; `conclusions.ts` applies them in Claude
 * Code's order (docs: /permission-modes, "Available modes" and "Protected
 * paths"; checked against Claude Code 2.1.329):
 *
 * - Edit and Write: deny rules; then hard blocks (`"all-rules"`): a path
 *   outside the working directories under
 *   `blockWritesOutsideWorkingDirectories`, and, while that is on, any
 *   settings file; then ask rules (which `dontAsk` turns into denials); then
 *   the protected-path safety check (`"allow-rules"`: "`permissions.allow`
 *   rules in settings files do not pre-approve protected-path writes"); then
 *   plan mode's refusal (`"allow-rules"`, observed even with an allow rule);
 *   then acceptEdits, allow rules and the mode's default.
 * - Read: the `blockReadsOutsideWorkingDirectories` refusal (`"all-rules"`,
 *   observed even with a matching allow rule); then rules; then the mode.
 *
 * Docs: /permission-modes and /permissions. Most cells are stated there
 * outright. Two are inferred: a read outside the working directories in
 * `default`, `acceptEdits` and `plan` prompts (only reads inside are listed
 * as prompt-free), and `dontAsk` denies a read outside (it denies whatever
 * would prompt). Auto mode's classifier and plan approval can't be seen
 * statically, so those cells name the mechanism rather than a final answer:
 * `ask` for what the classifier decides, `deny` for edits waiting on a plan.
 * A protected path in plan mode is `ask`: the classifier decides when auto
 * mode is available during planning, else Claude Code prompts.
 * With `blockReadsOutsideWorkingDirectories` on, a Read outside is `deny` in
 * every mode: the file tools refuse it (the prompt the docs mention is for
 * Bash read commands). Claude Code's own files under its config directory
 * (`isReadBlockExempt`) are exempt and get the mode's usual outcome.
 */
export function claudeDefaultVerdicts(
  run: ResolveRun,
  settings: SettingsEntry[],
  effective: EffectiveSettings,
): DefaultVerdict[] {
  const mode = effective.permissionMode.value;
  const workingDirs = [run.folder, ...additionalDirectories(run, settings).map((d) => d.dir)];
  const inside = workingDirs.some((dir) => within(run, dir, run.file));
  const blockReads = blockReadsOutsideWorkingDirectories(settings);
  const blockWrites = blockWritesOutsideWorkingDirectories(settings);
  const isProtected = isProtectedPath(run.file);

  const read = ((): Omit<DefaultVerdict, "tool"> => {
    if (inside) {
      return { decision: "allow", reason: "reads inside the working directories don't prompt" };
    }
    const exempt = blockReads !== undefined && isReadBlockExempt(run, run.file);
    if (blockReads && !exempt) {
      // The file tools refuse these reads in every mode; only Bash reads prompt.
      return {
        decision: "deny",
        reason: `the file tools refuse reads outside the working directories (${blockReads.path})`,
        beats: "all-rules",
      };
    }
    const outcome = ((): Omit<DefaultVerdict, "tool"> => {
      switch (mode) {
        case "bypassPermissions":
          return { decision: "allow", reason: "bypassPermissions runs everything" };
        case "dontAsk":
          return { decision: "deny", reason: "outside the working directories; dontAsk denies what would prompt" };
        case "auto":
          return { decision: "allow", reason: "auto mode reads outside the working directories without a prompt, network paths aside" };
        default:
          return { decision: "ask", reason: "outside the working directories, so Claude Code will prompt" };
      }
    })();
    return exempt
      ? { ...outcome, reason: `${outcome.reason}; blockReadsOutsideWorkingDirectories exempts Claude Code's own files` }
      : outcome;
  })();

  const edit = ((): Omit<DefaultVerdict, "tool"> => {
    if (!inside && blockWrites) {
      return {
        decision: "deny",
        reason: `writes outside the working directories are refused (${blockWrites.path})`,
        beats: "all-rules",
      };
    }
    if (blockWrites && isClaudeSettingsFile(run, run.file)) {
      return {
        decision: "deny",
        reason: `settings files can't be written while blockWritesOutsideWorkingDirectories is on (${blockWrites.path})`,
        beats: "all-rules",
      };
    }
    if (mode === "bypassPermissions") {
      return { decision: "allow", reason: "bypassPermissions runs everything, protected paths included" };
    }
    if (isProtected) {
      // The safety check runs before allow rules, so none can pre-approve it.
      const safety = (decision: DefaultVerdict["decision"], reason: string): Omit<DefaultVerdict, "tool"> => ({
        decision,
        reason,
        beats: "allow-rules",
      });
      switch (mode) {
        case "plan":
          return safety("ask", "protected path; in plan mode auto mode's classifier decides, or Claude Code prompts");
        case "dontAsk":
          return safety("deny", "protected path; dontAsk denies what would prompt");
        case "auto":
          return safety("ask", "protected path; auto mode's classifier decides");
        case "acceptEdits":
          return safety("ask", "protected path, so acceptEdits still prompts");
        default:
          return safety("ask", "protected path; Claude Code will prompt");
      }
    }
    switch (mode) {
      case "plan":
        return { decision: "deny", reason: "plan mode blocks edits until you approve the plan", beats: "allow-rules" };
      case "dontAsk":
        return { decision: "deny", reason: "dontAsk denies what isn't pre-approved" };
      case "auto":
        return inside
          ? { decision: "allow", reason: "auto mode approves edits in the working directory (the classifier can still block one)" }
          : { decision: "ask", reason: "outside the working directories; auto mode's classifier decides" };
      case "acceptEdits":
        return inside
          ? { decision: "allow", reason: "acceptEdits approves edits in the working directories" }
          : { decision: "ask", reason: "outside the working directories, so acceptEdits still prompts" };
      default:
        return { decision: "ask", reason: "Claude Code prompts before edits" };
    }
  })();

  return [
    { tool: "Read", ...read },
    { tool: "Edit", ...edit },
    { tool: "Write", ...edit },
  ];
}
