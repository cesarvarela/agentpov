import { posix } from "node:path";
import { describe, expect, it } from "vitest";

import { isProtectedPath, isReadBlockExempt } from "../src/providers/claude-code/default-verdicts.js";
import { resolveContext, type DefaultVerdict, type PermissionDecision } from "../src/index.js";
import { memfs } from "./memfs.js";

// Docs: /permission-modes ("Available modes", "Protected paths") and
// /permissions. The protected-path list is the one in the Claude Code 2.1.329
// binary; the docs list a subset and end in "and others".

const HOME = "/home/dev";
const FOLDER = "/work/app";

async function verdicts(
  settings: Record<string, unknown>,
  target: string,
  extra: Record<string, string> = {},
): Promise<Record<string, PermissionDecision>> {
  const ctx = await resolveContext(FOLDER, target, {
    fs: memfs({
      [`${HOME}/.claude/settings.json`]: JSON.stringify(settings),
      [`${FOLDER}/src/a.ts`]: "",
      ...extra,
    }),
    homeDir: HOME,
    platform: "linux",
    targetKind: "file",
  });
  return Object.fromEntries((ctx.defaultVerdicts ?? []).map((v) => [v.tool, v.decision]));
}

const mode = (defaultMode: string) => ({ permissions: { defaultMode } });

describe("Claude Code's no-rule verdicts", () => {
  it("reads inside the working directory without a prompt and asks before edits by default", async () => {
    expect(await verdicts({}, "src/a.ts")).toEqual({ Read: "allow", Edit: "ask", Write: "ask" });
  });

  it("approves edits inside the working directory under acceptEdits, but not outside", async () => {
    expect(await verdicts(mode("acceptEdits"), "src/a.ts")).toEqual({
      Read: "allow",
      Edit: "allow",
      Write: "allow",
    });
    expect(await verdicts(mode("acceptEdits"), "/elsewhere/b.ts")).toEqual({
      Read: "ask",
      Edit: "ask",
      Write: "ask",
    });
  });

  it("treats permissions.additionalDirectories as working directories", async () => {
    const settings = { permissions: { defaultMode: "acceptEdits", additionalDirectories: ["/shared"] } };
    expect(await verdicts(settings, "/shared/lib.ts")).toMatchObject({ Read: "allow", Edit: "allow" });
  });

  it("still prompts for protected paths under acceptEdits, and runs them under bypassPermissions", async () => {
    expect(await verdicts(mode("acceptEdits"), ".git/config")).toMatchObject({ Edit: "ask" });
    expect(await verdicts(mode("acceptEdits"), ".claude/settings.json")).toMatchObject({ Edit: "ask" });
    expect(await verdicts(mode("acceptEdits"), ".npmrc")).toMatchObject({ Edit: "ask" });
    expect(await verdicts(mode("bypassPermissions"), ".git/config")).toMatchObject({ Edit: "allow" });
  });

  it("blocks edits in plan mode and denies what would prompt in dontAsk", async () => {
    expect(await verdicts(mode("plan"), "src/a.ts")).toEqual({ Read: "allow", Edit: "deny", Write: "deny" });
    expect(await verdicts(mode("dontAsk"), "src/a.ts")).toEqual({ Read: "allow", Edit: "deny", Write: "deny" });
    expect(await verdicts(mode("dontAsk"), "/elsewhere/b.ts")).toMatchObject({ Read: "deny" });
  });

  it("runs everything under bypassPermissions unless a block setting says otherwise", async () => {
    expect(await verdicts(mode("bypassPermissions"), "/elsewhere/b.ts")).toEqual({
      Read: "allow",
      Edit: "allow",
      Write: "allow",
    });
    const blocked = {
      permissions: {
        defaultMode: "bypassPermissions",
        blockReadsOutsideWorkingDirectories: true,
        blockWritesOutsideWorkingDirectories: true,
      },
    };
    // The file tools refuse those reads outright; the prompt is for Bash reads.
    expect(await verdicts(blocked, "/elsewhere/b.ts")).toEqual({ Read: "deny", Edit: "deny", Write: "deny" });
    // The blocks only concern paths outside the working directories.
    expect(await verdicts(blocked, "src/a.ts")).toEqual({ Read: "allow", Edit: "allow", Write: "allow" });
  });

  it("refuses reads outside the working directories in every mode when blocked", async () => {
    for (const defaultMode of ["default", "acceptEdits", "plan", "auto"]) {
      const blocked = { permissions: { defaultMode, blockReadsOutsideWorkingDirectories: true } };
      expect(await verdicts(blocked, "/elsewhere/b.ts")).toMatchObject({ Read: "deny" });
    }
  });

  it("approves edits in the working directory under auto, and leaves the rest to the classifier", async () => {
    // /permission-modes: "Read-only actions and file edits in your working
    // directory are auto-approved", except protected-path writes.
    expect(await verdicts(mode("auto"), "src/a.ts")).toEqual({ Read: "allow", Edit: "allow", Write: "allow" });
    expect(await verdicts(mode("auto"), ".git/config")).toMatchObject({ Edit: "ask" });
    expect(await verdicts(mode("auto"), "/elsewhere/b.ts")).toMatchObject({ Read: "ask", Edit: "ask" });
  });

  it("doesn't take a sibling whose name starts with two dots for a parent", async () => {
    expect(await verdicts({}, "..notes/a.md")).toMatchObject({ Read: "allow" });
  });

  it("ignores bypassPermissions set from project settings", async () => {
    const extra = {
      [`${FOLDER}/.claude/settings.json`]: JSON.stringify(mode("bypassPermissions")),
    };
    expect(await verdicts({}, "src/a.ts", extra)).toMatchObject({ Edit: "ask" });
  });
});

// Docs: /settings-reference, permissions.blockReadsOutsideWorkingDirectories:
// "Files Claude Code itself needs stay readable, such as your skills,
// plugins, rules, agents, commands, and the CLAUDE.md memory file under
// ~/.claude/." Checked against Claude Code 2.1.329: those reads get what the
// mode gives any read outside the working directories.
describe("blockReadsOutsideWorkingDirectories and Claude Code's own files", () => {
  async function read(defaultMode: string, target: string, configDir?: string): Promise<DefaultVerdict> {
    const dir = configDir ?? `${HOME}/.claude`;
    const ctx = await resolveContext(FOLDER, target, {
      fs: memfs({
        [`${dir}/settings.json`]: JSON.stringify({
          permissions: { defaultMode, blockReadsOutsideWorkingDirectories: true },
        }),
        [`${FOLDER}/src/a.ts`]: "",
      }),
      homeDir: HOME,
      platform: "linux",
      targetKind: "file",
      ...(configDir ? { configDir } : {}),
    });
    return ctx.defaultVerdicts!.find((v) => v.tool === "Read")!;
  }

  const exemptOutcome: Record<string, PermissionDecision> = {
    default: "ask",
    acceptEdits: "ask",
    plan: "ask",
    dontAsk: "deny",
    bypassPermissions: "allow",
  };

  it("gives the config dir's CLAUDE.md, skills and rules the mode's usual outcome", async () => {
    for (const target of [`${HOME}/.claude/CLAUDE.md`, `${HOME}/.claude/skills/x/SKILL.md`, `${HOME}/.claude/rules/a.md`]) {
      for (const [defaultMode, decision] of Object.entries(exemptOutcome)) {
        const verdict = await read(defaultMode, target);
        expect(verdict.decision, `${defaultMode} ${target}`).toBe(decision);
        expect(verdict.reason).toMatch(/blockReadsOutsideWorkingDirectories exempts Claude Code's own files/);
      }
    }
    expect((await read("default", `${HOME}/.claude/CLAUDE.md`)).reason).toBe(
      "outside the working directories, so Claude Code will prompt; blockReadsOutsideWorkingDirectories exempts Claude Code's own files",
    );
  });

  it("still refuses the rest of the config dir and anything else outside", async () => {
    for (const target of [`${HOME}/.claude/settings.json`, `${HOME}/.claude/plans/p.md`, "/etc/hosts"]) {
      for (const defaultMode of Object.keys(exemptOutcome)) {
        const verdict = await read(defaultMode, target);
        expect(verdict.decision, `${defaultMode} ${target}`).toBe("deny");
        expect(verdict.reason).toMatch(/the file tools refuse reads outside the working directories/);
      }
    }
  });

  it("follows CLAUDE_CONFIG_DIR", async () => {
    const configDir = "/cfg/claude";
    for (const [defaultMode, decision] of Object.entries(exemptOutcome)) {
      expect((await read(defaultMode, `${configDir}/CLAUDE.md`, configDir)).decision).toBe(decision);
      expect((await read(defaultMode, `${configDir}/agents/a.md`, configDir)).decision).toBe(decision);
    }
    expect((await read("default", `${configDir}/CLAUDE.md`, configDir)).reason).toMatch(/exempts/);
    for (const target of [`${HOME}/.claude/CLAUDE.md`, `${HOME}/.claude/skills/x/SKILL.md`, `${configDir}/settings.json`, "/etc/hosts"]) {
      const verdict = await read("bypassPermissions", target, configDir);
      expect(verdict.decision, target).toBe("deny");
      expect(verdict.reason).toMatch(/the file tools refuse reads/);
    }
  });

  it("leaves reads outside unchanged with the block off", async () => {
    expect(await verdicts({}, `${HOME}/.claude/CLAUDE.md`)).toMatchObject({ Read: "ask" });
    expect(await verdicts(mode("dontAsk"), `${HOME}/.claude/settings.json`)).toMatchObject({ Read: "deny" });
    expect(await verdicts(mode("bypassPermissions"), `${HOME}/.claude/plans/p.md`)).toMatchObject({ Read: "allow" });
  });
});

describe("isReadBlockExempt", () => {
  it("matches the config dir's CLAUDE.md and its own subdirectories, case-sensitively", () => {
    const ctx = { p: posix, homeDir: HOME } as unknown as Parameters<typeof isReadBlockExempt>[0];
    expect(isReadBlockExempt(ctx, `${HOME}/.claude/CLAUDE.md`)).toBe(true);
    expect(isReadBlockExempt(ctx, `${HOME}/.claude/commands/c.md`)).toBe(true);
    expect(isReadBlockExempt(ctx, `${HOME}/.claude/plugins/cache/p/x.json`)).toBe(true);
    expect(isReadBlockExempt(ctx, `${HOME}/.claude/claude.md`)).toBe(false);
    expect(isReadBlockExempt(ctx, `${HOME}/.claude/Skills/x/SKILL.md`)).toBe(false);
    expect(isReadBlockExempt(ctx, `${HOME}/.claude/skillsx/a.md`)).toBe(false);
    expect(isReadBlockExempt(ctx, `${HOME}/.claude/projects/p/memory/MEMORY.md`)).toBe(false);
    expect(isReadBlockExempt(ctx, `${HOME}/CLAUDE.md`)).toBe(false);
  });
});

describe("isProtectedPath", () => {
  it("matches protected directories anywhere in the path and protected file names", () => {
    expect(isProtectedPath("/work/app/.git/hooks/pre-commit")).toBe(true);
    expect(isProtectedPath("/work/app/.VSCode/settings.json")).toBe(true);
    expect(isProtectedPath("/home/dev/.config/git/config")).toBe(true);
    expect(isProtectedPath("/work/app/.mcp.json")).toBe(true);
    expect(isProtectedPath("/home/dev/.zshrc")).toBe(true);
    expect(isProtectedPath("/work/app/src/a.ts")).toBe(false);
  });

  it("leaves Claude Code's own worktrees alone", () => {
    expect(isProtectedPath("/work/app/.claude/worktrees/feature/src/a.ts")).toBe(false);
    expect(isProtectedPath("/work/app/.claude/skills/x/SKILL.md")).toBe(true);
  });
});
