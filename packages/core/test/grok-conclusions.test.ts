import { describe, expect, it } from "vitest";

import {
  denyRules,
  grokBuildConclusions,
  type GrokResolved,
  sessionChips,
  verdictFor,
  winningRuleFor,
} from "../src/providers/grok-build/conclusions.js";
import type { GrokBuildMemoryEntry } from "../src/index.js";
import { pathFor } from "../src/kernel/paths.js";
import { FOLDER, HOME, context, memory as anyMemory, rule } from "./context-fixture.js";

/** How the resolver's run reads a rule's path, for a hand-built context. */
const paths = (projectRoot = FOLDER) => ({ p: pathFor("darwin"), homeDir: HOME, projectRoot });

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
    const conclusions = grokBuildConclusions(ctx, paths());
    expect(conclusions.verdicts.map((row) => row.rule?.rule)).toEqual(["Read(./src/*.ts)", undefined]);
    expect(conclusions.denyRules).toEqual([{ path: USER, layer: "user", rule: "Read(src/**)" }]);
  });

  it("drops the repeated row when the winning deny reads like the call", () => {
    const ctx = context("grok-build", {
      permissions: [rule("Read(src/a.ts)", "deny", { path: USER, layer: "user" })],
    });
    expect(grokBuildConclusions(ctx, paths()).denyRules).toEqual([]);
  });
});

describe("Grok Build rule notes", () => {
  const USER = "/Users/me/.cursor/cli-config.json";
  const PROJECT = `${FOLDER}/.cursor/cli.json`;
  const notes = (extra: Partial<GrokResolved> = {}) =>
    grokBuildConclusions(
      context("grok-build", {
        file: `${FOLDER}/src/api/handler.ts`,
        permissions: [
          rule("Read(src/**)", "deny", { path: USER, layer: "user" }),
          rule("Read(src/api/**)", "allow", { path: PROJECT, layer: "project" }),
        ],
        ...extra,
      }),
      paths(),
    ).ruleNotes;

  it("says a matching allow loses to the deny that decides the file", () => {
    expect(notes()).toEqual([
      { tone: "deny" },
      { tone: "overridden", text: "overridden by deny in user settings" },
    ]);
  });

  it("gives rules of the same decision no losing note", () => {
    expect(
      notes({
        permissions: [
          rule("Read(src/**)", "allow", { path: USER, layer: "user" }),
          rule("Read(src/api/**)", "allow", { path: PROJECT, layer: "project" }),
          rule("Write(src/**)", "deny", { path: PROJECT, layer: "project" }),
        ],
      }),
    ).toEqual([{ tone: "allow" }, { tone: "allow" }, { tone: "deny" }]);
  });

  it("keeps the plain matching note for a folder, whose rules need not hit the same files", () => {
    expect(notes({ file: `${FOLDER}/src`, targetKind: "directory" })).toEqual([
      { tone: "deny" },
      { tone: "allow" },
    ]);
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
    expect(grokBuildConclusions(ctx, paths()).addedByFolder).toEqual([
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
    expect(grokBuildConclusions(ctx, paths()).addedByFolder).toEqual([false]);
  });

  it("flags none for the project root or a file", () => {
    const root = context("grok-build", { file: FOLDER, targetKind: "directory", memory: entries });
    expect(grokBuildConclusions(root, paths()).addedByFolder).toEqual(entries.map(() => false));
    const file = context("grok-build", { file: `${FOLDER}/src/api/a.ts`, memory: entries });
    expect(grokBuildConclusions(file, paths()).addedByFolder).toEqual(entries.map(() => false));
  });
});

describe("Grok Build rules aimed at the folder", () => {
  // Read the way Grok Build's matcher reads a CLI rule: relative to the
  // project root (`gitRoot ?? folder`), `~` expanded, a leading `/` absolute.
  const aims = (
    specs: string[],
    { file = `${FOLDER}/src/api`, folder = FOLDER, projectRoot = FOLDER } = {},
  ) =>
    grokBuildConclusions(
      context("grok-build", {
        folder,
        file,
        targetKind: "directory",
        permissions: specs.map((text) => rule(text, "allow")),
      }),
      paths(projectRoot),
    ).ruleAimsAtFolder;

  it("reads a leading / as an absolute path, not project-relative", () => {
    expect(aims(["Read(/src/api/**)", "Write(/src/api)"])).toEqual([false, false]);
  });

  it("flags an absolute pattern under the project root that aims at the folder", () => {
    expect(
      aims([
        `Read(${FOLDER}/src/api/**)`,
        `Write(${FOLDER}/src/api/generated/*.ts)`,
        `Read(${FOLDER}/src/**)`,
        "Read(/elsewhere/src/api/**)",
        // The matcher never matches a `//` pattern, so it aims at nothing.
        `Read(//${FOLDER.slice(1)}/src/api/**)`,
      ]),
    ).toEqual([true, true, false, false, false]);
  });

  it("flags project-relative patterns as before", () => {
    expect(
      aims(["Read(src/api/**)", "Read(./src/api)", "Read(src/**)", "Read(**)", "Read(**/*.ts)"]),
    ).toEqual([true, true, false, false, false]);
  });

  it("expands ~ to the home directory", () => {
    // HOME is /Users/me and the project /Users/me/app.
    expect(aims(["Read(~/app/src/api/**)", "Read(~/elsewhere/**)"])).toEqual([true, false]);
  });

  it("never flags a rule that names no path", () => {
    expect(aims(["Shell(src/api/run.sh)", "WebFetch(src/api)", "Mcp(src/api)"])).toEqual([
      false,
      false,
      false,
    ]);
  });

  it("reads patterns against the git root when the opened folder sits below it", () => {
    const below = { folder: "/repo/services", file: "/repo/services/api", projectRoot: "/repo" };
    expect(aims(["Read(services/api/**)", "Read(api/**)", "Write(/repo/services/api/x)"], below)).toEqual([
      true,
      false,
      true,
    ]);
    // The opened folder itself is the root of the view: nothing aims at it.
    expect(aims(["Read(services/**)"], { ...below, file: "/repo/services" })).toEqual([false]);
  });
});
