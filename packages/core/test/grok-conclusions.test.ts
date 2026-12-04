import { describe, expect, it } from "vitest";

import {
  denyRules,
  grokBuildConclusions,
  sessionChips,
  verdictFor,
  winningRuleFor,
} from "../src/providers/grok-build/conclusions.js";
import type { GrokBuildMemoryEntry } from "../src/index.js";
import { FOLDER, context, memory as anyMemory, rule } from "./context-fixture.js";

/** A memory entry of a kind Grok Build has. */
const memory = (
  kind: GrokBuildMemoryEntry["kind"],
  path: string,
  extra: Partial<GrokBuildMemoryEntry> = {},
): GrokBuildMemoryEntry => ({ ...anyMemory(kind, path), kind, ...extra });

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

describe("Grok Build instructions the folder adds", () => {
  const entries = [
    memory("rule", "/Users/me/.cursor/plugins/local/kit/rules/style.mdc", { layer: "user", plugin: "kit" }),
    memory("agents-md", `${FOLDER}/AGENTS.md`),
    memory("rule", `${FOLDER}/.cursor/rules/ts.mdc`, { appliesToGlobs: ["src/api/**/*.ts"] }),
    memory("agents-md", `${FOLDER}/src/AGENTS.md`),
    memory("rule", `${FOLDER}/src/.cursor/rules/src.mdc`),
    memory("agents-md", `${FOLDER}/src/api/AGENTS.md`),
    memory("rule", `${FOLDER}/src/api/.cursor/rules/api.mdc`),
    memory("rule", `${FOLDER}/src/api/v1/.cursor/rules/nested/v1.mdc`),
  ];

  it("flags AGENTS.md and .cursor/rules read from the folder or below it", () => {
    const ctx = context("grok-build", { file: `${FOLDER}/src/api`, targetKind: "directory", memory: entries });
    expect(grokBuildConclusions(ctx, "/Users/me").addedByFolder).toEqual([
      false, // plugin rule
      false, // project root AGENTS.md
      false, // root rule, however narrowly its globs point here
      false, // an ancestor's AGENTS.md
      false, // an ancestor's rule
      true,
      true,
      true,
    ]);
  });

  it("keeps the root's .cursor/rules inherited when the folder is .cursor/rules itself", () => {
    const ctx = context("grok-build", {
      file: `${FOLDER}/.cursor/rules`,
      targetKind: "directory",
      memory: [memory("rule", `${FOLDER}/.cursor/rules/ts.mdc`)],
    });
    expect(grokBuildConclusions(ctx, "/Users/me").addedByFolder).toEqual([false]);
  });

  it("flags none for the project root or a file", () => {
    const root = context("grok-build", { file: FOLDER, targetKind: "directory", memory: entries });
    expect(grokBuildConclusions(root, "/Users/me").addedByFolder).toEqual(entries.map(() => false));
    const file = context("grok-build", { file: `${FOLDER}/src/api/a.ts`, memory: entries });
    expect(grokBuildConclusions(file, "/Users/me").addedByFolder).toEqual(entries.map(() => false));
  });
});
