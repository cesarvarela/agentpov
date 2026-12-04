import { parse as parseYaml } from "yaml";
import { record, string } from "./config.js";
import type { CodexReader } from "./reader.js";
import type { CodexCapability, CodexContext, CodexLayer } from "./types.js";

interface SkillSelector {
  name?: string;
  path?: string;
  enabled: boolean;
}

export async function collectSkills(context: CodexContext, reader: CodexReader, dirs: string[], homeDir: string, systemDir?: string) {
  const { codexHome, diagnostics } = context;
  const { fs, p, list, resolvePath } = reader;
  const selectors: SkillSelector[] = [];
  // These lists accumulate by layer. Only non-project configuration controls the catalog.
  for (const layer of context.settings) {
    if (!layer.active || layer.layer === "project") continue;
    const rules = record(layer.values["skills"])["config"];
    if (!Array.isArray(rules)) continue;
    for (const item of rules) {
      const { name, path, enabled } = record(item);
      if (typeof enabled !== "boolean") continue;
      if (typeof name === "string" && path === undefined) selectors.push({ name, enabled });
      if (typeof path === "string" && name === undefined) selectors.push({ path: resolvePath(p.dirname(layer.path), path), enabled });
    }
  }
  const scanned = new Set<string>();
  let scanCount = 0;
  async function scanSkills(dir: string, layer: CodexLayer, depth = 0) {
    if (scanned.has(dir)) return;
    scanned.add(dir);
    if (depth > 8 || ++scanCount > 3000) { diagnostics.push(`Skill discovery limit reached at ${dir}.`); return; }
    const path = p.join(dir, "SKILL.md");
    const content = await fs.readFile(path);
    if (content !== null) {
      try {
        const front = /^---\r?\n([\s\S]*?)\r?\n---(?:\r?\n|$)/.exec(content);
        let fields: Record<string, unknown>;
        try { fields = record(front ? parseYaml(front[1]!) : null); }
        catch { throw new Error("Invalid YAML in skill frontmatter."); }
        const name = string(fields["name"]);
        const description = string(fields["description"]);
        if (!name?.trim() || !description?.trim()) throw new Error("SKILL.md needs a name and description.");
        const selector = selectors.findLast(rule => rule.name === name || rule.path === path);
        const disabled = selector?.enabled === false;
        const entry: CodexCapability = { path, layer, name, description, state: disabled ? "disabled" : "configured",
          reason: disabled ? "Disabled by skills.config." : "Metadata is discoverable; full instructions load when the skill is invoked." };
        const metadata = await fs.readFile(p.join(dir, "agents", "openai.yaml"));
        if (metadata !== null) {
          try { entry.details = record(parseYaml(metadata)); }
          catch { diagnostics.push(`Invalid skill metadata: ${p.join(dir, "agents", "openai.yaml")}`); }
        }
        context.skills.push(entry);
      } catch (error) { diagnostics.push(`${path}: ${error instanceof Error ? error.message : String(error)}`); }
      return;
    }
    for (const child of await list(dir)) {
      if (child.isDirectory && ![".git", "node_modules"].includes(child.name)) await scanSkills(p.join(dir, child.name), layer, depth + 1);
    }
  }
  if (systemDir) await scanSkills(p.join(systemDir, "skills"), "system");
  await scanSkills(p.join(homeDir, ".agents", "skills"), "user");
  await scanSkills(p.join(codexHome, "skills"), "user");
  for (const dir of dirs) await scanSkills(p.join(dir, ".agents", "skills"), "project");
}
