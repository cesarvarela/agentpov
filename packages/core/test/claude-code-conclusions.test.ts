import { describe, expect, it } from "vitest";

import {
  claudeCodeConclusions,
  denyRules,
  noInstructionsText,
  overridingDecisionFor,
  sessionChips,
  verdictFor,
  winningRuleFor,
} from "../src/providers/claude-code/conclusions.js";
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
    });
    const deny = rule("Read(src/a.ts)", "deny", { layer: "user" });
    const ctx = claude({ permissions: [allow, deny] });
    expect(verdictFor(ctx, "Edit")).toBe("deny");
    expect(verdictFor(ctx, "Write")).toBe("deny");
    expect(winningRuleFor(ctx, "Edit")).toBe(deny);
    expect(overridingDecisionFor(ctx.permissions, allow)).toBe("deny");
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
