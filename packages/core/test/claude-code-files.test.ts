import { describe, expect, it } from "vitest";

import { claudeCodeFiles } from "../src/providers/claude-code/files.js";

const readHooks = claudeCodeFiles.readHooks!;
const readMcp = claudeCodeFiles.readMcp!;
const DISABLED = { mcpServers: { db: { command: "db-mcp", disabled: true } } };

// Moved from apps/desktop/test/renderer/hooks-viewer.test.ts and
// mcp-viewer.test.ts with the readers. The readers now take the parsed file,
// so each hooks value is wrapped as `{ hooks: … }`.
describe("Claude Code file knowledge", () => {
  it("reads matcher groups", () => {
    const claude = readHooks({
      hooks: { PreToolUse: [{ matcher: "Edit|Write", hooks: [{ command: "echo claude" }] }] },
    }).events;
    expect(claude[0]?.groups[0]?.matcher).toBe("Edit|Write");
    expect(claude[0]?.groups[0]?.entries).toEqual([{ command: "echo claude" }]);
  });

  it("does not read a flat group: Claude Code ignores a group without a `hooks` array", () => {
    const claude = readHooks({
      hooks: { PreToolUse: [{ matcher: "Bash", command: "./check.sh" }] },
    }).events;
    expect(claude[0]?.groups[0]?.matcher).toBe("Bash");
    expect(claude[0]?.groups[0]?.entries).toEqual([]);
  });

  it("does not mark a server disabled: Claude Code would still start it", () => {
    const [server] = readMcp(DISABLED, "/Users/me/app/.mcp.json").servers;
    expect(server?.name).toBe("db");
    expect(server?.disabled).toBe(false);
  });

  it("collapses the other keys of ~/.claude.json only", () => {
    expect(readMcp({ mcpServers: {} }, "/Users/me/.claude.json").collapseOther).toBe(true);
    expect(readMcp({ mcpServers: {} }, "/Users/me/app/.mcp.json").collapseOther).toBe(false);
  });

  it("reads per-project servers of ~/.claude.json with their project key as scope", () => {
    const servers = readMcp(
      { mcpServers: { a: { command: "a" } }, projects: { "/Users/me/app": { mcpServers: { b: { url: "https://b" } } } } },
      "/Users/me/.claude.json",
    ).servers;
    expect(servers.map((server) => [server.name, server.scope, server.transport, server.target])).toEqual([
      ["a", null, "stdio", "a"],
      ["b", "/Users/me/app", "http", "https://b"],
    ]);
  });
});
