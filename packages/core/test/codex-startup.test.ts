import { describe, expect, it } from "vitest";
import { resolveAgentContext, resolveCodexContext } from "../src/index.js";
import { parseCodexToml } from "../src/providers/codex/config.js";
import { memfs } from "./memfs.js";

const configPath = "/home/test/.codex/config.toml";
const projectPath = "/repo/.codex/config.toml";
function inspect(config: string, projectConfig?: string) {
  return resolveCodexContext("/repo", "file.ts", {
    homeDir: "/home/test", platform: "linux", trustOverride: true,
    fs: memfs({
      [configPath]: config,
      ...(projectConfig ? { [projectPath]: projectConfig } : {}),
      "/repo/.git/HEAD": "ref: refs/heads/main",
      "/repo/AGENTS.md": "Use the project instructions",
    }),
  });
}

describe("Codex startup preview", () => {
  it.each([
    ['approval_policy = "sometimes"', "approval_policy"],
    ['approval_policy = "untrusted"', "approval_policy"],
    ["model = 123", "model"],
    ["sandbox_mode = []", "sandbox_mode"],
    ["[sandbox_mode]", "sandbox_mode"],
    ['[[skills.config]]\nname="review"', "skills.config"],
    ['[mcp_servers.demo]\ncommand = "server"\nurl = "http://example.test"\nenabled = false', "mcp_servers.demo"],
    ['[mcp_servers.demo]\nurl = "http://example.test"\nargs = []', "mcp_servers.demo"],
  ])("distinguishes a rejected %s from a usable session", async (config, key) => {
    const result = await inspect(config);
    expect(result.startupErrors).toHaveLength(1);
    expect(result.startupErrors[0]).toContain(key);
    expect(result.startupErrors[0]).toContain(configPath);
    expect(result.instructions[0]).toMatchObject({ state: "blocked", includedBytes: 0 });
    if (key.startsWith("mcp_servers")) expect(result.mcpServers[0]?.state).toBe("invalid");
  });

  it("validates the merged value and permits an override that repairs an invalid lower layer", async () => {
    const result = await inspect("model = 12", 'model = "working"');
    expect(result.startupErrors).toEqual([]);
    expect(result.instructions[0]?.state).toBe("loaded");
  });

  it("accepts granular approvals and the signed integer range understood by Codex", async () => {
    const result = await inspect([
      "model_context_window = 9223372036854775807",
      "[approval_policy.granular]", "sandbox_approval=true", "rules=true", "mcp_elicitations=true",
    ].join("\n"));
    expect(result.startupErrors).toEqual([]);
    expect(result.effective.model_context_window).toBe(9223372036854775807n);
  });

  it("preserves special numbers through the same structured clone used by IPC", () => {
    const config = parseCodexToml("values = [9223372036854775807, nan, +inf, -inf]\nsmall=42");
    expect(structuredClone(config)).toEqual({ values: [9223372036854775807n, NaN, Infinity, -Infinity], small: 42 });
    expect(() => parseCodexToml("value = 9223372036854775808")).toThrow();
  });

  it("reads the legacy managed file from Codex home on Windows", async () => {
    const path = "C:\\Users\\review\\.codex\\managed_config.toml";
    const context = await resolveCodexContext("C:\\repo", "file.ts", {
      platform: "win32", homeDir: "C:\\Users\\review",
      fs: {
        readFile: async file => file === path ? 'model = "managed"' : null,
        readDir: async () => null, fileSize: async () => null,
      },
    });
    expect(context.effectiveSettings).toContainEqual({ path, key: "model", layer: "managed", value: "managed" });
  });

  it("accepts the system directory through the desktop dispatcher", async () => {
    const context = await resolveAgentContext("codex", "/repo", "file.ts", {
      fs: memfs({ "/policy/config.toml": 'model = "system-model"' }),
      homeDir: "/home/test", platform: "linux", systemConfigDir: "/policy",
    });
    expect(context.agent === "codex" && context.effective.model).toBe("system-model");
  });
});
