import { spawn, spawnSync } from "node:child_process";
import { createInterface } from "node:readline";
import { fixtureSettings, fixtureSkills, instructionView } from "./projection.mjs";

export const version = "0.171.0";

export function run(binary, args, options) {
  const result = spawnSync(binary, args, {
    ...options, encoding: "utf8", timeout: 20000, maxBuffer: 16 * 1024 * 1024,
  });
  if (result.error) throw result.error;
  if (result.signal) throw new Error(`${binary} terminated by ${result.signal}`);
  return result;
}

// No thread is created. config/read and skills/list only inspect local metadata.
async function readMetadata(options) {
  const child = spawn("codex", ["app-server", "--stdio"], {
    ...options, stdio: ["pipe", "pipe", "ignore"],
  });
  const deadline = setTimeout(() => child.kill(), 20000);
  const reader = createInterface({ input: child.stdout });
  const lines = reader[Symbol.asyncIterator]();
  let seq = 0;
  async function request(method, params) {
    const id = ++seq;
    child.stdin.write(JSON.stringify({ method, params, id }) + "\n");
    while (true) {
      const { done, value } = await lines.next();
      if (done) throw new Error(`Codex app-server closed while reading ${method}`);
      // config/read emits signed 64-bit integers as JSON numbers. Use the
      // original token for the field we compare to avoid rounding it in JS.
      const reply = JSON.parse(value, (key, parsed, context) =>
        key === "model_context_window" && typeof parsed === "number" && !Number.isSafeInteger(parsed)
          ? BigInt(context.source) : parsed
      );
      if (reply.id !== id) continue;
      if (reply.error) throw new Error(`${method}: ${reply.error.message}`);
      return reply.result;
    }
  }
  try {
    await request("initialize", {
      clientInfo: { name: "agentpov-validation", version: "1" },
      capabilities: { experimentalApi: true },
    });
    child.stdin.write(JSON.stringify({ method: "initialized" }) + "\n");
    const { config } = await request("config/read", { cwd: options.cwd });
    const { data } = await request("skills/list", { cwds: [options.cwd], forceReload: true });
    const listing = data.find(row => row.cwd === options.cwd);
    if (!listing) throw new Error("skills/list omitted the fixture working directory");
    return { skills: fixtureSkills(listing.skills), settings: fixtureSettings(config) };
  } finally {
    clearTimeout(deadline);
    reader.close();
    child.stdin.end();
    child.kill();
  }
}

export async function nativeView(options, expectedFailure) {
  const result = run("codex", ["debug", "prompt-input"], options);
  const base = { agent: "codex", folder: options.cwd, version };
  if (result.status !== 0) {
    if (!expectedFailure || !result.stderr.includes(expectedFailure)) {
      throw new Error(`Unexpected prompt-input failure: ${result.stderr.trim()}`);
    }
    return { ...base, blocked: true, errors: [result.stderr.split("\n")[0]] };
  }
  if (expectedFailure) throw new Error(`CLI accepted fixture expected to fail on ${expectedFailure}`);
  const messages = JSON.parse(result.stdout);
  const texts = messages.flatMap(item => (item.content ?? []).map(part => part.text ?? ""));
  return { ...base, blocked: false, errors: [], instructions: instructionView(texts), ...await readMetadata(options) };
}
