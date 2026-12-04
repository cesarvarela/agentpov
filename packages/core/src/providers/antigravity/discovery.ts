import { listDir, readText } from "../../kernel/run.js";
import {
  frontmatterList,
  parseFrontmatterFields,
  type FrontmatterValue,
} from "../../kernel/frontmatter.js";
import { tidy, toAbsolute } from "../../kernel/paths.js";
import { type ConfigLayer, type ConfigSource } from "../../kernel/types.js";
import type {
  AntigravityAgentEntry,
  AntigravitySkillEntry,
  AntigravitySkillSource,
} from "./types.js";
import {
  compareCodepoint,
  dotDirsIn,
  expandManifest,
  matchesManifestFilter,
  type AgyRun,
} from "./paths.js";
import { type LoadedAgyPlugin } from "./plugins.js";

/**
 * Reads a frontmatter list field supporting both YAML lists and comma-separated
 * strings (`tools: read_file, run_command`) without splitting inside parens.
 */
function splitAgyFrontmatterList(
  fields: Record<string, FrontmatterValue>,
  key: string,
): string[] {
  const raw = frontmatterList(fields, key);
  const out: string[] = [];
  for (const item of raw) {
    let current = "";
    let depth = 0;
    for (const ch of item) {
      if (ch === "(") depth += 1;
      else if (ch === ")" && depth > 0) depth -= 1;
      if (ch === "," && depth === 0) {
        const trimmed = current.trim();
        if (trimmed.length > 0) out.push(trimmed);
        current = "";
        continue;
      }
      current += ch;
    }
    const trimmed = current.trim();
    if (trimmed.length > 0) out.push(trimmed);
  }
  return out;
}

/* -------------------------------------------------------------------------- */
/* Skills                                                                     */
/* -------------------------------------------------------------------------- */

interface SkillCandidate {
  dirPath: string;
  name: string;
  relName: string;
  layer: ConfigLayer;
  source: AntigravitySkillSource;
  /** CLI-only skill folders ignore manifest `exclude` lists per docs. */
  exemptFromExclude?: boolean;
  plugin?: string;
}

async function readSkillDir(
  run: AgyRun,
  candidate: SkillCandidate,
): Promise<AntigravitySkillEntry | null> {
  const skillMd = run.p.join(candidate.dirPath, "SKILL.md");
  const content = await readText(run, skillMd);
  if (content === null) return null;

  const fields = parseFrontmatterFields(content);
  const dirName = run.p.basename(candidate.dirPath);
  const fmName = typeof fields["name"] === "string" ? fields["name"].trim() : "";
  const shortName = fmName || dirName;
  const name = shortName;
  const description =
    typeof fields["description"] === "string" ? fields["description"].trim() : undefined;
  const allowedTools = splitAgyFrontmatterList(fields, "allowed-tools");

  return {
    name,
    shortName,
    ...(description ? { description } : {}),
    ...(allowedTools.length > 0 ? { allowedTools } : {}),
    source: candidate.source,
    ...(candidate.plugin ? { plugin: candidate.plugin } : {}),
    path: tidy(run.p, skillMd),
    layer: candidate.layer,
  };
}

/**
 * Discovers Antigravity skills in precedence order (highest priority first for
 * shadowing):
 * 1. CLI personal folders (`~/.gemini/antigravity-cli/skills/`, `~/.gemini/skills/`) — exempt from manifest excludes
 * 2. Personal folder in a shared repo (`.gemini/config.json` `personal_customization_dir`)
 * 3. Workspace `.agents/skills/` and `skills.json` walking up to `gitRoot`
 * 4. Global `~/.gemini/config/skills/` and `skills.json`
 * 5. Enabled plugin skills (`<plugin>/skills/` + `manifest.skills`) — isolated per plugin
 */
export async function collectAgySkills(
  run: AgyRun,
  plugins: LoadedAgyPlugin[],
): Promise<AntigravitySkillEntry[]> {
  const candidates: SkillCandidate[] = [];
  const globalExcludes: string[] = [];
  const projectExcludes: string[] = [];
  const seenDirs = new Set<string>();
  const fallbackBase = run.gitRoot ?? run.folder;

  const pushDir = async (
    parentDir: string,
    layer: ConfigLayer,
    source: AntigravitySkillSource,
    opts?: { exemptFromExclude?: boolean; plugin?: string },
  ): Promise<void> => {
    const entries = [...(await listDir(run, parentDir))].sort((a, b) =>
      compareCodepoint(a.name, b.name),
    );
    for (const entry of entries) {
      if (!entry.isDirectory || entry.name.startsWith(".")) continue;
      const dirPath = tidy(run.p, run.p.join(parentDir, entry.name));
      if (seenDirs.has(dirPath)) continue;
      seenDirs.add(dirPath);
      candidates.push({
        dirPath,
        name: entry.name,
        relName: entry.name,
        layer,
        source,
        ...(opts?.exemptFromExclude ? { exemptFromExclude: true } : {}),
        ...(opts?.plugin ? { plugin: opts.plugin } : {}),
      });
    }
  };

  const pushManifest = async (
    manifestPath: string,
    layer: ConfigLayer,
    source: AntigravitySkillSource,
    primaryBaseOverride?: string,
  ): Promise<void> => {
    const expanded = await expandManifest(run, manifestPath, {
      kind: "dir",
      fallbackBase: layer === "user" ? null : fallbackBase,
      selfMarkerFiles: ["SKILL.md"],
      ...(primaryBaseOverride ? { primaryBaseOverride } : {}),
    });
    if (layer === "user") {
      globalExcludes.push(...expanded.excludes);
    } else {
      projectExcludes.push(...expanded.excludes);
    }
    for (const item of expanded.items) {
      const dirPath = tidy(run.p, item.path);
      if (seenDirs.has(dirPath)) continue;
      seenDirs.add(dirPath);
      candidates.push({
        dirPath,
        name: item.name,
        relName: item.relName,
        layer,
        source,
      });
    }
  };

  // 1. CLI personal skill folders (highest priority, exempt from manifest excludes).
  await pushDir(run.p.join(run.cliDir, "skills"), "user", "personal", {
    exemptFromExclude: true,
  });
  await pushDir(run.p.join(run.geminiDir, "skills"), "user", "personal", {
    exemptFromExclude: true,
  });

  // 2. Personal folder in a shared repo.
  if (run.personalRepoDir) {
    for (const dotDir of await dotDirsIn(run, run.personalRepoDir)) {
      await pushDir(run.p.join(dotDir, "skills"), "local", "project");
      await pushManifest(run.p.join(dotDir, "skills.json"), "local", "project", fallbackBase);
    }
  }

  // 3. Workspace and parent directories up to git root (nearest first).
  for (const dir of run.workspaceDirs) {
    for (const dotDir of await dotDirsIn(run, dir)) {
      await pushDir(run.p.join(dotDir, "skills"), "project", "project");
      await pushManifest(run.p.join(dotDir, "skills.json"), "project", "project");
    }
  }

  // 4. Global `~/.gemini/config/skills/`, `skills.json`, and open-standard `~/.agents/skills/`.
  await pushDir(run.p.join(run.globalConfigDir, "skills"), "user", "personal");
  await pushManifest(run.p.join(run.globalConfigDir, "skills.json"), "user", "personal");
  if (!run.configDir) {
    await pushDir(run.p.join(run.homeDir, ".agents", "skills"), "user", "personal");
    await pushDir(run.p.join(run.homeDir, ".agent", "skills"), "user", "personal");
  }

  // 5. Enabled plugin skills.
  for (const plugin of plugins) {
    if (!plugin.entry.enabled) continue;
    const dirs = [run.p.join(plugin.root, "skills")];
    const extra = plugin.manifest["skills"];
    if (typeof extra === "string") {
      dirs.push(toAbsolute(run.p, plugin.root, extra));
    } else if (Array.isArray(extra)) {
      for (const item of extra) {
        if (typeof item === "string") dirs.push(toAbsolute(run.p, plugin.root, item));
      }
    }
    for (const skillsDir of dirs) {
      await pushDir(skillsDir, plugin.entry.layer, "plugin", {
        plugin: plugin.entry.name,
      });
    }
  }

  // Resolve entries and apply scoped manifest excludes + shadowing.
  const entries: AntigravitySkillEntry[] = [];
  const winners = new Map<string, ConfigSource>();

  for (const candidate of candidates) {
    const excludedByProject =
      !candidate.exemptFromExclude &&
      !candidate.plugin &&
      projectExcludes.length > 0 &&
      matchesManifestFilter(candidate.name, candidate.relName, projectExcludes);
    const excludedByGlobal =
      !candidate.exemptFromExclude &&
      !candidate.plugin &&
      candidate.layer === "user" &&
      globalExcludes.length > 0 &&
      matchesManifestFilter(candidate.name, candidate.relName, globalExcludes);
    if (excludedByProject || excludedByGlobal) {
      continue;
    }

    const skill = await readSkillDir(run, candidate);
    if (!skill) continue;

    // Plugin skills don't shadow standalone skills with the same shortName;
    // namespace their collision key by plugin while keeping the bare display name.
    const collisionKey = skill.plugin ? `${skill.plugin}:${skill.shortName}` : skill.shortName;
    const winner = winners.get(collisionKey);
    if (winner) {
      skill.shadowedBy = winner;
    } else {
      winners.set(collisionKey, { path: skill.path, layer: skill.layer });
    }
    entries.push(skill);
  }

  return entries;
}

/* -------------------------------------------------------------------------- */
/* Custom agents & subagents                                                  */
/* -------------------------------------------------------------------------- */

interface AgentCandidate {
  filePath: string;
  name: string;
  relName: string;
  layer: ConfigLayer;
  plugin?: string;
}

async function readAgentFile(
  run: AgyRun,
  candidate: AgentCandidate,
): Promise<AntigravityAgentEntry | null> {
  const content = await readText(run, candidate.filePath);
  if (content === null) return null;

  const fields = parseFrontmatterFields(content);
  const fileBase = run.p.basename(candidate.filePath);
  const fallbackName =
    fileBase.toLowerCase() === "agent.md"
      ? run.p.basename(run.p.dirname(candidate.filePath))
      : fileBase.replace(/\.md$/i, "");
  const name =
    typeof fields["name"] === "string" && fields["name"].trim().length > 0
      ? fields["name"].trim()
      : fallbackName;
  const description =
    typeof fields["description"] === "string" ? fields["description"].trim() : undefined;
  const tools = splitAgyFrontmatterList(fields, "tools");
  const model = typeof fields["model"] === "string" ? fields["model"].trim() : undefined;
  const permissionMode =
    typeof fields["commandExecutionPolicy"] === "string"
      ? fields["commandExecutionPolicy"].trim()
      : undefined;
  const skills = splitAgyFrontmatterList(fields, "skills");
  const mcpServers = splitAgyFrontmatterList(fields, "mcpServers");

  return {
    name,
    ...(description ? { description } : {}),
    ...(tools.length > 0 ? { tools } : {}),
    ...(model ? { model } : {}),
    ...(permissionMode ? { permissionMode } : {}),
    ...(skills.length > 0 ? { skills } : {}),
    ...(mcpServers.length > 0 ? { mcpServers } : {}),
    ...(candidate.plugin ? { plugin: candidate.plugin } : {}),
    path: tidy(run.p, candidate.filePath),
    layer: candidate.layer,
  };
}

/**
 * Scans an Antigravity `agents/` directory one level deep for both
 * `<name>.md` and `<name>/agent.md`.
 */
async function scanAgentsDir(
  run: AgyRun,
  dir: string,
  layer: ConfigLayer,
  seen: Set<string>,
  out: AgentCandidate[],
  plugin?: string,
): Promise<void> {
  const entries = [...(await listDir(run, dir))].sort((a, b) =>
    compareCodepoint(a.name, b.name),
  );
  for (const entry of entries) {
    if (entry.name.startsWith(".")) continue;
    if (!entry.isDirectory && entry.name.endsWith(".md")) {
      const filePath = tidy(run.p, run.p.join(dir, entry.name));
      if (seen.has(filePath)) continue;
      seen.add(filePath);
      out.push({
        filePath,
        name: entry.name,
        relName: entry.name,
        layer,
        ...(plugin ? { plugin } : {}),
      });
    } else if (entry.isDirectory) {
      const agentMd = tidy(run.p, run.p.join(dir, entry.name, "agent.md"));
      if (seen.has(agentMd)) continue;
      if ((await run.fs.fileSize(agentMd)) !== null) {
        seen.add(agentMd);
        out.push({
          filePath: agentMd,
          name: entry.name,
          relName: entry.name,
          layer,
          ...(plugin ? { plugin } : {}),
        });
      }
    }
  }
}

/**
 * Discovers Antigravity custom agents & subagents in priority order:
 * personal repo dir > workspace > global > enabled plugins.
 */
export async function collectAgyAgents(
  run: AgyRun,
  plugins: LoadedAgyPlugin[],
): Promise<AntigravityAgentEntry[]> {
  const candidates: AgentCandidate[] = [];
  const globalExcludes: string[] = [];
  const projectExcludes: string[] = [];
  const seen = new Set<string>();
  const fallbackBase = run.gitRoot ?? run.folder;

  const pushManifest = async (
    manifestPath: string,
    layer: ConfigLayer,
    primaryBaseOverride?: string,
  ): Promise<void> => {
    const expanded = await expandManifest(run, manifestPath, {
      kind: "either",
      fallbackBase: layer === "user" ? null : fallbackBase,
      selfMarkerFiles: ["agent.md"],
      ...(primaryBaseOverride ? { primaryBaseOverride } : {}),
    });
    if (layer === "user") {
      globalExcludes.push(...expanded.excludes);
    } else {
      projectExcludes.push(...expanded.excludes);
    }
    for (const item of expanded.items) {
      const filePath = item.isDirectory
        ? tidy(run.p, run.p.join(item.path, "agent.md"))
        : tidy(run.p, item.path);
      if (!filePath.endsWith(".md") || seen.has(filePath)) continue;
      seen.add(filePath);
      candidates.push({
        filePath,
        name: item.name,
        relName: item.relName,
        layer,
      });
    }
  };

  if (run.personalRepoDir) {
    for (const dotDir of await dotDirsIn(run, run.personalRepoDir)) {
      await scanAgentsDir(run, run.p.join(dotDir, "agents"), "local", seen, candidates);
      await pushManifest(run.p.join(dotDir, "agents.json"), "local", fallbackBase);
    }
  }

  for (const dir of run.workspaceDirs) {
    for (const dotDir of await dotDirsIn(run, dir)) {
      await scanAgentsDir(run, run.p.join(dotDir, "agents"), "project", seen, candidates);
      await pushManifest(run.p.join(dotDir, "agents.json"), "project");
    }
  }

  await scanAgentsDir(run, run.p.join(run.globalConfigDir, "agents"), "user", seen, candidates);
  await pushManifest(run.p.join(run.globalConfigDir, "agents.json"), "user");

  for (const plugin of plugins) {
    if (!plugin.entry.enabled) continue;
    await scanAgentsDir(
      run,
      run.p.join(plugin.root, "agents"),
      plugin.entry.layer,
      seen,
      candidates,
      plugin.entry.name,
    );
  }

  const entries: AntigravityAgentEntry[] = [];
  const winners = new Map<string, ConfigSource>();

  for (const candidate of candidates) {
    const excludedByProject =
      !candidate.plugin &&
      projectExcludes.length > 0 &&
      matchesManifestFilter(candidate.name, candidate.relName, projectExcludes);
    const excludedByGlobal =
      !candidate.plugin &&
      candidate.layer === "user" &&
      globalExcludes.length > 0 &&
      matchesManifestFilter(candidate.name, candidate.relName, globalExcludes);
    if (excludedByProject || excludedByGlobal) {
      continue;
    }

    const agent = await readAgentFile(run, candidate);
    if (!agent) continue;

    const winner = winners.get(agent.name);
    if (winner) {
      agent.shadowedBy = winner;
    } else {
      winners.set(agent.name, { path: agent.path, layer: agent.layer });
    }
    entries.push(agent);
  }

  return entries;
}
