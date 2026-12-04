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
 *
 * The second half holds the screen kit (`renderer/src/kit/`) and frame
 * (`renderer/src/frame/`) to stricter rules: they are shared by every
 * provider's screen, so they name no provider, take no provider's types, and
 * draw only with the `om-*` colour tokens (design/PALETTE.md).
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
  // The picker's list of every provider, in menu order (measured since the
  // array rule was added; not a new branch).
  "renderer/src/components/AgentSwitcher.tsx": 1,
  "renderer/src/hooks/useProject.ts": 4,
  // The screen registry: one case per provider, nothing else.
  "renderer/src/screens/registry.tsx": 4,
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

// ---------------------------------------------------------------------------
// Kit and frame: provider-blind, token-only.

const KIT = "renderer/src/kit/";
const FRAME = "renderer/src/frame/";
const CORE_PROVIDERS = resolve(SRC, "../../../packages/core/src/providers");

/**
 * Types the kit and frame must not name: every type a provider declares in
 * its `types.ts` (read below), plus these, which name a provider's context or
 * entries from elsewhere.
 */
const DENIED_IDENTIFIERS_EXPLICIT = [
  // Provider contexts and their union.
  "AgentContext",
  "ResolvedContext",
  "ClaudeCodeContext",
  "AntigravityContext",
  "GrokBuildContext",
  "CodexContext",
  // Claude Code's entry types, which the shared screen's rows were typed on.
  "MemoryEntry",
  "MemoryLoading",
  "SkillEntry",
  "SkillSource",
  "AgentEntry",
  "HookEntry",
  "McpServerEntry",
  "PluginEntry",
  "OutputStyleEntry",
  "WorkflowEntry",
  "PermissionRule",
  "PermissionDecision",
  "SettingsEntry",
  "SandboxSummary",
  "SandboxPathRule",
  "SandboxListItem",
  // Codex's.
  "CodexSetting",
  "CodexSource",
  "CodexCapability",
  "CodexInstruction",
  "CodexSessionOptions",
  // The desktop's own name for the non-Codex contexts, and what it splits.
  "ScreenContext",
  "FolderMemorySplit",
];

function declaredProviderTypes(): string[] {
  const names: string[] = [];
  for (const provider of readdirSync(CORE_PROVIDERS).sort()) {
    const file = join(CORE_PROVIDERS, provider, "types.ts");
    let text: string;
    try {
      text = readFileSync(file, "utf8");
    } catch {
      continue;
    }
    for (const match of text.matchAll(/^export (?:interface|type) ([A-Za-z_]\w*)/gm)) {
      names.push(match[1]!);
    }
  }
  return names;
}

const DENIED_IDENTIFIERS = new Set([...DENIED_IDENTIFIERS_EXPLICIT, ...declaredProviderTypes()]);

/** Words that name a provider, anywhere in a file: code, strings, comments. */
const PROVIDER_WORDING = /claude|codex|antigravity|grok/i;

/**
 * What each layer may import, after resolving relative paths against `src/`.
 * Kit: React, the UI package, core's provider-neutral types, the icon set
 * (`components/Icons`, plain SVGs) and the source-pane target type. Frame:
 * the same, plus the kit. Nothing else: no screen file, no `lib/derive`.
 */
const KIT_IMPORTS = [
  "react",
  "@agentpov/ui",
  "@agentpov/core",
  "renderer/src/components/Icons",
  "renderer/src/hooks/useSource",
];
const FRAME_IMPORTS = [...KIT_IMPORTS, "renderer/src/kit", "renderer/src/kit/"];

const COLOUR_PREFIX =
  "(?:text|bg|border(?:-[trblxyse])?|ring(?:-offset)?|fill|stroke|from|via|to|outline|decoration|divide|placeholder|caret|accent|shadow)";
const PALETTE =
  "(?:slate|gray|zinc|neutral|stone|red|orange|amber|yellow|lime|green|emerald|teal|cyan|sky|blue|indigo|violet|purple|fuchsia|pink|rose|white|black)";
const PALETTE_CLASS = new RegExp(`^${COLOUR_PREFIX}-${PALETTE}(?:-\\d{2,3})?(?:/\\d+)?$`);
const HEX = /#[0-9a-fA-F]{3,8}\b/;
const COLOUR_FUNCTION = /\b(?:rgba?|hsla?|oklch|oklab|lab|lch|hwb)\(/;

/**
 * Raw colours already in kit or frame files, by file: moved there verbatim,
 * where changing the colour would change the markup. Exact, like BRANCHING:
 * lower a count as one goes, never raise it.
 */
const RAW_COLOURS: Record<string, number> = {};

/** Raw colours in one piece of literal text (a string, template or JSX text). */
function rawColoursIn(text: string): string[] {
  const found: string[] = [];
  if (HEX.test(text)) found.push(HEX.exec(text)![0]);
  if (COLOUR_FUNCTION.test(text)) found.push(COLOUR_FUNCTION.exec(text)![0]);
  for (const token of text.split(/[\s"'`{}]+/)) {
    const utility = token.split(":").pop()!.replace(/^!/, "");
    if (PALETTE_CLASS.test(utility)) found.push(token);
  }
  return found;
}

interface LayerFacts {
  providerLiterals: string[];
  providerWording: string[];
  deniedIdentifiers: string[];
  imports: string[];
  rawColours: string[];
}

function layerFactsInText(name: string, text: string, from: string): LayerFacts {
  const kind = name.endsWith(".tsx") ? ts.ScriptKind.TSX : ts.ScriptKind.TS;
  const source = ts.createSourceFile(name, text, ts.ScriptTarget.Latest, true, kind);
  const facts: LayerFacts = {
    providerLiterals: [],
    providerWording: [],
    deniedIdentifiers: [],
    imports: [],
    rawColours: [],
  };
  for (const line of text.split("\n")) {
    const match = PROVIDER_WORDING.exec(line);
    if (match) facts.providerWording.push(match[0]);
  }
  const visit = (node: ts.Node): void => {
    const literal =
      ts.isStringLiteralLike(node) ||
      ts.isTemplateHead(node) ||
      ts.isTemplateMiddle(node) ||
      ts.isTemplateTail(node) ||
      ts.isJsxText(node);
    if (literal) {
      const value = (node as ts.LiteralLikeNode).text;
      for (const id of PROVIDER_IDS) if (value.includes(id)) facts.providerLiterals.push(value);
      if (!ts.isImportDeclaration(node.parent) && !ts.isExportDeclaration(node.parent)) {
        facts.rawColours.push(...rawColoursIn(value));
      }
    }
    if (ts.isIdentifier(node) && DENIED_IDENTIFIERS.has(node.text)) {
      facts.deniedIdentifiers.push(node.text);
    }
    if (
      (ts.isImportDeclaration(node) || ts.isExportDeclaration(node)) &&
      node.moduleSpecifier &&
      ts.isStringLiteral(node.moduleSpecifier)
    ) {
      const spec = node.moduleSpecifier.text;
      facts.imports.push(
        spec.startsWith(".")
          ? relative(SRC, resolve(from, spec)).split("\\").join("/")
          : spec,
      );
    }
    ts.forEachChild(node, visit);
  };
  visit(source);
  return facts;
}

function importAllowed(target: string, ownDir: string, allowed: string[]): boolean {
  return target.startsWith(ownDir) || allowed.some((entry) =>
    entry.endsWith("/") ? target.startsWith(entry) : target === entry,
  );
}

const layerFiles = (dir: string) =>
  sourceFiles(join(SRC, dir)).map((file) => relative(SRC, file).split("\\").join("/"));
const kitFiles = layerFiles(KIT);
const frameFiles = layerFiles(FRAME);
const layerFacts = Object.fromEntries(
  [...kitFiles, ...frameFiles].map((file) => [
    file,
    layerFactsInText(file, readFileSync(join(SRC, file), "utf8"), dirname(join(SRC, file))),
  ]),
) as Record<string, LayerFacts>;

describe("screen kit and frame", () => {
  it("finds the files it checks", () => {
    expect(kitFiles.length).toBeGreaterThan(5);
    expect(frameFiles.length).toBeGreaterThan(1);
    expect(kitFiles).toContain(`${KIT}index.ts`);
    expect(frameFiles).toContain(`${FRAME}index.ts`);
  });

  it("detects each thing it forbids", () => {
    const facts = (code: string) => layerFactsInText("sample.tsx", code, join(SRC, KIT));
    expect(facts(`const id = "codex";`).providerLiterals).toEqual(["codex"]);
    expect(facts("const key = `claude-code:${x}`;").providerLiterals).toEqual(["claude-code:"]);
    expect(facts(`const x = <p>grok-build</p>;`).providerLiterals).toEqual(["grok-build"]);
    expect(facts(`// Reads CLAUDE.md\nconst a = 1;`).providerWording).toEqual(["CLAUDE"]);
    expect(facts(`import type { SkillEntry } from "@agentpov/core";`).deniedIdentifiers).toEqual(["SkillEntry"]);
    expect(facts(`function f(c: ScreenContext) {}`).deniedIdentifiers).toEqual(["ScreenContext"]);
    expect(facts(`import { Panel } from "../components/ContextPanels";`).imports).toEqual([
      "renderer/src/components/ContextPanels",
    ]);
    expect(facts(`const c = "text-red-500 bg-zinc-800/50 hover:border-white";`).rawColours).toEqual([
      "text-red-500",
      "bg-zinc-800/50",
      "hover:border-white",
    ]);
    expect(facts(`const c = "color: #fff; fill: rgb(0 0 0)";`).rawColours).toEqual(["#fff", "rgb("]);
    expect(
      facts(`const c = "text-om-amber bg-om-amber-bg border-om-border/60 text-[17px] rounded-[4px] w-[46px] text-xs";`)
        .rawColours,
    ).toEqual([]);
    expect(importAllowed("renderer/src/frame/ScreenFrame", KIT, KIT_IMPORTS)).toBe(false);
    expect(importAllowed("renderer/src/kit/badges", FRAME, FRAME_IMPORTS)).toBe(true);
    expect(importAllowed("renderer/src/lib/derive", FRAME, FRAME_IMPORTS)).toBe(false);
  });

  it("name no provider id in any literal", () => {
    const found = Object.entries(layerFacts).flatMap(([file, facts]) =>
      facts.providerLiterals.map((literal) => `${file}: ${JSON.stringify(literal)}`),
    );
    expect(found).toEqual([]);
  });

  it("use no provider wording, comments included", () => {
    const found = Object.entries(layerFacts).flatMap(([file, facts]) =>
      facts.providerWording.map((word) => `${file}: ${word}`),
    );
    expect(found).toEqual([]);
  });

  it("name no provider-specific type", () => {
    expect(DENIED_IDENTIFIERS.has("CodexLayer")).toBe(true);
    const found = Object.entries(layerFacts).flatMap(([file, facts]) =>
      facts.deniedIdentifiers.map((name) => `${file}: ${name}`),
    );
    expect(found).toEqual([]);
  });

  it("the kit imports only its allowed modules, never the frame or a screen file", () => {
    const found = kitFiles.flatMap((file) =>
      layerFacts[file]!.imports
        .filter((target) => !importAllowed(target, KIT, KIT_IMPORTS))
        .map((target) => `${file}: ${target}`),
    );
    expect(found).toEqual([]);
  });

  it("the frame imports only its allowed modules (the kit among them), never a screen file", () => {
    const found = frameFiles.flatMap((file) =>
      layerFacts[file]!.imports
        .filter((target) => !importAllowed(target, FRAME, FRAME_IMPORTS))
        .map((target) => `${file}: ${target}`),
    );
    expect(found).toEqual([]);
  });

  it("raw colours are exactly the recorded ones (om-* tokens only)", () => {
    const counts = Object.fromEntries(
      Object.entries(layerFacts)
        .filter(([, facts]) => facts.rawColours.length > 0)
        .map(([file, facts]) => [file, facts.rawColours.length]),
    );
    expect(counts).toEqual(RAW_COLOURS);
  });
});
