import { describe, expect, it } from "vitest";

import { parseLenientJson } from "../src/kernel/json.js";
import { resolveContext, type ResolvedContext } from "../src/index.js";
import { memfs } from "./memfs.js";

const HOME = "/home/dev";
const FOLDER = "/p";

function run(files: Record<string, string>, target = "a.ts"): Promise<ResolvedContext> {
  return resolveContext(FOLDER, target, {
    fs: memfs({ "/p/.git/HEAD": "", "/p/a.ts": "", ...files }),
    homeDir: HOME,
    platform: "linux",
    targetKind: "file",
  });
}

const user = (values: unknown) => ({ [`${HOME}/.claude/settings.json`]: JSON.stringify(values) });

describe("the built-in AGENTS.md plugin's two IDs", () => {
  // Docs (/memory, "Choose which instruction files load"): renamed to
  // cc-plugin-agents-md@builtin in v2.1.285; either ID is read from then on.
  it("reads instructionFiles under the current ID", async () => {
    const ctx = await run(
      user({ pluginConfigs: { "cc-plugin-agents-md@builtin": { options: { instructionFiles: "claude-md" } } } }),
    );
    expect(ctx.effective.instructionFiles.value).toBe("claude-md");
  });

  it("still reads the legacy ID, and lets the stronger file win when both are set", async () => {
    const legacy = await run(
      user({ pluginConfigs: { "agents-md@builtin": { options: { instructionFiles: "claude-md-and-agents-md" } } } }),
    );
    expect(legacy.effective.instructionFiles.value).toBe("claude-md-and-agents-md");

    const both = await run({
      ...user({ pluginConfigs: { "cc-plugin-agents-md@builtin": { options: { instructionFiles: "claude-md" } } } }),
      "/etc/claude-code/managed-settings.json": JSON.stringify({
        pluginConfigs: { "agents-md@builtin": { options: { instructionFiles: "managed-only" } } },
      }),
    });
    expect(both.effective.instructionFiles.value).toBe("managed-only");
  });

  it("treats the plugin as off when enabledPlugins disables it under the current ID", async () => {
    const ctx = await run(user({ enabledPlugins: { "cc-plugin-agents-md@builtin": false } }));
    expect(ctx.effective.instructionFiles.value).toBe("claude-md");
  });
});

describe("overriddenBy", () => {
  it("names managed over local when both outrank the overridden rule", async () => {
    const ctx = await run({
      "/etc/claude-code/managed-settings.json": JSON.stringify({ permissions: { deny: ["Read(a.ts)"] } }),
      "/p/.claude/settings.local.json": JSON.stringify({ permissions: { deny: ["Read(./a.ts)"] } }),
      "/p/.claude/settings.json": JSON.stringify({ permissions: { allow: ["Read(a.ts)"] } }),
    });
    const allow = ctx.permissions.find((rule) => rule.decision === "allow");
    expect(allow).toMatchObject({ overridden: true, overriddenBy: "managed" });
  });
});

describe("blockReadsOutsideWorkingDirectories for a project's autoMemoryDirectory", () => {
  // Docs (/settings-reference): any source setting true applies; a later
  // false can't lift it.
  it("stays on when a stronger file sets it to false", async () => {
    const ctx = await run({
      "/p/.claude/settings.json": JSON.stringify({ autoMemoryDirectory: "/mem" }),
      "/mem/MEMORY.md": "- note",
      ...user({ permissions: { blockReadsOutsideWorkingDirectories: true } }),
      "/p/.claude/settings.local.json": JSON.stringify({
        permissions: { blockReadsOutsideWorkingDirectories: false },
      }),
    });
    expect(ctx.memory.some((entry) => entry.path === "/mem/MEMORY.md")).toBe(false);
  });
});

describe("subagent tools", () => {
  it("keeps a tool specifier with spaces as one item", async () => {
    const ctx = await run({
      "/p/.claude/agents/git.md": "---\nname: git\ntools: Read, Bash(git status), Bash(git diff *)\n---\nbody",
    });
    expect(ctx.agents.find((a) => a.name === "git")?.tools).toEqual([
      "Read",
      "Bash(git status)",
      "Bash(git diff *)",
    ]);
  });
});

describe("parseLenientJson", () => {
  it("drops trailing commas but keeps ',]' and ',}' inside strings", () => {
    expect(parseLenientJson('{ "a": ",]", "b": [1, 2,], // note\n }')).toEqual({ a: ",]", b: [1, 2] });
    expect(parseLenientJson('{ "x": "keep ,}" , }')).toEqual({ x: "keep ,}" });
  });
});

describe(".claude/rules nesting", () => {
  it("stops descending after 16 folders and says so", async () => {
    const deep = "/p/.claude/rules/" + Array.from({ length: 20 }, (_, i) => `d${i}`).join("/");
    const ctx = await run({
      "/p/.claude/rules/top.md": "top",
      [`${deep}/buried.md`]: "too deep",
    });
    const paths = ctx.memory.map((entry) => entry.path);
    expect(paths).toContain("/p/.claude/rules/top.md");
    expect(paths.some((path) => path.endsWith("buried.md"))).toBe(false);
    expect(ctx.diagnostics.some((d) => d.includes("nested more than 16 folders"))).toBe(true);
  });
});
