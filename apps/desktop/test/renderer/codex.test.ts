import type {} from "../../src/renderer/src/env";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { CodexContextView } from "../../src/renderer/src/screens/codex";
import { CodexConfigViewer, CodexHooksViewer } from "../../src/renderer/src/screens/codex/viewers";
import { describe, expect, it } from "vitest";
import { resolveCodexContext } from "@agentpov/core";
import { codexCapabilityDetail, codexContextMarkdown, codexDiagnosticText } from "../../src/renderer/src/screens/codex";
import { codexDisplayValue, codexKey, tomlKeyLine } from "../../src/renderer/src/screens/codex/viewers";
import { providerIds, routeFile } from "@agentpov/core/files";
import { viewerFor } from "../../src/renderer/src/screens/registry";

const viewerKindFor = (path: string) => routeFile(path, "codex").kind;

describe("Codex presentation", () => {
  it("routes TOML to a structured viewer and rules to source text", () => {
    expect(viewerKindFor("/home/.codex/config.toml")).toBe("codex-config");
    expect(viewerKindFor("/repo/.codex/agents/reviewer.toml")).toBe("toml");
    expect(viewerKindFor("/repo/.codex/rules/default.rules")).toBe("text");
    expect(viewerKindFor("/repo/.claude/settings.json")).toBe("settings");
    expect(viewerKindFor("/repo/.cursor/mcp.json")).toBe("mcp");
    expect(viewerKindFor("/repo/.cursor/rules/style.mdc")).toBe("markdown");
    expect(viewerKindFor("/home/.codex/hooks.json")).toBe("codex-hooks");
  });
  it("masks secrets without hiding token budgets or environment variable names", () => {
    expect(codexDisplayValue("mcp_servers.foo.http_headers.Authorization", "secret")).toBe("••••••");
    expect(codexDisplayValue("mcp_servers.foo.env.API_KEY", "secret")).toBe("••••••");
    expect(codexDisplayValue("mcp_servers.foo.bearer_token_env_var", "MY_TOKEN")).toBe("MY_TOKEN");
    expect(codexDisplayValue("skills.max_context_tokens", 1000)).toBe("1000");
  });
  it("masks every value under shell_environment_policy.set by its path, not its name", () => {
    expect(codexDisplayValue("shell_environment_policy.set.DB_PASS", "secret-db-pass")).toBe("••••••");
    expect(codexDisplayValue("shell_environment_policy.set.NODE_ENV", "production")).toBe("••••••");
    expect(codexDisplayValue("profiles.ci.shell_environment_policy.set.DB_URL", "postgres://u:p@h/db")).toBe("••••••");
    expect(codexDisplayValue("shell_environment_policy", { inherit: "core", set: { DB_PASS: "secret-db-pass" } }))
      .toBe('{"inherit": core, "set": ••••••}');
    expect(codexDisplayValue("shell_environment_policy.inherit", "core")).toBe("core");
    expect(codexDisplayValue("features.set", "on")).toBe("on");
    expect(codexDisplayValue("set.shell_environment_policy", "on")).toBe("on");
  });

  it("masks executable payloads, URLs and nested credential values", () => {
    for (const key of ["mcp_servers.demo.args", "mcp_servers.demo.url", "hooks.Stop.0.hooks.0.command", "notify"]) {
      expect(codexDisplayValue(key, "sensitive")).toBe("••••••");
    }
    expect(codexDisplayValue("hooks", [{ command: "sensitive", type: "command" }])).not.toContain("sensitive");
    expect(codexDisplayValue("limit", [9223372036854775807n, -Infinity])).toBe("[9223372036854775807, -Infinity]");
    expect(codexDiagnosticText("Invalid TOML in /tmp/config.toml: syntax error\nsecret")).toBe(
      "Invalid TOML in /tmp/config.toml. Open Source to inspect the file.",
    );
    const item = { path: "/config.toml", layer: "user" as const, name: "example", state: "configured" as const,
      description: "sensitive", details: { command: "sensitive", matcher: "Edit" } };
    expect(codexCapabilityDetail("MCP servers", item)).toBe("stdio");
    expect(codexCapabilityDetail("Hooks", item)).toBe("command · matcher Edit");
  });
  it("renders masked configuration and marks only the requested full key", () => {
    const props = { path: "/fixture/config.toml", folder: "/fixture", homeDir: "/home/test", onOpenPath() {} };
    const render = (content: string) => renderToStaticMarkup(createElement(CodexConfigViewer, {
      ...props, content, tomlKey: "mcp_servers.git.enabled",
    }));
    const html = render('[mcp_servers.other]\nenabled = false\n[mcp_servers.git]\nenabled = true\nargs = ["secret-argument"]\nurl = "https://secret-host/path"');
    expect(html).toContain('data-selected-key="mcp_servers.git.enabled"');
    expect(html).not.toContain('data-selected-key="mcp_servers.other.enabled"');
    expect(html).not.toContain("secret-");
    expect(render('credentials = { value = "secret-nested" }')).not.toContain("secret-nested");
    expect(render('access_token = "secret-malformed')).not.toContain("secret-malformed");
    const env = renderToStaticMarkup(createElement(CodexConfigViewer, {
      ...props, tomlKey: "shell_environment_policy.set.DB_PASS",
      content: '[shell_environment_policy]\ninherit = "core"\n[shell_environment_policy.set]\nDB_PASS = "secret-env"',
    }));
    expect(env).toContain('data-selected-key="shell_environment_policy.set.DB_PASS"');
    expect(env).not.toContain("secret-env");
    expect(env).toContain("core");
    const hooks = renderToStaticMarkup(createElement(CodexHooksViewer, { ...props, matches: ["Stop"],
      content: JSON.stringify({ hooks: { Stop: [{ hooks: [{ command: "secret-hook" }] }] } }),
    }));
    expect(hooks).toContain('data-selected-key="hooks.Stop"');
    expect(hooks).not.toContain("secret-hook");
  });
  it("renders a Codex config file opened from the tree masked, whichever view is open", () => {
    const path = "/home/test/.codex/config.toml";
    const content = '[shell_environment_policy]\ninherit = "core"\n[shell_environment_policy.set]\nDB_PASS = "secret-tree"';
    for (const agent of providerIds) {
      const shown = viewerFor(routeFile(path, agent));
      expect(shown?.Viewer, agent).toBe(CodexConfigViewer);
      expect(shown?.startsRendered, agent).toBeUndefined();
      const html = renderToStaticMarkup(createElement(shown!.Viewer, {
        path, content, folder: "/fixture", homeDir: "/home/test", onOpenPath() {},
      }));
      expect(html, agent).toContain("DB_PASS");
      expect(html, agent).not.toContain("secret-tree");
      expect(html, agent).toContain("core");
    }
  });
  it("finds the complete quoted TOML key in repeated sections and multiline values", () => {
    const content = [
      'explanation = """', '[mcp_servers."test.tools"]', 'enabled = true', '"""',
      "[mcp_servers.other]", "enabled = true", '[mcp_servers."test.tools"]',
      "args = [", '  "# not a comment",', "]", "enabled = false", "meta = { count = 4 }",
    ].join("\n");
    const base = codexKey("mcp_servers", "test.tools");
    expect(tomlKeyLine(content, base + ".enabled")).toBe(11);
    expect(tomlKeyLine(content, base + ".args")).toBe(8);
    expect(tomlKeyLine(content, base + ".meta.count")).toBe(12);
    expect(tomlKeyLine(content, "mcp_servers.missing.enabled")).toBeNull();
  });
  it("shows each merged MCP field’s source and keeps command arguments out of the inspector", async () => {
    const files: Record<string, string> = {
      "/home/.codex/config.toml": '[mcp_servers."git.tools"]\ncommand = "private-executable"\nargs = ["private-argument"]',
      "/repo/.codex/config.toml": '[mcp_servers."git.tools"]\nenabled = false',
    };
    const context = await resolveCodexContext("/repo", "x.ts", {
      homeDir: "/home", platform: "linux", trustOverride: true,
      fs: { readFile: async path => files[path] ?? null, readDir: async () => null, fileSize: async () => null },
    });
    const html = renderToStaticMarkup(createElement(CodexContextView, { context, detail: null, homeDir: "/home",
      loading: false, session: {}, onSessionChange() {}, onRefresh() {}, onOpenSource() {}, activeSourceKey: null }));
    const start = html.indexOf("Sources for git.tools");
    expect(start).toBeGreaterThan(-1);
    const links = html.slice(start).split("</details>")[0]!;
    const rows = links.match(/<button\b[\s\S]*?<\/button>/g) ?? [];
    expect(rows.some(row => row.includes(">command<") && row.includes("/home/.codex/config.toml"))).toBe(true);
    expect(rows.some(row => row.includes(">enabled<") && row.includes("/repo/.codex/config.toml"))).toBe(true);
    expect(html).toContain("stdio");
    expect(html).not.toContain("private-");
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
    context.startupErrors = ["Configuration could not be used"];
    context.instructions.push({ layer: "user", path: "/home/AGENTS.md", content: "private", bytes: 7,
      includedBytes: 7, state: "loaded", reason: "Included in the startup instruction chain." });
    const blocked = codexContextMarkdown(context);
    expect(blocked).toContain("Startup blocked");
    expect(blocked).toContain("/home/AGENTS.md — found on disk");
    expect(blocked).not.toContain(" — loaded");
  });
});
