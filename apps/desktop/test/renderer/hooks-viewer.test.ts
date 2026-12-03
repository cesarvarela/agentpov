import { describe, expect, it } from "vitest";

import { readHooks } from "../../src/renderer/src/viewers/SettingsViewer";

describe("readHooks", () => {
  it("reads Claude matcher groups and Grok's flat command list", () => {
    const claude = readHooks({
      PreToolUse: [{ matcher: "Edit|Write", hooks: [{ command: "echo claude" }] }],
    }, "claude-code");
    expect(claude[0]?.groups[0]?.matcher).toBe("Edit|Write");
    expect(claude[0]?.groups[0]?.entries).toEqual([{ command: "echo claude" }]);

    const grok = readHooks({
      afterFileEdit: [{ command: "echo grok" }],
      preToolUse: [{ matcher: "Write|Edit", command: "./hooks/check.sh" }],
    }, "grok-build");
    expect(grok[0]?.groups[0]?.entries).toEqual([{ command: "echo grok" }]);
    expect(grok[0]?.groups[0]?.matcher).toBeUndefined();
    expect(grok[1]?.groups[0]?.matcher).toBe("Write|Edit");
    expect(grok[1]?.groups[0]?.entries[0]).toMatchObject({ command: "./hooks/check.sh" });
  });

  it("reads Antigravity's flat handlers but not a flat Claude Code group", () => {
    const agy = readHooks({ Stop: [{ agent: "reviewer" }] }, "antigravity");
    expect(agy[0]?.groups[0]?.entries).toEqual([{ agent: "reviewer" }]);

    // Claude Code ignores a group without a `hooks` array, so it runs nothing.
    const claude = readHooks({
      PreToolUse: [{ matcher: "Bash", command: "./check.sh" }],
    }, "claude-code");
    expect(claude[0]?.groups[0]?.matcher).toBe("Bash");
    expect(claude[0]?.groups[0]?.entries).toEqual([]);
  });
});
