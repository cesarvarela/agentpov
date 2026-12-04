import { describe, expect, it } from "vitest";

import {
  antigravityConclusions,
  sessionChips,
  verdictFor,
} from "../src/providers/antigravity/conclusions.js";
import { resolveContext } from "../src/index.js";
import { pathFor } from "../src/kernel/paths.js";
import { FOLDER, HOME, antigravityEffective, context, rule } from "./context-fixture.js";
import { memfs } from "./memfs.js";

/** How the resolver's run reads a rule's path, for a hand-built context. */
const paths = { p: pathFor("darwin"), platform: "darwin" as const, homeDir: HOME, folder: FOLDER };

// Moved from apps/desktop/test/renderer/derive.test.ts with the code.
describe("Antigravity conclusions", () => {
  it("handles Antigravity verdicts and empty copy", () => {
    const agyCtx = context("antigravity", {
      permissions: [
        rule("read_file(.env)", "deny", {
          tool: "read_file",
          specifier: ".env",
          matchesFile: true,
        }),
        rule("write_file(.env)", "allow", {
          tool: "write_file",
          specifier: ".env",
          matchesFile: true,
          overridden: true,
          overriddenBy: "user",
        }),
      ],
    });
    expect(verdictFor(agyCtx, "read_file")).toBe("deny");
    expect(verdictFor(agyCtx, "write_file")).toBe("deny");

    // Workspace file with no matching rule defaults to allow in Antigravity,
    // except under strict mode where it asks.
    const defaultAgy = context("antigravity", {
      effective: antigravityEffective({
        permissionMode: { value: "auto", key: "agentMode" },
        instructionFiles: { value: "gemini-md-and-agents-md", key: "instructionFiles" },
        autoMemory: { value: false, key: "autoMemory" },
        workflows: { value: false, key: "workflows" },
      }),
    });
    expect(verdictFor(defaultAgy, "read_file")).toBe("allow");
    expect(verdictFor(defaultAgy, "write_file")).toBe("allow");
    expect(antigravityConclusions(defaultAgy, paths).text.noInstructions.file).toBe(
      "No AGENTS.md or GEMINI.md applies to this file.",
    );
    // Antigravity's session chips show only the mode (no Claude autoMemory/workflows leaks).
    expect(sessionChips(defaultAgy).map((item) => item.id)).toEqual(["permissionMode"]);
    expect(sessionChips(defaultAgy).map((item) => item.label)).toEqual(["mode"]);

    const strictAgy = context("antigravity", {
      effective: antigravityEffective({ permissionMode: { value: "strict", key: "toolPermission" } }),
    });
    expect(verdictFor(strictAgy, "read_file")).toBe("ask");
    expect(verdictFor(strictAgy, "write_file")).toBe("ask");

    // Its verdict rows are read_file and write_file, never Edit.
    expect(antigravityConclusions(defaultAgy, paths).verdicts.map((row) => row.tool)).toEqual([
      "read_file",
      "write_file",
    ]);
  });
});

describe("Antigravity deny rows", () => {
  const USER = "/Users/me/.gemini/antigravity-cli/settings.json";

  it("leaves out the rule behind a verdict, however it is written, and keeps another live deny", () => {
    // Target `src/a.ts`: the winning deny names its folder, not `read_file(src/a.ts)`.
    const ctx = context("antigravity", {
      permissions: [
        rule("read_file(./src)", "deny"),
        rule("read_file(/Users/me/app/src/a.ts)", "deny", { path: USER, layer: "user" }),
      ],
    });
    const conclusions = antigravityConclusions(ctx, paths);
    expect(conclusions.verdicts.map((row) => row.rule?.rule)).toEqual([
      "read_file(./src)",
      "read_file(./src)",
    ]);
    expect(conclusions.denyRules).toEqual([
      { path: USER, layer: "user", rule: "read_file(/Users/me/app/src/a.ts)" },
    ]);
  });
});

describe("Antigravity AGENTS.md note", () => {
  it("is AGENTS.md whatever a plugin's name puts in the reason", async () => {
    const home = "/Users/dev";
    const plugin = `${home}/.gemini/config/plugins/after-hours`;
    const ctx = await resolveContext("/projects/acme", "src/a.ts", {
      agent: "antigravity",
      fs: memfs({
        [`${plugin}/plugin.json`]: JSON.stringify({ name: "after-hours" }),
        [`${plugin}/rules/AGENTS.md`]: "Plugin rule",
      }),
      homeDir: home,
      platform: "darwin",
    });
    const agentsMd = ctx.memory.find((entry) => entry.kind === "agents-md");
    expect(agentsMd?.path).toBe(`${plugin}/rules/AGENTS.md`);
    expect(agentsMd?.reason).toMatch(/after/);
    if (ctx.agent !== "antigravity") throw new Error("not Antigravity");
    expect(ctx.conclusions.text.agentsMdNote).toBe("AGENTS.md");
  });
});

describe("Antigravity instructions the folder adds", () => {
  it("flags none: nothing is loaded because of where the target sits", async () => {
    const ctx = await resolveContext("/projects/acme", "src/api", {
      agent: "antigravity",
      fs: memfs({
        "/projects/acme/AGENTS.md": "root",
        // Antigravity does not walk below the workspace, so this is not loaded.
        "/projects/acme/src/api/AGENTS.md": "nested",
        "/projects/acme/src/api/x.ts": "",
      }),
      homeDir: "/Users/dev",
      platform: "darwin",
      targetKind: "directory",
    });
    if (ctx.agent !== "antigravity") throw new Error("not Antigravity");
    expect(ctx.memory.map((entry) => entry.path)).toEqual(["/projects/acme/AGENTS.md"]);
    expect(ctx.conclusions.addedByFolder).toEqual([false]);
  });
});

describe("Antigravity rules aimed at the folder", () => {
  // Read the way Antigravity's matcher reads a file rule's path: absolute
  // stays absolute, `~` is home, anything else is joined onto the opened folder.
  const aims = (specs: string[], file = `${FOLDER}/src/api`) =>
    antigravityConclusions(
      context("antigravity", {
        file,
        targetKind: "directory",
        permissions: specs.map((text) => {
          const [, tool, specifier] = /^([a-z_]+)\((.*)\)$/.exec(text)!;
          return rule(text, "allow", { tool: tool!, specifier: specifier! });
        }),
      }),
      paths,
    ).ruleAimsAtFolder;

  it("reads a leading / as an absolute filesystem path, not project-relative", () => {
    expect(aims(["read_file(/src/api)", "write_file(/src/api/generated)"])).toEqual([false, false]);
  });

  it("flags an absolute path that is the folder or inside it", () => {
    expect(
      aims([
        `read_file(${FOLDER}/src/api)`,
        `write_file(${FOLDER}/src/api/generated)`,
        `read_file(${FOLDER}/src)`,
        `read_file(//${FOLDER.slice(1)}/src/api)`,
      ]),
    ).toEqual([true, true, false, true]);
  });

  it("flags relative paths against the opened folder, by path", () => {
    expect(
      aims([
        "read_file(src/api)",
        "read_file(./src/api/v1)",
        "read_file(src)",
        "read_file(src/apiary)",
        "read_file(*)",
      ]),
    ).toEqual([true, true, false, false, false]);
  });

  it("expands ~ to the home directory", () => {
    // HOME is /Users/me and the opened folder /Users/me/app.
    expect(aims(["read_file(~/app/src/api)", "read_file(~/elsewhere)", "read_file(~)"])).toEqual([
      true,
      false,
      false,
    ]);
  });

  it("never flags a rule that names no path", () => {
    expect(
      aims(["command(src/api)", "read_url(src/api)", "unsandboxed(src/api)", "mcp(src/api)"]),
    ).toEqual([false, false, false, false]);
  });

  it("flags none for the opened folder or a file", () => {
    expect(aims(["read_file(src/api)"], FOLDER)).toEqual([false]);
    const file = context("antigravity", {
      file: `${FOLDER}/src/api/a.ts`,
      permissions: [rule("read_file(src/api)", "allow", { tool: "read_file", specifier: "src/api" })],
    });
    expect(antigravityConclusions(file, paths).ruleAimsAtFolder).toEqual([false]);
  });
});
