import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import type { AgentId } from "@agentpov/core";
import { routeFile } from "@agentpov/core/files";

import { McpViewer } from "../../src/renderer/src/viewers/McpViewer";

// The readers' own assertions (which servers are disabled) moved to
// packages/core/test/<provider>-files.test.ts; this file keeps what the
// viewer draws for them, with the reader the source pane would pass.
function render(agent: AgentId, path: string): string {
  return renderToStaticMarkup(
    createElement(McpViewer, {
      path,
      content: JSON.stringify({ mcpServers: { db: { command: "db-mcp", disabled: true } } }),
      folder: "/Users/me/app",
      homeDir: "/Users/me",
      readMcp: routeFile(path, agent).readMcp,
      onOpenPath: () => {},
    }),
  );
}

describe("McpViewer disabled servers", () => {
  it("marks a disabled server with the deny meaning where the agent reads the key", () => {
    for (const [agent, path] of [
      ["antigravity", "/Users/me/.gemini/config/mcp_config.json"],
      ["grok-build", "/Users/me/app/.cursor/mcp.json"],
    ] as const) {
      const html = render(agent, path);
      expect(html).toContain("line-through");
      expect(html).toMatch(/text-om-deny[^>]*>disabled</);
    }
  });

  it("does not mark a server Claude Code would still start", () => {
    const html = render("claude-code", "/Users/me/app/.mcp.json");
    expect(html).not.toContain("line-through");
    expect(html).not.toMatch(/>disabled</);
  });
});
