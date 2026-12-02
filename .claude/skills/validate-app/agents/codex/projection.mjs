import { isDeepStrictEqual } from "node:util";

// Only synthetic markers and known scalar fields enter a comparison report.
export function markers(text) {
  return [...text.matchAll(/AGENTPOV_FIXTURE_[A-Z_0-9]+/g)].map(match => match[0]);
}

export function instructionView(texts) {
  const all = texts.flatMap(markers);
  return {
    markers: [...new Set(all)].sort(),
    startupGuidanceOrder: all.filter(marker => marker.startsWith("AGENTPOV_FIXTURE_DOC_")),
  };
}

export function fixtureSkills(skills) {
  return skills.filter(skill => skill.name.startsWith("agentpov-fixture-"))
    .map(({ name, path, enabled }) => ({ name, path, enabled }))
    .sort((a, b) => a.path.localeCompare(b.path));
}

export function fixtureSettings(config) {
  const settings = Object.fromEntries(["model", "model_reasoning_effort"].filter(
    key => typeof config[key] === "string",
  ).map(key => [key, config[key]]));
  if (typeof config.model_context_window === "number" || typeof config.model_context_window === "bigint") {
    settings.model_context_window = String(config.model_context_window);
  }
  return settings;
}

export function projectAppView(ctx) {
  const active = ctx.instructions.filter(row => row.state === "loaded" || row.state === "truncated");
  const texts = active.map(row => Buffer.from(row.content).subarray(0, row.includedBytes).toString());
  return {
    agent: "codex", folder: ctx.workingDirectory,
    blocked: ctx.startupErrors.length > 0, errors: ctx.startupErrors,
    instructions: instructionView(texts),
    skills: fixtureSkills(ctx.skills.map(row => ({ ...row, enabled: row.state === "configured" }))),
    settings: fixtureSettings(ctx.effective),
  };
}

export function differences(app, cli) {
  if (app.agent !== "codex" || app.folder !== cli.folder) {
    return ["App and CLI observations must target the same Codex working directory."];
  }
  if (app.blocked !== cli.blocked) {
    return [`startup: app ${app.blocked ? app.errors.join(" | ") : "ready"}; CLI ${cli.blocked ? cli.errors.join(" | ") : "ready"}`];
  }
  if (cli.blocked) return [];
  const rows = [];
  for (const key of ["instructions", "settings"]) {
    for (const field of new Set([...Object.keys(app[key]), ...Object.keys(cli[key])])) {
      if (!isDeepStrictEqual(app[key][field], cli[key][field])) {
        rows.push(`${key}.${field}: app ${JSON.stringify(app[key][field])}; CLI ${JSON.stringify(cli[key][field])}`);
      }
    }
  }
  const byPath = rows => new Map(rows.map(skill => [skill.path, { name: skill.name, enabled: skill.enabled }]));
  const a = byPath(app.skills);
  const c = byPath(cli.skills);
  for (const path of new Set([...a.keys(), ...c.keys()])) {
    if (!isDeepStrictEqual(a.get(path), c.get(path))) {
      rows.push(`skill ${path}: app ${JSON.stringify(a.get(path))}; CLI ${JSON.stringify(c.get(path))}`);
    }
  }
  return rows;
}
