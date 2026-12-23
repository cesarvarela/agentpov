import { describe, expect, it } from "vitest";

import { resolveContext } from "../src/index.js";
import { memfs } from "./memfs.js";

const HOME = "/home/dev";
const FOLDER = "/projects/shop";

async function run(files: Record<string, string>) {
  const { memory, diagnostics } = await resolveContext(FOLDER, FOLDER, {
    fs: memfs({ [`${FOLDER}/in.md`]: "in", "/projects/out.md": "out", ...files }),
    homeDir: HOME,
    platform: "linux",
    targetKind: "directory",
  });
  return { paths: memory.map((entry) => entry.path), diagnostics };
}

// Observed with `claude -p` on Claude Code 2.1.355: an outside import of a
// project file is left out until its approval is recorded.
describe("imports from outside the project", () => {
  const project = { [`${FOLDER}/CLAUDE.md`]: "@in.md\n@../out.md\n" };

  it("are left out, with a diagnostic, until approved", async () => {
    const { paths, diagnostics } = await run(project);
    expect(paths).toEqual([`${FOLDER}/CLAUDE.md`, `${FOLDER}/in.md`]);
    expect(diagnostics.join()).toContain("/projects/out.md: imported at line 2");
  });

  it("load once ~/.claude.json records the approval", async () => {
    const config = { projects: { [FOLDER]: { hasClaudeMdExternalIncludesApproved: true } } };
    const { paths, diagnostics } = await run({ ...project, [`${HOME}/.claude.json`]: JSON.stringify(config) });
    expect(paths).toContain("/projects/out.md");
    expect(diagnostics).toEqual([]);
  });

  it("need no approval from ~/.claude/CLAUDE.md", async () => {
    const { paths } = await run({ [`${HOME}/.claude/CLAUDE.md`]: "@/projects/out.md\n" });
    expect(paths).toContain("/projects/out.md");
  });
});
