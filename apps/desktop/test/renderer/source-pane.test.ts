import { describe, expect, it } from "vitest";

import { routeFile } from "@agentpov/core/files";

import { viewerHoldsScroll } from "../../src/renderer/src/components/SourcePane";
import { codexRowViewer } from "../../src/renderer/src/screens/codex";

describe("viewerHoldsScroll", () => {
  it("lets a second rule in the same settings file keep the viewer's scroll", () => {
    // The pane's scroll-to-top effect depends on this value. Two clicks in the
    // same settings.json give it the same answer, so the effect does not run
    // again after SettingsViewer has scrolled the new rule into view.
    const path = "/Users/me/app/.claude/settings.json";
    const first = { key: "a", path, matches: ["Bash(git push:*)"] };
    const second = { key: "b", path, matches: ["Read(./.env)"] };
    expect(viewerHoldsScroll(first, routeFile(path, "claude-code"))).toBe(false);
    expect(viewerHoldsScroll(second, routeFile(path, "claude-code"))).toBe(false);
    expect(viewerHoldsScroll({ key: "c", path: "/a/.mcp.json", matches: ["db"] }, routeFile("/a/.mcp.json", "claude-code"))).toBe(false);
  });

  it("holds the scroll for Codex targets that scroll to their own key", () => {
    const tomlPath = "/Users/me/.codex/config.toml";
    const toml = { key: "t", path: tomlPath, viewer: codexRowViewer(tomlPath), tomlKey: "model" };
    expect(viewerHoldsScroll(toml, routeFile(tomlPath, "codex"))).toBe(true);
    const hooksPath = "/Users/me/.codex/hooks.json";
    const hooks = { key: "h", path: hooksPath, viewer: codexRowViewer(hooksPath), matches: ["Stop"] };
    expect(viewerHoldsScroll(hooks, routeFile(hooksPath, "codex"))).toBe(true);
    expect(viewerHoldsScroll({ ...hooks, matches: [] }, routeFile(hooksPath, "codex"))).toBe(false);
  });
});
