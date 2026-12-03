#!/usr/bin/env node
// Antigravity (`agy`) adapter: what Antigravity actually sees. Runs `agy`
// subcommands (`--version`, `plugin list --json`, `mcp list`) plus a short
// headless `agy -p` session in <folder> and prints the common view format
// (see ../../SKILL.md, "Adapter contract").
//
// Sources, most to least exact:
//   agy --version            CLI version
//   agy plugin list --json   installed plugins, enabled state, source, path
//   agy mcp list             global/workspace MCP servers and status
//   stream-json init event   cwd, tools, permission_mode
//   --log-file               hooks loaded, config/plugin loading lines
//   the model's self-report  active rules/instructions, skills, subagents
//
// Usage: node view.mjs <folder> [target] [--model <slug>]

import { spawnSync } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, realpathSync, rmSync, statSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";

const args = process.argv.slice(2);
const option = (name) => {
  const at = args.indexOf(name);
  return at >= 0 ? args[at + 1] : undefined;
};
const model = option("--model");
const configDir = option("--config-dir");
if (configDir) {
  console.error(
    `warning: agy does not support --config-dir (${configDir}); live agy will read ~/.gemini/config while app-view uses the override.`,
  );
}
const positional = args.filter(
  (a, i) => !a.startsWith("--") && !["--model", "--config-dir"].includes(args[i - 1]),
);
const [folderArg, targetArg] = positional;
if (!folderArg) {
  console.error("usage: node view.mjs <folder> [target] [--model <slug>]");
  process.exit(1);
}
const folder = resolve(folderArg);
const target = targetArg ? resolve(folder, targetArg) : null;
const isFile = target !== null && existsSync(target) && statSync(target).isFile();

function runAgy(cmdArgs, cwd = folder) {
  return spawnSync("agy", cmdArgs, {
    cwd,
    encoding: "utf8",
    stdio: ["ignore", "pipe", "pipe"],
    maxBuffer: 32 * 1024 * 1024,
  });
}

// 1. Exact version.
const versionRun = runAgy(["--version"]);
const version = versionRun.status === 0 ? versionRun.stdout.trim() : null;

// 2. Exact installed plugins from `agy plugin list --json`.
let plugins = null;
const pluginRun = runAgy(["plugin", "list", "--json"]);
if (pluginRun.status === 0) {
  try {
    const raw = JSON.parse(pluginRun.stdout);
    if (Array.isArray(raw)) {
      plugins = raw
        .filter((p) => p.enabled !== false)
        .map((p) => ({
          name: p.name,
          source: p.source ? `${p.name}@${p.source}` : p.name,
          path: p.path ?? "",
          version: p.version,
        }));
    }
  } catch {
    plugins = null;
  }
}

// 3. Exact MCP servers from `agy mcp list`.
let mcpServers = null;
const mcpRun = runAgy(["mcp", "list"]);
if (mcpRun.status === 0) {
  const rows = [];
  for (const line of mcpRun.stdout.split("\n").slice(1)) {
    const trimmed = line.trim();
    if (!trimmed) continue;
    const match = /^(\S+)\s+(\S+)\s+(\S+)\s*(.*)$/.exec(trimmed);
    if (!match) continue;
    const status = match[3];
    if (/^disabled$/i.test(status)) continue;
    rows.push({
      name: match[1],
      status,
      source: match[2],
    });
  }
  mcpServers = rows;
}

// 4. Headless `agy -p` session for init metadata, log lines, target read, and self-report.
const scratch = mkdtempSync(join(tmpdir(), "agy-view-"));
const logFile = join(scratch, "agy.log");

const readStep = isFile
  ? `Step 4: call the read_file tool once on ${target}, then list any additional rule files attached because of that read as "READ <absolute-path>" (or "READ none"). `
  : "";
const prompt =
  "This is a read-only config audit. Do not edit any files or run commands. Answer ONLY from your own system prompt / context without exploring the filesystem. " +
  'Step 1: list the exact absolute path of every rule/instruction file (AGENTS.md, GEMINI.md, rules/*.md) in your context right now, one per line prefixed "START " (or "START none"). ' +
  'Step 2: list the exact name of every skill shown in your <skills> section, one per line prefixed "SKILL " (or "SKILL none"). ' +
  'Step 3: list the exact name of every subagent shown in your <subagents> section, one per line prefixed "AGENT " (or "AGENT none"). ' +
  readStep +
  "Output ONLY those prefixed lines.";

const printArgs = [
  "-p",
  prompt,
  "--output-format",
  "stream-json",
  "--log-file",
  logFile,
  "--print-timeout",
  "60s",
];
if (model) printArgs.push("--model", model);

const session = runAgy(printArgs, folder);
if (session.status !== 0 && !session.stdout.trim()) {
  rmSync(scratch, { recursive: true, force: true });
  console.error(session.error ?? session.signal ?? "", session.stderr || session.stdout);
  process.exit(session.status ?? 1);
}

let init = null;
let resultEvent = null;
let read = isFile ? "not-attempted" : null;
const deltas = [];

for (const line of session.stdout.split("\n")) {
  let ev;
  try {
    ev = JSON.parse(line);
  } catch {
    continue;
  }
  if (ev.event === "init") init = ev.init;
  else if (ev.event === "result") resultEvent = ev.result;
  else if (ev.event === "step_update" && ev.step_update) {
    const su = ev.step_update;
    if (su.text_delta) deltas.push(su.text_delta);
    if (
      su.step_type === "tool" &&
      su.state === "DONE" &&
      (su.tool_name === "read_file" || su.tool_name === "view_file")
    ) {
      read = su.tool_info?.error
        ? `denied or failed: ${String(su.tool_info.error.message ?? JSON.stringify(su.tool_info.error)).slice(0, 300)}`
        : "allowed";
    }
  }
}

const fullText = resultEvent?.response || deltas.join("");
const lines = fullText
  .split("\n")
  .map((l) => l.trim().replace(/^[-*]\s*/, ""));
const listed = (prefix) => [
  ...new Set(
    lines
      .filter((l) => l.startsWith(prefix))
      .map((l) => l.slice(prefix.length).trim())
      .filter((l) => l && l.toLowerCase() !== "none"),
  ),
];

const realFolder = existsSync(folder) ? realpathSync(folder) : folder;
const normalizePath = (p) =>
  realFolder !== folder && (p === realFolder || p.startsWith(`${realFolder}/`))
    ? `${folder}${p.slice(realFolder.length)}`
    : p;

const start = listed("START ")
  .filter((p) => p.startsWith("/") && existsSync(p))
  .map(normalizePath);
const afterRead = isFile
  ? listed("READ ")
      .filter((p) => p.startsWith("/") && existsSync(p))
      .map(normalizePath)
  : null;
const skills = listed("SKILL ");
const agents = listed("AGENT ");

const debug = [];
try {
  const seen = new Set();
  for (const raw of readFileSync(logFile, "utf8").split("\n")) {
    const l = raw.replace(/^\S+\s+\S+\s+\d+\s+/, "");
    if (!/settings|skill|hook|plugin|mcp|agent|gemini\.md|agents\.md|rules|permission/i.test(l)) {
      continue;
    }
    if (/telemetry|MIGRATION_ID/i.test(l)) continue;
    if (!seen.has(l)) {
      seen.add(l);
      debug.push(l);
    }
  }
} catch {}
rmSync(scratch, { recursive: true, force: true });

console.log(
  JSON.stringify(
    {
      agent: "antigravity",
      version,
      folder,
      target,
      instructions: {
        start,
        afterRead,
      },
      skills,
      commands: null,
      agents,
      mcpServers,
      plugins,
      read,
      hooks: null,
      debug: debug.slice(0, 200),
      extra: {
        permissionMode: init?.permission_mode ?? null,
        cwd: init?.cwd ?? null,
        toolCount: init?.tools?.length ?? null,
        selfReport: {
          start: listed("START "),
          afterRead: isFile ? listed("READ ") : null,
          skills,
          agents,
        },
      },
    },
    null,
    2,
  ),
);
