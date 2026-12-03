/**
 * Characterization snapshots of `resolveAgentContext` for every provider.
 *
 * Pins the full resolved context (instructions, settings, permissions,
 * hooks, skills, subagents, MCP servers, plugins, sandbox, session settings,
 * diagnostics) for one rich fixture per provider and each of its targets. Only
 * the public entry point is called, so moving provider code around must leave
 * these snapshots untouched. See README.md for what each file pins.
 */
import { describe, expect, it } from "vitest";

import { resolveAgentContext } from "../../src/index.js";
import { memfs } from "../memfs.js";
import { EMPTY_FIXTURES, FIXTURES } from "./fixtures/index.js";

describe("resolveAgentContext characterization", () => {
  for (const fixture of [...FIXTURES, ...EMPTY_FIXTURES]) {
    describe(fixture.provider, () => {
      for (const target of fixture.targets) {
        it(target.name, async () => {
          const context = await resolveAgentContext(fixture.agent, fixture.folder, target.target, {
            fs: memfs(fixture.files),
            homeDir: fixture.homeDir,
            platform: "darwin",
            targetKind: target.targetKind,
            ...fixture.options,
            ...target.options,
          });
          await expect(`${JSON.stringify(context, null, 2)}\n`).toMatchFileSnapshot(
            `__snapshots__/${fixture.provider}.${target.name}.json`,
          );
        });
      }
    });
  }
});
