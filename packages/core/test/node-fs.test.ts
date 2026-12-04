import { mkdtemp, realpath, rm, symlink, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { createNodeFileSystem } from "../src/index.js";

describe("createNodeFileSystem().realPath", () => {
  let dir: string;

  beforeEach(async () => {
    // The temp folder may itself sit behind a link (`/var` → `/private/var`).
    dir = await realpath(await mkdtemp(join(tmpdir(), "agentpov-node-fs-")));
  });

  afterEach(async () => {
    await rm(dir, { recursive: true, force: true });
  });

  it("resolves a symbolic link to its target", async () => {
    const target = join(dir, "AGENTS.md");
    await writeFile(target, "x");
    await symlink(target, join(dir, "CLAUDE.md"));
    const fs = createNodeFileSystem();
    expect(await fs.realPath?.(join(dir, "CLAUDE.md"))).toBe(target);
    expect(await fs.realPath?.(target)).toBe(target);
  });

  it("returns null for a missing path", async () => {
    expect(await createNodeFileSystem().realPath?.(join(dir, "missing.md"))).toBeNull();
  });
});
