import { describe, expect, it } from "vitest";

import { isProviderId, marksForName, providerFiles, providerIds, routeFile } from "../src/files.js";
import type { AgentId } from "../src/kernel/types.js";

const AGENTS = Object.keys(providerFiles) as AgentId[];

describe("@agentpov/core/files", () => {
  it("lists the providers in registry order", async () => {
    const { providers } = await import("../src/providers/registry.js");
    expect(AGENTS).toEqual(Object.keys(providers));
  });

  it("names the providers, in that order, each with a picker hint", () => {
    expect(providerIds).toEqual(AGENTS);
    for (const id of providerIds) {
      expect(isProviderId(id)).toBe(true);
      expect(providerFiles[id].hint.length, id).toBeGreaterThan(0);
    }
    expect(isProviderId("cursor")).toBe(false);
    expect(isProviderId("toString")).toBe(false);
    expect(isProviderId(null)).toBe(false);
  });

  it("gives every settings or mcp claim a reader from its owner", () => {
    const paths = [
      "/u/.claude/settings.json",
      "/u/.claude.json",
      "/p/.mcp.json",
      "/u/.gemini/config/hooks.json",
      "/u/.gemini/config/mcp_config.json",
      "/u/.gemini/antigravity-cli/settings.json",
      "/p/.cursor/hooks.json",
      "/p/.cursor/mcp.json",
      "/x/settings.json",
      "/x/hooks.json",
    ];
    for (const active of AGENTS) {
      for (const path of paths) {
        const route = routeFile(path, active);
        if (route.kind === "settings") expect(route.readHooks, `${active} ${path}`).toBeTypeOf("function");
        if (route.kind === "mcp") expect(route.readMcp, `${active} ${path}`).toBeTypeOf("function");
      }
    }
  });

  it("reads a file with its owner's rules whichever view is open", () => {
    const flat = { hooks: { stop: [{ command: "echo grok" }] } };
    for (const active of AGENTS) {
      const route = routeFile("/p/.cursor/hooks.json", active);
      expect(route.owner).toBe("grok-build");
      expect(route.readHooks?.(flat).events[0]?.groups[0]?.entries).toEqual([{ command: "echo grok" }]);
      expect(routeFile("/p/.mcp.json", active).owner).toBe("claude-code");
      expect(routeFile("/u/.codex/hooks.json", active).kind).toBe("codex-hooks");
    }
  });

  it("gives Codex's configuration files in its config directories to Codex, whichever view is open", () => {
    const claimed = [
      "/p/.codex/config.toml",
      "/u/.codex/config.toml",
      "/u/.codex/review.config.toml",
      "/u/.codex/managed_config.toml",
      "/etc/codex/config.toml",
      "/etc/codex/requirements.toml",
      "/etc/codex/managed_config.toml",
    ];
    // Not a configuration file Codex reads from there: no fixed claim.
    const elsewhere = [
      "/p/config.toml",
      "/p/app/config.toml",
      "/p/app/review.config.toml",
      "/u/.codex/requirements.toml",
      "/etc/codex/review.config.toml",
    ];
    // Not a configuration name at all: never Codex's configuration.
    const otherToml = ["/u/.codex/agents/reviewer.toml", "/p/.codex/other.toml", "/p/x.toml"];
    for (const active of AGENTS) {
      for (const path of claimed) {
        expect(routeFile(path, active), `${active} ${path}`).toEqual({ kind: "codex-config", owner: "codex" });
      }
      for (const path of otherToml) {
        expect(routeFile(path, active), `${active} ${path}`).toEqual({ kind: "toml", owner: null });
      }
      // Other providers' own files stay theirs.
      expect(routeFile("/p/.cursor/hooks.json", active).owner).toBe("grok-build");
      expect(routeFile("/p/.mcp.json", active).owner).toBe("claude-code");
      expect(routeFile("/u/.gemini/config/hooks.json", active).owner).not.toBe("codex");
    }
    // A configuration name anywhere else is Codex's only under its own view
    // (`CODEX_HOME` and the system directory can be any folder).
    for (const path of elsewhere) {
      expect(routeFile(path, "codex"), path).toEqual({ kind: "codex-config", owner: "codex" });
      for (const active of AGENTS.filter((id) => id !== "codex")) {
        expect(routeFile(path, active), `${active} ${path}`).toEqual({ kind: "toml", owner: null });
      }
    }
  });

  it("asks the active provider first, and its movable places only after every fixed one", () => {
    // Antigravity reads `hooks.json` at any plugin root, but not over Grok Build's own file.
    expect(routeFile("/p/.cursor/hooks.json", "antigravity").owner).toBe("grok-build");
    expect(routeFile("/plugins/x/hooks.json", "antigravity").owner).toBe("antigravity");
    expect(routeFile("/plugins/x/hooks.json", "grok-build")).toEqual({ kind: "json", owner: null });
    // CLAUDE_CONFIG_DIR: a settings.json anywhere is Claude Code's under its own view only.
    expect(routeFile("/cfg/claude/settings.json", "claude-code").owner).toBe("claude-code");
    expect(routeFile("/cfg/claude/settings.json", "codex")).toEqual({ kind: "json", owner: null });
  });

  it("anchors a claim at the nearest provider directory, not any ancestor", () => {
    // A project that lives under ~/.claude/worktrees/ is not a Claude Code plugin.
    const grokPlugin = "/u/.claude/worktrees/app/.cursor/plugins/local/r/hooks/hooks.json";
    for (const active of AGENTS) expect(routeFile(grokPlugin, active).owner).toBe("grok-build");
    expect(routeFile("/u/.claude/worktrees/app/hooks/hooks.json", "codex").owner).not.toBe("claude-code");
    expect(routeFile("/u/.claude/plugins/cache/m/p/1.0.0/hooks/hooks.json", "codex").owner).toBe("claude-code");
    expect(routeFile("/u/.claude/plugins/cache/m/p/1.0.0/mcp.json", "codex").owner).toBe("claude-code");
    expect(routeFile("/u/.cursor/worktrees/app/hooks.json", "codex").owner).not.toBe("grok-build");
    expect(routeFile("/p/.agents/plugins/x/hooks.json", "codex").owner).toBe("antigravity");
    expect(routeFile("/p/.agents/skills/x/hooks.json", "codex").owner).not.toBe("antigravity");
  });

  it("falls back to the extension for a path nobody claims", () => {
    for (const active of AGENTS) {
      expect(routeFile("/p/.vscode/mcp.json", active).kind).toBe("json");
      expect(routeFile("/p/README.md", active)).toEqual({ kind: "markdown", owner: null });
      expect(routeFile("/p/.cursor/rules/a.mdc", active).kind).toBe("markdown");
      expect(routeFile("/p/x.toml", active).kind).toBe("toml");
      expect(routeFile("/p/.env", active).kind).toBe("text");
    }
  });

  it("marks a name with every provider's marks, once each", () => {
    expect(marksForName("AGENTS.md", "file")).toEqual(["instructions"]);
    expect(marksForName("mcp_config.json", "file")).toEqual(["mcp"]);
    expect(marksForName(".agents", "dir")).toEqual(["instructions"]);
    expect(marksForName(".gemini", "dir")).toEqual([]);
  });
});
