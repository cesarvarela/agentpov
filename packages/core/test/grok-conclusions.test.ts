import { describe, expect, it } from "vitest";

import {
  denyRules,
  grokBuildConclusions,
  sessionChips,
  verdictFor,
  winningRuleFor,
} from "../src/providers/grok-build/conclusions.js";
import { FOLDER, context, rule } from "./context-fixture.js";

// Moved from apps/desktop/test/renderer/derive.test.ts with the code.
describe("Grok Build conclusions", () => {
  it("lets a Grok project allow replace a user deny for the same Read rule", () => {
    const userPath = "/Users/me/.cursor/cli-config.json";
    const projectPath = `${FOLDER}/.cursor/cli.json`;
    const ctx = context("grok-build", {
      permissions: [
        rule("Read(src/**)", "deny", {
          path: userPath,
          layer: "user",
          matchesFile: true,
          overridden: true,
          overriddenBy: "project",
        }),
        rule("Read(src/**)", "allow", {
          path: projectPath,
          layer: "project",
          matchesFile: true,
        }),
        rule("Write(src/**)", "deny", {
          path: projectPath,
          layer: "project",
          matchesFile: true,
        }),
      ],
    });
    expect(verdictFor(ctx, "Read")).toBe("allow");
    expect(verdictFor(ctx, "Edit")).toBe("ask");
    expect(verdictFor(ctx, "Write")).toBe("deny");
    expect(winningRuleFor(ctx, "Read")?.path).toBe(projectPath);
    expect(winningRuleFor(ctx, "Read")?.decision).toBe("allow");
    expect(sessionChips(ctx).map((item) => item.label)).toEqual(["CLI mode"]);
  });

  it("keeps a Grok user deny over a project allow that names a different path", () => {
    const userPath = "/Users/me/.cursor/cli-config.json";
    const projectPath = `${FOLDER}/.cursor/cli.json`;
    const ctx = context("grok-build", {
      file: `${FOLDER}/src/api/handler.ts`,
      permissions: [
        rule("Read(src/**)", "deny", { path: userPath, layer: "user", matchesFile: true }),
        rule("Read(src/api/**)", "allow", { path: projectPath, layer: "project", matchesFile: true }),
      ],
    });
    expect(verdictFor(ctx, "Read")).toBe("deny");
    expect(winningRuleFor(ctx, "Read")?.rule).toBe("Read(src/**)");
    expect(denyRules(ctx).map((item) => item.rule)).toEqual(["Read(src/**)"]);
  });
});

describe("Grok Build deny rows", () => {
  const USER = "/Users/me/.cursor/cli-config.json";
  const PROJECT = `${FOLDER}/.cursor/cli.json`;

  it("leaves out the rule behind a verdict, however it is written, and keeps another live deny", () => {
    // Target `src/a.ts`: the winning deny is a glob, not `Read(src/a.ts)`.
    const ctx = context("grok-build", {
      permissions: [
        rule("Read(src/**)", "deny", { path: USER, layer: "user" }),
        rule("Read(./src/*.ts)", "deny", { path: PROJECT, layer: "project" }),
      ],
    });
    const conclusions = grokBuildConclusions(ctx, "/Users/me");
    expect(conclusions.verdicts.map((row) => row.rule?.rule)).toEqual(["Read(./src/*.ts)", undefined]);
    expect(conclusions.denyRules).toEqual([{ path: USER, layer: "user", rule: "Read(src/**)" }]);
  });

  it("drops the repeated row when the winning deny reads like the call", () => {
    const ctx = context("grok-build", {
      permissions: [rule("Read(src/a.ts)", "deny", { path: USER, layer: "user" })],
    });
    expect(grokBuildConclusions(ctx, "/Users/me").denyRules).toEqual([]);
  });
});
