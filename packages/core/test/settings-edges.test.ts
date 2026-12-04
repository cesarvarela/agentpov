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

const CURRENT = "cc-plugin-agents-md@builtin";
const LEGACY = "agents-md@builtin";
const USER_SETTINGS = `${HOME}/.claude/settings.json`;
const PROJECT_SETTINGS = "/p/.claude/settings.json";
const LOCAL_SETTINGS = "/p/.claude/settings.local.json";
const MANAGED_SETTINGS = "/etc/claude-code/managed-settings.json";

/** Settings files holding only `enabledPlugins`, written in the key order given. */
function enabledIn(files: Record<string, Record<string, unknown>>): Record<string, string> {
  return Object.fromEntries(
    Object.entries(files).map(([path, enabledPlugins]) => [path, JSON.stringify({ enabledPlugins })]),
  );
}

describe("enabledPlugins for the built-in AGENTS.md plugin under both IDs", () => {
  // Checked against Claude Code 2.1.329: the strongest file that mentions
  // either ID decides, and inside that file the current ID wins. Off, only
  // CLAUDE.md files load (instructionFiles reads as claude-md).
  const ON = "claude-md-or-agents-md";
  const OFF = "claude-md";

  it.each([
    ["the current ID's true beats the legacy ID's false in the same file", { [USER_SETTINGS]: { [CURRENT]: true, [LEGACY]: false } }, ON],
    ["the current ID wins in the same file whichever key comes first", { [USER_SETTINGS]: { [LEGACY]: false, [CURRENT]: true } }, ON],
    ["the current ID's false beats the legacy ID's true in the same file", { [USER_SETTINGS]: { [CURRENT]: false, [LEGACY]: true } }, OFF],
    ["a project true under the current ID beats a user false under the legacy ID", { [USER_SETTINGS]: { [LEGACY]: false }, [PROJECT_SETTINGS]: { [CURRENT]: true } }, ON],
    ["a project true under the legacy ID beats a user false under the current ID", { [USER_SETTINGS]: { [CURRENT]: false }, [PROJECT_SETTINGS]: { [LEGACY]: true } }, ON],
    ["a local true under the legacy ID beats a project false under the current ID", { [PROJECT_SETTINGS]: { [CURRENT]: false }, [LOCAL_SETTINGS]: { [LEGACY]: true } }, ON],
    ["a project false under the legacy ID beats a user true under the current ID", { [USER_SETTINGS]: { [CURRENT]: true }, [PROJECT_SETTINGS]: { [LEGACY]: false } }, OFF],
    ["a project false under the current ID beats a user true under the legacy ID", { [USER_SETTINGS]: { [LEGACY]: true }, [PROJECT_SETTINGS]: { [CURRENT]: false } }, OFF],
    ["a version list under the current ID leaves the plugin off", { [USER_SETTINGS]: { [CURRENT]: ["1.0.0"] } }, OFF],
    ["a true under the current ID alone leaves the plugin on", { [USER_SETTINGS]: { [CURRENT]: true } }, ON],
  ])("%s", async (_name, files, expected) => {
    const ctx = await run(enabledIn(files));
    expect(ctx.effective.instructionFiles.value).toBe(expected);
  });

  it("names the file that turned the plugin off, and says when a version list did", async () => {
    const off = await run(enabledIn({ [USER_SETTINGS]: { [CURRENT]: true }, [PROJECT_SETTINGS]: { [LEGACY]: false } }));
    expect(off.effective.instructionFiles.note).toBe(
      `the built-in agents-md plugin is disabled in ${PROJECT_SETTINGS}, so only CLAUDE.md files load`,
    );

    const list = await run(enabledIn({ [USER_SETTINGS]: { [CURRENT]: ["1.0.0"] } }));
    expect(list.effective.instructionFiles.note).toContain("left off by a version list");
  });

  it("loads the user CLAUDE.md when the plugin is off, even with instructionFiles managed-only", async () => {
    // Checked against Claude Code 2.1.329: plugin off wins over managed-only.
    const ctx = await run({
      [USER_SETTINGS]: JSON.stringify({
        enabledPlugins: { [CURRENT]: false },
        pluginConfigs: { [CURRENT]: { options: { instructionFiles: "managed-only" } } },
      }),
      [`${HOME}/.claude/CLAUDE.md`]: "user",
      "/p/AGENTS.md": "agents",
    });
    expect(ctx.effective.instructionFiles.value).toBe("claude-md");
    const paths = ctx.memory.map((entry) => entry.path);
    expect(paths).toContain(`${HOME}/.claude/CLAUDE.md`);
    expect(paths).not.toContain("/p/AGENTS.md");
  });
});

describe("instructionFiles under both of the AGENTS.md plugin's IDs", () => {
  const options = (byId: Record<string, unknown>) => ({
    pluginConfigs: Object.fromEntries(
      Object.entries(byId).map(([id, instructionFiles]) => [id, { options: { instructionFiles } }]),
    ),
  });

  it("lets the current ID win inside one file, even when it holds the default", async () => {
    const claude = await run(user(options({ [CURRENT]: "claude-md", [LEGACY]: "claude-md-or-agents-md" })));
    expect(claude.effective.instructionFiles).toMatchObject({
      value: "claude-md",
      key: `pluginConfigs.${CURRENT}.options.instructionFiles`,
      source: { path: USER_SETTINGS, layer: "user" },
    });

    const fallback = await run(user(options({ [CURRENT]: "claude-md-or-agents-md", [LEGACY]: "claude-md" })));
    expect(fallback.effective.instructionFiles.value).toBe("claude-md-or-agents-md");
  });

  it("reads an invalid current-ID value as the default instead of falling back to the legacy ID", async () => {
    // Checked against Claude Code 2.1.329: options merge first, then validate.
    const ctx = await run(user(options({ [CURRENT]: "bogus", [LEGACY]: "claude-md" })));
    expect(ctx.effective.instructionFiles.value).toBe("claude-md-or-agents-md");
    expect(ctx.effective.instructionFiles.source).toBeUndefined();
    expect(ctx.effective.instructionFiles.note).toBe(
      `"bogus" in ${USER_SETTINGS} isn't an instructionFiles mode, so the default applies`,
    );
  });

  it("ignores an invalid legacy-ID value when the current ID is valid in the same file", async () => {
    const ctx = await run(user(options({ [CURRENT]: "claude-md", [LEGACY]: "bogus" })));
    expect(ctx.effective.instructionFiles.value).toBe("claude-md");
  });

  it("reads an invalid managed value as the default instead of falling back to user settings", async () => {
    // From the 2.1.329 binary: managed settings couldn't be exercised.
    const ctx = await run({
      ...user(options({ [CURRENT]: "claude-md" })),
      [MANAGED_SETTINGS]: JSON.stringify(options({ [LEGACY]: null })),
    });
    expect(ctx.effective.instructionFiles.value).toBe("claude-md-or-agents-md");
    expect(ctx.effective.instructionFiles.note).toContain(`null in ${MANAGED_SETTINGS}`);
  });

  it("still ignores project and local values, under either ID", async () => {
    const ctx = await run({
      ...user(options({ [LEGACY]: "claude-md-and-agents-md" })),
      [PROJECT_SETTINGS]: JSON.stringify(options({ [CURRENT]: "claude-md" })),
      [LOCAL_SETTINGS]: JSON.stringify(options({ [LEGACY]: "managed-only" })),
    });
    expect(ctx.effective.instructionFiles).toMatchObject({
      value: "claude-md-and-agents-md",
      key: `pluginConfigs.${LEGACY}.options.instructionFiles`,
      source: { path: USER_SETTINGS, layer: "user" },
    });
    expect(ctx.effective.instructionFiles.note).toBe(
      `ignored in ${LOCAL_SETTINGS} (local settings can't set it); ignored in ${PROJECT_SETTINGS} (project settings can't set it)`,
    );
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
