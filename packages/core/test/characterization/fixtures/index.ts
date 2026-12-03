import { antigravityFixture } from "./antigravity";
import { claudeCodeFixture } from "./claude-code";
import { codexFixture } from "./codex";
import { grokBuildFixture } from "./grok-build";
import type { CharacterizationFixture } from "./types";

export type { CharacterizationFixture, CharacterizationTarget } from "./types";
export { antigravityFixture, claudeCodeFixture, codexFixture, grokBuildFixture };

export const FIXTURES: CharacterizationFixture[] = [
  claudeCodeFixture,
  codexFixture,
  antigravityFixture,
  grokBuildFixture,
];
