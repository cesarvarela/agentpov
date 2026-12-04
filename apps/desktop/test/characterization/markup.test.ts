/**
 * Characterization snapshots of the context screen's full markup, for the
 * same fixtures and targets as screens.test.ts. Where `screen.*.txt` pins the
 * visible text, `markup.*.html` pins every tag, attribute, attribute value and
 * class (in order), so a refactor that only moves components around can prove
 * it changed nothing the user could see or style.
 *
 * Normalized only for diffability: each tag and each text run between tags
 * sits on its own line, byte for byte as `renderToStaticMarkup` wrote it.
 * React `useId` values (which follow the component tree's shape, not what is
 * drawn) would be replaced by `«id:N»`, numbered in order of first
 * appearance; today's fixtures render none (only `FilterableList` calls
 * `useId`, and only past eight items).
 */
import { describe, expect, it } from "vitest";

import { EMPTY_FIXTURES, FIXTURES, renderScreen, resolveFixture } from "./harness";

/** React 19.2's server `useId` output: `_R_` + a base-32 tree id + `_`. */
const USE_ID = /_R_[0-9a-v]+_/g;

/** One tag or text run per line; `useId` values replaced by stable placeholders. */
function normalizeMarkup(html: string): string {
  const ids = new Map<string, string>();
  const stable = html.replace(USE_ID, (id) => {
    let placeholder = ids.get(id);
    if (!placeholder) {
      placeholder = `«id:${ids.size + 1}»`;
      ids.set(id, placeholder);
    }
    return placeholder;
  });
  const tokens = stable.match(/<!--[\s\S]*?-->|<(?:"[^"]*"|'[^']*'|[^'">])*>|[^<]+/g) ?? [];
  return `${tokens.join("\n")}\n`;
}

describe("context screen markup characterization", () => {
  for (const fixture of [...FIXTURES, ...EMPTY_FIXTURES]) {
    describe(fixture.provider, () => {
      for (const target of fixture.targets) {
        it(target.name, async () => {
          const context = await resolveFixture(fixture, target);
          const markup = normalizeMarkup(renderScreen(fixture, target, context));
          await expect(markup).toMatchFileSnapshot(
            `__snapshots__/markup.${fixture.provider}.${target.name}.html`,
          );
        });
      }
    });
  }
});
