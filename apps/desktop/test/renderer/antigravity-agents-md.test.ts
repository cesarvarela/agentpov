import { describe, expect, it } from "vitest";

import {
  renderScreen,
  resolveFixture,
  visibleText,
  type CharacterizationFixture,
} from "../characterization/harness";

const HOME = "/Users/dev";
const FOLDER = `${HOME}/projects/acme`;
const PLUGIN = `${HOME}/.gemini/config/plugins/after-hours`;

/** A plugin whose name puts "after" in its AGENTS.md reason. */
const FIXTURE: CharacterizationFixture = {
  provider: "antigravity",
  agent: "antigravity",
  homeDir: HOME,
  folder: FOLDER,
  options: {},
  targets: [
    { name: "file", target: `${FOLDER}/src/a.ts`, targetKind: "file" },
    { name: "folder", target: FOLDER, targetKind: "directory" },
  ],
  files: {
    [`${FOLDER}/.git/HEAD`]: "ref: refs/heads/main\n",
    [`${FOLDER}/src/a.ts`]: "export const a = 1;\n",
    [`${PLUGIN}/plugin.json`]: JSON.stringify({ name: "after-hours" }),
    [`${PLUGIN}/rules/AGENTS.md`]: "Plugin rule\n",
  },
};

describe("Antigravity AGENTS.md note", () => {
  for (const target of FIXTURE.targets) {
    it(`shows the conclusions' note, not wording read from the reason (${target.name} view)`, async () => {
      const context = await resolveFixture(FIXTURE, target);
      if (context.agent !== "antigravity") throw new Error("not Antigravity");
      const agentsMd = context.memory.find((entry) => entry.path === `${PLUGIN}/rules/AGENTS.md`);
      expect(agentsMd?.reason).toMatch(/after/);

      const text = visibleText(renderScreen(FIXTURE, target, context));
      const row = text.split("\n").find((line) => line.includes("rules/AGENTS.md"));
      // `<path> <note> <size>`: the note is the plain `AGENTS.md`.
      expect(row).toMatch(/rules\/AGENTS\.md AGENTS\.md \d+ B$/);
      expect(text).not.toContain("after CLAUDE.md");
      expect(text).not.toContain("no CLAUDE.md here");
    });
  }
});
