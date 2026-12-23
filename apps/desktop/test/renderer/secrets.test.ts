import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { followsSecretFlag, maskText, namesSecret } from "../../src/renderer/src/kit/secrets";
import { JsonTree } from "../../src/renderer/src/viewers/JsonViewer";

const S = "hunter2hunter2";

describe("maskText", () => {
  it("hides credentials in addresses, arguments and commands", () => {
    for (const text of [
      `postgres://admin:${S}@db.example.com/app`,
      `https://mcp.example.com/sse?api_key=${S}&team=a`,
      `https://mcp.example.com/sse?team=a&token=${S}`,
      `npx server --api-key ${S} --verbose`,
      `npx server --token=${S}`,
      `npx server --access-token "${S} x"`,
      `API_TOKEN=${S} ./run.sh`,
      `export GITHUB_TOKEN='${S}'; ./run.sh`,
      `curl -H "Authorization: Bearer ${S}" https://example.com`,
      `curl -H "X-Api-Key: ${S}" https://example.com`,
      `curl -u me:${S} https://example.com`,
      `{"api_key": "${S}"}`,
    ]) {
      expect(maskText(text), text).not.toContain(S);
      expect(maskText(text), text).toContain("••••");
    }
  });

  it("hides tokens that identify themselves, and long opaque runs in a path", () => {
    expect(maskText("run ghp_abcdefghijklmnopqrstuvwxyz0123456789")).toBe("run ••••");
    expect(maskText("https://h.example/s/0a1b2c3d4e5f60718293a4b5c6d7e8f9/mcp")).toBe("https://h.example/s/••••/mcp");
  });

  it("leaves ordinary text and references to a secret alone", () => {
    for (const text of [
      "npx -y @modelcontextprotocol/server-filesystem /Users/me/app",
      "https://mcp.example.com/sse?team=a",
      "$CLAUDE_PROJECT_DIR/.claude/hooks/lint.sh --fix",
      'curl -H "Authorization: Bearer $API_TOKEN" https://example.com',
      "server --token ${API_TOKEN}",
      "node scripts/check-tokens.mjs --max-tokens 100",
      "jq -r .tool_input.file_path | xargs prettier --write",
      "Bash(git commit:*)",
    ]) {
      expect(maskText(text)).toBe(text);
    }
  });
});

describe("names", () => {
  it("tells credentials from settings that only sound like them", () => {
    for (const name of ["apiKey", "API_KEY", "access_token", "clientSecret", "password", "key"]) {
      expect(namesSecret(name), name).toBe(true);
    }
    for (const name of ["keybindings", "author", "authMode", "keyboard", "model"]) {
      expect(namesSecret(name), name).toBe(false);
    }
    expect(followsSecretFlag(["--token", "abc"], 1)).toBe(true);
    expect(followsSecretFlag(["--port", "3000"], 1)).toBe(false);
  });
});

describe("JsonTree", () => {
  it("draws no credential, whatever level it sits at", () => {
    const html = renderToStaticMarkup(
      createElement(JsonTree, {
        value: {
          oauth: { clientSecret: S },
          args: ["--token", S],
          tokens: [S],
          env: { DEPLOY_AUTH: S },
          url: `https://a:${S}@h.example`,
          author: "Sam",
          maxTokens: 100,
        },
      }),
    );
    expect(html).not.toContain(S);
    expect(html).toContain("Sam");
    expect(html).toContain("100");
  });
});
