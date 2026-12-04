import { describe, expect, it } from "vitest";
import {
  codexProvider,
  resolveAgentContext,
  resolveCodexContext,
  type CodexResolveOptions,
} from "../src/index.js";
import { mergeCodexSettings, parseCodexToml } from "../src/providers/codex/config.js";
import { memfs } from "./memfs.js";

const root = { "/repo/.git/HEAD": "ref: refs/heads/main" };
function resolve(files: Record<string, string>, options: Partial<CodexResolveOptions> = {}, target = "src/a.ts") {
  return resolveCodexContext("/repo", target, { fs: memfs({ ...root, ...files }), homeDir: "/home/test", platform: "linux", ...options });
}
const skill = (name: string) => `---\nname: ${name}\ndescription: A useful skill\n---\nInstructions`;
const agent = (name: string) => `name = "${name}"\ndescription = "Review code"\ndeveloper_instructions = "Read carefully"`;
const hooks = (command: string) => ({ SessionStart: [{ hooks: [{ type: "command", command }] }] });

describe("Codex instructions", () => {
  it("selects overrides and fallbacks relative to the startup cwd", async () => {
    const files = {
      "/home/test/.codex/AGENTS.override.md": "Global override",
      "/home/test/.codex/AGENTS.md": "Ignored global",
      "/home/test/.codex/config.toml": 'project_doc_fallback_filenames = ["TEAM.md"]',
      "/repo/AGENTS.md": "Root instructions",
      
      "/repo/src/TEAM.md": "Nested instructions",
    };
    const base = await resolve(files);
    expect(base.instructions.filter(item => item.state === "loaded").map(item => item.content)).toEqual(["Global override", "Root instructions"]);
    expect(base.instructions.find(item => item.content === "Ignored global")?.state).toBe("shadowed");
    const nested = await resolve(files, { workingDirectory: "/repo/src" });
    expect(nested.instructions.filter(item => item.state === "loaded").map(item => item.content)).toEqual(["Global override", "Root instructions", "Nested instructions"]);

  });

  it("keeps global guidance outside the project budget and respects an empty project override", async () => {
    const result = await resolve({
      "/home/test/.codex/config.toml": "project_doc_max_bytes = 4",
      "/home/test/.codex/AGENTS.override.md": " ",
      "/home/test/.codex/AGENTS.md": "Global guidance",
      "/repo/AGENTS.md": "Root guidance",
      "/repo/src/AGENTS.override.md": "",
      "/repo/src/AGENTS.md": "Nested guidance",
    }, { workingDirectory: "/repo/src" });
    expect(result.instructions.map(item => [item.state, item.includedBytes])).toEqual([
      ["empty", 0], ["loaded", 15], ["truncated", 4], ["empty", 0], ["shadowed", 0],
    ]);
  });

  it("accounts for UTF-8 bytes and surfaces truncated and omitted guidance", async () => {
    const result = await resolve({
      "/home/test/.codex/config.toml": "project_doc_max_bytes = 5",
      "/repo/AGENTS.md": "ééé",
      "/repo/src/AGENTS.md": "Nested",
    }, { workingDirectory: "/repo/src" });
    expect(result.instructions[0]).toMatchObject({ bytes: 6, includedBytes: 5, state: "truncated" });
    expect(result.instructions[1]?.state).toBe("omitted");
    expect(result.diagnostics.some(message => message.includes("byte limit"))).toBe(true);
  });

  it("uses CODEX_HOME and resolves custom base instructions relative to their config", async () => {
    const result = await resolve({
      "/custom/AGENTS.md": "Custom global",
      "/custom/config.toml": 'model_instructions_file = "base.md"',
      "/custom/base.md": "Base instructions",
      "/home/test/.codex/AGENTS.md": "Wrong home",
    }, { codexHome: "/custom" });
    expect(result.instructions.map(item => item.content)).toEqual(["Base instructions", "Custom global"]);
  });

  it("shows inline developer instructions independently of the project document budget", async () => {
    const result = await resolve({ "/home/test/.codex/config.toml": 'developer_instructions = "Be concise"\nproject_doc_max_bytes = 0', "/repo/AGENTS.md": "Project" });
    expect(result.instructions[0]).toMatchObject({ path: "/home/test/.codex/config.toml", content: "Be concise", state: "loaded" });
    expect(result.instructions[1]?.state).toBe("omitted");
  });

  it("supports project root markers and doesn't read unrelated ancestor guidance", async () => {
    const result = await resolve({
      "/home/test/.codex/config.toml": 'project_root_markers = ["workspace.marker"]',
      "/repo/src/workspace.marker": "",
      "/repo/AGENTS.md": "Not this root",
      "/repo/src/AGENTS.md": "New root",
    }, { workingDirectory: "/repo/src" });
    expect(result.projectRoot).toBe("/repo/src");
    expect(result.instructions.map(item => item.content)).toEqual(["New root"]);
  });

  it("only checks cwd outside a repository", async () => {
    const result = await resolveCodexContext("/folder/sub", "x.ts", { homeDir: "/home/test", platform: "linux", fs: memfs({ "/folder/AGENTS.md": "Parent", "/folder/sub/AGENTS.md": "Current" }) });
    expect(result.instructions.map(item => item.content)).toEqual(["Current"]);
  });
});

describe("Codex configuration", () => {
  it("merges system, user, separate profile and trusted project layers with leaf provenance", async () => {
    const result = await resolve({
      "/etc/codex/config.toml": 'model = "system"\n[mcp_servers.demo]\ncommand = "server"\nargs = ["old"]',
      "/home/test/.codex/config.toml": 'model = "user"\n[projects."/repo"]\ntrust_level = "trusted"',
      "/home/test/.codex/review.config.toml": 'model = "profile"\n[mcp_servers.demo]\nargs = ["new"]',
      "/repo/.codex/config.toml": 'model = "project"',
      "/repo/src/.codex/config.toml": 'model = "nested"\n[mcp_servers.demo]\nenabled = false',
    }, { workingDirectory: "/repo/src", profile: "review" });
    expect(result.profiles).toEqual(["review"]);
    expect(result.effective["model"]).toBe("nested");
    expect(result.effectiveSettings.find(item => item.key === "model")?.path).toBe("/repo/src/.codex/config.toml");
    expect(result.effectiveSettings.find(item => item.key === "mcp_servers.demo.command")?.layer).toBe("system");
    expect(result.mcpServers[0]).toMatchObject({ state: "disabled", details: { command: "server", args: ["new"] } });
  });

  it("excludes untrusted project settings and allows an explicit inspection-only preview", async () => {
    const files = { "/repo/.codex/config.toml": 'model = "project"', "/repo/AGENTS.md": "Guidance" };
    const unknown = await resolve(files);
    expect(unknown.trust).toBe("unknown");
    expect(unknown.effective["model"]).toBeUndefined();
    expect(unknown.settings[0]?.active).toBe(false);
    expect(unknown.instructions[0]?.state).toBe("loaded");
    const preview = await resolve(files, { trustOverride: true });
    expect(preview.effective["model"]).toBe("project");
    expect(preview.trustPreview).toBe(true);
    // Re-reading the same filesystem has not granted trust.
    expect((await resolve(files)).trust).toBe("unknown");
  });

  it("applies recorded trust per config directory and uses startup trust for project instructions", async () => {
    const result = await resolve({
      "/home/test/.codex/config.toml": '[projects."/repo"]\ntrust_level = "trusted"\n[projects."/repo/src"]\ntrust_level = "untrusted"',
      "/home/test/.codex/AGENTS.md": "Global",
      "/repo/AGENTS.md": "Root",
      "/repo/.codex/config.toml": 'model = "root"',
      "/repo/src/.codex/config.toml": 'model = "nested"',
      "/repo/.codex/hooks.json": JSON.stringify({ hooks: hooks("root") }),
      "/repo/src/.codex/hooks.json": JSON.stringify({ hooks: hooks("nested") }),
    }, { workingDirectory: "/repo/src" });
    expect(result.trust).toBe("untrusted");
    expect(result.effective["model"]).toBe("root");
    expect(result.hooks.map(item => item.state)).toEqual(["needs-review", "disabled"]);
    expect(result.instructions.map(item => item.state)).toEqual(["loaded", "omitted"]);
  });

  it("uses main-checkout trust for a linked worktree", async () => {
    const result = await resolveCodexContext("/worktree", "a.ts", { homeDir: "/home/test", platform: "linux", fs: memfs({
      "/worktree/.git": "gitdir: /main/.git/worktrees/feature",
      "/main/.git/worktrees/feature/commondir": "../..",
      "/home/test/.codex/config.toml": '[projects."/main"]\ntrust_level = "trusted"',
      "/worktree/.codex/config.toml": 'model = "worktree"',
    }) });
    expect(result.trust).toBe("trusted");
    expect(result.effective["model"]).toBe("worktree");
  });

  it("ignores prohibited project keys, legacy profiles and diagnoses malformed TOML", async () => {
    const result = await resolve({
      "/home/test/.codex/config.toml": 'model_provider = "user"\nprofile = "old"\n[profiles.old]\nmodel = "legacy"',
      "/repo/.codex/config.toml": 'model_provider = "project"\nnotify = ["run-me"]',
      "/repo/src/.codex/config.toml": 'model = "broken',
    }, { workingDirectory: "/repo/src", trustOverride: true });
    expect(result.effective["model_provider"]).toBe("user");
    expect(result.effective["notify"]).toBeUndefined();
    expect(result.effective["model"]).toBeUndefined();
    expect(result.settings.at(-1)?.active).toBe(false);
    expect(result.diagnostics.join(" ")).toContain("Legacy inline profiles");
    expect(result.diagnostics.join(" ")).toContain("Invalid TOML");
  });

  it("prevents profile and fallback path traversal", async () => {
    const result = await resolve({ "/home/test/.codex/config.toml": 'project_doc_fallback_filenames = ["../outside.md"]', "/outside.md": "Bad fallback" }, { profile: "../../secret" });
    expect(result.profile).toBeUndefined();
    expect(result.instructions).toEqual([]);
    expect(result.diagnostics.join(" ")).toContain("Invalid profile name");
  });

  it("keeps requirements separate from requested settings and flags known conflicts", async () => {
    const result = await resolve({
      "/etc/codex/requirements.toml": 'allowed_approval_policies = ["on-request"]\nallowed_sandbox_modes = ["read-only"]',
      "/home/test/.codex/config.toml": 'approval_policy = "never"\nsandbox_mode = "danger-full-access"',
    });
    expect(result.requirements).toHaveLength(1);
    expect(result.effective["sandbox_mode"]).toBe("danger-full-access");
    expect(result.effective["allowed_sandbox_modes"]).toBeUndefined();
    expect(result.diagnostics.filter(item => item.includes("conflicts with"))).toHaveLength(2);
  });

  it("handles quoted TOML keys, dates, arrays and table-to-scalar replacement", () => {
    expect(parseCodexToml('date = 2026-10-25\n["a.b"]\nx = true')).toMatchObject({ "a.b": { x: true } });
    const merged = mergeCodexSettings([
      { path: "/one", layer: "user", active: true, values: { a: { b: 1 }, list: [1, 2] } },
      { path: "/two", layer: "project", active: true, values: { a: "replacement", list: [3], "a.b": 2 } },
    ]);
    expect(merged.values).toEqual({ a: "replacement", list: [3], "a.b": 2 });
    expect(merged.entries.map(item => item.key)).toEqual(["a", "list", '"a.b"']);
    expect(merged.entries.every(item => item.path === "/two")).toBe(true);
  });

  it("does not pollute prototypes through configuration keys", () => {
    const values = parseCodexToml('[__proto__]\npolluted = true');
    const result = mergeCodexSettings([{ path: "/config", layer: "user", active: true, values }]);
    expect(({} as Record<string, unknown>)["polluted"]).toBeUndefined();
    expect(result.entries[0]?.key).toBe("__proto__.polluted");
  });
});

describe("Codex capabilities", () => {
  it("keeps duplicate skills, supports bundled/legacy roots and applies explicit disablement", async () => {
    const result = await resolve({
      "/home/test/.agents/skills/review/SKILL.md": skill("review"),
      "/home/test/.codex/skills/.system/built-in/SKILL.md": skill("built-in"),
      "/repo/.agents/skills/review/SKILL.md": skill("review"),
      "/repo/.agents/skills/review/agents/openai.yaml": "policy:\n  allow_implicit_invocation: false",
      "/repo/.agents/skills/invalid/SKILL.md": "Missing frontmatter",
      "/home/test/.codex/config.toml": '[[skills.config]]\npath = "/repo/.agents/skills/review/SKILL.md"\nenabled = false',
    });
    expect(result.skills.filter(item => item.name === "review")).toHaveLength(2);
    expect(result.skills.find(item => item.layer === "project")).toMatchObject({ state: "disabled", details: { policy: { allow_implicit_invocation: false } } });
    expect(result.skills.some(item => item.name === "built-in")).toBe(true);
    expect(result.diagnostics.join(" ")).toContain("needs a name and description");
  });

  it("collects additive hooks and excludes project hooks/rules until trusted", async () => {
    const files = {
      "/home/test/.codex/hooks.json": JSON.stringify({ hooks: hooks("global") }),
      "/home/test/.codex/config.toml": '[[hooks.SessionStart]]\n[[hooks.SessionStart.hooks]]\ntype = "command"\ncommand = "inline"',
      "/repo/.codex/hooks.json": JSON.stringify({ hooks: hooks("project") }),
      "/repo/.codex/rules/default.rules": 'prefix_rule(pattern=["git"], decision="prompt")',
    };
    const result = await resolve(files);
    expect(result.hooks).toHaveLength(3);
    expect(result.hooks.filter(item => item.state === "needs-review")).toHaveLength(2);
    expect(result.hooks.find(item => item.description === "project")?.state).toBe("disabled");
    expect(result.ruleFiles[0]?.state).toBe("disabled");
    const preview = await resolve(files, { trustOverride: true });
    expect(preview.ruleFiles[0]?.state).toBe("configured");
    expect(preview.hooks.find(item => item.description === "project")?.state).toBe("needs-review");
  });

  it("disables hooks and agents via feature flags and diagnoses invalid agent definitions", async () => {
    const result = await resolve({
      "/home/test/.codex/config.toml": "[features]\nhooks = false\nmulti_agent = false",
      "/home/test/.codex/hooks.json": JSON.stringify({ hooks: hooks("global") }),
      "/home/test/.codex/agents/review.toml": agent("review"),
      "/home/test/.codex/agents/bad.toml": 'name = "bad"',
    });
    expect(result.hooks[0]?.state).toBe("disabled");
    expect(result.agents.find(item => item.name === "review")?.state).toBe("disabled");
    expect(result.agents.find(item => item.name === "bad")?.state).toBe("invalid");
  });

  it("preserves superseded custom agents with their provenance", async () => {
    const result = await resolve({
      "/home/test/.codex/agents/review.toml": agent("review"),
      "/repo/.codex/agents/review.toml": agent("review"),
    }, { trustOverride: true });
    expect(result.agents.map(item => item.state)).toEqual(["shadowed", "configured"]);
  });

  it("lists plugin configuration without claiming bundled tools are available", async () => {
    const result = await resolve({ "/home/test/.codex/config.toml": '[plugins."tools@market"]\nenabled = false' });
    expect(result.plugins[0]).toMatchObject({ name: "tools@market", state: "disabled" });
    expect(result.mcpServers).toEqual([]);
  });

  it("keeps Claude and Codex resolution isolated", async () => {
    const options = { fs: memfs({ ...root, "/repo/CLAUDE.md": "Claude", "/repo/AGENTS.md": "Codex", "/repo/.codex/config.toml": 'model = "codex-model"' }), homeDir: "/home/test", platform: "linux" as const };
    const claude = await resolveAgentContext("claude-code", "/repo", "a.ts", options);
    const codex = await resolveAgentContext("codex", "/repo", "a.ts", options);
    expect(claude.agent).toBe("claude-code");
    expect(codex.agent).toBe("codex");
    if (codex.agent === "codex") expect(codex.instructions.map(item => item.content)).toEqual(["Codex"]);
    if (claude.agent !== "codex") expect(claude.memory.some(item => item.content === "Claude")).toBe(true);
  });
});

describe("Codex session options", () => {
  it("takes the screen's session preview fields, each only when well-typed", () => {
    const fromSession = codexProvider.optionsFromSession!;
    expect(fromSession(undefined)).toEqual({});
    expect(fromSession("work")).toEqual({});
    expect(fromSession({ workingDirectory: "/p/app", profile: "work", trustOverride: false })).toEqual({
      workingDirectory: "/p/app",
      profile: "work",
      trustOverride: false,
    });
    expect(fromSession({ workingDirectory: 1, profile: undefined, trustOverride: "yes", other: "x" })).toEqual({});
  });
});
