import { describe, expect, it } from "vitest";

import { grokBuildFiles } from "../src/providers/grok-build/files.js";

const readHooks = grokBuildFiles.readHooks!;
const readMcp = grokBuildFiles.readMcp!;

// Moved from apps/desktop/test/renderer/hooks-viewer.test.ts and
// mcp-viewer.test.ts with the readers. The readers now take the parsed file,
// so each hooks value is wrapped as `{ hooks: … }`.
describe("Grok Build file knowledge", () => {
  it("reads the flat command list", () => {
    const grok = readHooks({
      hooks: {
        afterFileEdit: [{ command: "echo grok" }],
        preToolUse: [{ matcher: "Write|Edit", command: "./hooks/check.sh" }],
      },
    }).events;
    expect(grok[0]?.groups[0]?.entries).toEqual([{ command: "echo grok" }]);
    expect(grok[0]?.groups[0]?.matcher).toBeUndefined();
    expect(grok[1]?.groups[0]?.matcher).toBe("Write|Edit");
    expect(grok[1]?.groups[0]?.entries[0]).toMatchObject({ command: "./hooks/check.sh" });
  });

  it("marks a server with `disabled: true` disabled", () => {
    const [server] = readMcp(
      { mcpServers: { db: { command: "db-mcp", disabled: true } } },
      "/Users/me/app/.cursor/mcp.json",
    ).servers;
    expect(server?.disabled).toBe(true);
  });
});
