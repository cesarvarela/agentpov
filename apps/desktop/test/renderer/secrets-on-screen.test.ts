import { describe, expect, it } from "vitest";

import { renderScreen, renderSourceViewer, resolveFixture } from "../characterization/harness";
import type { CharacterizationFixture, CharacterizationTarget } from "../characterization/harness";

// A credential planted in every place a server or a hook can carry one must
// not reach the screen or the rendered source pane, for any provider.
const CANARY = "canary7f3a9d";
const HOME = "/Users/dev";
const FOLDER = "/Users/dev/projects/acme";

const servers = {
  remote: { type: "http", url: `https://user:${CANARY}@h.example/mcp?api_key=${CANARY}`, headers: { Authorization: `Bearer ${CANARY}` } },
  local: { command: "npx", args: ["server", "--token", CANARY], env: { API_TOKEN: CANARY }, oauth: { clientSecret: CANARY } },
};
const agyServers = { remote: { serverUrl: servers.remote.url, headers: servers.remote.headers }, local: servers.local };
const hook = `curl -H "Authorization: Bearer ${CANARY}" https://h.example && API_TOKEN=${CANARY} ./x.sh`;
const grouped = { PreToolUse: [{ matcher: "*", hooks: [{ type: "command", command: hook }] }] };
const json = (value: unknown) => JSON.stringify(value, null, 2);

const PLANTED: Record<string, { files: Record<string, string>; shows: string }> = {
  "claude-code": {
    shows: "h.example",
    files: {
      [`${FOLDER}/.mcp.json`]: json({ mcpServers: servers }),
      [`${FOLDER}/.claude/settings.json`]: json({ hooks: grouped }),
    },
  },
  codex: {
    shows: "remote",
    files: {
      [`${HOME}/.codex/config.toml`]: `[mcp_servers.remote]\nurl = "${servers.remote.url}"\nhttp_headers = { Authorization = "Bearer ${CANARY}" }\n[mcp_servers.local]\ncommand = "npx"\nargs = ["server", "--token", "${CANARY}"]\nenv = { API_TOKEN = "${CANARY}" }\n`,
      [`${HOME}/.codex/hooks.json`]: json({ hooks: grouped }),
    },
  },
  antigravity: {
    shows: "h.example",
    files: {
      [`${HOME}/.gemini/config/mcp_config.json`]: json({ mcpServers: agyServers }),
      [`${HOME}/.gemini/config/hooks.json`]: json({ hooks: { Stop: [{ type: "command", command: hook }] } }),
    },
  },
  "grok-build": {
    shows: "h.example",
    files: {
      [`${FOLDER}/.cursor/mcp.json`]: json({ mcpServers: servers }),
      [`${FOLDER}/.cursor/hooks.json`]: json({ version: 1, hooks: { stop: [{ command: hook }] } }),
    },
  },
};

describe.each(Object.entries(PLANTED))("credentials planted in %s config", (agent, { files, shows }) => {
  const fixture = {
    agent, folder: FOLDER, homeDir: HOME,
    files: { [`${FOLDER}/.git/HEAD`]: "ref: refs/heads/main\n", [`${FOLDER}/a.ts`]: "", ...files },
  } as unknown as CharacterizationFixture;

  it.each(["directory", "file"] as const)("stay off the screen for a %s", async (targetKind) => {
    const target = { target: targetKind === "file" ? `${FOLDER}/a.ts` : FOLDER, targetKind } as CharacterizationTarget;
    const html = renderScreen(fixture, target, await resolveFixture(fixture, target));
    if (targetKind === "directory") expect(html).toContain(shows);
    expect(html).not.toContain(CANARY);
  });

  it("stay out of the rendered source pane", () => {
    for (const [path, content] of Object.entries(files)) {
      const html = renderSourceViewer(fixture.agent, path, content, FOLDER, HOME);
      expect(html, path).not.toContain(CANARY);
      // Opened from a row of Codex's screen, the file has a view of its own.
      expect(renderSourceViewer(fixture.agent, path, content, FOLDER, HOME, { fromCodexRow: agent === "codex" }), path).not.toContain(CANARY);
    }
  });
});
