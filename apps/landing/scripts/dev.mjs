// `next dev` on the checkout's landing port: 4000 in the main checkout, the
// worktree's own in a worktree (../../../scripts/checkout.mjs), so both can run
// at once. AGENTPOV_LANDING_PORT overrides it; extra args go to `next dev`.

import { spawn } from "node:child_process";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

import { checkoutInfo } from "../../../scripts/checkout.mjs";

const appDir = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const require = createRequire(join(appDir, "package.json"));
const nextPkg = require.resolve("next/package.json");
const nextBin = join(dirname(nextPkg), JSON.parse(readFileSync(nextPkg, "utf8")).bin.next);

const port = process.env.AGENTPOV_LANDING_PORT || String(checkoutInfo(appDir).landingPort);
const child = spawn(process.execPath, [nextBin, "dev", "--port", port, ...process.argv.slice(2)], { cwd: appDir, stdio: "inherit" });
for (const signal of ["SIGINT", "SIGTERM", "SIGHUP"]) process.on(signal, () => child.kill(signal));
child.on("exit", (code, signal) => process.exit(code ?? (signal ? 1 : 0)));
