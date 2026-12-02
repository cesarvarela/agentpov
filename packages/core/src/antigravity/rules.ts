import { listDir, readText, sizeOf } from "../context.js";
import { parseFrontmatterFields, stripFrontmatter, summarize } from "../frontmatter.js";
import { globCoversDirectory, matchGlob } from "../glob.js";
import { tidy, toAbsolute } from "../paths.js";
import {
  type ConfigLayer,
  type MemoryEntry,
  type MemoryKind,
  type MemoryLoading,
} from "../types.js";
import {
  dotDirsIn,
  expandHome,
  expandManifest,
  matchesManifestFilter,
  type AgyRun,
} from "./paths.js";
import { type LoadedAgyPlugin } from "./plugins.js";

/** Antigravity caps each individual rule file at 24,000 bytes. */
const RULE_FILE_BYTE_LIMIT = 24_000;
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

  for (let i = 0; i < lines.length; i += 1) {
    const rawLine = lines[i]!;
    const fence = /^\s*(`{3,}|~{3,})/.exec(rawLine);
    if (fence) {
      const char = fence[1]![0]!;
      if (!inFence) {
        inFence = true;
        fenceChar = char;
      } else if (char === fenceChar) {
        inFence = false;
      }
      continue;
    }
    if (inFence) continue;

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

/** Splits a comma-separated Antigravity `globs:` string (or YAML list). */
function parseGlobs(raw: string | string[] | undefined): string[] {
  if (raw === undefined) return [];
  const parts = Array.isArray(raw) ? raw : raw.split(",");
  return parts.map((g) => g.trim()).filter((g) => g.length > 0);
}

/**
 * Does an Antigravity `trigger: glob` pattern match the resolved target?
 * Supports both project-relative patterns (`src/api/*.ts`, `**\/*.proto`) and
 * bare basename patterns (`*.ts`, `*_test.py`), which Antigravity documents as
 * matching files anywhere in the project.
 */
function globMatchesTarget(run: AgyRun, pattern: string): boolean {
  const clean = pattern.replace(/^\.\//, "");
  const rel = run.p.relative(run.folder, run.file);
  const insideProject = rel !== "" && !rel.startsWith("..") && !run.p.isAbsolute(rel);
  const projectRel = rel === "" ? "" : rel.replace(/\\/g, "/");

  // Bare filename glob (no `/`): match basename for files, always potentially
  // matches a directory target.
  if (!clean.includes("/")) {
    if (run.targetKind === "directory") return true;
    const base = run.p.basename(run.file);
    return matchGlob(clean, base) || (insideProject && matchGlob(`**/${clean}`, projectRel));
  }

  if (run.p.isAbsolute(clean)) {
    return run.targetKind === "directory"
      ? globCoversDirectory(clean, run.file)
      : matchGlob(clean, run.file);
  }

  if (run.targetKind === "directory") {
    return globCoversDirectory(clean, projectRel);
  }
  return insideProject && matchGlob(clean, projectRel);
}

async function expandIncludes(
  run: AgyRun,
  parentPath: string,
  parentContent: string,
  parentLayer: ConfigLayer,
  parentLoading: MemoryLoading,
  parentScoped: boolean,
  seen: Set<string>,
  out: MemoryEntry[],
  depth: number,
  plugin?: string,
): Promise<void> {
  if (depth >= MAX_INCLUDE_DEPTH) return;
  const includes = findInlineIncludes(parentContent);
  const parentDir = run.p.dirname(parentPath);
  const parentName = run.p.basename(parentPath);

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
    const summary = summarize(stripFrontmatter(content));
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
    await expandIncludes(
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
}

async function addStandaloneRule(
  run: AgyRun,
  filePath: string,
  kind: Extract<MemoryKind, "agents-md" | "gemini-md">,
  layer: ConfigLayer,
  reason: string,
  seen: Set<string>,
  out: MemoryEntry[],
  plugin?: string,
): Promise<void> {
  const clean = tidy(run.p, filePath);
  if (seen.has(clean)) return;
  const content = await readText(run, clean);
  if (content === null) return;
  seen.add(clean);

  const bytes = await sizeOf(run, clean, content);
  if (bytes > RULE_FILE_BYTE_LIMIT) {
    run.diagnostics.push(
      `${clean}: ${bytes} bytes exceeds Antigravity's ${RULE_FILE_BYTE_LIMIT}-byte per-file rule cap (truncated at runtime)`,
    );
  }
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

  await expandIncludes(run, clean, content, layer, "always", false, seen, out, 0, plugin);
}

async function addModularRule(
  run: AgyRun,
  filePath: string,
  layer: ConfigLayer,
  seen: Set<string>,
  out: MemoryEntry[],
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

  let loading: MemoryLoading = "always";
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
  if (bytes > RULE_FILE_BYTE_LIMIT) {
    run.diagnostics.push(
      `${clean}: ${bytes} bytes exceeds Antigravity's ${RULE_FILE_BYTE_LIMIT}-byte per-file rule cap (truncated at runtime)`,
    );
  }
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

  await expandIncludes(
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
}

/**
 * Collects all Antigravity instructions and rules:
 * - Global standalone (`~/.gemini/{AGENTS,GEMINI}.md`, `~/.gemini/config/{AGENTS,GEMINI}.md`)
 * - Global modular (`~/.gemini/config/rules/*.md` + `rules.json`)
 * - Workspace and parent directories up to `gitRoot` (farthest first:
 *   `AGENTS.md`, `GEMINI.md`, `.agents/{AGENTS,GEMINI}.md`, `.agents/rules/*.md`,
 *   `.agents/rules.json`)
 * - Personal folder in a shared repo (if configured)
 * - Enabled plugin rules (`<plugin>/rules/`)
 *
 * Antigravity does NOT walk subdirectories below `run.folder`.
 */
export async function collectAgyRules(
  run: AgyRun,
  plugins: LoadedAgyPlugin[],
): Promise<MemoryEntry[]> {
  const out: MemoryEntry[] = [];
  const seen = new Set<string>();
  const fallbackBase = run.gitRoot ?? run.folder;

  // Gather manifest-level excludes across all `rules.json` files first so
  // project excludes can filter global rules too, matching Antigravity's docs.
  const allExcludes: string[] = [];
  const manifestRuleFiles: { path: string; layer: ConfigLayer }[] = [];

  const loadRulesManifest = async (
    manifestPath: string,
    layer: ConfigLayer,
    primaryBaseOverride?: string,
  ): Promise<void> => {
    const expanded = await expandManifest(run, manifestPath, {
      kind: "file",
      fallbackBase: layer === "user" ? null : fallbackBase,
      ...(primaryBaseOverride ? { primaryBaseOverride } : {}),
    });
    allExcludes.push(...expanded.excludes);
    for (const item of expanded.items) {
      if (item.name.endsWith(".md")) {
        manifestRuleFiles.push({ path: item.path, layer });
      }
    }
  };

  await loadRulesManifest(run.p.join(run.globalConfigDir, "rules.json"), "user");
  const ancestorsTopDown = [...run.workspaceDirs].reverse();
  for (const dir of ancestorsTopDown) {
    for (const dotDir of await dotDirsIn(run, dir)) {
      await loadRulesManifest(run.p.join(dotDir, "rules.json"), "project");
    }
  }
  if (run.personalRepoDir) {
    for (const dotDir of await dotDirsIn(run, run.personalRepoDir)) {
      await loadRulesManifest(run.p.join(dotDir, "rules.json"), "local", fallbackBase);
    }
  }

  const isExcluded = (filePath: string): boolean => {
    if (allExcludes.length === 0) return false;
    const name = run.p.basename(filePath);
    return matchesManifestFilter(name, name, allExcludes);
  };

  const scanRulesDir = async (dir: string, layer: ConfigLayer): Promise<void> => {
    const entries = await listDir(run, dir);
    for (const entry of entries.sort((a, b) => a.name.localeCompare(b.name))) {
      if (entry.isDirectory || !entry.name.endsWith(".md")) continue;
      const full = run.p.join(dir, entry.name);
      if (isExcluded(full)) continue;
      await addModularRule(run, full, layer, seen, out);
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

  // 2. Global modular rules (`~/.gemini/config/rules/*.md`).
  await scanRulesDir(run.p.join(run.globalConfigDir, "rules"), "user");

  // 3. Repo ancestors down to workspace folder.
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
    for (const dotDir of await dotDirsIn(run, dir)) {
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
    }
  }

  // 4. Personal folder in a shared repo.
  if (run.personalRepoDir) {
    for (const dotDir of await dotDirsIn(run, run.personalRepoDir)) {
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
    }
  }

  // 5. Rules explicitly listed in `rules.json` manifests.
  for (const item of manifestRuleFiles) {
    if (isExcluded(item.path)) continue;
    await addModularRule(run, item.path, item.layer, seen, out);
  }

  // 6. Enabled plugin rules (`<plugin>/rules/`).
  for (const plugin of plugins) {
    if (!plugin.entry.enabled) continue;
    const rulesDir = run.p.join(plugin.root, "rules");
    const entries = await listDir(run, rulesDir);
    for (const entry of entries.sort((a, b) => a.name.localeCompare(b.name))) {
      if (entry.isDirectory || !entry.name.endsWith(".md")) continue;
      const full = run.p.join(rulesDir, entry.name);
      if (entry.name === "AGENTS.md") {
        await addStandaloneRule(
          run,
          full,
          "agents-md",
          plugin.entry.layer,
          `plugin ${plugin.entry.name} rule (always loaded)`,
          seen,
          out,
          plugin.entry.name,
        );
      } else if (entry.name === "GEMINI.md") {
        await addStandaloneRule(
          run,
          full,
          "gemini-md",
          plugin.entry.layer,
          `plugin ${plugin.entry.name} rule (always loaded)`,
          seen,
          out,
          plugin.entry.name,
        );
      } else {
        await addModularRule(run, full, plugin.entry.layer, seen, out, plugin.entry.name);
      }
    }
  }

  return out;
}
