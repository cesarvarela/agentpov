import { listDir, readText, sizeOf } from "../../kernel/run.js";
import { parseFrontmatterFields, summarize } from "../../kernel/frontmatter.js";
import { expandBraces, globCoversDirectory, matchGlob } from "../../kernel/glob.js";
import { tidy, toAbsolute, toPosix } from "../../kernel/paths.js";
import { type ConfigLayer } from "../../kernel/types.js";
import type {
  AntigravityMemoryEntry,
  AntigravityMemoryKind,
  AntigravityMemoryLoading,
} from "./types.js";
import {
  compareCodepoint,
  dotDirsIn,
  expandHome,
  expandManifest,
  matchesManifestFilter,
  type AgyRun,
  type ManifestItem,
} from "./paths.js";
import { type LoadedAgyPlugin } from "./plugins.js";

/** Antigravity caps each individual rule file at 24,000 bytes (after expanding includes). */
const RULE_FILE_BYTE_LIMIT = 24_000;
/** Always-on and global rules share a 20,000-token aggregate budget (~80,000 bytes). */
const AGGREGATE_RULES_TOKEN_BUDGET = 20_000;
const APPROX_BYTES_PER_TOKEN = 4;
const MAX_INCLUDE_DEPTH = 5;

const VALID_TRIGGERS = new Set(["always_on", "model_decision", "glob", "manual"]);

interface InlineInclude {
  rawPath: string;
  line: number;
}

/**
 * Finds `@[label](path)` inline includes outside fenced code blocks and inline
 * code spans. Bare `@filename` mentions are NOT inlined by Antigravity.
 */
function findInlineIncludes(content: string): InlineInclude[] {
  const out: InlineInclude[] = [];
  const lines = content.split(/\r?\n/);
  let inFence = false;
  let fenceChar = "";
  let fenceLen = 0;

  // Skip leading YAML frontmatter (`--- ... ---`) so descriptions like
  // `description: ... @[label](path)` are never treated as inline includes.
  let startLine = 0;
  if (lines[0]?.trim() === "---") {
    for (let i = 1; i < lines.length; i += 1) {
      if (lines[i]!.trim() === "---") {
        startLine = i + 1;
        break;
      }
    }
  }

  for (let i = startLine; i < lines.length; i += 1) {
    const rawLine = lines[i]!;
    if (!inFence) {
      const open = /^\s*(`{3,}|~{3,})/.exec(rawLine);
      if (open) {
        inFence = true;
        fenceChar = open[1]![0]!;
        fenceLen = open[1]!.length;
        continue;
      }
    } else {
      const close = /^\s*(`{3,}|~{3,})\s*$/.exec(rawLine);
      if (close && close[1]![0] === fenceChar && close[1]!.length >= fenceLen) {
        inFence = false;
        fenceChar = "";
        fenceLen = 0;
      }
      continue;
    }

    // Mask inline code spans so `@[label](path)` inside backticks is ignored.
    const line = rawLine.replace(/`[^`]*`/g, (span) => " ".repeat(span.length));
    const pattern = /@\[[^\]]*\]\(([^)\s]+)\)/g;
    let match: RegExpExecArray | null;
    while ((match = pattern.exec(line)) !== null) {
      const rawPath = match[1]!.trim();
      if (rawPath.length > 0 && !/^[a-z]+:\/\//i.test(rawPath)) {
        out.push({ rawPath, line: i + 1 });
      }
    }
  }
  return out;
}

/**
 * Splits a comma-separated Antigravity `globs:` string (or YAML list) without
 * breaking `{a,b}` brace groups.
 */
function parseGlobs(raw: string | string[] | undefined): string[] {
  if (raw === undefined) return [];
  const rawParts = Array.isArray(raw) ? raw : splitCommaOutsideBraces(raw);
  return rawParts.map((g) => g.trim()).filter((g) => g.length > 0);
}

function splitCommaOutsideBraces(input: string): string[] {
  const out: string[] = [];
  let current = "";
  let depth = 0;
  for (const ch of input) {
    if (ch === "{") depth += 1;
    else if (ch === "}" && depth > 0) depth -= 1;
    if (ch === "," && depth === 0) {
      out.push(current);
      current = "";
      continue;
    }
    current += ch;
  }
  out.push(current);
  return out;
}

/**
 * Does a single brace-expanded Antigravity `trigger: glob` pattern match the
 * resolved target? Supports both project-relative patterns (`src/api/*.ts`,
 * `**\/*.proto`) and bare basename patterns (`*.ts`, `*_test.py`), which
 * Antigravity documents as matching files anywhere in the project.
 */
function singleGlobMatchesTarget(run: AgyRun, pattern: string): boolean {
  const clean = toPosix(pattern).replace(/^\.\//, "");
  const rel = run.p.relative(run.folder, run.file);
  const atRoot = rel === "";
  const insideProject = !atRoot && !rel.startsWith("..") && !run.p.isAbsolute(rel);
  const projectRel = atRoot ? "" : toPosix(rel);
  const filePosix = toPosix(run.file);

  // Bare filename glob (no `/`): match basename for files; for directory
  // targets inside/at project root, always potentially matches a child file.
  if (!clean.includes("/")) {
    if (run.targetKind === "directory") return atRoot || insideProject;
    const base = run.p.basename(run.file);
    return matchGlob(clean, base) || (insideProject && matchGlob(`**/${clean}`, projectRel));
  }

  if (run.p.isAbsolute(pattern) || clean.startsWith("/")) {
    const absPattern = run.platform === "win32" ? clean.toLowerCase() : clean;
    const absTarget = run.platform === "win32" ? filePosix.toLowerCase() : filePosix;
    return run.targetKind === "directory"
      ? globCoversDirectory(absPattern, absTarget)
      : matchGlob(absPattern, absTarget);
  }

  if (run.targetKind === "directory") {
    if (!atRoot && !insideProject) return false;
    return globCoversDirectory(clean, projectRel);
  }
  return insideProject && matchGlob(clean, projectRel);
}

function globMatchesTarget(run: AgyRun, pattern: string): boolean {
  return expandBraces(pattern).some((expanded) => singleGlobMatchesTarget(run, expanded));
}

/**
 * Expands `@[label](path)` inline includes recursively and returns the total
 * byte size added by all newly included files.
 */
async function expandIncludes(
  run: AgyRun,
  parentPath: string,
  parentContent: string,
  parentLayer: ConfigLayer,
  parentLoading: AntigravityMemoryLoading,
  parentScoped: boolean,
  seen: Set<string>,
  out: AntigravityMemoryEntry[],
  depth: number,
  plugin?: string,
): Promise<number> {
  if (depth >= MAX_INCLUDE_DEPTH) {
    if (findInlineIncludes(parentContent).length > 0) {
      run.diagnostics.push(
        `${parentPath}: inline include depth limit (${MAX_INCLUDE_DEPTH}) reached`,
      );
    }
    return 0;
  }
  const includes = findInlineIncludes(parentContent);
  const parentDir = run.p.dirname(parentPath);
  const parentName = run.p.basename(parentPath);
  let includedBytes = 0;

  for (const inc of includes) {
    const expanded = expandHome(run, inc.rawPath);
    const resolved = toAbsolute(run.p, parentDir, expanded);
    if (seen.has(resolved)) continue;

    const content = await readText(run, resolved);
    if (content === null) {
      run.diagnostics.push(
        `${resolved}: included at line ${inc.line} of ${parentPath} but not found`,
      );
      continue;
    }
    seen.add(resolved);
    const bytes = await sizeOf(run, resolved, content);
    includedBytes += bytes;
    const summary = summarize(content);
    out.push({
      path: resolved,
      layer: parentLayer,
      kind: "import",
      content,
      bytes,
      ...(summary ? { summary } : {}),
      importedBy: parentPath,
      importedAtLine: inc.line,
      reason: `inlined at line ${inc.line} of ${parentName}`,
      loading: parentLoading,
      scopedToFile: parentScoped,
      ...(plugin ? { plugin } : {}),
    });
    includedBytes += await expandIncludes(
      run,
      resolved,
      content,
      parentLayer,
      parentLoading,
      parentScoped,
      seen,
      out,
      depth + 1,
      plugin,
    );
  }
  return includedBytes;
}

async function addStandaloneRule(
  run: AgyRun,
  filePath: string,
  kind: Extract<AntigravityMemoryKind, "agents-md" | "gemini-md">,
  layer: ConfigLayer,
  reason: string,
  seen: Set<string>,
  out: AntigravityMemoryEntry[],
  plugin?: string,
): Promise<void> {
  const clean = tidy(run.p, filePath);
  if (seen.has(clean)) return;
  const content = await readText(run, clean);
  if (content === null) return;
  seen.add(clean);

  const bytes = await sizeOf(run, clean, content);
  const summary = summarize(content);
  out.push({
    path: clean,
    layer,
    kind,
    content,
    bytes,
    ...(summary ? { summary } : {}),
    reason,
    loading: "always",
    scopedToFile: false,
    ...(plugin ? { plugin } : {}),
  });

  const includedBytes = await expandIncludes(
    run,
    clean,
    content,
    layer,
    "always",
    false,
    seen,
    out,
    0,
    plugin,
  );
  const expandedBytes = bytes + includedBytes;
  if (expandedBytes > RULE_FILE_BYTE_LIMIT) {
    run.diagnostics.push(
      `${clean}: ${expandedBytes} bytes${includedBytes > 0 ? " (including inline includes)" : ""} exceeds Antigravity's ${RULE_FILE_BYTE_LIMIT}-byte per-file rule cap (truncated at runtime)`,
    );
  }
}

async function addModularRule(
  run: AgyRun,
  filePath: string,
  layer: ConfigLayer,
  seen: Set<string>,
  out: AntigravityMemoryEntry[],
  plugin?: string,
): Promise<void> {
  const clean = tidy(run.p, filePath);
  if (seen.has(clean)) return;
  const content = await readText(run, clean);
  if (content === null) return;

  const fields = parseFrontmatterFields(content);
  const trigger = typeof fields["trigger"] === "string" ? fields["trigger"].trim() : "";
  if (!VALID_TRIGGERS.has(trigger)) {
    run.diagnostics.push(
      `${clean}: skipped by Antigravity — rules/*.md requires frontmatter trigger (always_on | model_decision | glob | manual)`,
    );
    return;
  }

  let loading: AntigravityMemoryLoading = "always";
  let reason = "always_on rule";
  let scopedToFile = false;
  let appliesToGlobs: string[] | undefined;

  if (trigger === "model_decision") {
    loading = "on-demand";
    reason = "model_decision rule (loaded when description matches)";
  } else if (trigger === "manual") {
    loading = "on-demand";
    reason = "manual rule (loaded on @mention only)";
  } else if (trigger === "glob") {
    const globs = parseGlobs(fields["globs"] ?? fields["glob"]);
    if (globs.length === 0) {
      run.diagnostics.push(
        `${clean}: skipped by Antigravity — trigger: glob requires a globs field`,
      );
      return;
    }
    const matches = globs.some((g) => globMatchesTarget(run, g));
    if (!matches) return;
    loading = "on-read";
    scopedToFile = true;
    appliesToGlobs = globs;
    reason = `glob rule (${globs.join(", ")})`;
  }

  seen.add(clean);
  const bytes = await sizeOf(run, clean, content);
  const summary = summarize(content);
  out.push({
    path: clean,
    layer,
    kind: "rule",
    content,
    bytes,
    ...(summary ? { summary } : {}),
    ...(appliesToGlobs ? { appliesToGlobs } : {}),
    reason,
    loading,
    scopedToFile,
    ...(plugin ? { plugin } : {}),
  });

  const includedBytes = await expandIncludes(
    run,
    clean,
    content,
    layer,
    loading,
    scopedToFile,
    seen,
    out,
    0,
    plugin,
  );
  const expandedBytes = bytes + includedBytes;
  if (expandedBytes > RULE_FILE_BYTE_LIMIT) {
    run.diagnostics.push(
      `${clean}: ${expandedBytes} bytes${includedBytes > 0 ? " (including inline includes)" : ""} exceeds Antigravity's ${RULE_FILE_BYTE_LIMIT}-byte per-file rule cap (truncated at runtime)`,
    );
  }
}

async function addRuleOrStandalone(
  run: AgyRun,
  filePath: string,
  layer: ConfigLayer,
  reasonPrefix: string,
  seen: Set<string>,
  out: AntigravityMemoryEntry[],
  plugin?: string,
): Promise<void> {
  const base = run.p.basename(filePath);
  if (base === "AGENTS.md") {
    await addStandaloneRule(
      run,
      filePath,
      "agents-md",
      layer,
      `${reasonPrefix} AGENTS.md (always loaded)`,
      seen,
      out,
      plugin,
    );
  } else if (base === "GEMINI.md") {
    await addStandaloneRule(
      run,
      filePath,
      "gemini-md",
      layer,
      `${reasonPrefix} GEMINI.md (always loaded)`,
      seen,
      out,
      plugin,
    );
  } else {
    await addModularRule(run, filePath, layer, seen, out, plugin);
  }
}

/**
 * Collects all Antigravity instructions and rules in precedence order:
 * - Global standalone (`~/.gemini/{AGENTS,GEMINI}.md`, `~/.gemini/config/{AGENTS,GEMINI}.md`)
 * - Global modular (`~/.gemini/config/rules/*.md` + global `rules.json`)
 * - Workspace and parent directories up to `gitRoot` (farthest first:
 *   `AGENTS.md`, `GEMINI.md`, `.agents/{AGENTS,GEMINI}.md`, `.agents/rules/*.md`,
 *   `.agents/rules.json`)
 * - Personal folder in a shared repo (if configured, including its `rules.json`)
 * - Enabled plugin rules (`<plugin>/rules/`)
 *
 * Antigravity does NOT walk subdirectories below `run.folder`.
 */
export async function collectAgyRules(
  run: AgyRun,
  plugins: LoadedAgyPlugin[],
): Promise<AntigravityMemoryEntry[]> {
  const out: AntigravityMemoryEntry[] = [];
  const seen = new Set<string>();
  const fallbackBase = run.gitRoot ?? run.folder;

  // Expand `rules.json` manifests per scope first so project/local excludes
  // can filter global rules too, while global excludes never hide project/local
  // rules.
  const globalManifest = await expandManifest(
    run,
    run.p.join(run.globalConfigDir, "rules.json"),
    { kind: "file", fallbackBase: null },
  );
  const globalExcludes = [...globalManifest.excludes];
  const projectExcludes: string[] = [];

  const ancestorsTopDown = [...run.workspaceDirs].reverse();
  const ancestorDotDirs = new Map<string, string[]>();
  const projectManifests = new Map<string, ManifestItem[]>();

  for (const dir of ancestorsTopDown) {
    const dotDirs = await dotDirsIn(run, dir);
    ancestorDotDirs.set(dir, dotDirs);
    for (const dotDir of dotDirs) {
      const expanded = await expandManifest(run, run.p.join(dotDir, "rules.json"), {
        kind: "file",
        fallbackBase,
      });
      projectExcludes.push(...expanded.excludes);
      projectManifests.set(dotDir, expanded.items);
    }
  }

  const personalDotDirs = run.personalRepoDir ? await dotDirsIn(run, run.personalRepoDir) : [];
  const personalManifests = new Map<string, ManifestItem[]>();
  for (const dotDir of personalDotDirs) {
    const expanded = await expandManifest(run, run.p.join(dotDir, "rules.json"), {
      kind: "file",
      fallbackBase,
      primaryBaseOverride: fallbackBase,
    });
    projectExcludes.push(...expanded.excludes);
    personalManifests.set(dotDir, expanded.items);
  }

  const isExcluded = (name: string, relName: string, layer: ConfigLayer): boolean => {
    if (projectExcludes.length > 0 && matchesManifestFilter(name, relName, projectExcludes)) {
      return true;
    }
    if (
      layer === "user" &&
      globalExcludes.length > 0 &&
      matchesManifestFilter(name, relName, globalExcludes)
    ) {
      return true;
    }
    return false;
  };

  const scanRulesDir = async (dir: string, layer: ConfigLayer): Promise<void> => {
    const entries = [...(await listDir(run, dir))].sort((a, b) =>
      compareCodepoint(a.name, b.name),
    );
    for (const entry of entries) {
      if (entry.isDirectory || !entry.name.endsWith(".md")) continue;
      if (isExcluded(entry.name, entry.name, layer)) continue;
      await addModularRule(run, run.p.join(dir, entry.name), layer, seen, out);
    }
  };

  const emitManifestItems = async (
    items: readonly ManifestItem[],
    layer: ConfigLayer,
    reasonPrefix: string,
  ): Promise<void> => {
    for (const item of items) {
      if (!item.name.endsWith(".md")) continue;
      if (isExcluded(item.name, item.relName, layer)) continue;
      await addRuleOrStandalone(run, item.path, layer, reasonPrefix, seen, out);
    }
  };

  // 1. Global standalone files.
  await addStandaloneRule(
    run,
    run.p.join(run.geminiDir, "AGENTS.md"),
    "agents-md",
    "user",
    "global AGENTS.md (always loaded)",
    seen,
    out,
  );
  await addStandaloneRule(
    run,
    run.p.join(run.geminiDir, "GEMINI.md"),
    "gemini-md",
    "user",
    "global GEMINI.md (always loaded)",
    seen,
    out,
  );
  await addStandaloneRule(
    run,
    run.p.join(run.globalConfigDir, "AGENTS.md"),
    "agents-md",
    "user",
    "global config AGENTS.md (always loaded)",
    seen,
    out,
  );
  await addStandaloneRule(
    run,
    run.p.join(run.globalConfigDir, "GEMINI.md"),
    "gemini-md",
    "user",
    "global config GEMINI.md (always loaded)",
    seen,
    out,
  );

  // 2. Global modular rules (`~/.gemini/config/rules/*.md` + global `rules.json`).
  await scanRulesDir(run.p.join(run.globalConfigDir, "rules"), "user");
  await emitManifestItems(globalManifest.items, "user", "global rules.json");

  // 3. Repo ancestors down to workspace folder (with each dot-dir's `rules.json` in place).
  for (const dir of ancestorsTopDown) {
    const isWorkspace = dir === run.folder;
    const scopeNote = isWorkspace ? "workspace" : "parent folder";
    await addStandaloneRule(
      run,
      run.p.join(dir, "AGENTS.md"),
      "agents-md",
      "project",
      `${scopeNote} AGENTS.md (always loaded)`,
      seen,
      out,
    );
    await addStandaloneRule(
      run,
      run.p.join(dir, "GEMINI.md"),
      "gemini-md",
      "project",
      `${scopeNote} GEMINI.md (always loaded)`,
      seen,
      out,
    );
    for (const dotDir of ancestorDotDirs.get(dir) ?? []) {
      await addStandaloneRule(
        run,
        run.p.join(dotDir, "AGENTS.md"),
        "agents-md",
        "project",
        `${scopeNote} ${run.p.basename(dotDir)}/AGENTS.md (always loaded)`,
        seen,
        out,
      );
      await addStandaloneRule(
        run,
        run.p.join(dotDir, "GEMINI.md"),
        "gemini-md",
        "project",
        `${scopeNote} ${run.p.basename(dotDir)}/GEMINI.md (always loaded)`,
        seen,
        out,
      );
      await scanRulesDir(run.p.join(dotDir, "rules"), "project");
      await emitManifestItems(
        projectManifests.get(dotDir) ?? [],
        "project",
        `${scopeNote} rules.json`,
      );
    }
  }

  // 4. Personal folder in a shared repo.
  for (const dotDir of personalDotDirs) {
    await addStandaloneRule(
      run,
      run.p.join(dotDir, "AGENTS.md"),
      "agents-md",
      "local",
      "personal repo AGENTS.md (always loaded)",
      seen,
      out,
    );
    await addStandaloneRule(
      run,
      run.p.join(dotDir, "GEMINI.md"),
      "gemini-md",
      "local",
      "personal repo GEMINI.md (always loaded)",
      seen,
      out,
    );
    await scanRulesDir(run.p.join(dotDir, "rules"), "local");
    await emitManifestItems(
      personalManifests.get(dotDir) ?? [],
      "local",
      "personal repo rules.json",
    );
  }

  // 5. Enabled plugin rules (`<plugin>/rules/`).
  for (const plugin of plugins) {
    if (!plugin.entry.enabled) continue;
    const rulesDir = run.p.join(plugin.root, "rules");
    const entries = [...(await listDir(run, rulesDir))].sort((a, b) =>
      compareCodepoint(a.name, b.name),
    );
    for (const entry of entries) {
      if (entry.isDirectory || !entry.name.endsWith(".md")) continue;
      await addRuleOrStandalone(
        run,
        run.p.join(rulesDir, entry.name),
        plugin.entry.layer,
        `plugin ${plugin.entry.name} rule`,
        seen,
        out,
        plugin.entry.name,
      );
    }
  }

  // 6. Check Antigravity's aggregate 20,000-token rules budget for always-on rules.
  let totalAlwaysBytes = 0;
  for (const entry of out) {
    if (entry.loading === "always") {
      totalAlwaysBytes += Math.min(entry.bytes ?? 0, RULE_FILE_BYTE_LIMIT);
    }
  }
  const approxTokens = Math.ceil(totalAlwaysBytes / APPROX_BYTES_PER_TOKEN);
  if (approxTokens > AGGREGATE_RULES_TOKEN_BUDGET) {
    run.diagnostics.push(
      `Always-on rules total ~${approxTokens} tokens (${totalAlwaysBytes} bytes), exceeding Antigravity's ${AGGREGATE_RULES_TOKEN_BUDGET}-token rules budget (over-budget rules may be demoted to file pointers at runtime)`,
    );
  }

  return out;
}
