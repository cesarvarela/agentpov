import { describe, expect, it } from "vitest";

import { viewerHoldsScroll } from "../../src/renderer/src/components/SourcePane";

describe("viewerHoldsScroll", () => {
  it("lets a second rule in the same settings file keep the viewer's scroll", () => {
    // The pane's scroll-to-top effect depends on this value. Two clicks in the
    // same settings.json give it the same answer, so the effect does not run
    // again after SettingsViewer has scrolled the new rule into view.
    const path = "/Users/me/app/.claude/settings.json";
    const first = { key: "a", path, matches: ["Bash(git push:*)"] };
    const second = { key: "b", path, matches: ["Read(./.env)"] };
    expect(viewerHoldsScroll(first, "settings")).toBe(false);
    expect(viewerHoldsScroll(second, "settings")).toBe(false);
    expect(viewerHoldsScroll({ key: "c", path: "/a/.mcp.json", matches: ["db"] }, "mcp")).toBe(false);
  });

  it("holds the scroll for Codex targets that scroll to their own key", () => {
    const toml = { key: "t", path: "/Users/me/.codex/config.toml", codex: true, tomlKey: "model" };
    expect(viewerHoldsScroll(toml, "toml")).toBe(true);
    const hooks = { key: "h", path: "/Users/me/.codex/hooks.json", codex: true, matches: ["Stop"] };
    expect(viewerHoldsScroll(hooks, "codex-hooks")).toBe(true);
    expect(viewerHoldsScroll({ ...hooks, matches: [] }, "codex-hooks")).toBe(false);
  });
});
