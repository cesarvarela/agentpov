import { describe, expect, it } from "vitest";
import { resolveCodexContext, type CodexResolveOptions } from "../src/index.js";
import { memfs } from "./memfs.js";

const user = "/home/user/.codex/config.toml";
const profile = "/home/user/.codex/check.config.toml";
const root = "/repo/.codex/config.toml";
const skill = (name: string) => `---\nname: ${name}\ndescription: Local skill\n---\ncontent`;
const hook = (command: string) => ({
  SessionStart: [{ hooks: [{ type: "command", command }] }],
});

function resolve(files: Record<string, string>, options: Partial<CodexResolveOptions> = {}) {
  return resolveCodexContext("/repo", "/repo/file", {
    fs: memfs(files), platform: "linux", homeDir: "/home/user", ...options,
  });
}

describe("Codex skill selectors", () => {
  const first = "/home/user/.agents/skills/first/SKILL.md";
  const second = "/repo/.agents/skills/second/SKILL.md";
  const rule = (selector: string, enabled: boolean) => `[[skills.config]]\n${selector}\nenabled = ${enabled}\n`;
  it("applies selectors in order across user/profile layers and normalizes home and relative paths", async () => {
    const result = await resolve({
      [first]: skill("same-name"), [second]: skill("same-name"),
      [user]: rule('name = "same-name"', false) + rule('path = "~/.agents/skills/first/SKILL.md"', true),
      [profile]: rule('path = "../../../repo/.agents/skills/first/../second/SKILL.md"', true),
      [root]: rule('name = "same-name"', false),
    }, { profile: "check", trustOverride: true });
    expect(result.skills.map(item => [item.path, item.state])).toEqual([[first, "configured"], [second, "configured"]]);
  });

  it("matches metadata names across duplicates and only matches paths to the actual SKILL.md", async () => {
    const result = await resolve({
      [first]: skill("same-name"), [second]: skill("same-name"),
      [user]: rule('name = "same-name"', false) + rule('path = "~/.agents/skills/first"', true)
        + rule('path = "~/.agents/skills/first/SKILL.md"\nname = "same-name"', true),
    });
    expect(result.skills.map(item => item.state)).toEqual(["disabled", "disabled"]);
  });
});

describe("Codex config and instructions", () => {
  it("inherits trusted custom roots for project configuration independently of instruction discovery", async () => {
    const files = {
      "/repo/.marker": "", "/repo/mid/.codex/config.toml": 'model = "nested"',
      "/repo/mid/leaf/AGENTS.md": "local guidance",
    };
    for (const level of ["trusted", "untrusted"]) {
      const result = await resolve({
        ...files, [user]: `project_root_markers = [".marker"]\n[projects."/repo"]\ntrust_level = "${level}"`,
      }, { workingDirectory: "/repo/mid/leaf" });
      expect(result.effective["model"]).toBe(level === "trusted" ? "nested" : undefined);
      expect(result.instructions[0]?.state).toBe("loaded");
    }
  });

  it("loads legacy managed config above profile and trusted project settings", async () => {
    const managed = "/etc/codex/managed_config.toml";
    const result = await resolve({
      [user]: 'model = "user"', [profile]: 'model = "profile"', [root]: 'model = "project"',
      [managed]: 'model = "managed"\nmodel_instructions_file = "~/base.md"',
      "/home/user/base.md": "custom base",
    }, { profile: "check", trustOverride: true });
    expect(result.settings.at(-1)?.path).toBe(managed);
    expect(result.effectiveSettings.find(item => item.key === "model")).toMatchObject({ value: "managed", layer: "managed", path: managed });
    expect(result.instructions[0]).toMatchObject({ path: "/home/user/base.md", content: "custom base" });
  });

  it("blocks invalid profile names and falls back to base for missing valid profiles", async () => {
    const files = { [user]: 'model = "base-model"' };
    expect((await resolve(files, { profile: "../unsafe" })).startupErrors.join(" ")).toContain("Invalid profile name");
    const missing = await resolve(files, { profile: "missing" });
    expect(missing.startupErrors).toEqual([]);
    expect(missing.effective["model"]).toBe("base-model");
    expect(missing.diagnostics.join(" ")).toContain("Profile not found");
  });

  it("reports missing and empty base instructions as startup errors", async () => {
    const files = { [user]: 'model_instructions_file = "~/base.md"' };
    expect((await resolve(files)).startupErrors.join(" ")).toContain("Missing model instructions file");
    const empty = await resolve({ ...files, "/home/user/base.md": "  " });
    expect(empty.startupErrors.join(" ")).toContain("empty");
    expect(empty.instructions[0]?.state).toBe("empty");
  });

  it("keeps source values out of parse errors and distinguishes bad agents from bad startup settings", async () => {
    const bad = 'model = "private-sentinel-value';
    const agent = await resolve({ "/home/user/.codex/agents/example.toml": bad });
    expect(agent.agents[0]).toMatchObject({ name: "example.toml", state: "invalid" });
    expect(agent.agents[0]?.reason).toMatch(/Invalid TOML.*line 1/);
    expect(agent.startupErrors).toEqual([]);
    const active = await resolve({ [user]: bad });
    expect(active.startupErrors.join(" ")).toMatch(/Invalid TOML.*line 1/);
    expect([...active.startupErrors, ...active.diagnostics]).not.toEqual(expect.arrayContaining([expect.stringContaining("private-sentinel")]));
    const ignored = await resolve({ [root]: bad }, { trustOverride: false });
    expect(ignored.startupErrors).toEqual([]);
  });
});

describe("Codex capabilities", () => {
  it("applies true and false hook feature requirements and managed-only filtering", async () => {
    const requirements = "/etc/codex/requirements.toml";
    const hooksToml = '[[hooks.SessionStart]]\n[[hooks.SessionStart.hooks]]\ntype = "command"\ncommand = "managed"';
    for (const pinned of [true, false]) {
      const result = await resolve({
        [user]: `[features]\nhooks = ${!pinned}`,
        [requirements]: `allow_managed_hooks_only = true\n[features]\nhooks = ${pinned}\n[hooks]\nmanaged_dir = "/opt/hooks"\n${hooksToml}`,
        "/etc/codex/hooks.json": JSON.stringify({ hooks: hook("system") }),
        "/home/user/.codex/hooks.json": JSON.stringify({ hooks: hook("user") }),
      });
      const states = Object.fromEntries(result.hooks.map(item => [item.description, item.state]));
      expect(states).toEqual({ managed: pinned ? "configured" : "disabled", system: pinned ? "configured" : "disabled", user: "disabled" });
      expect(result.diagnostics.join(" ")).not.toContain("hooks.managed_dir must be an array");
      expect(result.hooks.find(item => item.description === "user")?.reason).toContain(requirements);
    }
  });

  it("retains the source of each merged MCP field, including quoted server names", async () => {
    const result = await resolve({
      [user]: '[mcp_servers."app.test"]\ncommand = "fixture"\n[mcp_servers."app.test".env]\nFIXTURE = "local"',
      [profile]: '[mcp_servers."app.test"]\nargs = ["--private-test-token"]',
      [root]: '[mcp_servers."app.test"]\nenabled = false',
    }, { profile: "check", trustOverride: true });
    expect(result.mcpServers[0]?.sources).toEqual({
      command: { path: user, layer: "user" }, "env.FIXTURE": { path: user, layer: "user" },
      args: { path: profile, layer: "profile" }, enabled: { path: root, layer: "project" },
    });
    expect(result.mcpServers[0]?.description).not.toContain("private-test-token");
  });
});
