import { describe, expect, it } from "vitest";

import {
  describeCheckout,
  desktopPortOf,
  landingPortOf,
  nameOfBranch,
  portOffset,
  sanitizeName,
  worktreeName,
} from "../../../scripts/checkout.mjs";

describe("nameOfBranch", () => {
  it("drops Claude's branch prefixes", () => {
    expect(nameOfBranch("claude/app-install")).toBe("app-install");
    expect(nameOfBranch("worktree-happy-otter")).toBe("happy-otter");
    expect(nameOfBranch("feature/x")).toBe("feature-x");
  });

  it("drops only a leading prefix, once", () => {
    expect(nameOfBranch("claude/worktree-a")).toBe("worktree-a");
    expect(nameOfBranch("fix/claude/a")).toBe("fix-claude-a");
  });

  it("sanitizes to a file- and bundle-safe name", () => {
    expect(nameOfBranch("claude/Fix: tabs & spaces!")).toBe("Fix-tabs-spaces");
    expect(nameOfBranch("a/b\\c")).toBe("a-b-c");
    expect(nameOfBranch("v1.2_rc")).toBe("v1.2_rc");
    expect(sanitizeName("..hidden..")).toBe("hidden");
    expect(sanitizeName("--x--")).toBe("x");
  });
});

describe("worktreeName", () => {
  it("uses the branch", () => {
    expect(worktreeName("claude/codex-support-87d3e2", "other-folder")).toBe("codex-support-87d3e2");
  });

  it("falls back to the folder when detached or the branch sanitizes away", () => {
    expect(worktreeName(null, "app-install")).toBe("app-install");
    expect(worktreeName("claude/", "my folder")).toBe("my-folder");
    expect(worktreeName(null, "///")).toBe("worktree");
  });
});

describe("ports", () => {
  it("are fixed in the main checkout", () => {
    expect(desktopPortOf(null)).toBe(4001);
    expect(landingPortOf(null)).toBe(4000);
  });

  it("are stable and in range for a worktree", () => {
    const names = ["app-install", "a", "codex-support-87d3e2", "x".repeat(200), "Ünïcode"];
    for (const name of names) {
      const desktop = desktopPortOf(name);
      const landing = landingPortOf(name);
      expect(desktop).toBeGreaterThanOrEqual(4100);
      expect(desktop).toBeLessThanOrEqual(4499);
      expect(landing).toBeGreaterThanOrEqual(4500);
      expect(landing).toBeLessThanOrEqual(4899);
      expect(landing - desktop).toBe(400);
      expect(desktopPortOf(name)).toBe(desktop);
      expect(portOffset(name)).toBe(desktop - 4100);
    }
  });

  it("differ between names", () => {
    const ports = new Set(["a", "b", "c", "app-install", "codex-support"].map(desktopPortOf));
    expect(ports.size).toBe(5);
  });
});

describe("describeCheckout", () => {
  const home = "/Users/me";

  it("names the main checkout's dev build", () => {
    expect(describeCheckout({ linked: false, branch: "main", folder: "agentpov", home })).toEqual({
      worktree: null,
      branch: "main",
      desktopPort: 4001,
      landingPort: 4000,
      appName: "agentpov (dev)",
      dataDirName: "agentpov (dev)",
      dataDir: "/Users/me/Library/Application Support/agentpov (dev)",
    });
  });

  it("names a worktree after its branch, not its folder", () => {
    const info = describeCheckout({ linked: true, branch: "claude/app-install", folder: "reused-folder", home });
    expect(info.worktree).toBe("app-install");
    expect(info.appName).toBe("agentpov (app-install)");
    expect(info.dataDir).toBe("/Users/me/Library/Application Support/agentpov (app-install)");
    expect(info.desktopPort).toBe(desktopPortOf("app-install"));
    expect(info.landingPort).toBe(landingPortOf("app-install"));
  });

  it("names a detached worktree after its folder", () => {
    const info = describeCheckout({ linked: true, branch: null, folder: "app-install", home });
    expect(info.worktree).toBe("app-install");
    expect(info.branch).toBeNull();
  });
});
