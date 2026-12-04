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
 * A provider's own screen (`renderer/src/screens/<id>/`) may compare against
 * its own id, which decides nothing; a comparison against another provider's
 * id counts like anywhere else (and none is allowed). The registry
 * (`renderer/src/screens/registry.tsx`) is the one file that knows every
 * provider: its count is exact, one case per provider.
 *
 * The second part holds the screen kit (`renderer/src/kit/`) and frame
 * (`renderer/src/frame/`) to stricter rules: they are shared by every
 * provider's screen, so they name no provider, take no provider's types, and
 * draw only with the `om-*` colour tokens (design/PALETTE.md).
 *
 * The third part keeps provider screens apart: a screen imports no other
 * provider's screen and names no other provider's types; the kit and frame
 * import no screen; and shared code reaches a provider screen only through
 * the registry.
 *
 * The fourth part is a ratchet on provider-named identifiers (`codexSession`,
 * `parseCodexToml`, …) in shared code, everything outside a provider's own
 * screen folder and the registry: exact per file, like BRANCHING.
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
  // The screen registry: one case per provider, nothing else. Provider ids
  // and their order come from `@agentpov/core/files` (`providerIds`).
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

/** The provider whose own screen folder holds `file` (relative to `src/`), if any. */
function screenProvider(file: string): string | undefined {
  const match = /^renderer\/src\/screens\/([^/]+)\//.exec(file);
  return match && PROVIDER_IDS.has(match[1]!) ? match[1] : undefined;
}

/**
 * Branches in one file. `ownId` is the provider whose screen the file
 * belongs to: comparing against it is not counted.
 */
function branchesInText(name: string, text: string, ownId?: string): number {
  const isProviderId = (node: ts.Node) =>
    ts.isStringLiteralLike(node) && PROVIDER_IDS.has(node.text) && node.text !== ownId;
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

const actual: Record<string, number> = {};
for (const file of sourceFiles(SRC)) {
  const name = relative(SRC, file).split("\\").join("/");
  const count = branchesInText(file, readFileSync(file, "utf8"), screenProvider(name));
  if (count > 0) actual[name] = count;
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

  it("lets a provider's own screen compare against its own id only", () => {
    expect(screenProvider("renderer/src/screens/codex/CodexScreen.tsx")).toBe("codex");
    expect(screenProvider("renderer/src/screens/registry.tsx")).toBeUndefined();
    expect(screenProvider("renderer/src/screens/shared/x.tsx")).toBeUndefined();
    const own = (code: string) => branchesInText("sample.tsx", code, "codex");
    expect(own(`if (context.agent === "codex") f();`)).toBe(0);
    expect(own(`if (context.agent === "grok-build") f();`)).toBe(1);
    expect(own(`const ids = ["codex", "antigravity"];`)).toBe(1);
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

// ---------------------------------------------------------------------------
// Provider screens: one per provider, kept apart.

const SCREENS = "renderer/src/screens/";
const REGISTRY = `${SCREENS}registry`;

/** Each provider's type names, read from the `export interface|type` lines of its `types.ts`. */
function providerTypeNames(): Record<string, Set<string>> {
  const out: Record<string, Set<string>> = {};
  for (const id of PROVIDER_IDS) {
    const text = readFileSync(join(CORE_PROVIDERS, id, "types.ts"), "utf8");
    out[id] = new Set([...text.matchAll(/^export (?:interface|type) ([A-Za-z_]\w*)/gm)].map((m) => m[1]!));
  }
  return out;
}

const PROVIDER_TYPES = providerTypeNames();

/** Names a provider screen must not take whoever it belongs to: the union of every context. */
const UNION_TYPES = new Set(["AgentContext", "ScreenContext"]);

interface ScreenFacts {
  imports: string[];
  identifiers: Set<string>;
  literals: string[];
}

function screenFactsInText(name: string, text: string, from: string): ScreenFacts {
  const kind = name.endsWith(".tsx") ? ts.ScriptKind.TSX : ts.ScriptKind.TS;
  const source = ts.createSourceFile(name, text, ts.ScriptTarget.Latest, true, kind);
  const facts: ScreenFacts = { imports: [], identifiers: new Set(), literals: [] };
  const visit = (node: ts.Node): void => {
    if (ts.isIdentifier(node)) facts.identifiers.add(node.text);
    const literal =
      ts.isStringLiteralLike(node) ||
      ts.isTemplateHead(node) ||
      ts.isTemplateMiddle(node) ||
      ts.isTemplateTail(node);
    // Module paths are checked as imports, not as wording.
    if (literal && !ts.isImportDeclaration(node.parent) && !ts.isExportDeclaration(node.parent)) {
      facts.literals.push((node as ts.LiteralLikeNode).text);
    }
    if (
      (ts.isImportDeclaration(node) || ts.isExportDeclaration(node)) &&
      node.moduleSpecifier &&
      ts.isStringLiteral(node.moduleSpecifier)
    ) {
      const spec = node.moduleSpecifier.text;
      facts.imports.push(
        spec.startsWith(".") ? relative(SRC, resolve(from, spec)).split("\\").join("/") : spec,
      );
    }
    ts.forEachChild(node, visit);
  };
  visit(source);
  return facts;
}

/** The provider screen an import lands in (`screens/<id>/…`), if any. */
function importedScreen(target: string): string | undefined {
  return screenProvider(target.endsWith("/") ? target : `${target}/`);
}

/** What a file inside `screens/<id>/` breaks: other screens, other providers' types and ids. */
function screenViolations(owner: string, facts: ScreenFacts): string[] {
  const found: string[] = [];
  for (const target of facts.imports) {
    const other = importedScreen(target);
    if (other && other !== owner) found.push(`imports ${target}`);
  }
  for (const [id, names] of Object.entries(PROVIDER_TYPES)) {
    if (id === owner) continue;
    for (const name of names) if (facts.identifiers.has(name)) found.push(`names ${id} type ${name}`);
  }
  for (const name of UNION_TYPES) if (facts.identifiers.has(name)) found.push(`names ${name}`);
  for (const literal of facts.literals) {
    for (const id of PROVIDER_IDS) {
      if (id !== owner && literal.includes(id)) found.push(`names provider ${JSON.stringify(literal)}`);
    }
  }
  return found;
}

/** What a file outside `screens/` breaks: reaching a screen other than through the registry. */
function sharedViolations(facts: ScreenFacts): string[] {
  return facts.imports
    .filter((target) => target.startsWith(SCREENS) && target !== REGISTRY)
    .map((target) => `imports ${target}`);
}

const allFiles = sourceFiles(SRC).map((file) => relative(SRC, file).split("\\").join("/"));
const factsOf = (file: string) =>
  screenFactsInText(file, readFileSync(join(SRC, file), "utf8"), dirname(join(SRC, file)));

describe("provider screens", () => {
  it("finds a screen folder per provider and the registry", () => {
    for (const id of PROVIDER_IDS) {
      expect(allFiles.some((file) => screenProvider(file) === id), id).toBe(true);
      expect(PROVIDER_TYPES[id]!.size, id).toBeGreaterThan(0);
    }
    expect(allFiles).toContain(`${REGISTRY}.tsx`);
  });

  it("detects each thing it forbids", () => {
    const facts = (code: string, dir = `${SCREENS}antigravity`) =>
      screenFactsInText("sample.tsx", code, join(SRC, dir));
    const inAntigravity = (code: string) => screenViolations("antigravity", facts(code));
    expect(inAntigravity(`import { x } from "../grok-build/entries";`)).toEqual([
      "imports renderer/src/screens/grok-build/entries",
    ]);
    expect(inAntigravity(`import { x } from "../grok-build";`)).toEqual([
      "imports renderer/src/screens/grok-build",
    ]);
    expect(inAntigravity(`import { x } from "./entries"; import { y } from "../types";`)).toEqual([]);
    expect(inAntigravity(`import type { HookEntry } from "@agentpov/core";`)).toEqual([
      "names claude-code type HookEntry",
    ]);
    expect(inAntigravity(`function f(c: GrokBuildContext) {}`)).toEqual(["names grok-build type GrokBuildContext"]);
    expect(inAntigravity(`function f(c: AntigravityContext) {}`)).toEqual([]);
    expect(inAntigravity(`function f(c: AgentContext) {}`)).toEqual(["names AgentContext"]);
    expect(inAntigravity(`const k = \`codex:\${x}\`;`)).toEqual([`names provider "codex:"`]);
    expect(inAntigravity(`const k = "antigravity";`)).toEqual([]);
    expect(sharedViolations(facts(`import { X } from "../screens/codex";`, "renderer/src/components"))).toEqual([
      "imports renderer/src/screens/codex",
    ]);
    expect(sharedViolations(facts(`import { P } from "./screens/registry";`, "renderer/src"))).toEqual([]);
    expect(sharedViolations(facts(`import type { S } from "./screens/types";`, "renderer/src"))).toEqual([
      "imports renderer/src/screens/types",
    ]);
    expect(importAllowed("renderer/src/screens/registry", KIT, KIT_IMPORTS)).toBe(false);
    expect(importAllowed("renderer/src/screens/codex", FRAME, FRAME_IMPORTS)).toBe(false);
  });

  it("a provider's screen imports no other provider's screen and names none of its types or ids", () => {
    const found = allFiles.flatMap((file) => {
      const owner = screenProvider(file);
      return owner ? screenViolations(owner, factsOf(file)).map((v) => `${file}: ${v}`) : [];
    });
    expect(found).toEqual([]);
  });

  it("the kit and frame import no screen", () => {
    const found = [...kitFiles, ...frameFiles].flatMap((file) =>
      layerFacts[file]!.imports.filter((target) => target.startsWith(SCREENS)).map((t) => `${file}: ${t}`),
    );
    expect(found).toEqual([]);
  });

  it("code outside screens/ reaches a provider screen only through the registry", () => {
    const found = allFiles
      .filter((file) => !file.startsWith(SCREENS))
      .flatMap((file) => sharedViolations(factsOf(file)).map((v) => `${file}: ${v}`));
    expect(found).toEqual([]);
  });
});

// ---------------------------------------------------------------------------
// Provider-named identifiers in shared code.

/** A name that says which provider it is about. */
const PROVIDER_NAMED = /claude|codex|antigravity|grok|gemini/i;

/**
 * Count per file, relative to `apps/desktop/src`, of identifiers that name a
 * provider, outside a provider's own screen folder and the registry. Exact.
 * What is left is the source pane's Codex TOML and hooks viewers and Claude's
 * managed `claudeMd` key in the settings viewer, outside the screens' scope.
 */
const NAMED_IDENTIFIERS: Record<string, number> = {
  "renderer/src/components/SourcePane.tsx": 3,
  "renderer/src/hooks/useSource.ts": 3,
  "renderer/src/lib/codex.ts": 12,
  "renderer/src/lib/toml-source.ts": 4,
  "renderer/src/viewers/SettingsViewer.tsx": 8,
  "renderer/src/viewers/TomlViewer.tsx": 12,
  "renderer/src/viewers/index.ts": 2,
  "renderer/src/viewers/types.ts": 1,
};

function namedIdentifiersInText(name: string, text: string): number {
  const kind = name.endsWith(".tsx") ? ts.ScriptKind.TSX : ts.ScriptKind.TS;
  const source = ts.createSourceFile(name, text, ts.ScriptTarget.Latest, true, kind);
  let count = 0;
  const visit = (node: ts.Node): void => {
    if (ts.isIdentifier(node) && PROVIDER_NAMED.test(node.text)) count += 1;
    ts.forEachChild(node, visit);
  };
  visit(source);
  return count;
}

const namedActual: Record<string, number> = {};
for (const file of allFiles) {
  if (screenProvider(file) || file === `${REGISTRY}.tsx`) continue;
  const count = namedIdentifiersInText(file, readFileSync(join(SRC, file), "utf8"));
  if (count > 0) namedActual[file] = count;
}

describe("provider-named identifiers in shared code", () => {
  it("counts identifiers, not wording", () => {
    const sample = (code: string) => namedIdentifiersInText("sample.tsx", code);
    expect(sample(`const codexSession = {}; setCodexSession(codexSession);`)).toBe(3);
    expect(sample(`function f(c: ClaudeCodeContext) { return c.geminiMd; }`)).toBe(2);
    expect(sample(`// codex\nconst label = "Grok Build"; const session = {};`)).toBe(0);
  });

  it("the counts are exact (a ratchet: lower them as names go)", () => {
    expect(namedActual).toEqual(NAMED_IDENTIFIERS);
  });

  it("names no type a provider declares (its types.ts), Claude Code's unprefixed ones included", () => {
    const declared = new Set(declaredProviderTypes());
    expect(declared.has("ResolvedContext")).toBe(true);
    const found = allFiles
      .filter((file) => !screenProvider(file) && file !== `${REGISTRY}.tsx`)
      .flatMap((file) =>
        [...factsOf(file).identifiers].filter((name) => declared.has(name)).map((name) => `${file}: ${name}`),
      );
    expect(found).toEqual([]);
  });
});
