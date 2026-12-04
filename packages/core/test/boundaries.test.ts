/**
 * Import boundaries inside `src/`, read from the source with the TypeScript
 * parser (static imports, `export … from`, `import x = require()`, dynamic
 * `import()` and `import("…")` types).
 *
 * - `kernel/` knows no provider: it imports only `kernel/`.
 * - `providers/<id>/` imports only `kernel/`, its own folder and
 *   `providers/provider.ts`; never another provider, the registry or the
 *   public API.
 * - Outside a provider's folder, a provider is reached through one of its two
 *   entry points only: its `index.ts` (the resolver), from
 *   `providers/registry.ts` and the public API (`index.ts`); and its
 *   `files.ts` (file knowledge), from the `@agentpov/core/files` entry point
 *   (`files.ts`). Nothing else outside `providers/claude-code/` reaches
 *   Claude Code's modules.
 * - `files.ts` is bundled into the renderer, so everything it reaches stays
 *   within `kernel/`, `providers/provider.ts` and the providers' `files.ts`,
 *   with no package or `node:` import.
 *
 * KNOWN_DEBT lists the only exceptions, with exact counts. It is a ratchet:
 * the test fails when a file goes over its count, and also when it drops
 * below it, so the table is lowered as the debt is paid.
 */
import { readdirSync, readFileSync, statSync } from "node:fs";
import { dirname, join, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import ts from "typescript";
import { describe, expect, it } from "vitest";

const SRC = resolve(dirname(fileURLToPath(import.meta.url)), "../src");

/**
 * Grok Build and Antigravity still return Claude Code's result shape
 * (`ResolvedContext` and its entry types). Each count is the number of
 * `import type` declarations from `providers/claude-code/types.ts` in that
 * file; nothing else may cross. Lower a count (or drop the line) when a
 * provider gets its own types.
 */
const KNOWN_DEBT: Record<string, number> = {
  "providers/antigravity/discovery.ts": 1,
  "providers/antigravity/hooks.ts": 1,
  "providers/antigravity/mcp.ts": 1,
  "providers/antigravity/permissions.ts": 1,
  "providers/antigravity/plugins.ts": 1,
  "providers/antigravity/rules.ts": 1,
  "providers/antigravity/settings.ts": 1,
  "providers/antigravity/types.ts": 1,
  "providers/grok-build/discovery.ts": 1,
  "providers/grok-build/hooks.ts": 1,
  "providers/grok-build/mcp.ts": 1,
  "providers/grok-build/plugins.ts": 1,
  "providers/grok-build/rules.ts": 1,
  "providers/grok-build/settings.ts": 1,
  "providers/grok-build/types.ts": 1,
};
const DEBT_TARGET = "providers/claude-code/types.ts";

interface Edge {
  /** Importing file, relative to `src/`. */
  from: string;
  /** Imported file, relative to `src/`; `null` for a package import. */
  to: string | null;
  specifier: string;
  line: number;
  /** The whole declaration is type-only (`import type …` / `export type … from`). */
  typeOnly: boolean;
}

function sourceFiles(dir: string, out: string[] = []): string[] {
  for (const name of readdirSync(dir).sort()) {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) sourceFiles(path, out);
    else if (/\.tsx?$/.test(name) && !name.endsWith(".d.ts")) out.push(path);
  }
  return out;
}

function resolveSpecifier(fromFile: string, specifier: string): string | null {
  if (!specifier.startsWith(".")) return null;
  const base = resolve(dirname(fromFile), specifier);
  const candidates = [
    base.replace(/\.js$/, ".ts"),
    base.replace(/\.js$/, ".tsx"),
    `${base}.ts`,
    join(base, "index.ts"),
    base,
  ];
  for (const candidate of candidates) {
    try {
      if (statSync(candidate).isFile()) return relative(SRC, candidate).split("\\").join("/");
    } catch {
      // try the next candidate
    }
  }
  throw new Error(`${relative(SRC, fromFile)}: cannot resolve "${specifier}"`);
}

function edgesOf(file: string): Edge[] {
  const text = readFileSync(file, "utf8");
  const source = ts.createSourceFile(file, text, ts.ScriptTarget.Latest, true);
  const from = relative(SRC, file).split("\\").join("/");
  const edges: Edge[] = [];
  const add = (literal: ts.Node, typeOnly: boolean) => {
    if (!ts.isStringLiteralLike(literal)) return;
    edges.push({
      from,
      to: resolveSpecifier(file, literal.text),
      specifier: literal.text,
      line: source.getLineAndCharacterOfPosition(literal.getStart()).line + 1,
      typeOnly,
    });
  };
  const visit = (node: ts.Node): void => {
    if (ts.isImportDeclaration(node)) {
      const clause = node.importClause;
      const allSpecifiersTypeOnly =
        clause !== undefined &&
        clause.name === undefined &&
        clause.namedBindings !== undefined &&
        ts.isNamedImports(clause.namedBindings) &&
        clause.namedBindings.elements.length > 0 &&
        clause.namedBindings.elements.every((element) => element.isTypeOnly);
      add(node.moduleSpecifier, Boolean(clause?.isTypeOnly) || allSpecifiersTypeOnly);
    } else if (ts.isExportDeclaration(node) && node.moduleSpecifier) {
      add(node.moduleSpecifier, node.isTypeOnly);
    } else if (
      ts.isImportEqualsDeclaration(node) &&
      ts.isExternalModuleReference(node.moduleReference)
    ) {
      add(node.moduleReference.expression, node.isTypeOnly);
    } else if (
      ts.isCallExpression(node) &&
      node.expression.kind === ts.SyntaxKind.ImportKeyword &&
      node.arguments[0]
    ) {
      add(node.arguments[0], false);
    } else if (ts.isImportTypeNode(node)) {
      const argument = node.argument;
      if (ts.isLiteralTypeNode(argument)) add(argument.literal, true);
    }
    ts.forEachChild(node, visit);
  };
  visit(source);
  return edges;
}

/** `kernel`, `providers/<id>`, `providers` (provider.ts, registry.ts) or `root`. */
function areaOf(path: string): string {
  if (path.startsWith("kernel/")) return "kernel";
  const provider = /^providers\/([^/]+)\//.exec(path);
  if (provider) return `providers/${provider[1]}`;
  if (path.startsWith("providers/")) return "providers";
  return "root";
}

const isProviderEntry = (path: string) => /^providers\/[^/]+\/index\.ts$/.test(path);
const isProviderFiles = (path: string) => /^providers\/[^/]+\/files\.ts$/.test(path);

/** The two ways in from outside a provider's folder: its resolver and its file knowledge. */
function isGatewayEdge(from: string, to: string): boolean {
  if (from === "index.ts" || from === "providers/registry.ts") return isProviderEntry(to);
  if (from === "files.ts") return isProviderFiles(to);
  return false;
}

const files = sourceFiles(SRC);
const allEdges = files.flatMap(edgesOf);
const edges = allEdges.filter((edge): edge is Edge & { to: string } => edge.to !== null);
const show = (edge: Edge) => `${edge.from}:${edge.line} imports ${edge.specifier}`;

/** Cross-provider imports, which only KNOWN_DEBT may hold. */
const crossings = edges.filter((edge) => {
  const fromArea = areaOf(edge.from);
  const toArea = areaOf(edge.to);
  return fromArea.startsWith("providers/") && toArea.startsWith("providers/") && fromArea !== toArea;
});

describe("core import boundaries", () => {
  it("parses the imports it checks", () => {
    expect(files.length).toBeGreaterThan(40);
    expect(edges.length).toBeGreaterThan(150);
    expect(edges.some((edge) => edge.from === "providers/registry.ts")).toBe(true);
  });

  it("kernel/ imports nothing outside kernel/", () => {
    const leaks = edges.filter((edge) => areaOf(edge.from) === "kernel" && areaOf(edge.to) !== "kernel");
    expect(leaks.map(show)).toEqual([]);
  });

  it("a provider imports only kernel/, its own folder and providers/provider.ts", () => {
    const leaks = edges.filter((edge) => {
      const fromArea = areaOf(edge.from);
      if (!fromArea.startsWith("providers/")) return false;
      const toArea = areaOf(edge.to);
      if (toArea === "kernel" || toArea === fromArea) return false;
      if (edge.to === "providers/provider.ts") return false;
      if (toArea.startsWith("providers/")) return false; // a crossing: see the next tests
      return true;
    });
    expect(leaks.map(show)).toEqual([]);
  });

  it("no provider imports another provider, apart from KNOWN_DEBT", () => {
    const unlisted = crossings.filter((edge) => !(edge.from in KNOWN_DEBT));
    expect(unlisted.map(show)).toEqual([]);
  });

  it("KNOWN_DEBT crossings are type-only imports of Claude Code's types", () => {
    const listed = crossings.filter((edge) => edge.from in KNOWN_DEBT);
    const wrong = listed.filter((edge) => !edge.typeOnly || edge.to !== DEBT_TARGET);
    expect(wrong.map(show)).toEqual([]);
  });

  it("KNOWN_DEBT counts are exact (a ratchet: lower them as the debt is paid)", () => {
    const actual: Record<string, number> = {};
    for (const edge of crossings) {
      if (edge.from in KNOWN_DEBT) actual[edge.from] = (actual[edge.from] ?? 0) + 1;
    }
    expect(actual).toEqual(KNOWN_DEBT);
  });

  it("outside providers/, a provider is reached only through its index.ts (registry, public API) or its files.ts (files entry point)", () => {
    const leaks = edges.filter((edge) => {
      const fromArea = areaOf(edge.from);
      const toArea = areaOf(edge.to);
      if (fromArea.startsWith("providers/") || !toArea.startsWith("providers/")) return false;
      return !isGatewayEdge(edge.from, edge.to);
    });
    expect(leaks.map(show)).toEqual([]);
  });

  it("nothing outside providers/claude-code/ reaches Claude Code's modules, apart from KNOWN_DEBT", () => {
    const leaks = edges.filter((edge) => {
      if (areaOf(edge.to) !== "providers/claude-code") return false;
      if (areaOf(edge.from) === "providers/claude-code") return false;
      if (edge.to.startsWith("providers/claude-code/") && isGatewayEdge(edge.from, edge.to)) return false;
      return !(edge.from in KNOWN_DEBT && edge.typeOnly && edge.to === DEBT_TARGET);
    });
    expect(leaks.map(show)).toEqual([]);
  });

  it("providers/provider.ts and providers/registry.ts import no provider internals", () => {
    const leaks = edges.filter((edge) => {
      if (areaOf(edge.from) !== "providers") return false;
      const toArea = areaOf(edge.to);
      if (toArea === "kernel" || toArea === "providers") return false;
      return !(edge.from === "providers/registry.ts" && isProviderEntry(edge.to));
    });
    expect(leaks.map(show)).toEqual([]);
  });

  it("the files entry point reaches only kernel/, providers/provider.ts and the providers' files.ts, with no package import", () => {
    const allowed = (path: string) =>
      path === "files.ts" || areaOf(path) === "kernel" || path === "providers/provider.ts" || isProviderFiles(path);
    const reached = new Set<string>(["files.ts"]);
    const queue = ["files.ts"];
    const leaks: string[] = [];
    while (queue.length > 0) {
      const from = queue.shift()!;
      for (const edge of allEdges.filter((candidate) => candidate.from === from)) {
        if (edge.to === null) {
          leaks.push(`${show(edge)} (a package)`);
          continue;
        }
        if (!allowed(edge.to)) leaks.push(show(edge));
        if (!reached.has(edge.to)) {
          reached.add(edge.to);
          queue.push(edge.to);
        }
      }
    }
    expect(leaks).toEqual([]);
    for (const id of ["claude-code", "codex", "antigravity", "grok-build"]) {
      expect(reached.has(`providers/${id}/files.ts`)).toBe(true);
    }
  });
});
