import { antigravityFixture } from "./antigravity";
import { claudeCodeFixture } from "./claude-code";
import { codexFixture } from "./codex";
import { EMPTY_FIXTURES } from "./empty";
import { grokBuildFixture } from "./grok-build";
import type { CharacterizationFixture } from "./types";

export type { CharacterizationFixture, CharacterizationTarget } from "./types";
export { antigravityFixture, claudeCodeFixture, codexFixture, grokBuildFixture, EMPTY_FIXTURES };

/** One rich fixture per provider. */
export const FIXTURES: CharacterizationFixture[] = [
  claudeCodeFixture,
  codexFixture,
  antigravityFixture,
  grokBuildFixture,
];
