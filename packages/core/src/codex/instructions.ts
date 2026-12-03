import { string, strings } from "./config.js";
import type { CodexReader } from "./reader.js";
import type { CodexContext, CodexLayer, CodexInstruction } from "./types.js";

export async function collectInstructions(context: CodexContext, reader: CodexReader, dirs: string[]) {
  const { effective: config, codexHome, diagnostics } = context;
  const { fs, p, resolvePath } = reader;
  // Startup instruction discovery is based on cwd, never on the selected file.
  const maxBytes = config["project_doc_max_bytes"];
  let budget = typeof maxBytes === "number" && Number.isSafeInteger(maxBytes) && maxBytes >= 0 ? maxBytes : 32768;
  const fallback = strings(config["project_doc_fallback_filenames"]).filter(name => {
    const valid = p.basename(name) === name && name !== "." && name !== "..";
    if (!valid) diagnostics.push(`Ignoring instruction fallback that is not a filename: ${name}`);
    return valid;
  });
  async function instructionsIn(dir: string, layer: CodexLayer, names: string[]) {
    let chosen: string | undefined;
    for (const name of [...new Set(names)]) {
      const path = p.join(dir, name);
      const content = await fs.readFile(path);
      if (content === null) continue;
      const bytes = new TextEncoder().encode(content).length;
      let state: CodexInstruction["state"];
      let reason: string;
      let includedBytes = 0;
      if (chosen) { state = "shadowed"; reason = `${chosen} takes precedence in this directory.`; }
      else if (!content.trim()) {
        // Project discovery picks the first existing filename, even if it is empty.
        // Global discovery continues until it finds non-empty guidance.
        if (layer === "project") chosen = name;
        state = "empty"; reason = "This instruction file contains no guidance.";
      } else if (layer === "project" && context.trust === "untrusted") {
        chosen = name;
        state = "omitted"; reason = "Codex skips project instructions for an untrusted startup directory.";
      } else {
        chosen = name;
        includedBytes = layer === "project" ? Math.min(bytes, budget) : bytes;
        if (layer === "project") budget -= includedBytes;
        state = includedBytes === 0 ? "omitted" : includedBytes < bytes ? "truncated" : "loaded";
        reason = state === "loaded" ? "Included in the startup instruction chain."
          : `Instruction byte limit reached (${includedBytes} of ${bytes} bytes included).`;
        if (state !== "loaded") diagnostics.push(`${path}: ${reason}`);
      }
      context.instructions.push({ path, layer, content, bytes, includedBytes, state, reason });
    }
  }
  await instructionsIn(codexHome, "user", ["AGENTS.override.md", "AGENTS.md"]);
  for (const dir of dirs) await instructionsIn(dir, "project", ["AGENTS.override.md", "AGENTS.md", ...fallback]);
  const customInstructions = string(config["model_instructions_file"]);
  if (customInstructions) {
    const source = context.effectiveSettings.find(entry => entry.key === "model_instructions_file");
    if (source) {
      const path = resolvePath(p.dirname(source.path), customInstructions);
      const content = await fs.readFile(path);
      if (content === null) context.startupErrors.push(`Missing model instructions file: ${path}`);
      else {
        const bytes = new TextEncoder().encode(content).length;
        if (!content.trim()) context.startupErrors.push(`Model instructions file is empty: ${path}`);
        context.instructions.unshift({ path, layer: source.layer, content, bytes, includedBytes: content.trim() ? bytes : 0, state: content.trim() ? "loaded" : "empty",
          reason: `Custom base instructions from ${source.path}; separate from AGENTS.md guidance.` });
      }
    }
  }
  const developerInstructions = string(config["developer_instructions"]);
  const developerSource = context.effectiveSettings.find(entry => entry.key === "developer_instructions");
  if (developerInstructions?.trim() && developerSource) {
    const bytes = new TextEncoder().encode(developerInstructions).length;
    context.instructions.unshift({ path: developerSource.path, layer: developerSource.layer,
      content: developerInstructions, bytes, includedBytes: bytes, state: "loaded",
      reason: "Inline developer_instructions from configuration; separate from AGENTS.md guidance." });
  }
}
