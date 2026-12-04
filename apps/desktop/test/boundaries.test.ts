/**
 * A ratchet on provider branching in the desktop app. Shared desktop code
 * should not learn provider rules; those belong in
 * `packages/core/src/providers/<id>/`.
 *
 * Counts, per file under `src/`, every equality comparison against a provider
 * id (`agent === "codex"`, `"antigravity" !== x`, …) and every
 * `case "<id>":`, read with the TypeScript parser. A file may not go over its
 * number in BRANCHING, and a file not in the table may have none. When a
 * file's count drops, lower its number here (or drop the line).
 */
import { readdirSync, readFileSync, statSync } from "node:fs";
import { dirname, join, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import ts from "typescript";
import { describe, expect, it } from "vitest";

const SRC = resolve(dirname(fileURLToPath(import.meta.url)), "../src");
const PROVIDER_IDS = new Set(["claude-code", "codex", "antigravity", "grok-build"]);

/** Ceiling per file, relative to `apps/desktop/src`. */
const BRANCHING: Record<string, number> = {
  "renderer/src/App.tsx": 1,
  "renderer/src/components/ContextPanels.tsx": 5,
  "renderer/src/components/ContextView.tsx": 5,
  "renderer/src/components/FolderContextView.tsx": 3,
  "renderer/src/components/SandboxPanel.tsx": 1,
  "renderer/src/hooks/useProject.ts": 4,
  "renderer/src/lib/derive.ts": 10,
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

function branchesIn(file: string): number {
  const text = readFileSync(file, "utf8");
  const kind = file.endsWith(".tsx") ? ts.ScriptKind.TSX : ts.ScriptKind.TS;
  const source = ts.createSourceFile(file, text, ts.ScriptTarget.Latest, true, kind);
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
    }
    ts.forEachChild(node, visit);
  };
  visit(source);
  return count;
}

const actual: Record<string, number> = {};
for (const file of sourceFiles(SRC)) {
  const count = branchesIn(file);
  if (count > 0) actual[relative(SRC, file).split("\\").join("/")] = count;
}

describe("desktop provider branching", () => {
  it("finds the branching it counts", () => {
    expect(Object.keys(actual).length).toBeGreaterThan(0);
  });

  it("no file branches on a provider id more than its ceiling", () => {
    const over = Object.entries(actual)
      .filter(([file, count]) => count > (BRANCHING[file] ?? 0))
      .map(([file, count]) => `${file}: ${count} (ceiling ${BRANCHING[file] ?? 0})`);
    expect(over).toEqual([]);
  });
});
