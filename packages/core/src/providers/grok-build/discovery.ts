import { listDir, readText } from "../../kernel/run.js";
import { parseFrontmatterFields, type FrontmatterValue } from "../../kernel/frontmatter.js";
import { tidy } from "../../kernel/paths.js";
import { type ConfigLayer } from "../../kernel/types.js";
import type {
  GrokBuildAgentEntry,
  GrokBuildSkillEntry,
  GrokBuildSkillSource,
} from "./types.js";
import { type LoadedGrokPlugin } from "./plugins.js";
import {
  globMatchesTarget,
  isInside,
  projectRelative,
  splitPatterns,
  type GrokRun,
} from "./paths.js";

/** Project directories we don't walk looking for nested skills and agents. */
const SKIP_DIRS = new Set([
  "node_modules",
  ".git",
  "dist",
  "build",
  "out",
  ".next",
  "coverage",
  ".turbo",
  ".cache",
]);

const MAX_SCAN_DEPTH = 8;
const MAX_SCAN_DIRS = 4000;

interface SkillHit {
  skillMd: string;
  /** Directory the skill is scoped to. Absent for user-level skills. */
  scopeDir?: string;
  /** Lower wins. */
  rank: number;
  layer: ConfigLayer;
  source: GrokBuildSkillSource;
  plugin?: string;
}

interface AgentHit {
  file: string;
  rank: number;
  layer: ConfigLayer;
  plugin?: string;
  /** Directory a nested project agent is scoped to. Absent at the project root. */
  scopeDir?: string;
}

/** Segments below the project root. The root itself is 0. Closer directories are deeper. */
function projectDepth(run: GrokRun, dir: string): number {
  const rel = projectRelative(run, dir);
  if (!rel) return 0;
  return rel.split("/").length;
}

/**
 * Lower wins. `base` is the band (project skills 10_000, project commands
 * 11_000). Depth is subtracted so a closer directory beats a higher one of
 * the same kind. `kind` is 0–3 and only breaks a tie at the same depth.
 */
function bandRank(base: number, depth: number, kind = 0): number {
  return base - Math.min(depth, 900) * 10 + kind;
}

/**
 * Skills, slash commands and subagents.
 *
 * Skills load from `.cursor/skills`, `.agents/skills`, and, for compatibility,
 * `.claude/skills` and `.codex/skills`, at user level and anywhere in the
 * project. A skill under a nested directory is scoped to that directory.
 * `paths` (legacy `globs`) scopes it further. `~/.cursor/skills-cursor` holds
 * the skills Grok Build ships.
 *
 * A skill of the same name shadows a lower-precedence one. Project beats user
 * beats a local plugin beats a built-in skill; within a level, `.cursor` beats
 * `.agents`, then Claude and Codex compatibility dirs. A closer project
 * directory beats a higher one.
 *
 * Subagents load from `.cursor/agents`, `.claude/agents` and `.grok/agents`.
 * `.cursor` beats the other two on a name collision at the same directory.
 * A nested subagent is scoped to its directory and cannot shadow a root
 * agent while a file outside that directory is selected.
 */
export async function collectGrokDiscovery(
  run: GrokRun,
  plugins: LoadedGrokPlugin[],
): Promise<{ skills: GrokBuildSkillEntry[]; agents: GrokBuildAgentEntry[] }> {
  const skillHits: SkillHit[] = [];
  const agentHits: AgentHit[] = [];
  const seenSkills = new Set<string>();
  const seenAgents = new Set<string>();

  const pushSkillDir = async (
    dir: string,
    rank: number,
    layer: ConfigLayer,
    source: GrokBuildSkillSource,
    scopeDir?: string,
    plugin?: string,
  ): Promise<void> => {
    for (const skillMd of await findSkillFiles(run, dir)) {
      const key = tidy(run.p, skillMd);
      if (seenSkills.has(key)) continue;
      seenSkills.add(key);
      skillHits.push({
        skillMd: key,
        rank,
        layer,
        source,
        ...(scopeDir ? { scopeDir } : {}),
        ...(plugin ? { plugin } : {}),
      });
    }
  };

  await scanProject(run, skillHits, agentHits, seenSkills, seenAgents);

  const userSkills: [string, number][] = [
    [run.p.join(run.cursorHome, "skills"), 0],
    [run.p.join(run.homeDir, ".agents", "skills"), 1],
    [run.p.join(run.homeDir, ".claude", "skills"), 2],
    [run.p.join(run.homeDir, ".codex", "skills"), 3],
  ];
  for (const [dir, kind] of userSkills) {
    await pushSkillDir(dir, 20_000 + kind, "user", "personal");
  }
  await pushSkillDir(run.p.join(run.cursorHome, "skills-cursor"), 40_000, "user", "managed");

  for (const dir of [
    [run.p.join(run.cursorHome, "agents"), 0],
    [run.p.join(run.homeDir, ".claude", "agents"), 1],
    [run.p.join(run.homeDir, ".grok", "agents"), 2],
  ] as const) {
    await pushAgentDir(run, dir[0], 20_000 + dir[1], "user", agentHits, seenAgents);
  }

  for (const [index, plugin] of plugins.entries()) {
    for (const skillMd of plugin.skillFiles) {
      const key = tidy(run.p, skillMd);
      if (seenSkills.has(key)) continue;
      seenSkills.add(key);
      skillHits.push({
        skillMd: key,
        rank: 30_000 + index,
        layer: "user",
        source: "plugin",
        plugin: plugin.entry.name,
      });
    }
    for (const file of plugin.commandFiles) {
      const key = tidy(run.p, file);
      if (seenSkills.has(key)) continue;
      seenSkills.add(key);
      skillHits.push({
        skillMd: key,
        rank: 30_500 + index,
        layer: "user",
        source: "command",
        plugin: plugin.entry.name,
      });
    }
    for (const file of plugin.agentFiles) {
      const key = tidy(run.p, file);
      if (seenAgents.has(key)) continue;
      seenAgents.add(key);
      agentHits.push({ file: key, rank: 30_000 + index, layer: "user", plugin: plugin.entry.name });
    }
  }

  await pushCommandDir(run, run.p.join(run.cursorHome, "commands"), 21_000, "user", skillHits, seenSkills);

  const skills = await materializeSkills(run, skillHits);
  const agents = await materializeAgents(run, agentHits);
  return { skills, agents };
}

async function scanProject(
  run: GrokRun,
  skillHits: SkillHit[],
  agentHits: AgentHit[],
  seenSkills: Set<string>,
  seenAgents: Set<string>,
): Promise<void> {
  let scanned = 0;
  let capped = false;

  const consider = async (dir: string): Promise<void> => {
    const depth = projectDepth(run, dir);
    const skillMarkers: [string, number, GrokBuildSkillSource][] = [
      [".cursor", 0, "project"],
      [".agents", 1, "project"],
      [".claude", 2, "project"],
      [".codex", 3, "project"],
    ];
    for (const [marker, kind, source] of skillMarkers) {
      const skillsDir = run.p.join(dir, marker, "skills");
      const nested = dir !== run.projectRoot;
      for (const skillMd of await findSkillFiles(run, skillsDir)) {
        const key = tidy(run.p, skillMd);
        if (seenSkills.has(key)) continue;
        seenSkills.add(key);
        skillHits.push({
          skillMd: key,
          scopeDir: dir,
          rank: bandRank(10_000, depth, kind),
          layer: "project",
          source: nested ? "nested" : source,
        });
      }
    }

    await pushCommandDir(
      run,
      run.p.join(dir, ".cursor", "commands"),
      bandRank(11_000, depth),
      "project",
      skillHits,
      seenSkills,
      dir,
    );

    const agentMarkers: [string, number][] = [
      [".cursor", 0],
      [".claude", 1],
      [".grok", 2],
    ];
    for (const [marker, kind] of agentMarkers) {
      await pushAgentDir(
        run,
        run.p.join(dir, marker, "agents"),
        bandRank(10_000, depth, kind),
        "project",
        agentHits,
        seenAgents,
        dir === run.projectRoot ? undefined : dir,
      );
    }
  };

  await consider(run.projectRoot);

  const walk = async (dir: string, depth: number): Promise<void> => {
    if (capped || depth > MAX_SCAN_DEPTH) return;
    const entries = await listDir(run, dir);
    for (const entry of entries.sort((a, b) => a.name.localeCompare(b.name))) {
      if (!entry.isDirectory || entry.name.startsWith(".") || SKIP_DIRS.has(entry.name)) continue;
      scanned += 1;
      if (scanned > MAX_SCAN_DIRS) {
        capped = true;
        run.diagnostics.push(
          `stopped scanning ${run.projectRoot} for skills and subagents after ${MAX_SCAN_DIRS} directories`,
        );
        return;
      }
      const next = run.p.join(dir, entry.name);
      await consider(next);
      await walk(next, depth + 1);
    }
  };

  await walk(run.projectRoot, 0);
}

async function pushAgentDir(
  run: GrokRun,
  dir: string,
  rank: number,
  layer: ConfigLayer,
  hits: AgentHit[],
  seen: Set<string>,
  scopeDir?: string,
  plugin?: string,
): Promise<void> {
  for (const file of await filesWithExtensions(run, dir, new Set([".md", ".mdc", ".markdown"]))) {
    const key = tidy(run.p, file);
    if (seen.has(key)) continue;
    seen.add(key);
    hits.push({
      file: key,
      rank,
      layer,
      ...(plugin ? { plugin } : {}),
      ...(scopeDir ? { scopeDir } : {}),
    });
  }
}

async function pushCommandDir(
  run: GrokRun,
  dir: string,
  rank: number,
  layer: ConfigLayer,
  hits: SkillHit[],
  seen: Set<string>,
  scopeDir?: string,
): Promise<void> {
  const nested = scopeDir !== undefined && scopeDir !== run.projectRoot;
  for (const file of await filesWithExtensions(run, dir, new Set([".md", ".mdc", ".markdown", ".txt"]))) {
    const key = tidy(run.p, file);
    if (seen.has(key)) continue;
    seen.add(key);
    hits.push({
      skillMd: key,
      rank,
      layer,
      source: "command",
      ...(nested && scopeDir ? { scopeDir } : {}),
    });
  }
}

async function materializeSkills(
  run: GrokRun,
  hits: SkillHit[],
): Promise<GrokBuildSkillEntry[]> {
  const entries: (GrokBuildSkillEntry & { rank: number })[] = [];
  for (const hit of hits) {
    const content = await readText(run, hit.skillMd);
    if (content === null) continue;
    const isCommand = hit.source === "command";
    const fields = parseFrontmatterFields(content);
    const folderName = isCommand
      ? run.p.basename(hit.skillMd).replace(/\.(md|mdc|markdown|txt)$/i, "")
      : run.p.basename(run.p.dirname(hit.skillMd));
    const declared = stringField(fields["name"]);
    if (!isCommand && declared && declared !== folderName) {
      run.diagnostics.push(
        `${hit.skillMd}: skill name "${declared}" does not match its folder "${folderName}"`,
      );
    }
    const shortName = folderName;
    const paths = splitPatterns(fields["paths"] ?? fields["globs"]);
    const reasons: string[] = [];
    if (hit.scopeDir && !isInside(run, run.file, hit.scopeDir)) {
      const rel = projectRelative(run, hit.scopeDir) || hit.scopeDir;
      reasons.push(`scoped to ${rel}`);
    }
    if (paths.length > 0 && !paths.some((pattern) => globMatchesTarget(run, pattern))) {
      reasons.push(`paths ${paths.join(", ")} do not match this file`);
    }
    const subdir = hit.source === "nested" && hit.scopeDir
      ? projectRelative(run, hit.scopeDir) ?? undefined
      : undefined;
    entries.push({
      rank: hit.rank,
      name: declared || shortName,
      shortName,
      ...(stringField(fields["description"])
        ? { description: stringField(fields["description"]) }
        : {}),
      source: hit.source,
      ...(hit.plugin ? { plugin: hit.plugin } : {}),
      ...(subdir ? { subdir } : {}),
      ...(reasons.length > 0 ? { disabled: `${reasons.join("; ")}; not surfaced for this file` } : {}),
      path: hit.skillMd,
      layer: hit.layer,
    });
  }

  entries.sort((a, b) => a.rank - b.rank || a.path.localeCompare(b.path));
  const winners = new Map<string, GrokBuildSkillEntry>();
  for (const entry of entries) {
    if (entry.disabled) continue;
    if (!winners.has(entry.shortName)) winners.set(entry.shortName, entry);
  }
  for (const entry of entries) {
    const winner = winners.get(entry.shortName);
    if (winner && winner !== entry && !entry.disabled) {
      entry.shadowedBy = { path: winner.path, layer: winner.layer };
    }
  }
  return entries.map(({ rank: _rank, ...entry }) => entry);
}

async function materializeAgents(
  run: GrokRun,
  hits: AgentHit[],
): Promise<GrokBuildAgentEntry[]> {
  const entries: (GrokBuildAgentEntry & { rank: number })[] = [];
  for (const hit of hits) {
    const content = await readText(run, hit.file);
    if (content === null) continue;
    const fields = parseFrontmatterFields(content);
    const fallback = run.p.basename(hit.file).replace(/\.(md|mdc|markdown)$/i, "");
    const name = stringField(fields["name"]) || fallback;
    const reasons: string[] = [];
    if (hit.scopeDir && !isInside(run, run.file, hit.scopeDir)) {
      const rel = projectRelative(run, hit.scopeDir) || hit.scopeDir;
      reasons.push(`scoped to ${rel}`);
    }
    entries.push({
      rank: hit.rank,
      name,
      ...(stringField(fields["description"])
        ? { description: stringField(fields["description"]) }
        : {}),
      ...(stringField(fields["model"]) ? { model: stringField(fields["model"]) } : {}),
      ...(isTrue(fields["is_background"]) ? { background: true } : {}),
      ...(hit.plugin ? { plugin: hit.plugin } : {}),
      ...(reasons.length > 0
        ? { disabled: `${reasons.join("; ")}; not surfaced for this file` }
        : {}),
      path: hit.file,
      layer: hit.layer,
    });
  }

  entries.sort((a, b) => a.rank - b.rank || a.name.localeCompare(b.name));
  const winners = new Map<string, GrokBuildAgentEntry>();
  for (const entry of entries) {
    if (entry.disabled) continue;
    const existing = winners.get(entry.name);
    if (!existing) winners.set(entry.name, entry);
    else entry.shadowedBy = { path: existing.path, layer: existing.layer };
  }
  return entries.map(({ rank: _rank, ...entry }) => entry);
}

async function findSkillFiles(run: GrokRun, dir: string): Promise<string[]> {
  const out: string[] = [];
  const entries = await listDir(run, dir);
  for (const entry of entries.sort((a, b) => a.name.localeCompare(b.name))) {
    if (entry.name === "node_modules" || entry.name === ".git") continue;
    const path = run.p.join(dir, entry.name);
    if (entry.isDirectory) out.push(...(await findSkillFiles(run, path)));
    else if (entry.name === "SKILL.md") out.push(path);
  }
  return out;
}

async function filesWithExtensions(
  run: GrokRun,
  dir: string,
  exts: Set<string>,
): Promise<string[]> {
  const out: string[] = [];
  const entries = await listDir(run, dir);
  for (const entry of entries.sort((a, b) => a.name.localeCompare(b.name))) {
    if (entry.name.startsWith(".") || entry.name === "node_modules") continue;
    const path = run.p.join(dir, entry.name);
    if (entry.isDirectory) out.push(...(await filesWithExtensions(run, path, exts)));
    else if (exts.has(run.p.extname(entry.name))) out.push(path);
  }
  return out;
}

function stringField(value: FrontmatterValue | undefined): string | undefined {
  if (typeof value !== "string") return undefined;
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : undefined;
}

function isTrue(value: FrontmatterValue | undefined): boolean {
  return typeof value === "string" && /^(true|yes)$/i.test(value.trim());
}
