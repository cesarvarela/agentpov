import { describe, expect, it } from "vitest";

import {
  antigravityConclusions,
  sessionChips,
  verdictFor,
} from "../src/providers/antigravity/conclusions.js";
import { antigravityEffective, context, rule } from "./context-fixture.js";

// Moved from apps/desktop/test/renderer/derive.test.ts with the code.
describe("Antigravity conclusions", () => {
  it("handles Antigravity verdicts and empty copy", () => {
    const agyCtx = context("antigravity", {
      permissions: [
        rule("read_file(.env)", "deny", {
          tool: "read_file",
          specifier: ".env",
          matchesFile: true,
        }),
        rule("write_file(.env)", "allow", {
          tool: "write_file",
          specifier: ".env",
          matchesFile: true,
          overridden: true,
          overriddenBy: "user",
        }),
      ],
    });
    expect(verdictFor(agyCtx, "read_file")).toBe("deny");
    expect(verdictFor(agyCtx, "write_file")).toBe("deny");

    // Workspace file with no matching rule defaults to allow in Antigravity,
    // except under strict mode where it asks.
    const defaultAgy = context("antigravity", {
      effective: antigravityEffective({
        permissionMode: { value: "auto", key: "agentMode" },
        instructionFiles: { value: "gemini-md-and-agents-md", key: "instructionFiles" },
        autoMemory: { value: false, key: "autoMemory" },
        workflows: { value: false, key: "workflows" },
      }),
    });
    expect(verdictFor(defaultAgy, "read_file")).toBe("allow");
    expect(verdictFor(defaultAgy, "write_file")).toBe("allow");
    expect(antigravityConclusions(defaultAgy, "/Users/dev").text.noInstructions.file).toBe(
      "No AGENTS.md or GEMINI.md applies to this file.",
    );
    // Antigravity's session chips show only the mode (no Claude autoMemory/workflows leaks).
    expect(sessionChips(defaultAgy).map((item) => item.id)).toEqual(["permissionMode"]);
    expect(sessionChips(defaultAgy).map((item) => item.label)).toEqual(["mode"]);

    const strictAgy = context("antigravity", {
      effective: antigravityEffective({ permissionMode: { value: "strict", key: "toolPermission" } }),
    });
    expect(verdictFor(strictAgy, "read_file")).toBe("ask");
    expect(verdictFor(strictAgy, "write_file")).toBe("ask");

    // Its verdict rows are read_file and write_file, never Edit.
    expect(antigravityConclusions(defaultAgy, "/Users/dev").verdicts.map((row) => row.tool)).toEqual([
      "read_file",
      "write_file",
    ]);
  });
});
