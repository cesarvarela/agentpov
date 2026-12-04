import { listDir, readText, sizeOf } from "../../kernel/run.js";
import { parseFrontmatterFields, summarize, type FrontmatterValue } from "../../kernel/frontmatter.js";
import { tidy } from "../../kernel/paths.js";
import type { GrokBuildMemoryEntry, GrokBuildMemoryLoading } from "./types.js";
import { type LoadedGrokPlugin } from "./plugins.js";
import {
  globMatchesTarget,
  scopeDirs,
  splitPatterns,
  type GrokRun,
} from "./paths.js";

/**
 * Instructions the Agents Window loads for the target.
 *
 * - `AGENTS.md` in the target's directory and every ancestor up to the
 *   project root. Nested files combine with parents; a closer file is listed
 *   later (higher precedence).
 * - `.cursor/rules/**\/*.mdc` in those same directories. A plain `.md` there
 *   is ignored by the Agents Window (the Terminal UI reads it; this view does
 *   not).
 * - Rules shipped by a local plugin, from its `rules/` folder.
 *
 * A rule is listed only when this target would actually receive it: always,
 * a matching `globs` pattern, an agent-requested description, or manual
 * `@`-mention. A glob rule that does not match is omitted.
 */
export async function collectGrokRules(
  run: GrokRun,
  plugins: LoadedGrokPlugin[],
): Promise<GrokBuildMemoryEntry[]> {
  const out: GrokBuildMemoryEntry[] = [];

  for (const plugin of plugins) {
    for (const file of plugin.ruleFiles) {
      const entry = await ruleEntry(run, file, "user", plugin.entry.name);
      if (entry) out.push(entry);
    }
  }

  for (const dir of scopeDirs(run)) {
    const agents = run.p.join(dir, "AGENTS.md");
    const content = await readText(run, agents);
    if (content !== null) {
      const atRoot = dir === run.projectRoot;
      out.push({
        path: tidy(run.p, agents),
        layer: "project",
        kind: "agents-md",
        content,
        bytes: await sizeOf(run, agents, content),
        ...(summarize(content) ? { summary: summarize(content) } : {}),
        reason: atRoot
          ? "loaded for the project"
          : "loaded for this directory and its children",
        loading: "always",
        scopedToFile: !atRoot,
      });
    }

    const rulesDir = run.p.join(dir, ".cursor", "rules");
    for (const file of await mdcFiles(run, rulesDir)) {
      const entry = await ruleEntry(run, file, "project");
      if (entry) out.push(entry);
    }
  }

  return out;
}

async function mdcFiles(run: GrokRun, dir: string): Promise<string[]> {
  const entries = await listDir(run, dir);
  const out: string[] = [];
  for (const entry of entries.sort((a, b) => a.name.localeCompare(b.name))) {
    if (entry.name.startsWith(".")) continue;
    const path = run.p.join(dir, entry.name);
    if (entry.isDirectory) out.push(...(await mdcFiles(run, path)));
    else if (entry.name.endsWith(".mdc")) out.push(path);
  }
  return out;
}

/**
 * Frontmatter decides when a `.mdc` rule is in context:
 *
 * | alwaysApply | description | globs    | when                          |
 * | true        | —           | —        | every session                 |
 * | false       | —           | set      | a matching file is in context |
 * | false       | set         | omitted  | the agent judges it relevant  |
 * | false       | omitted     | omitted  | only when `@`-mentioned      |
 */
async function ruleEntry(
  run: GrokRun,
  file: string,
  layer: GrokBuildMemoryEntry["layer"],
  plugin?: string,
): Promise<GrokBuildMemoryEntry | null> {
  const content = await readText(run, file);
  if (content === null) return null;
  const fields = parseFrontmatterFields(content);
  const always = isTrue(fields["alwaysApply"]);
  const description = stringField(fields["description"]);
  const globs = always ? [] : splitPatterns(fields["globs"]);

  let loading: GrokBuildMemoryLoading;
  let reason: string;
  if (always || (globs.length === 0 && description === undefined && fields["alwaysApply"] === undefined && !file.endsWith(".mdc"))) {
    // A plugin `.md` with no frontmatter is included in full; it has no
    // always/glob/description switch. An `.mdc` without frontmatter is manual.
    loading = "always";
    reason = "always applied";
  } else if (globs.length > 0) {
    if (!globs.some((pattern) => globMatchesTarget(run, pattern))) return null;
    loading = "on-read";
    reason = "applied because this file matches its globs";
  } else if (description) {
    loading = "on-demand";
    reason = "Grok Build reads the description and pulls this in when it is relevant";
  } else {
    loading = "on-demand";
    reason = "only when @-mentioned in chat";
  }

  const rootRules = tidy(run.p, run.p.join(run.projectRoot, ".cursor", "rules"));
  const atProjectRoot = file === rootRules || file.startsWith(`${rootRules}${run.p.sep}`);
  return {
    path: tidy(run.p, file),
    layer,
    kind: "rule",
    content,
    bytes: await sizeOf(run, file, content),
    ...(summarize(content) ? { summary: summarize(content) } : {}),
    ...(globs.length > 0 ? { appliesToGlobs: globs } : {}),
    reason,
    loading,
    scopedToFile: loading === "on-read" || (layer === "project" && !atProjectRoot),
    ...(plugin ? { plugin } : {}),
  };
}

function isTrue(value: FrontmatterValue | undefined): boolean {
  return typeof value === "string" && /^(true|yes)$/i.test(value.trim());
}

function stringField(value: FrontmatterValue | undefined): string | undefined {
  if (typeof value !== "string") return undefined;
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : undefined;
}
