/**
 * Near-empty fixtures, one per provider: a git repository and nothing else.
 * They pin the default (no-rule) verdict wording and every empty-state
 * sentence, which the rich fixtures hide. Import-free data.
 */
import type { CharacterizationFixture, CharacterizationTarget } from "./types";

const HOME = "/Users/dev";
const FOLDER = "/Users/dev/projects/empty";

const targets: CharacterizationTarget[] = [
  { name: "file-inside", target: `${FOLDER}/src/index.ts`, targetKind: "file" },
  { name: "file-outside", target: `${HOME}/notes/todo.md`, targetKind: "file" },
  { name: "folder-root", target: FOLDER, targetKind: "directory" },
];

const files = {
  [`${FOLDER}/.git/HEAD`]: "ref: refs/heads/main\n",
  [`${FOLDER}/src/index.ts`]: "export {};\n",
};

const empty = (agent: CharacterizationFixture["agent"]): CharacterizationFixture => ({
  provider: `${agent}.empty`,
  agent,
  homeDir: HOME,
  folder: FOLDER,
  options: {},
  targets,
  files,
});

export const EMPTY_FIXTURES: CharacterizationFixture[] = [
  empty("claude-code"),
  empty("codex"),
  empty("antigravity"),
  empty("grok-build"),
];
