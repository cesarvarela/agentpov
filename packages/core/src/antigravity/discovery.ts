import { listDir, readText } from "../context.js";
import { frontmatterList, parseFrontmatterFields } from "../frontmatter.js";
import { tidy, toAbsolute } from "../paths.js";
import {
  type AgentEntry,
  type ConfigLayer,
  type ShadowedBy,
  type SkillEntry,
  type SkillSource,
} from "../types.js";
import {
  dotDirsIn,
  expandManifest,
  matchesManifestFilter,
  type AgyRun,
} from "./paths.js";
import { type LoadedAgyPlugin } from "./plugins.js";

/* -------------------------------------------------------------------------- */
/* Skills                                                                     */
/* -------------------------------------------------------------------------- */

interface SkillCandidate {
  dirPath: string;
  layer: ConfigLayer;
  source: SkillSource;
  /** CLI-only skill folders ignore manifest `exclude` lists per docs. */
  exemptFromExclude?: boolean;
  plugin?: string;
}

async function readSkillDir(
  run: AgyRun,
  candidate: SkillCandidate,
): Promise<SkillEntry | null> {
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
  const allowedTools = frontmatterList(fields, "allowed-tools");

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
 * 5. Enabled plugin skills (`<plugin>/skills/` + `manifest.skills`) — namespaced `<plugin>:<skill>`
 */
export async function collectAgySkills(
  run: AgyRun,
  plugins: LoadedAgyPlugin[],
): Promise<SkillEntry[]> {
  const candidates: SkillCandidate[] = [];
  const excludes: string[] = [];
  const seenDirs = new Set<string>();
  const fallbackBase = run.gitRoot ?? run.folder;

  const pushDir = async (
    parentDir: string,
    layer: ConfigLayer,
    source: SkillSource,
    opts?: { exemptFromExclude?: boolean; plugin?: string },
  ): Promise<void> => {
    const entries = await listDir(run, parentDir);
    for (const entry of entries.sort((a, b) => a.name.localeCompare(b.name))) {
      if (!entry.isDirectory || entry.name.startsWith(".")) continue;
      const dirPath = tidy(run.p, run.p.join(parentDir, entry.name));
      if (seenDirs.has(dirPath)) continue;
      seenDirs.add(dirPath);
      candidates.push({
        dirPath,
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
    source: SkillSource,
    primaryBaseOverride?: string,
  ): Promise<void> => {
    const expanded = await expandManifest(run, manifestPath, {
      kind: "dir",
      fallbackBase: layer === "user" ? null : fallbackBase,
      ...(primaryBaseOverride ? { primaryBaseOverride } : {}),
    });
    excludes.push(...expanded.excludes);
    for (const item of expanded.items) {
      const dirPath = tidy(run.p, item.path);
      if (seenDirs.has(dirPath)) continue;
      seenDirs.add(dirPath);
      candidates.push({ dirPath, layer, source });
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

  // Resolve entries and apply top-level manifest excludes + shadowing.
  const entries: SkillEntry[] = [];
  const winners = new Map<string, ShadowedBy>();

  for (const candidate of candidates) {
    const dirName = run.p.basename(candidate.dirPath);
    if (
      !candidate.exemptFromExclude &&
      !candidate.plugin &&
      excludes.length > 0 &&
      matchesManifestFilter(dirName, dirName, excludes)
    ) {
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
  layer: ConfigLayer;
  plugin?: string;
}

async function readAgentFile(
  run: AgyRun,
  candidate: AgentCandidate,
): Promise<AgentEntry | null> {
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
  const tools = frontmatterList(fields, "tools");
  const model = typeof fields["model"] === "string" ? fields["model"].trim() : undefined;
  const permissionMode =
    typeof fields["commandExecutionPolicy"] === "string"
      ? fields["commandExecutionPolicy"].trim()
      : undefined;
  const skills = frontmatterList(fields, "skills");
  const mcpServers = frontmatterList(fields, "mcpServers");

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
  const entries = await listDir(run, dir);
  for (const entry of entries.sort((a, b) => a.name.localeCompare(b.name))) {
    if (entry.name.startsWith(".")) continue;
    if (!entry.isDirectory && entry.name.endsWith(".md")) {
      const filePath = tidy(run.p, run.p.join(dir, entry.name));
      if (seen.has(filePath)) continue;
      seen.add(filePath);
      out.push({ filePath, layer, ...(plugin ? { plugin } : {}) });
    } else if (entry.isDirectory) {
      const agentMd = tidy(run.p, run.p.join(dir, entry.name, "agent.md"));
      if (seen.has(agentMd)) continue;
      if ((await run.fs.readFile(agentMd)) !== null) {
        seen.add(agentMd);
        out.push({ filePath: agentMd, layer, ...(plugin ? { plugin } : {}) });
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
): Promise<AgentEntry[]> {
  const candidates: AgentCandidate[] = [];
  const excludes: string[] = [];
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
      ...(primaryBaseOverride ? { primaryBaseOverride } : {}),
    });
    excludes.push(...expanded.excludes);
    for (const item of expanded.items) {
      const filePath = item.isDirectory
        ? tidy(run.p, run.p.join(item.path, "agent.md"))
        : tidy(run.p, item.path);
      if (!filePath.endsWith(".md") || seen.has(filePath)) continue;
      seen.add(filePath);
      candidates.push({ filePath, layer });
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

  const entries: AgentEntry[] = [];
  const winners = new Map<string, ShadowedBy>();

  for (const candidate of candidates) {
    const base = run.p.basename(candidate.filePath);
    const dirName =
      base.toLowerCase() === "agent.md"
        ? run.p.basename(run.p.dirname(candidate.filePath))
        : base;
    if (
      !candidate.plugin &&
      excludes.length > 0 &&
      matchesManifestFilter(dirName, dirName, excludes)
    ) {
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
