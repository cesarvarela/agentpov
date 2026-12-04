// Setup for claude-code/kitchen-sink, run by scripts/fixture.mjs after the
// copy: installs the plugins of the committed local marketplace
// (home/.claude-marketplace, found as `$CLAUDE_CONFIG_DIR-marketplace`) into
// the copied config dir with the real `claude plugin` CLI. The CLI writes
// absolute paths and timestamps (settings.json, .claude.json, plugins/), so
// that state is produced here instead of committed. CLAUDE_CONFIG_DIR always
// points into the copy, so the real ~/.claude is never touched.

import { execFileSync } from "node:child_process";

const config = process.env.CLAUDE_CONFIG_DIR;
if (!config) throw new Error("CLAUDE_CONFIG_DIR is not set");
const market = `${config}-marketplace`;
const env = { ...process.env, CLAUDE_CONFIG_DIR: config };
const cli = (...args) => execFileSync("claude", args, { env, stdio: "pipe" });

cli("plugin", "marketplace", "add", market);
cli("plugin", "install", "kit@fixture-mkt", "--scope", "user");
cli("plugin", "install", "off-kit@fixture-mkt", "--scope", "user");
cli("plugin", "disable", "off-kit@fixture-mkt", "--scope", "user");
