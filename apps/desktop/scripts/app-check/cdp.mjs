// A tiny Chrome DevTools Protocol client for app-check: one page target, its
// console and exceptions collected, and `run(fn, ...args)` to call a function
// in the renderer with the DOM helpers (./dom.mjs) installed as `window.__ac`.
// Node's built-in WebSocket and fetch only.

import { installDomHelpers } from "./dom.mjs";

const sleep = (ms) => new Promise((done) => setTimeout(done, ms));

/** The page target served from `pageOrigin`, polled until it shows up or `timeoutMs` passes. */
export async function findPage(debugPort, pageOrigin, timeoutMs) {
  const deadline = Date.now() + timeoutMs;
  let last = "no answer";
  while (Date.now() < deadline) {
    try {
      const list = await (await fetch(`http://127.0.0.1:${debugPort}/json/list`)).json();
      const page = list.find((target) => target.type === "page" && target.url.startsWith(pageOrigin));
      if (page) return page;
      last = `targets: ${list.map((target) => `${target.type} ${target.url}`).join(", ") || "none"}`;
    } catch (error) {
      last = error.message;
    }
    await sleep(500);
  }
  throw new Error(`no renderer page from ${pageOrigin} on debug port ${debugPort} after ${timeoutMs / 1000}s (${last})`);
}

export async function connect(page) {
  const ws = new WebSocket(page.webSocketDebuggerUrl);
  let nextId = 0;
  const pending = new Map();
  /** Renderer console errors, warnings and uncaught exceptions, in order. */
  const problems = [];
  let closed = false;

  ws.onmessage = (event) => {
    const msg = JSON.parse(event.data);
    if (msg.id && pending.has(msg.id)) {
      const { resolve, reject } = pending.get(msg.id);
      pending.delete(msg.id);
      if (msg.error) reject(new Error(JSON.stringify(msg.error)));
      else resolve(msg.result);
      return;
    }
    if (msg.method === "Runtime.consoleAPICalled" && (msg.params.type === "error" || msg.params.type === "assert")) {
      const text = msg.params.args.map((arg) => arg.value ?? arg.description ?? arg.type).join(" ");
      problems.push(`console.${msg.params.type}: ${text}`);
    } else if (msg.method === "Runtime.exceptionThrown") {
      const details = msg.params.exceptionDetails;
      problems.push(`exception: ${details.exception?.description ?? details.text}`);
    } else if (msg.method === "Log.entryAdded" && msg.params.entry.level === "error") {
      problems.push(`log.error: ${msg.params.entry.text} ${msg.params.entry.url ?? ""}`.trim());
    }
  };
  ws.onclose = () => {
    closed = true;
    for (const { reject } of pending.values()) reject(new Error("CDP connection closed"));
    pending.clear();
  };
  await new Promise((resolve, reject) => {
    ws.onopen = resolve;
    ws.onerror = () => reject(new Error(`could not open ${page.webSocketDebuggerUrl}`));
  });

  const send = (method, params = {}) =>
    new Promise((resolve, reject) => {
      if (closed) return reject(new Error("CDP connection closed"));
      const id = ++nextId;
      pending.set(id, { resolve, reject });
      ws.send(JSON.stringify({ id, method, params }));
    });

  /** Evaluates an expression in the page, awaiting promises; throws on a page exception. */
  async function evaluate(expression) {
    const result = await send("Runtime.evaluate", { expression, awaitPromise: true, returnByValue: true });
    if (result.exceptionDetails) {
      const details = result.exceptionDetails;
      throw new Error(`in page: ${details.exception?.description ?? details.text}`);
    }
    return result.result.value;
  }

  /**
   * Calls `fn(ac, ...args)` in the page, `ac` being the DOM helpers. `fn` is
   * serialized, so it can only use its arguments and page globals.
   */
  async function run(fn, ...args) {
    const json = JSON.stringify(args);
    return evaluate(
      `(async () => { if (!window.__ac) (${installDomHelpers})(); return (${fn})(window.__ac, ...${json}); })()`,
    );
  }

  return {
    send,
    evaluate,
    run,
    problems,
    async enable() {
      await send("Runtime.enable");
      await send("Log.enable");
      await send("Page.enable");
    },
    /** Reloads the page and waits until the document has loaded again. */
    async reload(timeoutMs = 30_000) {
      await send("Page.reload", { ignoreCache: true });
      const deadline = Date.now() + timeoutMs;
      await sleep(300);
      while (Date.now() < deadline) {
        try {
          if ((await evaluate("document.readyState")) === "complete") return;
        } catch {
          // Mid-navigation.
        }
        await sleep(200);
      }
      throw new Error("page did not finish reloading");
    },
    close() {
      if (!closed) ws.close();
    },
  };
}
