import { posix } from "node:path";
import { describe, expect, it } from "vitest";

import { resolveContext, type FileSystemReader, type ResolvedContext } from "../src/index.js";
import { memfs } from "./memfs.js";

// Instruction files reached through symbolic links. Docs (/memory): "The
// `.claude/rules/` directory supports symlinks… Circular symlinks are
// detected and handled gracefully." Checked against Claude Code 2.1.329.

const HOME = "/home/dev";
const FOLDER = "/p";

/**
 * `base` with symbolic links laid over it: `links` maps a link's path to its
 * absolute target. Reads go through the links; each link shows up in its
 * parent's listing. With `resolves`, the reader also has `realPath`.
 */
function withLinks(
  base: FileSystemReader,
  links: Record<string, string>,
  resolves = true,
): FileSystemReader {
  const follow = (path: string): string => {
    for (let hops = 0; hops < 64; hops += 1) {
      const link = Object.keys(links).find((l) => path === l || path.startsWith(`${l}/`));
      if (!link) return path;
      path = links[link]! + path.slice(link.length);
    }
    return path;
  };
  const exists = async (path: string) =>
    (await base.readFile(path)) !== null || (await base.readDir(path)) !== null;
  const reader: FileSystemReader = {
    readFile: (path) => base.readFile(follow(path)),
    fileSize: (path) => base.fileSize(follow(path)),
    async readDir(path) {
      const real = follow(path);
      const listed = await base.readDir(real);
      const injected: { name: string; isDirectory: boolean }[] = [];
      for (const link of Object.keys(links)) {
        if (follow(posix.dirname(link)) !== real) continue;
        injected.push({
          name: posix.basename(link),
          isDirectory: (await base.readDir(follow(link))) !== null,
        });
      }
      if (listed === null && injected.length === 0) return null;
      return [...(listed ?? []), ...injected];
    },
  };
  if (resolves) {
    reader.realPath = async (path) => {
      const real = follow(path);
      return (await exists(real)) ? real : null;
    };
  }
  return reader;
}

function run(
  files: Record<string, string>,
  links: Record<string, string>,
  resolves = true,
): Promise<ResolvedContext> {
  return resolveContext(FOLDER, "a.ts", {
    fs: withLinks(memfs({ "/p/.git/HEAD": "", "/p/a.ts": "", ...files }), links, resolves),
    homeDir: HOME,
    platform: "linux",
    targetKind: "file",
  });
}

const rulePaths = (ctx: ResolvedContext) =>
  ctx.memory.filter((m) => m.kind === "rule").map((m) => m.path);
const loopDiagnostic = (ctx: ResolvedContext) =>
  ctx.diagnostics.some((d) => d.includes("nested more than 16 folders"));

describe("rules through symlinks", () => {
  const loop = {
    files: { "/p/.claude/rules/a.md": "rule a" },
    links: { "/p/.claude/rules/loop": "/p/.claude/rules" },
  };

  it("lists each rule once when a link loops back, with no depth diagnostic", async () => {
    const ctx = await run(loop.files, loop.links);
    expect(rulePaths(ctx)).toEqual(["/p/.claude/rules/a.md"]);
    expect(loopDiagnostic(ctx)).toBe(false);
  });

  it("stops at 16 folders and says so when the reader can't resolve links", async () => {
    const ctx = await run(loop.files, loop.links, false);
    const paths = rulePaths(ctx);
    expect(paths).toHaveLength(17);
    expect(paths[0]).toBe("/p/.claude/rules/a.md");
    expect(paths[16]).toBe(`/p/.claude/rules/${"loop/".repeat(16)}a.md`);
    expect(loopDiagnostic(ctx)).toBe(true);
  });

  it("lists a rule reached through two linked folders once, under its real path", async () => {
    const ctx = await run(
      { "/p/.claude/rules/a.md": "rule a", "/p/shared-rules/s.md": "shared" },
      {
        "/p/.claude/rules/again": "/p/shared-rules",
        "/p/.claude/rules/shared": "/p/shared-rules",
      },
    );
    expect(rulePaths(ctx)).toEqual(["/p/.claude/rules/a.md", "/p/shared-rules/s.md"]);
  });

  // The project folder itself sits under a link: `/p` → `/real/p`.
  const linkedParent = {
    files: { "/real/p/.git/HEAD": "", "/real/p/a.ts": "", "/real/p/CLAUDE.md": "project" },
    links: { "/p": "/real/p" },
  };

  it("keeps a rule's own path when only a parent of the folder is a link", async () => {
    const ctx = await run(
      {
        ...linkedParent.files,
        "/real/p/.claude/rules/a.md": "rule a",
        "/real/p/.claude/rules/sub/b.md": "rule b",
      },
      linkedParent.links,
    );
    expect(rulePaths(ctx)).toEqual(["/p/.claude/rules/a.md", "/p/.claude/rules/sub/b.md"]);
    expect(ctx.memory.find((m) => m.kind === "claude-md")?.path).toBe("/p/CLAUDE.md");
  });

  it("lists each rule once under its own path when the folder is linked and a rule folder loops", async () => {
    const ctx = await run(
      { ...linkedParent.files, "/real/p/.claude/rules/a.md": "rule a" },
      { ...linkedParent.links, "/real/p/.claude/rules/loop": "/real/p/.claude/rules" },
    );
    expect(rulePaths(ctx)).toEqual(["/p/.claude/rules/a.md"]);
    expect(loopDiagnostic(ctx)).toBe(false);
  });

  it("drops a linked rule when claudeMdExcludes matches the path it was found at", async () => {
    const ctx = await run(
      {
        [`${HOME}/.claude/settings.json`]: JSON.stringify({
          claudeMdExcludes: ["/p/.claude/rules/again/**"],
        }),
        "/p/.claude/rules/a.md": "rule a",
        "/p/shared-rules/s.md": "shared",
      },
      { "/p/.claude/rules/again": "/p/shared-rules" },
    );
    expect(rulePaths(ctx)).toEqual(["/p/.claude/rules/a.md"]);
  });

  it("loads a user rule that links to a project rule once, as a user rule", async () => {
    const ctx = await run(
      { [`${HOME}/.claude/rules/u.md`]: "user rule", "/p/.claude/rules/p.md": "project rule" },
      { [`${HOME}/.claude/rules/x.md`]: "/p/.claude/rules/p.md" },
    );
    const rules = ctx.memory.filter((m) => m.kind === "rule");
    expect(rules.map((m) => [m.path, m.layer])).toEqual([
      [`${HOME}/.claude/rules/u.md`, "user"],
      ["/p/.claude/rules/p.md", "user"],
    ]);
  });
});

describe("CLAUDE.md and imports through symlinks", () => {
  const bothModes = {
    [`${HOME}/.claude/settings.json`]: JSON.stringify({
      pluginConfigs: {
        "cc-plugin-agents-md@builtin": { options: { instructionFiles: "claude-md-and-agents-md" } },
      },
    }),
    "/p/AGENTS.md": "shared instructions",
  };
  const claudeToAgents = { "/p/CLAUDE.md": "/p/AGENTS.md" };
  const instructionFiles = (ctx: ResolvedContext) =>
    ctx.memory
      .filter((m) => m.kind === "claude-md" || m.kind === "agents-md")
      .map((m) => [m.path, m.kind]);

  it("loads a CLAUDE.md that links to AGENTS.md once, as CLAUDE.md", async () => {
    const ctx = await run(bothModes, claudeToAgents);
    expect(instructionFiles(ctx)).toEqual([["/p/CLAUDE.md", "claude-md"]]);
  });

  it("still lists both when the reader can't resolve links", async () => {
    const ctx = await run(bothModes, claudeToAgents, false);
    expect(instructionFiles(ctx)).toEqual([
      ["/p/CLAUDE.md", "claude-md"],
      ["/p/AGENTS.md", "agents-md"],
    ]);
  });

  it("inlines a file once when two imports reach it, one through a link", async () => {
    const ctx = await run(
      { "/p/CLAUDE.md": "@docs/real.md\n@docs/link.md", "/p/docs/real.md": "real" },
      { "/p/docs/link.md": "/p/docs/real.md" },
    );
    expect(ctx.memory.filter((m) => m.kind === "import").map((m) => m.path)).toEqual([
      "/p/docs/real.md",
    ]);
  });
});
