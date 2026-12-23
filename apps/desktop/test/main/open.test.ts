import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

import { isWebUrl, openAsText } from "../../src/main/open";

function deps(platform: NodeJS.Platform) {
  const calls: unknown[] = [];
  return {
    calls,
    deps: {
      platform,
      run: async (command: string, args: string[]) => void calls.push([command, ...args]),
      reveal: (path: string) => void calls.push(["reveal", path]),
    },
  };
}

describe("isWebUrl", () => {
  it("lets only http and https leave the app", () => {
    expect(["https://a.example", "http://a.example"].every(isWebUrl)).toBe(true);
    for (const url of ["file:///tmp/x.command", "vscode://x", "javascript:alert(1)", "x.sh", ""]) {
      expect(isWebUrl(url), url).toBe(false);
    }
  });
});

describe("openAsText", () => {
  const dir = mkdtempSync(join(tmpdir(), "agentpov-open-"));
  const script = join(dir, "run.command");
  writeFileSync(script, "#!/bin/sh\n", { mode: 0o755 });

  it("opens an executable script in the text editor, never by its handler", async () => {
    const mac = deps("darwin");
    expect(await openAsText(script, mac.deps)).toBe("");
    expect(mac.calls).toEqual([["/usr/bin/open", "-t", script]]);
  });

  it("only reveals the file on other systems", async () => {
    const linux = deps("linux");
    expect(await openAsText(script, linux.deps)).toBe("");
    expect(linux.calls).toEqual([["reveal", script]]);
  });

  it("refuses folders, missing files and relative paths", async () => {
    const mac = deps("darwin");
    for (const path of [dir, join(dir, "nope"), "-a"]) expect(await openAsText(path, mac.deps)).not.toBe("");
    expect(mac.calls).toEqual([]);
  });
});
