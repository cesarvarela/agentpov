/**
 * A ratchet on provider branching in the desktop app. Shared desktop code
 * should not learn provider rules; those belong in
 * `packages/core/src/providers/<id>/`.
 *
 * Counts, per file under `src/`, read with the TypeScript parser:
 * - every equality comparison against a provider id (`agent === "codex"`,
 *   `"antigravity" !== x`, …);
 * - every `case "<id>":`;
 * - every array literal holding a provider id, which is how a set or list of
 *   providers is spelled (`new Set<AgentId>(["grok-build", "antigravity"])`,
 *   `["codex", "claude-code"].includes(agent)`).
 *
 * BRANCHING is exact: a file may not go over its number, a file not in the
 * table may have none, and when a file's count drops its number must drop
 * with it (or the line go).
 */
import { readdirSync, readFileSync, statSync } from "node:fs";
import { dirname, join, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import ts from "typescript";
import { describe, expect, it } from "vitest";

const SRC = resolve(dirname(fileURLToPath(import.meta.url)), "../src");
const PROVIDER_IDS = new Set(["claude-code", "codex", "antigravity", "grok-build"]);

/** Count per file, relative to `apps/desktop/src`. */
const BRANCHING: Record<string, number> = {
  "renderer/src/App.tsx": 1,
  // The picker's list of every provider, in menu order (measured since the
  // array rule was added; not a new branch).
  "renderer/src/components/AgentSwitcher.tsx": 1,
  "renderer/src/hooks/useProject.ts": 4,
};

const EQUALITY = new Set([
  ts.SyntaxKind.EqualsEqualsEqualsToken,
  ts.SyntaxKind.ExclamationEqualsEqualsToken,
  ts.SyntaxKind.EqualsEqualsToken,
  ts.SyntaxKind.ExclamationEqualsToken,
]);

function sourceFiles(dir: string, out: string[] = []): string[] {
  for (const name of readdirSync(dir).sort()) {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) sourceFiles(path, out);
    else if (/\.tsx?$/.test(name) && !name.endsWith(".d.ts")) out.push(path);
  }
  return out;
}

const isProviderId = (node: ts.Node) => ts.isStringLiteralLike(node) && PROVIDER_IDS.has(node.text);

function branchesInText(name: string, text: string): number {
  const kind = name.endsWith(".tsx") ? ts.ScriptKind.TSX : ts.ScriptKind.TS;
  const source = ts.createSourceFile(name, text, ts.ScriptTarget.Latest, true, kind);
  let count = 0;
  const visit = (node: ts.Node): void => {
    if (
      ts.isBinaryExpression(node) &&
      EQUALITY.has(node.operatorToken.kind) &&
      (isProviderId(node.left) || isProviderId(node.right))
    ) {
      count += 1;
    } else if (ts.isCaseClause(node) && isProviderId(node.expression)) {
      count += 1;
    } else if (ts.isArrayLiteralExpression(node) && node.elements.some(isProviderId)) {
      count += 1;
    }
    ts.forEachChild(node, visit);
  };
  visit(source);
  return count;
}

const branchesIn = (file: string) => branchesInText(file, readFileSync(file, "utf8"));

const actual: Record<string, number> = {};
for (const file of sourceFiles(SRC)) {
  const count = branchesIn(file);
  if (count > 0) actual[relative(SRC, file).split("\\").join("/")] = count;
}

describe("desktop provider branching", () => {
  it("finds the branching it counts", () => {
    expect(Object.keys(actual).length).toBeGreaterThan(0);
  });

  it("counts each shape of branching it names", () => {
    const sample = (code: string) => branchesInText("sample.tsx", code);
    expect(sample(`if (agent === "codex") f();`)).toBe(1);
    expect(sample(`if ("antigravity" !== agent) f();`)).toBe(1);
    expect(sample(`switch (agent) { case "grok-build": break; case "other": break; }`)).toBe(1);
    expect(sample(`const FLAT = new Set<AgentId>(["grok-build", "antigravity"]);`)).toBe(1);
    expect(sample(`const flat = ["codex", "claude-code"].includes(agent);`)).toBe(1);
    expect(sample(`const ids = [\n  "claude-code",\n  "codex",\n];`)).toBe(1);
    expect(sample(`const names = ["settings.json", "hooks.json"]; if (kind === "settings") f();`)).toBe(0);
  });

  it("no file branches on a provider id more than its count", () => {
    const over = Object.entries(actual)
      .filter(([file, count]) => count > (BRANCHING[file] ?? 0))
      .map(([file, count]) => `${file}: ${count} (count ${BRANCHING[file] ?? 0})`);
    expect(over).toEqual([]);
  });

  it("the counts are exact (a ratchet: lower them as branching goes)", () => {
    expect(actual).toEqual(BRANCHING);
  });
});
