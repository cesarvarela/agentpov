import { describe, expect, it } from "vitest";

import {
  denyRules,
  noInstructionsText,
  overridingDecisionFor,
  sessionChips,
  verdictFor,
  winningRuleFor,
} from "../src/providers/claude-code/conclusions.js";
import { context, effective, rule } from "./context-fixture.js";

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
