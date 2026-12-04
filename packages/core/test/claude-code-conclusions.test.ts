import { describe, expect, it } from "vitest";

import {
  claudeCodeConclusions,
  denyRules,
  noInstructionsText,
  overridingDecisionFor,
  ruleNote,
  sessionChips,
  verdictFor,
  winningRuleFor,
} from "../src/providers/claude-code/conclusions.js";
import type { DefaultVerdict } from "../src/providers/claude-code/types.js";
import { context, effective, memory, rule } from "./context-fixture.js";

// Moved from apps/desktop/test/renderer/derive.test.ts with the code.
const claude = (overrides: Parameters<typeof context>[1] = {}) => context("claude-code", overrides);

describe("Claude Code empty states", () => {
  it("names AGENTS.md in the empty state unless the mode ignores it", () => {
    expect(noInstructionsText(claude(), "file")).toBe(
      "No CLAUDE.md or AGENTS.md applies to this file.",
    );
    const claudeOnly = claude({
      effective: effective({
        instructionFiles: { value: "claude-md", key: "instructionFiles" },
      }),
    });
    expect(noInstructionsText(claudeOnly, "folder")).toBe(
      "No CLAUDE.md applies to this folder.",
    );
  });
});

describe("Claude Code verdicts", () => {
  it("skips ignored rules", () => {
    const ctx = claude({
      permissions: [
        rule("Edit(src/**)", "deny", { ignored: "allowManagedPermissionRulesOnly" }),
        rule("Edit(src/**)", "allow", { layer: "managed" }),
      ],
    });
    expect(verdictFor(ctx, "Edit")).toBe("allow");
    expect(winningRuleFor(ctx, "Edit")?.layer).toBe("managed");
    expect(denyRules(ctx)).toEqual([]);
  });

  it("lets a Read(path) deny block Edit and Write on the same path", () => {
    const allow = rule("Edit(src/**)", "allow", {
      overridden: true,
      overriddenBy: "user",
      overriddenByDecision: "deny",
    });
    const deny = rule("Read(src/a.ts)", "deny", { layer: "user" });
    const ctx = claude({ permissions: [allow, deny] });
    expect(verdictFor(ctx, "Edit")).toBe("deny");
    expect(verdictFor(ctx, "Write")).toBe("deny");
    expect(winningRuleFor(ctx, "Edit")).toBe(deny);
    expect(overridingDecisionFor(ctx.permissions, allow)).toBe("deny");
  });

  it("names the decision the resolver recorded, not one re-derived from the other rules", () => {
    // A folder view: the deny hits the folder too, but on another path, so the
    // resolver recorded the ask (which covers the allow) as the overrider.
    const allow = rule("Edit(./src/api/**)", "allow", {
      layer: "local",
      overridden: true,
      overriddenBy: "project",
      overriddenByDecision: "ask",
    });
    const ask = rule("Edit(./src/**)", "ask");
    const deny = rule("Edit(./.env)", "deny");
    const ctx = claude({ permissions: [allow, ask, deny] });
    expect(overridingDecisionFor(ctx.permissions, allow)).toBe("ask");
    expect(ruleNote(ctx.permissions, allow)).toEqual({
      tone: "overridden",
      text: "overridden by ask in project settings",
    });
    expect(overridingDecisionFor(ctx.permissions, ask)).toBeUndefined();
    expect(ruleNote(ctx.permissions, ask)).toEqual({ tone: "allow" });
  });

  it("decides Write from Edit(path) rules, since Write(path) rules are ignored", () => {
    const ctx = claude({
      permissions: [
        rule("Write(src/**)", "deny", { ignored: "Write(path) rules are never consulted" }),
        rule("Edit(src/**)", "allow"),
      ],
    });
    expect(verdictFor(ctx, "Write")).toBe("allow");
    expect(verdictFor(ctx, "Read")).toBe("ask");
  });

  it("falls back to the resolver's no-rule verdicts, and a matching rule still wins", () => {
    const defaults = [
      { tool: "Read", decision: "allow" as const, reason: "reads inside the working directories don't prompt" },
      { tool: "Edit", decision: "allow" as const, reason: "acceptEdits approves edits in the working directories" },
      { tool: "Write", decision: "allow" as const, reason: "acceptEdits approves edits in the working directories" },
    ];
    const ctx = claude({ defaultVerdicts: defaults });
    expect(verdictFor(ctx, "Edit")).toBe("allow");
    expect(verdictFor(ctx, "Read")).toBe("allow");

    const denied = claude({ defaultVerdicts: defaults, permissions: [rule("Edit(src/**)", "deny")] });
    expect(verdictFor(denied, "Edit")).toBe("deny");
    expect(verdictFor(denied, "Write")).toBe("deny");
  });

  it("leaves an ignored Write(path) deny out of the Write verdict", () => {
    const ctx = claude({
      permissions: [rule("Write(src/**)", "deny", { ignored: "never consulted" })],
    });
    expect(verdictFor(ctx, "Write")).toBe("ask");
  });
});

// Docs: /permission-modes ("Available modes", "Protected paths"); the order is
// checked against Claude Code 2.1.329.
describe("Claude Code's checks against rules", () => {
  const edits = (verdict: Omit<DefaultVerdict, "tool">): DefaultVerdict[] => [
    { tool: "Read", decision: "allow", reason: "reads inside the working directories don't prompt" },
    { tool: "Edit", ...verdict },
    { tool: "Write", ...verdict },
  ];
  const protectedAsk = edits({ decision: "ask", reason: "protected path, so acceptEdits still prompts", beats: "allow-rules" });
  const mode = (value: string) => effective({ permissionMode: { value, key: "permissions.defaultMode" } });
  const rows = (ctx: ReturnType<typeof claude>) =>
    Object.fromEntries(claudeCodeConclusions(ctx, "/h").verdicts.map((row) => [row.tool, row]));

  it("doesn't let an allow rule pre-approve a protected-path write", () => {
    const ctx = claude({ defaultVerdicts: protectedAsk, permissions: [rule("Edit(.claude/**)", "allow")] });
    expect(verdictFor(ctx, "Edit")).toBe("ask");
    expect(winningRuleFor(ctx, "Edit")).toBeUndefined();
    expect(rows(ctx).Write).toEqual({
      tool: "Write",
      decision: "ask",
      reason: "Edit(.claude/**) can't pre-approve it · protected path, so acceptEdits still prompts",
    });
    // The Read row has no safety check, so its allow rule still allows.
    const read = claude({ defaultVerdicts: protectedAsk, permissions: [rule("Read(.claude/**)", "allow")] });
    expect(rows(read).Read).toMatchObject({ decision: "allow", rule: { rule: "Read(.claude/**)" } });
  });

  it("still lets deny and ask rules decide before a safety check", () => {
    const deny = rule("Edit(.claude/**)", "deny");
    const denied = claude({ defaultVerdicts: protectedAsk, permissions: [rule("Edit(.claude/**)", "allow"), deny] });
    expect(verdictFor(denied, "Edit")).toBe("deny");
    expect(winningRuleFor(denied, "Edit")).toBe(deny);

    const ask = rule("Edit(.claude/**)", "ask");
    const asked = claude({ defaultVerdicts: protectedAsk, permissions: [ask] });
    expect(verdictFor(asked, "Edit")).toBe("ask");
    expect(winningRuleFor(asked, "Edit")).toBe(ask);
    expect(rows(asked).Edit).toMatchObject({ decision: "ask", rule: { rule: "Edit(.claude/**)" } });
  });

  it("turns an ask rule's prompt into a denial under dontAsk", () => {
    const ctx = claude({
      effective: mode("dontAsk"),
      defaultVerdicts: edits({ decision: "deny", reason: "dontAsk denies what isn't pre-approved" }),
      permissions: [rule("Edit(src/**)", "ask")],
    });
    expect(verdictFor(ctx, "Edit")).toBe("deny");
    expect(winningRuleFor(ctx, "Edit")).toBeUndefined();
    expect(rows(ctx).Edit).toEqual({
      tool: "Edit",
      decision: "deny",
      reason: "dontAsk denies the prompt Edit(src/**) would show",
    });
  });

  it("keeps plan mode's refusal over an allow rule", () => {
    const ctx = claude({
      effective: mode("plan"),
      defaultVerdicts: edits({ decision: "deny", reason: "plan mode blocks edits until you approve the plan", beats: "allow-rules" }),
      permissions: [rule("Edit(src/**)", "allow")],
    });
    expect(verdictFor(ctx, "Write")).toBe("deny");
    expect(rows(ctx).Edit).toEqual({
      tool: "Edit",
      decision: "deny",
      reason: "Edit(src/**) can't pre-approve it · plan mode blocks edits until you approve the plan",
    });
  });

  it("keeps a hard block over every rule", () => {
    const reason = "writes outside the working directories are refused (/Users/me/.claude/settings.json)";
    const ctx = claude({
      defaultVerdicts: edits({ decision: "deny", reason, beats: "all-rules" }),
      permissions: [rule("Edit(//elsewhere/**)", "allow"), rule("Edit(//elsewhere/**)", "ask")],
    });
    expect(verdictFor(ctx, "Edit")).toBe("deny");
    expect(winningRuleFor(ctx, "Edit")).toBeUndefined();
    expect(rows(ctx).Edit).toEqual({ tool: "Edit", decision: "deny", reason });
    // With nothing matching, the row reads like any other no-rule row.
    const bare = claude({ defaultVerdicts: edits({ decision: "deny", reason, beats: "all-rules" }) });
    expect(rows(bare).Edit).toEqual({ tool: "Edit", decision: "deny", reason: `no rule matches · ${reason}` });
  });

  it("lets an allow rule decide an ordinary path", () => {
    const allow = rule("Edit(src/**)", "allow");
    const ctx = claude({
      defaultVerdicts: edits({ decision: "ask", reason: "Claude Code prompts before edits" }),
      permissions: [allow],
    });
    expect(verdictFor(ctx, "Edit")).toBe("allow");
    expect(winningRuleFor(ctx, "Edit")).toBe(allow);
    expect(rows(ctx).Edit).toMatchObject({ decision: "allow", rule: { rule: "Edit(src/**)" } });
  });

  it("keeps the no-rule rows", () => {
    expect(rows(claude({ defaultVerdicts: protectedAsk })).Edit).toEqual({
      tool: "Edit",
      decision: "ask",
      reason: "no rule matches · protected path, so acceptEdits still prompts",
    });
    expect(rows(claude()).Edit).toEqual({ tool: "Edit", decision: "ask", reason: "no rule matches · Claude Code will prompt" });
    expect(rows(claude({ effective: mode("acceptEdits") })).Edit).toEqual({
      tool: "Edit",
      decision: "ask",
      reason: "no rule matches · left to acceptEdits mode",
    });
  });
});

describe("Claude Code session chips", () => {
  it("lists the mode always and other switches only when not default", () => {
    expect(sessionChips(claude()).map((item) => item.id)).toEqual(["permissionMode"]);
    const ctx = claude({
      effective: effective({
        disableAllHooks: { value: true, key: "disableAllHooks" },
        autoMemory: { value: false, key: "autoMemoryEnabled" },
        outputStyle: { value: "terse", key: "outputStyle" },
      }),
    });
    expect(sessionChips(ctx).map((item) => `${item.label}=${item.value}`)).toEqual([
      "mode=default",
      "output style=terse",
      "auto memory=off",
      "hooks=all disabled",
    ]);
  });
});

describe("rules aimed at the folder", () => {
  // Moved from the desktop's `ruleTargetsFolder`: which matching rules the
  // folder view lists under "this folder" rather than as inherited.
  it("flags a rule whose literal path is the folder or inside it", () => {
    const folder = claude().folder;
    const ctx = claude({
      file: `${folder}/src/api`,
      targetKind: "directory",
      permissions: [
        "src/api/**",
        "./src/api",
        "/src/api/v1/*.ts",
        `//${folder.slice(1)}/src/api/x`,
        "~/elsewhere/**",
        "src/**",
        "**/*.ts",
        "src/apiary/**",
        undefined,
      ].map((specifier) => rule(specifier === undefined ? "Read" : `Read(${specifier})`, "allow")),
    });
    expect(claudeCodeConclusions(ctx, "/home/dev").ruleAimsAtFolder).toEqual([
      true, true, true, true, false, false, false, false, false,
    ]);
  });

  it("flags none for the project root or a file", () => {
    const folder = claude().folder;
    const permissions = [rule("Read(src/**)", "allow")];
    expect(claudeCodeConclusions(claude({ file: folder, targetKind: "directory", permissions }), "/h").ruleAimsAtFolder).toEqual([false]);
    expect(claudeCodeConclusions(claude({ file: `${folder}/src/a.ts`, permissions }), "/h").ruleAimsAtFolder).toEqual([false]);
  });
});

describe("Claude Code deny rows", () => {
  const USER = "/Users/me/.claude/settings.json";

  it("leaves out the rule behind a verdict, however it is written, and keeps another live deny", () => {
    // Target `src/a.ts`: neither rule reads `Read(src/a.ts)`.
    const winner = rule("Read(./src/*.ts)", "deny");
    const other = rule("Read(src/**)", "deny", { path: USER, layer: "user" });
    const ctx = claude({ permissions: [winner, other] });
    const conclusions = claudeCodeConclusions(ctx, "/h");
    expect(conclusions.verdicts.map((row) => row.rule?.rule)).toEqual([
      "Read(./src/*.ts)",
      "Read(./src/*.ts)",
      "Read(./src/*.ts)",
    ]);
    expect(conclusions.denyRules).toEqual([{ path: USER, layer: "user", rule: "Read(src/**)" }]);
  });

  it("compares the rule itself, so the same text in another file is still listed", () => {
    const ctx = claude({
      permissions: [
        rule("Read(./src/a.ts)", "deny"),
        rule("Read(./src/a.ts)", "deny", { path: USER, layer: "user" }),
      ],
    });
    expect(claudeCodeConclusions(ctx, "/h").denyRules).toEqual([
      { path: USER, layer: "user", rule: "Read(./src/a.ts)" },
    ]);
  });
});

describe("instructions the folder adds", () => {
  // Moved from the renderer's `splitFolderEntries`: the rule is Claude Code's.
  const folder = claude().folder;
  const entries = [
    memory("claude-md", `${folder}/CLAUDE.md`),
    memory("claude-md", `${folder}/src/CLAUDE.md`, { layer: "directory" }),
    memory("claude-md", `${folder}/src/api/CLAUDE.md`, { layer: "directory" }),
    memory("claude-md", `${folder}/src/api/v1/CLAUDE.md`, { layer: "directory" }),
    memory("rule", `${folder}/.claude/rules/api.md`, { appliesToGlobs: ["src/api/**"] }),
    memory("claude-md", `${folder}/src/apiary/CLAUDE.md`, { layer: "directory" }),
    memory("claude-md", "/Users/me/.claude/CLAUDE.md", { layer: "user" }),
  ];

  it("flags directory files at or under the folder; ancestors and project rules are inherited", () => {
    const ctx = claude({ file: `${folder}/src/api`, targetKind: "directory", memory: entries });
    expect(claudeCodeConclusions(ctx, "/h").addedByFolder).toEqual([
      false, false, true, true, false, false, false,
    ]);
  });

  it("flags none for the project root or a file", () => {
    const root = claude({ file: folder, targetKind: "directory", memory: entries });
    expect(claudeCodeConclusions(root, "/h").addedByFolder).toEqual(entries.map(() => false));
    const file = claude({ file: `${folder}/src/api/a.ts`, memory: entries });
    expect(claudeCodeConclusions(file, "/h").addedByFolder).toEqual(entries.map(() => false));
  });
});
