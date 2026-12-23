// The checks app-check runs, in order. Each is a small named async function
// that gets the context `{ page, project, home, errors, fixture }` and returns
// `{ ok, evidence }`: whether it passed and what was observed, in one line. A
// thrown error counts as a failure with its message as the evidence.
//
// To add a check, write a function here and append it to CHECKS. Page code
// runs through `page.run((ac, ...args) => …, ...args)`, `ac` being the DOM
// helpers in ./dom.mjs; it is serialized, so pass what it needs as arguments.

/** The agents the switcher offers. */
export const AGENTS = ["Claude Code", "Codex", "Antigravity"];
/** The gallery also shows providers not offered yet. */
const GALLERY_COLUMNS = AGENTS.length + 1;

const pass = (evidence) => ({ ok: true, evidence });
const fail = (evidence) => ({ ok: false, evidence });
const short = (list, max = 3) => (list.length <= max ? list.join(" || ") : `${list.slice(0, max).join(" || ")} (+${list.length - max} more)`);

/** Renderer console errors and exceptions, and main-process error lines, since `mark`. */
function errorsSince(ctx, mark) {
  return [...ctx.errors.renderer().slice(mark.renderer).map((line) => `renderer ${line}`), ...ctx.errors.main().slice(mark.main).map((line) => `main ${line}`)];
}

async function noErrorsAtLaunch(ctx) {
  const found = errorsSince(ctx, { renderer: 0, main: 0 });
  ctx.launchMark = ctx.errors.mark();
  return found.length === 0 ? pass("no renderer console errors or exceptions, no main-process error lines") : fail(short(found));
}

async function noErrorsSwitchingProviders(ctx) {
  const mark = ctx.errors.mark();
  const seen = [];
  for (let round = 0; round < 2; round++) {
    for (const agent of [...AGENTS.slice(1), AGENTS[0]]) {
      await ctx.page.run((ac, name) => ac.switchAgent(name), agent);
      seen.push(agent);
    }
  }
  const found = errorsSince(ctx, mark);
  return found.length === 0 ? pass(`switched ${seen.length} times (${seen.slice(0, 4).join(" → ")}, twice), no errors`) : fail(short(found));
}

async function viewsRender(ctx) {
  const results = [];
  const problems = [];
  for (const agent of AGENTS) {
    for (const target of ["folder", ctx.fixture.file]) {
      const seen = await ctx.page.run(
        async (ac, name, project, file) => {
          await ac.switchAgent(name);
          if (file === "folder") await ac.openFolder(project);
          else await ac.openFile(project, file);
          const main = ac.main();
          const sections = [...main.querySelectorAll("section")].filter((section) => ac.norm(section.innerText).length > 0);
          return { head: ac.viewHead(), sections: sections.length, chars: main.innerText.length };
        },
        agent,
        ctx.project,
        target,
      );
      const expected = target === "folder" ? "FOLDER" : target.split("/").pop();
      const ok = seen.head.includes(expected) && seen.sections >= 3 && seen.chars >= 300;
      results.push(`${agent}/${target === "folder" ? "folder" : "file"}: ${seen.sections} panels, ${seen.chars} chars`);
      if (!ok) problems.push(`${agent} ${target}: head ${JSON.stringify(seen.head)}, ${seen.sections} panels, ${seen.chars} chars`);
    }
  }
  return problems.length === 0 ? pass(short(results, 8)) : fail(short(problems));
}

async function claudeRuleScroll(ctx) {
  const [first, second] = ctx.fixture.scrollRules;
  const notes = [];
  for (const mode of ["rendered", "source"]) {
    const seen = await ctx.page.run(
      async (ac, project, file, first, second, neighbour, mode) => {
        await ac.switchAgent("Claude Code");
        await ac.openFile(project, file);
        await ac.showSource();
        const panel = ac.panel("Permissions");
        if (!panel) throw new Error("no Permissions panel");
        await ac.openRow(first, panel, "settings.json");
        await ac.sourceMode(mode);
        await ac.openRow(first, panel, "settings.json");
        await ac.sleep(400);
        const measure = () => {
          const pane = ac.sourcePane();
          const scroller = ac.scroller(pane);
          if (!scroller) return { error: "the source pane doesn't scroll" };
          const box = scroller.getBoundingClientRect();
          const row = (text) => {
            const hit = [...scroller.querySelectorAll("*")].find((el) => el.children.length === 0 && el.textContent.includes(text) && ac.visible(el));
            if (!hit) return null;
            const rect = hit.getBoundingClientRect();
            return { top: Math.round(rect.top - box.top), inView: rect.bottom > box.top && rect.top < box.bottom, highlight: ac.highlighted(hit, scroller) };
          };
          // The padding rule just before the second one: in view with it, never highlighted.
          return { scrollTop: Math.round(scroller.scrollTop), scrollHeight: scroller.scrollHeight, clientHeight: scroller.clientHeight, first: row(first), second: row(second), neighbour: row(neighbour) };
        };
        const afterFirst = measure();
        await ac.openRow(second, panel);
        await ac.waitFor(() => {
          const now = measure();
          return now.second?.inView && now.scrollTop !== afterFirst.scrollTop;
        }, "the source pane to scroll to the second rule", 5_000).catch(() => null);
        const now = measure();
        await ac.sleep(1000);
        const later = measure();
        await ac.sourceMode("rendered");
        return { afterFirst, now, later };
      },
      ctx.project,
      ctx.fixture.file,
      first,
      second,
      ctx.fixture.scrollNeighbour,
      mode,
    );
    const { afterFirst, now, later } = seen;
    if (now.error || later.error) return fail(`${mode}: ${now.error ?? later.error}`);
    const problems = [];
    if (!afterFirst.first?.inView) problems.push(`after the first click ${first} isn't in view`);
    if (later.scrollHeight - later.clientHeight < 2000) problems.push(`only ${later.scrollHeight - later.clientHeight}px to scroll, padding too small`);
    for (const [when, state] of [["now", now], ["after 1s", later]]) {
      if (!state.second?.inView) problems.push(`${when}: ${second} not in view (scrollTop ${state.scrollTop}, row at ${state.second?.top ?? "missing"})`);
      else if (!state.second.highlight) problems.push(`${when}: ${second} in view but not highlighted`);
      if (!state.neighbour) problems.push(`${when}: ${ctx.fixture.scrollNeighbour} not found beside ${second}`);
      else if (state.neighbour.highlight) problems.push(`${when}: ${ctx.fixture.scrollNeighbour} highlighted too (${state.neighbour.highlight}), so "highlighted" means nothing`);
      if (state.first?.inView) problems.push(`${when}: ${first} still in view`);
      if (state.scrollTop - afterFirst.scrollTop < 1000) problems.push(`${when}: scrollTop ${afterFirst.scrollTop} → ${state.scrollTop}`);
    }
    if (problems.length > 0) return fail(`${mode} view: ${problems.join("; ")}`);
    notes.push(`${mode}: scrollTop ${afterFirst.scrollTop} → ${now.scrollTop} → ${later.scrollTop} after 1s, highlighted row at ${later.second.top}px of ${later.clientHeight}px`);
  }
  return pass(notes.join("; "));
}

/**
 * Runs `read(ac, id, ...args)` in the page while the gallery shows provider
 * `id` for the folder ("folder") or a file: how to check a provider the
 * switcher doesn't offer yet.
 */
async function readGalleryColumn(ctx, id, target, read, ...args) {
  await ctx.page.run(
    async (ac, project, file, id) => {
      if (file === "folder") await ac.openFolder(project);
      else await ac.openFile(project, file);
      window.location.hash = "#gallery";
      await ac.waitFor(
        () => document.querySelector(`[data-gallery-column="${id}"][data-gallery-state="ready"]`),
        `the ${id} gallery column`,
      );
    },
    ctx.project,
    target,
    id,
  );
  try {
    return await ctx.page.run(read, id, ...args);
  } finally {
    await ctx.page.run(async (ac) => {
      document.querySelector("[data-gallery-close]")?.click();
      await ac.waitFor(() => !document.querySelector("[data-gallery]"), "the gallery to close");
    });
  }
}

async function flatHooksShowCommands(ctx) {
  const notes = [];
  const problems = [];
  const readHooks = (ac, id, commands) => {
    const panel = ac.panel("Hooks", document.querySelector(`[data-gallery-column="${id}"]`));
    return panel ? commands.filter((command) => ac.byText(command, panel).length > 0) : null;
  };
  const inSwitcher = async (ac, name, project, commands) => {
    await ac.switchAgent(name);
    await ac.openFolder(project);
    const panel = ac.panel("Hooks");
    return panel ? commands.filter((command) => ac.byText(command, panel).length > 0) : null;
  };
  const agy = ctx.fixture.antigravityHookCommands;
  const grok = ctx.fixture.grokHookCommands;
  for (const [agent, commands, shown] of [
    ["Antigravity", agy, await ctx.page.run(inSwitcher, "Antigravity", ctx.project, agy)],
    ["Grok Build", grok, await readGalleryColumn(ctx, "grok-build", "folder", readHooks, grok)],
  ]) {
    if (shown === null) problems.push(`${agent}: no Hooks panel`);
    else if (shown.length !== commands.length) problems.push(`${agent}: Hooks shows ${shown.length}/${commands.length} (${commands.filter((c) => !shown.includes(c)).join(", ")} missing)`);
    else notes.push(`${agent}: ${shown.join(", ")}`);
  }
  return problems.length === 0 ? pass(notes.join("; ")) : fail(problems.join("; "));
}

async function malformedClaudeHookHidden(ctx) {
  const sentinels = [ctx.fixture.malformedHookCommand, ctx.fixture.malformedHookMatcher];
  const seen = [];
  for (const target of ["folder", ctx.fixture.file]) {
    const found = await ctx.page.run(
      async (ac, project, file, sentinels) => {
        await ac.switchAgent("Claude Code");
        if (file === "folder") await ac.openFolder(project);
        else await ac.openFile(project, file);
        const panel = ac.panel("Hooks");
        const rows = panel ? panel.querySelectorAll("button").length : -1;
        const text = ac.allText(ac.main());
        return { rows, shown: sentinels.filter((sentinel) => text.includes(sentinel)) };
      },
      ctx.project,
      target,
      sentinels,
    );
    const where = target === "folder" ? "folder" : "file";
    if (found.shown.length > 0) return fail(`the ${where} view shows the malformed group: ${found.shown.join(", ")}`);
    seen.push(`${where} view: ${found.rows} hook rows, none with its matcher or command`);
  }
  return pass(seen.join("; "));
}

async function disabledMcpServer(ctx) {
  const probe = (agent, server, file) =>
    ctx.page.run(
      async (ac, agent, project, server, file) => {
        await ac.switchAgent(agent);
        await ac.openFolder(project);
        await ac.showSource();
        const panel = ac.panel("MCP servers");
        if (!panel) throw new Error(`${agent}: no MCP servers panel`);
        const hit = ac.byText(server, panel)[0];
        if (!hit) throw new Error(`${agent}: no ${server} row`);
        const row = ac.control(hit);
        const rowBadge = ac.byText(/^disabled$/i, row).length > 0;
        await ac.openRow(server, panel, file);
        await ac.sourceMode("rendered");
        const name = await ac.waitFor(() => ac.byText(server, ac.sourcePane())[0], `${server} in the source pane`);
        const line = name.parentElement;
        return {
          rowBadge,
          strike: getComputedStyle(name).textDecorationLine,
          cardBadge: ac.byText(/^disabled$/i, line).length > 0,
          source: ac.norm(ac.sourcePane().querySelector("header")?.textContent),
        };
      },
      agent,
      ctx.project,
      server,
      file,
    );
  const agy = await probe("Antigravity", ctx.fixture.antigravityDisabledServer, "mcp_config.json");
  const claude = await probe("Claude Code", ctx.fixture.claudeDisabledKeyServer, ".mcp.json");
  const problems = [];
  if (!agy.strike.includes("line-through")) problems.push(`Antigravity ${ctx.fixture.antigravityDisabledServer} not struck through (${agy.strike})`);
  if (!agy.cardBadge) problems.push(`Antigravity ${ctx.fixture.antigravityDisabledServer} has no "disabled" badge in the source pane`);
  if (!agy.rowBadge) problems.push(`Antigravity ${ctx.fixture.antigravityDisabledServer} row has no "disabled" badge`);
  if (claude.strike.includes("line-through")) problems.push(`Claude ${ctx.fixture.claudeDisabledKeyServer} struck through`);
  if (claude.cardBadge || claude.rowBadge) problems.push(`Claude ${ctx.fixture.claudeDisabledKeyServer} shows a "disabled" badge`);
  const evidence = `Antigravity ${ctx.fixture.antigravityDisabledServer}: ${agy.strike}, badge in row ${agy.rowBadge} and card ${agy.cardBadge}; Claude ${ctx.fixture.claudeDisabledKeyServer}: ${claude.strike}, badge ${claude.rowBadge || claude.cardBadge}`;
  return problems.length === 0 ? pass(evidence) : fail(problems.join("; "));
}

async function grokUserDenyBeatsProjectAllow(ctx) {
  const verdict = await readGalleryColumn(ctx, "grok-build", ctx.fixture.file, (ac, id) => {
    const panel = ac.panel("Permissions", document.querySelector(`[data-gallery-column="${id}"]`));
    if (!panel) throw new Error("no Permissions panel");
    // A verdict row: a decision badge, then the tool name on its own.
    const call = ac.byText("Read", panel).find((el) => el.previousElementSibling && /^(ALLOW|ASK|DENY)$/.test(ac.norm(el.previousElementSibling.textContent)));
    if (!call) return { decision: null, text: ac.norm(panel.innerText).slice(0, 200) };
    return { decision: ac.norm(call.previousElementSibling.textContent), text: ac.norm(call.parentElement.innerText) };
  });
  if (verdict.decision === "DENY") return pass(`Read verdict for ${ctx.fixture.file}: ${verdict.text}`);
  return fail(`Read verdict ${verdict.decision ?? "not found"}: ${verdict.text}`);
}

/**
 * The dev-only gallery (`#gallery`) shows every provider's screen side by
 * side for the folder and for a file, then closes again.
 */
async function galleryShowsEveryScreen(ctx) {
  const results = [];
  const problems = [];
  for (const target of ["folder", ctx.fixture.file]) {
    const seen = await ctx.page.run(
      async (ac, project, file) => {
        if (file === "folder") await ac.openFolder(project);
        else await ac.openFile(project, file);
        window.location.hash = "#gallery";
        const gallery = await ac.waitFor(() => document.querySelector("[data-gallery]"), "the gallery");
        const columns = () => [...gallery.querySelectorAll("[data-gallery-column]")];
        await ac.waitFor(
          () => columns().length > 0 && columns().every((column) => column.dataset.galleryState !== "loading"),
          "every gallery column to resolve",
        );
        const found = columns().map((column) => ({
          id: column.dataset.galleryColumn,
          state: column.dataset.galleryState,
          sections: [...column.querySelectorAll("section")].filter((section) => ac.norm(section.innerText).length > 0).length,
          chars: column.innerText.length,
        }));
        gallery.querySelector("[data-gallery-close]").click();
        await ac.waitFor(() => !document.querySelector("[data-gallery]"), "the gallery to close");
        return { found, hash: window.location.hash };
      },
      ctx.project,
      target,
    );
    const label = target === "folder" ? "folder" : "file";
    results.push(`${label}: ${seen.found.map((c) => `${c.id} ${c.sections} panels`).join(", ")}`);
    if (seen.found.length !== GALLERY_COLUMNS) problems.push(`${label}: ${seen.found.length} columns, expected ${GALLERY_COLUMNS}`);
    for (const column of seen.found) {
      if (column.state !== "ready" || column.sections < 3 || column.chars < 300) {
        problems.push(`${label} ${column.id}: ${column.state}, ${column.sections} panels, ${column.chars} chars`);
      }
    }
    if (seen.hash !== "") problems.push(`${label}: hash ${JSON.stringify(seen.hash)} after closing`);
  }
  return problems.length === 0 ? pass(short(results, 2)) : fail(short(problems));
}

/**
 * Codex setting rows (`<badge> <key> <value> <source path>`) keep their value
 * readable when the row is narrow: at 1200×1000 and 1000×1000 with the source
 * pane open and every <details> expanded, each row whose value has text gives
 * its text more than 0px and at least min(its natural width, 40% of the row)
 * (1px slack for subpixel rounding). A setting row is a row with a layer badge
 * whose title's first line is `<key>: <value>` and which shows both as text;
 * the MCP field-source rows carry no value, so there is nothing to keep.
 */
async function codexSettingValuesVisible(ctx) {
  const notes = [];
  const problems = [];
  try {
    for (const width of [1200, 1000]) {
      await ctx.page.send("Emulation.setDeviceMetricsOverride", { width, height: 1000, deviceScaleFactor: 1, mobile: false });
      const seen = await ctx.page.run(
        async (ac, project) => {
          await ac.switchAgent("Codex");
          await ac.openFolder(project);
          await ac.showSource();
          for (const details of ac.main().querySelectorAll("details")) details.open = true;
          await ac.sleep(500);
          const textWidth = (el) => {
            const range = document.createRange();
            range.selectNodeContents(el);
            return range.getBoundingClientRect().width;
          };
          // A setting row: a row with a layer badge, titled `<key>: <value>`
          // on its first line, showing the key and the value as text.
          const leaf = (row, text, not) => [...row.querySelectorAll("span")].find((el) => el !== not && el.children.length === 0 && ac.norm(el.textContent) === text);
          const rows = [];
          for (const row of ac.main().querySelectorAll("button, div")) {
            if (!row.querySelector(':scope > [data-slot="badge"]') || !ac.visible(row)) continue;
            const line = (row.getAttribute("title") ?? "").split("\n")[0];
            const at = line.indexOf(": ");
            if (at <= 0) continue;
            const key = leaf(row, line.slice(0, at));
            const value = key && line.slice(at + 2) ? leaf(row, line.slice(at + 2), key) : null;
            if (!value) continue;
            rows.push({
              key: line.slice(0, at),
              row: row.getBoundingClientRect().width,
              // The value's content box: what its text has to show in.
              value: value.getBoundingClientRect().width - parseFloat(getComputedStyle(value).paddingLeft) - parseFloat(getComputedStyle(value).paddingRight),
              natural: textWidth(value),
            });
          }
          return {
            viewport: window.innerWidth,
            rows,
          };
        },
        ctx.project,
      );
      if (seen.viewport !== width) problems.push(`viewport ${seen.viewport}px, wanted ${width}px`);
      if (seen.rows.length === 0) problems.push(`${width}px: no Codex setting rows found`);
      const bad = seen.rows.filter((r) => r.value <= 0 || r.value < Math.min(r.natural, 0.4 * r.row) - 1);
      for (const r of bad) problems.push(`${width}px: ${r.key} value ${Math.round(r.value)}px of ${Math.round(r.natural)}px in a ${Math.round(r.row)}px row`);
      const rows = [...new Map(seen.rows.map((r) => [r.key, `${r.key} ${Math.round(r.value)}/${Math.round(r.natural)}px`])).values()];
      notes.push(`${width}px (rows ${Math.round(seen.rows[0]?.row ?? 0)}px, value/natural): ${rows.join(", ")}`);
    }
  } finally {
    await ctx.page.send("Emulation.clearDeviceMetricsOverride");
  }
  return problems.length === 0 ? pass(notes.join("; ")) : fail(short(problems, 6));
}

async function noErrorsDuringChecks(ctx) {
  const found = errorsSince(ctx, ctx.launchMark ?? { renderer: 0, main: 0 });
  return found.length === 0 ? pass("none after launch") : fail(short(found));
}

/** The checks, in the order they run. */
export const CHECKS = [
  ["no errors at launch", noErrorsAtLaunch],
  ["no errors switching providers twice", noErrorsSwitchingProviders],
  ["every provider renders the folder and the file", viewsRender],
  ["Claude: second permission rule click scrolls the source pane", claudeRuleScroll],
  ["flat-form hooks show their commands", flatHooksShowCommands],
  ["malformed Claude hook group shows nowhere", malformedClaudeHookHidden],
  ["MCP disabled: struck for Antigravity, not for Claude", disabledMcpServer],
  ["Grok: user deny beats project allow for Read", grokUserDenyBeatsProjectAllow],
  ["dev gallery shows every screen side by side", galleryShowsEveryScreen],
  ["Codex: setting values stay visible in narrow rows", codexSettingValuesVisible],
  ["no errors during the checks", noErrorsDuringChecks],
];
