// DOM helpers app-check runs inside the renderer. `installDomHelpers` is
// serialized with Function.prototype.toString and evaluated in the page, so it
// must stay self-contained: no imports, no closures over this module.
//
// Everything is found by what a user sees or a screen reader hears: visible
// text, aria-label, title, role, and landmarks (<main>, <aside>, <section>).
// Class names are never matched, so restyling the app doesn't break checks.

export function installDomHelpers() {
  const sleep = (ms) => new Promise((done) => setTimeout(done, ms));

  const visible = (el) => {
    if (!el || !el.isConnected) return false;
    const rect = el.getBoundingClientRect();
    if (rect.width === 0 && rect.height === 0) return false;
    const style = getComputedStyle(el);
    return style.visibility !== "hidden" && style.display !== "none";
  };

  /** Polls `probe` until it returns something truthy; throws `what` after `timeoutMs`. */
  async function waitFor(probe, what, timeoutMs = 10_000) {
    const deadline = Date.now() + timeoutMs;
    let last;
    while (Date.now() < deadline) {
      try {
        last = await probe();
        if (last) return last;
      } catch (error) {
        last = error;
      }
      await sleep(100);
    }
    throw new Error(`timed out after ${timeoutMs}ms waiting for ${what}${last instanceof Error ? ` (${last.message})` : ""}`);
  }

  const norm = (text) => (text ?? "").replace(/\s+/g, " ").trim();

  /**
   * Visible elements whose own text is `text` (exact after whitespace folding,
   * or a RegExp test), innermost first: an element is skipped when one of its
   * children carries the same text.
   */
  function byText(text, root = document) {
    const test = text instanceof RegExp ? (value) => text.test(value) : (value) => value === text;
    return [...root.querySelectorAll("*")].filter(
      (el) => visible(el) && test(norm(el.textContent)) && ![...el.children].some((child) => test(norm(child.textContent))),
    );
  }

  /** The control a click on `el` lands on: its nearest button-like ancestor, or itself. */
  const control = (el) => el.closest('button, a, [role="button"], [role="menuitem"], [role="menuitemradio"], [role="treeitem"]') ?? el;

  /** The app's main content pane. */
  const main = () => document.querySelector("main");

  /** The file tree: the <aside> whose rows are buttons titled with absolute paths. */
  const fileTree = () =>
    [...document.querySelectorAll("aside")].find((el) => [...el.querySelectorAll("button[title]")].some((button) => button.title.startsWith("/"))) ?? null;

  /** The source pane: the other <aside> (a placeholder until a row is opened). */
  const sourcePane = () => [...document.querySelectorAll("aside")].find((el) => el !== fileTree()) ?? null;

  /** Picks the source pane's view mode ("rendered" or "source") when it offers one. */
  async function sourceMode(mode) {
    const group = await waitFor(() => sourcePane()?.querySelector('[role="group"][aria-label="View mode"]'), "the source pane's view mode toggle").catch((error) => {
      throw new Error(`${error.message}; source pane reads ${JSON.stringify(norm(sourcePane()?.innerText).slice(0, 160))}`);
    });
    const button = [...group.querySelectorAll("button")].find((el) => norm(el.textContent).toLowerCase() === mode);
    if (!button) throw new Error(`no "${mode}" view mode`);
    if (button.getAttribute("aria-pressed") !== "true") button.click();
    await waitFor(() => button.getAttribute("aria-pressed") === "true", `${mode} view mode`);
  }

  /** The first lines of the main pane: its header says what is shown (a folder's name and FOLDER, or a file's name). */
  const viewHead = () => (main()?.innerText ?? "").split("\n").map(norm).filter(Boolean).slice(0, 4);

  /**
   * Waits for the main pane to finish redrawing: its text differs from
   * `before` (when given), has stayed the same for 450ms, and shows no
   * "Resolving…" placeholder.
   */
  async function settle(before, what = "the main pane to settle", timeoutMs = 15_000) {
    let last = null;
    let since = 0;
    await waitFor(() => {
      const text = main()?.innerText ?? "";
      if (text !== last) {
        last = text;
        since = Date.now();
        return false;
      }
      return (before === undefined || text !== before) && !text.includes("Resolving…") && Date.now() - since >= 450;
    }, what, timeoutMs);
    return last;
  }

  /** Shows the folder itself (the tree's root row). */
  async function openFolder(folder) {
    if (viewHead().includes("FOLDER")) return;
    const before = main()?.innerText;
    (await waitFor(() => treeRow(folder), `tree row ${folder}`)).click();
    await settle(before, "the folder view");
  }

  /** Shows a file under `folder` by its relative path. */
  async function openFile(folder, rel) {
    const name = rel.split("/").pop();
    if (viewHead().includes(name)) return;
    const before = main()?.innerText;
    await selectPath(folder, rel);
    await settle(before, `the view of ${rel}`);
    if (!viewHead().includes(name)) throw new Error(`main pane shows ${JSON.stringify(viewHead())}, not ${rel}`);
  }

  /** The tallest scrollable element in `root` (itself included): where its content scrolls. */
  function scroller(root) {
    const candidates = [root, ...root.querySelectorAll("*")].filter((el) => {
      const overflow = getComputedStyle(el).overflowY;
      return (overflow === "auto" || overflow === "scroll") && el.scrollHeight > el.clientHeight + 4;
    });
    return candidates.sort((a, b) => b.scrollHeight - a.scrollHeight)[0] ?? null;
  }

  /** A <section> panel in `root` whose heading reads `title`. */
  function panel(title, root = main()) {
    return [...root.querySelectorAll("section")].find((section) => {
      const heading = section.firstElementChild;
      return heading && byText(title, heading).length > 0;
    }) ?? null;
  }

  /** The active agent's name, from the switcher's aria-label (`Agent: <name>. Switch agent`). */
  const agent = () => /^Agent: (.*)\. Switch agent$/.exec(document.querySelector('[aria-label^="Agent: "]')?.getAttribute("aria-label") ?? "")?.[1] ?? null;

  async function switchAgent(name) {
    if (agent() === name) return name;
    const findMenu = () => document.querySelector('[role="menu"][aria-label="Select agent"]');
    // The top bar can re-render under a click (right after a folder opens):
    // click the current trigger again until the menu shows.
    const menu = await waitFor(async () => {
      if (findMenu()) return findMenu();
      document.querySelector('[aria-label^="Agent: "]')?.click();
      await sleep(400);
      return findMenu();
    }, "the agent menu");
    const trigger = document.querySelector('[aria-label^="Agent: "]');
    const item = [...menu.querySelectorAll('[role="menuitemradio"]')].find((el) => byText(name, el).length > 0);
    if (!item) {
      const names = [...menu.querySelectorAll('[role="menuitemradio"]')].map((el) => norm(el.textContent)).join(" | ");
      trigger.click();
      throw new Error(`no "${name}" in the agent menu (${names})`);
    }
    const before = main()?.innerText;
    item.click();
    await waitFor(() => agent() === name, `the switcher to read ${name}`);
    await settle(before, `${name}'s view`);
    return name;
  }

  /** The file tree row for an absolute path (its title is the path). */
  const treeRow = (path) => document.querySelector(`aside button[title="${CSS.escape(path)}"]`);

  /** Selects a path in the file tree under `folder`, expanding its parent folders on the way. */
  async function selectPath(folder, rel) {
    const parts = rel.split("/").filter(Boolean);
    for (let i = 1; i < parts.length; i++) {
      const dir = `${folder}/${parts.slice(0, i).join("/")}`;
      const row = await waitFor(() => treeRow(dir), `tree row ${dir}`);
      const expand = row.parentElement?.querySelector('[aria-label="Expand"]');
      if (expand) expand.click();
    }
    const target = `${folder}/${rel}`;
    const row = await waitFor(() => treeRow(target), `tree row ${target}`);
    row.click();
    return target;
  }

  /** Opens the source pane if it is hidden. */
  async function showSource() {
    const show = document.querySelector('[aria-label="Show source pane"]');
    if (show) show.click();
    return waitFor(sourcePane, "the source pane");
  }

  /** Clicks the row in `root` showing exactly `text`, and waits for the source pane's header to change to `expectHeader` when given. */
  async function openRow(text, root, expectHeader) {
    const hits = byText(text, root);
    if (hits.length === 0) throw new Error(`no row reading "${text}"`);
    control(hits[0]).click();
    if (expectHeader) {
      await waitFor(() => norm(sourcePane()?.querySelector("header")?.textContent).includes(expectHeader), `the source pane to show ${expectHeader}`);
    }
    return hits.length;
  }

  /** Whether `el` or one of its three nearest ancestors paints a background (a highlighted row). */
  function highlighted(el, stopAt) {
    for (let node = el, depth = 0; node && node !== stopAt && depth < 4; node = node.parentElement, depth++) {
      const bg = getComputedStyle(node).backgroundColor;
      if (bg && bg !== "transparent" && !/rgba\(0, 0, 0, 0\)/.test(bg)) return bg;
    }
    return null;
  }

  /** Every attribute value and text node under `root`, to search for text that mustn't be there. */
  function allText(root) {
    const out = [root.innerText];
    for (const el of root.querySelectorAll("*")) {
      for (const attr of el.attributes) out.push(attr.value);
    }
    return out.join("\n");
  }

  window.__ac = {
    sleep, visible, waitFor, norm, byText, control, main, fileTree, sourcePane, sourceMode, viewHead, settle,
    openFolder, openFile, scroller, panel, agent, switchAgent, treeRow, selectPath, showSource, openRow, highlighted, allText,
  };
}
