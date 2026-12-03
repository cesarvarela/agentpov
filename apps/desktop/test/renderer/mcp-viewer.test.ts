import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import type { AgentId } from "@agentpov/core";

import { McpViewer } from "../../src/renderer/src/viewers/McpViewer";

function render(agent: AgentId, path: string): string {
  return renderToStaticMarkup(
    createElement(McpViewer, {
      path,
      content: JSON.stringify({ mcpServers: { db: { command: "db-mcp", disabled: true } } }),
      folder: "/Users/me/app",
      homeDir: "/Users/me",
      agent,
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
