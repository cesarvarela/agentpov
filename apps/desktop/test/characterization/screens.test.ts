/**
 * Characterization snapshots of what the context screen shows, per provider
 * and target: verdict rows with their winning rule and source, session chips,
 * the sandbox panel, every section heading with its counts, per-row state
 * labels and empty-state sentences. Contexts come from the real resolver on
 * the shared fixtures; the screen is rendered with `renderToStaticMarkup` and
 * reduced to its visible text (see `visibleText` in harness.ts for the
 * conventions: one line per block, `~~struck~~`, `[x]` selected option).
 */
import { describe, expect, it } from "vitest";

import { EMPTY_FIXTURES, FIXTURES, renderScreen, resolveFixture, visibleText } from "./harness";

describe("context screen characterization", () => {
  for (const fixture of [...FIXTURES, ...EMPTY_FIXTURES]) {
    describe(fixture.provider, () => {
      for (const target of fixture.targets) {
        it(target.name, async () => {
          const context = await resolveFixture(fixture, target);
          const text = visibleText(renderScreen(fixture, target, context));
          await expect(text).toMatchFileSnapshot(
            `__snapshots__/screen.${fixture.provider}.${target.name}.txt`,
          );
        });
      }
    });
  }
});
