import { describe, expect, it } from "vitest";
import { resolveCodexContext } from "@agentpov/core";
import { codexContextMarkdown, codexDisplayValue } from "../../src/renderer/src/lib/codex";
import { viewerKindFor } from "../../src/renderer/src/viewers";

describe("Codex presentation", () => {
  it("routes TOML to a structured viewer and rules to source text", () => {
    expect(viewerKindFor("/home/.codex/config.toml")).toBe("toml");
    expect(viewerKindFor("/repo/.codex/agents/reviewer.toml")).toBe("toml");
    expect(viewerKindFor("/repo/.codex/rules/default.rules")).toBe("text");
    expect(viewerKindFor("/repo/.claude/settings.json")).toBe("settings");
    expect(viewerKindFor("/repo/.cursor/mcp.json")).toBe("mcp");
    expect(viewerKindFor("/repo/.cursor/rules/style.mdc")).toBe("markdown");
  });
  it("masks secrets without hiding token budgets or environment variable names", () => {
    expect(codexDisplayValue("mcp_servers.foo.http_headers.Authorization", "secret")).toBe("••••••");
    expect(codexDisplayValue("mcp_servers.foo.env.API_KEY", "secret")).toBe("••••••");
    expect(codexDisplayValue("mcp_servers.foo.bearer_token_env_var", "MY_TOKEN")).toBe("MY_TOKEN");
    expect(codexDisplayValue("skills.max_context_tokens", 1000)).toBe("1000");
  });
  it("exports sources and coverage without leaking configured secret values", async () => {
    const context = await resolveCodexContext("/repo", "x.ts", {
      homeDir: "/home", platform: "linux", fs: {
        readFile: async path => path === "/home/.codex/config.toml" ? '[mcp_servers.demo]\ncommand = "server"\n[mcp_servers.demo.env]\nAPI_KEY = "do-not-export"' : null,
        readDir: async () => null, fileSize: async () => null,
      },
    });
    // TOML parser diagnostics can quote the offending config line.
    context.settings.push({ path: "/repo/.codex/config.toml", layer: "project",
      values: {}, active: false, reason: "Invalid TOML: do-not-export" });
    context.diagnostics.push("Invalid TOML: do-not-export");
    const markdown = codexContextMarkdown(context);
    expect(markdown).toContain("# Codex context");
    expect(markdown).toContain("Working directory: /repo");
    expect(markdown).toContain("/home/.codex/config.toml");
    expect(markdown).toContain("## Coverage");
    expect(markdown).not.toContain("do-not-export");
  });
});
