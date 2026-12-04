import { describe, expect, it } from "vitest";

import { antigravityFiles } from "../src/providers/antigravity/files.js";

const readHooks = antigravityFiles.readHooks!;
const readMcp = antigravityFiles.readMcp!;

// Moved from apps/desktop/test/renderer/hooks-viewer.test.ts and
// mcp-viewer.test.ts with the readers. The readers now take the parsed file,
// so each hooks value is wrapped as `{ hooks: … }`.
describe("Antigravity file knowledge", () => {
  it("reads flat handlers, with `agent` as the body", () => {
    const agy = readHooks({ hooks: { Stop: [{ agent: "reviewer" }] } }).events;
    expect(agy[0]?.groups[0]?.entries).toEqual([{ agent: "reviewer" }]);
  });

  it("reads named groups and claims their keys", () => {
    const reading = readHooks({
      "safety-gate": { enabled: false, PreToolUse: [{ matcher: "run_command", hooks: [{ command: "./check.sh" }] }] },
      other: { note: "not a group" },
    });
    expect(reading.events.map((event) => event.event)).toEqual(["PreToolUse · safety-gate (disabled)"]);
    expect(reading.consumedKeys).toEqual(["safety-gate"]);
  });

  it("marks a server with `disabled: true` disabled", () => {
    const [server] = readMcp(
      { mcpServers: { db: { command: "db-mcp", disabled: true } } },
      "/Users/me/.gemini/config/mcp_config.json",
    ).servers;
    expect(server?.disabled).toBe(true);
  });
});
