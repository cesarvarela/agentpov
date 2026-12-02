"use client";

import { AGENTS, LogoIcon } from "@agentpov/ui";

interface TreeNode {
  id: string;
  name: string;
  depth: number;
  kind: "dir" | "file";
  open?: boolean;
  dot?: "orange" | "muted";
  deny?: boolean;
}

const TREE_BASE: TreeNode[] = [
  { id: ".claude", name: ".claude/", depth: 0, kind: "dir", dot: "orange" },
  { id: "src", name: "src/", depth: 0, kind: "dir", open: true },
  { id: "src/api", name: "api/", depth: 1, kind: "dir", open: true, dot: "orange" },
  { id: "payments.ts", name: "payments.ts", depth: 2, kind: "file" },
  { id: "webhooks.ts", name: "webhooks.ts", depth: 2, kind: "file" },
  { id: "src/api/CLAUDE.md", name: "CLAUDE.md", depth: 2, kind: "file", dot: "orange" },
  { id: "src/db", name: "db/", depth: 1, kind: "dir" },
  { id: ".env", name: ".env", depth: 0, kind: "file", deny: true },
  { id: ".mcp.json", name: ".mcp.json", depth: 0, kind: "file", dot: "muted" },
  { id: "CLAUDE.md", name: "CLAUDE.md", depth: 0, kind: "file", dot: "orange" },
];

function MiniTree({
  selectedId,
  compact = false,
}: {
  selectedId: string;
  compact?: boolean;
}) {
  return (
    <aside
      className={`border-om-border bg-om-panel/70 flex shrink-0 flex-col border-r py-2.5 ${
        compact ? "hidden w-[168px] md:flex" : "hidden w-[200px] sm:flex"
      }`}
    >
      <div className="mb-1.5 flex items-center justify-between px-3">
        <span className="text-om-muted font-mono text-[10px] font-semibold tracking-wider uppercase">
          shop-api
        </span>
        <span className="text-om-muted/70 font-mono text-[10px]">48 nodes</span>
      </div>

      <div className="flex flex-1 flex-col font-mono text-[11px]">
        {TREE_BASE.map((node) => {
          const isSelected = node.id === selectedId;
          return (
            <div
              key={node.id}
              style={{ paddingLeft: 12 + node.depth * 12 }}
              className={`flex h-6 items-center gap-1.5 pr-2.5 ${
                isSelected ? "om-prism-row-active text-om-amber font-medium" : ""
              }`}
            >
              <span
                className={`text-[9px] ${
                  node.kind === "dir"
                    ? "text-om-muted"
                    : "opacity-0 select-none"
                }`}
              >
                {node.open ? "▾" : "▸"}
              </span>
              <span
                className={`min-w-0 flex-1 truncate ${
                  isSelected
                    ? "text-om-amber"
                    : node.deny
                      ? "text-om-deny"
                      : node.kind === "dir" || node.dot
                        ? "text-om-text"
                        : "text-om-muted"
                }`}
              >
                {node.name}
              </span>
              {node.deny ? (
                <span className="bg-om-deny-bg border-om-deny-border text-om-deny rounded-full border px-1.5 py-px text-[9px]">
                  deny
                </span>
              ) : null}
              {node.dot === "orange" ? (
                <span className="bg-om-orange size-1.5 shrink-0 rounded-full" />
              ) : node.dot === "muted" ? (
                <span className="bg-om-muted/70 size-1.5 shrink-0 rounded-full" />
              ) : null}
            </div>
          );
        })}
      </div>

      <div className="border-om-border/70 text-om-muted/80 mt-auto flex flex-col gap-1 border-t px-3 pt-2 text-[10px]">
        <span className="flex items-center gap-1.5">
          <span className="bg-om-orange size-1.5 rounded-full" />
          carries instructions
        </span>
        <span className="flex items-center gap-1.5">
          <span className="bg-om-muted/70 size-1.5 rounded-full" />
          declares MCP servers
        </span>
      </div>
    </aside>
  );
}

function LayerBadge({ label }: { label: string }) {
  return (
    <span className="border-om-border text-om-muted inline-flex w-[58px] shrink-0 justify-center rounded-[4px] border px-1 py-px font-mono text-[9px] tracking-wide uppercase">
      {label}
    </span>
  );
}

function LoadDot({ mode }: { mode: "always" | "on-read" | "on-demand" }) {
  if (mode === "always") {
    return (
      <span
        title="Always loaded"
        className="bg-om-teal size-2 shrink-0 rounded-full"
      />
    );
  }
  if (mode === "on-read") {
    return (
      <span
        title="Loaded on read"
        className="border-om-violet relative size-2 shrink-0 overflow-hidden rounded-full border"
      >
        <span className="bg-om-violet absolute inset-y-0 left-0 w-1/2" />
      </span>
    );
  }
  return (
    <span
      title="Recalled on demand"
      className="border-om-violet size-2 shrink-0 rounded-full border border-dashed"
    />
  );
}

function StepOpenProject() {
  return (
    <div className="relative flex flex-1 overflow-hidden">
      <MiniTree selectedId="src" />

      <div className="flex min-w-0 flex-1 flex-col gap-3 p-4 opacity-50">
        <div className="flex items-center gap-2">
          <span className="font-mono text-sm font-semibold">shop-api</span>
          <span className="border-om-amber-border bg-om-amber-bg text-om-amber rounded-[4px] border px-1.5 py-0.5 font-mono text-[9px] uppercase">
            folder
          </span>
        </div>

        <div className="border-om-border bg-om-panel rounded-lg border">
          <div className="border-om-border flex items-center justify-between border-b px-3 py-2 text-xs font-medium">
            <span>Instructions</span>
            <span className="text-om-muted font-mono text-[10px]">
              3 entries
            </span>
          </div>
          <div className="divide-om-border/60 divide-y font-mono text-[11px]">
            <div className="flex items-center gap-2.5 px-3 py-2">
              <LayerBadge label="user" />
              <LoadDot mode="always" />
              <span className="truncate">~/.claude/CLAUDE.md</span>
              <span className="text-om-muted ml-auto text-[10px]">0.8 KB</span>
            </div>
            <div className="flex items-center gap-2.5 px-3 py-2">
              <LayerBadge label="project" />
              <LoadDot mode="always" />
              <span className="truncate">CLAUDE.md</span>
              <span className="text-om-muted ml-auto text-[10px]">1.4 KB</span>
            </div>
          </div>
        </div>

        <div className="border-om-border bg-om-panel rounded-lg border">
          <div className="border-om-border flex items-center justify-between border-b px-3 py-2 text-xs font-medium">
            <span>Memory</span>
            <span className="text-om-muted font-mono text-[10px]">
              4 entries
            </span>
          </div>
          <div className="divide-om-border/60 divide-y font-mono text-[11px]">
            <div className="flex items-center gap-2.5 px-3 py-2">
              <LayerBadge label="user" />
              <LoadDot mode="always" />
              <span className="truncate">MEMORY.md</span>
            </div>
            <div className="flex items-center gap-2.5 px-3 py-2">
              <LayerBadge label="user" />
              <LoadDot mode="on-demand" />
              <span className="text-om-muted truncate">
                deploy-conventions.md
              </span>
            </div>
          </div>
        </div>
      </div>

      {/* Floating Project Switcher dropdown anchored beneath the project breadcrumb */}
      <div className="border-om-border bg-om-panel absolute top-2 left-3 z-10 w-[268px] rounded-xl border p-1.5 shadow-2xl shadow-black/70 sm:left-[248px]">
        <div className="text-om-muted truncate px-2.5 py-1 font-mono text-[10px]">
          ~/projects/acme/shop-api
        </div>
        <div className="bg-om-border mb-1 h-px" />
        <div className="bg-om-raised flex items-center justify-between rounded-md px-2.5 py-1.5 text-xs">
          <span className="text-om-text font-medium">Open folder…</span>
          <kbd className="text-om-muted font-mono text-[10px]">⌘O</kbd>
        </div>
        <div className="flex items-center justify-between rounded-md px-2.5 py-1.5 text-xs">
          <span className="text-om-text">Open over SSH…</span>
          <kbd className="text-om-muted font-mono text-[10px]">⇧⌘O</kbd>
        </div>
        <div className="bg-om-border my-1.5 h-px" />
        <div className="text-om-muted px-2.5 pb-1 font-mono text-[9px] tracking-wider uppercase">
          Recent
        </div>
        <div className="flex items-center justify-between rounded-md px-2.5 py-1.5 font-mono text-[11px]">
          <span className="text-om-text truncate">~/projects/acme/web</span>
        </div>
        <div className="flex items-center justify-between gap-2 rounded-md px-2.5 py-1.5 font-mono text-[11px]">
          <span className="text-om-muted truncate">/srv/payments-worker</span>
          <span className="border-om-teal-border bg-om-teal-bg text-om-teal shrink-0 rounded-[4px] border px-1.5 py-px text-[9px]">
            prod-ssh
          </span>
        </div>
      </div>
    </div>
  );
}

function StepSelectFile() {
  return (
    <div className="flex flex-1 overflow-hidden">
      <MiniTree selectedId="payments.ts" />

      <div className="flex min-w-0 flex-1 flex-col gap-3 overflow-hidden p-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 font-mono text-sm">
            <span className="text-om-muted">src/api/</span>
            <span className="text-om-text font-semibold">payments.ts</span>
          </div>
          <div className="text-om-muted flex items-center gap-3 text-[10px]">
            <span className="inline-flex items-center gap-1">
              <LoadDot mode="always" /> always
            </span>
            <span className="inline-flex items-center gap-1">
              <LoadDot mode="on-read" /> on read
            </span>
          </div>
        </div>

        {/* Instructions card */}
        <div className="border-om-border bg-om-panel rounded-lg border">
          <div className="border-om-border flex items-center justify-between border-b px-3 py-1.5 text-xs font-medium">
            <span>Instructions</span>
            <span className="text-om-muted font-mono text-[10px]">
              3 entries · lowest precedence first
            </span>
          </div>
          <div className="divide-om-border/60 divide-y font-mono text-[11px]">
            <div className="flex items-center gap-2.5 px-3 py-2">
              <LayerBadge label="user" />
              <LoadDot mode="always" />
              <span className="truncate">~/.claude/CLAUDE.md</span>
              <span className="text-om-muted ml-auto text-[10px]">0.8 KB</span>
            </div>
            <div className="flex items-center gap-2.5 px-3 py-2">
              <LayerBadge label="project" />
              <LoadDot mode="always" />
              <span className="truncate">CLAUDE.md</span>
              <span className="text-om-muted ml-auto text-[10px]">1.4 KB</span>
            </div>
            <div className="flex items-center gap-2.5 px-3 py-2">
              <LayerBadge label="dir" />
              <LoadDot mode="on-read" />
              <span className="truncate">src/api/CLAUDE.md</span>
              <span className="text-om-muted ml-auto text-[10px]">0.5 KB</span>
            </div>
          </div>
        </div>

        {/* Permissions card */}
        <div className="border-om-border bg-om-panel rounded-lg border">
          <div className="border-om-border flex items-center justify-between border-b px-3 py-1.5 text-xs font-medium">
            <span>Effective permissions</span>
            <span className="text-om-muted font-mono text-[10px]">
              3 rules match
            </span>
          </div>
          <div className="divide-om-border/60 divide-y font-mono text-[11px]">
            <div className="flex items-center gap-2.5 px-3 py-1.5">
              <span className="bg-om-allow-bg border-om-allow-border text-om-allow w-[48px] shrink-0 rounded-full border py-px text-center text-[9px] uppercase">
                allow
              </span>
              <span className="truncate">Read(src/**)</span>
              <span className="text-om-muted ml-auto text-[10px]">project</span>
            </div>
            <div className="flex items-center gap-2.5 px-3 py-1.5">
              <span className="border-om-border text-om-muted w-[48px] shrink-0 rounded-full border py-px text-center text-[9px] uppercase">
                ask
              </span>
              <span className="text-om-muted truncate">
                Edit(src/api/payments.ts)
              </span>
              <span className="text-om-muted ml-auto text-[10px]">local</span>
            </div>
            <div className="flex items-center gap-2.5 px-3 py-1.5">
              <span className="bg-om-deny-bg border-om-deny-border text-om-deny w-[48px] shrink-0 rounded-full border py-px text-center text-[9px] uppercase">
                deny
              </span>
              <span className="truncate">Bash(curl *)</span>
              <span className="text-om-muted ml-auto text-[10px]">managed</span>
            </div>
          </div>
        </div>

        {/* Hooks row */}
        <div className="border-om-border bg-om-panel flex items-center justify-between rounded-lg border px-3 py-2 text-xs">
          <div className="flex items-center gap-2.5">
            <span className="font-medium">Hooks</span>
            <span className="border-om-border bg-om-bg text-om-muted rounded-[4px] border px-1.5 py-0.5 font-mono text-[10px]">
              PostToolUse
            </span>
            <span className="text-om-text font-mono text-[11px]">
              pnpm lint --fix
            </span>
          </div>
          <span className="text-om-muted font-mono text-[10px]">project</span>
        </div>
      </div>
    </div>
  );
}

function StepReadSource() {
  return (
    <div className="flex flex-1 overflow-hidden">
      <MiniTree selectedId="payments.ts" compact />

      {/* Center pane with active row linked to Source Pane */}
      <div className="flex min-w-0 flex-1 flex-col gap-3 p-4">
        <div className="font-mono text-xs">
          <span className="text-om-muted">src/api/</span>
          <span className="text-om-text font-semibold">payments.ts</span>
        </div>

        <div className="border-om-border bg-om-panel overflow-hidden rounded-lg border">
          <div className="border-om-border border-b px-3 py-1.5 text-xs font-medium">
            Instructions
          </div>
          <div className="divide-om-border/60 divide-y font-mono text-[11px]">
            <div className="flex items-center gap-2 px-3 py-2">
              <LayerBadge label="user" />
              <LoadDot mode="always" />
              <span className="text-om-muted truncate">~/.claude/CLAUDE.md</span>
            </div>
            <div className="om-prism-row-active flex items-center gap-2 px-3 py-2">
              <LayerBadge label="dir" />
              <LoadDot mode="on-read" />
              <span className="text-om-text truncate font-medium">
                src/api/CLAUDE.md
              </span>
            </div>
            <div className="flex items-center gap-2 px-3 py-2">
              <LayerBadge label="project" />
              <LoadDot mode="always" />
              <span className="text-om-muted truncate">CLAUDE.md</span>
            </div>
          </div>
        </div>

        <div className="border-om-border bg-om-panel rounded-lg border px-3 py-2.5">
          <div className="text-om-muted mb-1.5 text-[11px] font-medium">
            Permissions
          </div>
          <div className="flex items-center gap-2 font-mono text-[11px]">
            <span className="bg-om-allow-bg border-om-allow-border text-om-allow rounded-full border px-2 py-px text-[9px] uppercase">
              allow
            </span>
            <span className="text-om-muted truncate">Read(src/**)</span>
          </div>
        </div>
      </div>

      {/* Right Source Pane with iridescent top hairline */}
      <div className="border-om-border bg-om-panel relative flex w-[48%] min-w-[230px] flex-col border-l">
        <div
          aria-hidden="true"
          className="om-prism-hairline pointer-events-none absolute inset-x-0 top-0 h-px opacity-75"
        />
        <div className="border-om-border flex h-9 items-center justify-between gap-2 border-b px-3">
          <span className="truncate font-mono text-[11px] font-medium">
            src/api/CLAUDE.md
          </span>
          <div className="flex shrink-0 items-center gap-1.5">
            <span className="border-om-border bg-om-raised text-om-text rounded-[4px] border px-1.5 py-0.5 text-[10px]">
              Rendered
            </span>
            <span className="text-om-muted hidden px-1 text-[10px] sm:inline">
              Source
            </span>
          </div>
        </div>

        <div className="flex flex-1 flex-col gap-2.5 p-3.5 text-left text-xs leading-relaxed">
          <div className="text-om-text font-semibold">Payments API rules</div>
          <p className="text-om-muted text-[11px]">
            Every write endpoint under{" "}
            <code className="bg-om-raised text-om-text rounded px-1 py-0.5 font-mono text-[10px]">
              src/api/
            </code>{" "}
            must pass an idempotency key and log only redacted receipt IDs.
          </p>
          <div className="border-om-amber-border bg-om-amber-bg/60 rounded-md border px-2.5 py-2 font-mono text-[10px]">
            <div className="text-om-amber mb-0.5">Never touch .env secrets</div>
            <div className="text-om-muted">
              Run <span className="text-om-text">pnpm test:payments</span>{" "}
              before proposing edits.
            </div>
          </div>
          <div className="mt-auto flex items-center justify-between border-t border-om-border/60 pt-2 text-[10px]">
            <span className="text-om-muted font-mono">0.5 KB · 14 lines</span>
            <span className="border-om-border bg-om-raised text-om-text rounded border px-2 py-0.5">
              Open in editor ↗
            </span>
          </div>
        </div>
      </div>
    </div>
  );
}

function StepToolbox() {
  return (
    <div className="flex flex-1 overflow-hidden">
      <MiniTree selectedId=".claude" />

      <div className="flex min-w-0 flex-1 flex-col gap-3 p-4">
        {/* Skills card */}
        <div className="border-om-border bg-om-panel rounded-lg border">
          <div className="border-om-border flex items-center justify-between border-b px-3 py-1.5 text-xs font-medium">
            <span>Skills</span>
            <span className="text-om-muted font-mono text-[10px]">
              6 skills · project &amp; personal
            </span>
          </div>
          <div className="divide-om-border/60 divide-y font-mono text-[11px]">
            <div className="flex items-center gap-2.5 px-3 py-2">
              <LayerBadge label="project" />
              <span className="text-om-teal">db-migrate</span>
              <span className="text-om-muted truncate font-sans text-[11px]">
                Safe zero-downtime Prisma schema migrations
              </span>
            </div>
            <div className="flex items-center gap-2.5 px-3 py-2">
              <LayerBadge label="personal" />
              <span className="text-om-violet">review-pr</span>
              <span className="text-om-muted truncate font-sans text-[11px]">
                Audit diffs against security &amp; style rules
              </span>
            </div>
          </div>
        </div>

        {/* Subagents + MCP side-by-side */}
        <div className="grid flex-1 gap-3 sm:grid-cols-2">
          <div className="border-om-border bg-om-panel flex flex-col rounded-lg border">
            <div className="border-om-border flex items-center justify-between border-b px-3 py-1.5 text-xs font-medium">
              <span>Subagents</span>
              <span className="text-om-muted font-mono text-[10px]">2</span>
            </div>
            <div className="divide-om-border/60 divide-y font-mono text-[11px]">
              <div className="flex items-center justify-between px-3 py-2">
                <span className="text-om-text">security-auditor</span>
                <LayerBadge label="project" />
              </div>
              <div className="flex items-center justify-between px-3 py-2">
                <span className="text-om-text">test-runner</span>
                <LayerBadge label="user" />
              </div>
            </div>
          </div>

          <div className="border-om-border bg-om-panel flex flex-col rounded-lg border">
            <div className="border-om-border flex items-center justify-between border-b px-3 py-1.5 text-xs font-medium">
              <span>MCP servers</span>
              <span className="text-om-muted font-mono text-[10px]">
                3 · 1 disabled
              </span>
            </div>
            <div className="divide-om-border/60 divide-y font-mono text-[11px]">
              <div className="flex items-center justify-between px-3 py-2">
                <span className="inline-flex items-center gap-1.5">
                  <span className="bg-om-allow size-1.5 rounded-full" />
                  postgres
                </span>
                <LayerBadge label="project" />
              </div>
              <div className="flex items-center justify-between px-3 py-2">
                <span className="inline-flex items-center gap-1.5">
                  <span className="bg-om-allow size-1.5 rounded-full" />
                  stripe
                </span>
                <LayerBadge label="user" />
              </div>
              <div className="flex items-center justify-between px-3 py-2 opacity-60">
                <span className="inline-flex items-center gap-1.5 line-through">
                  <span className="bg-om-deny size-1.5 rounded-full" />
                  legacy-jira
                </span>
                <span className="text-om-deny text-[9px] uppercase">off</span>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

function MiniSlash() {
  return (
    <svg
      width="10"
      height="18"
      viewBox="0 0 14 24"
      fill="none"
      aria-hidden="true"
      className="text-om-muted/40 shrink-0"
    >
      <path
        d="M11 2.5L3 21.5"
        stroke="currentColor"
        strokeWidth="1.6"
        strokeLinecap="round"
      />
    </svg>
  );
}

function MiniChevrons() {
  return (
    <svg
      width="12"
      height="12"
      viewBox="0 0 16 16"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.5"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      className="text-om-muted shrink-0"
    >
      <path d="M5.5 6.25L8 3.75l2.5 2.5M5.5 9.75L8 12.25l2.5-2.5" />
    </svg>
  );
}

function MiniFolder() {
  return (
    <svg
      width="12"
      height="12"
      viewBox="0 0 16 16"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.5"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      className="shrink-0"
    >
      <path d="M1.75 3.75h4l1.5 2h7v6.5h-12.5z" />
    </svg>
  );
}

function MiniPaneToggle({
  side,
  active,
}: {
  side: "left" | "right";
  active: boolean;
}) {
  return (
    <span
      aria-hidden="true"
      className={`border-om-border flex size-6 items-center justify-center rounded-md border ${
        active
          ? "bg-om-raised text-om-text"
          : "bg-om-bg text-om-muted"
      }`}
    >
      <svg
        width="12"
        height="12"
        viewBox="0 0 16 16"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.5"
        strokeLinecap="round"
        strokeLinejoin="round"
      >
        <rect x="2" y="3" width="12" height="10" rx="2" />
        <path d={side === "left" ? "M6 3v10" : "M10 3v10"} />
        {active ? (
          <rect
            x={side === "left" ? "3.2" : "11"}
            y="4.2"
            width="1.8"
            height="7.6"
            rx="0.9"
            fill="currentColor"
            stroke="none"
          />
        ) : null}
      </svg>
    </span>
  );
}

/**
 * Live HTML/CSS abstraction of the agentpov desktop app window, staying in
 * sync with the real logo, iridescent theme, and harness lineup automatically.
 */
export function WorkflowPreview({ active }: { active: number }) {
  const activeAgent = AGENTS[0]!;
  const ActiveLogo = activeAgent.Logo;

  return (
    <div
      aria-label="Interactive schematic preview of the agentpov desktop interface"
      className="bg-om-bg text-om-text flex min-h-[400px] flex-col select-none sm:h-[464px]"
    >
      {/* Miniature authentic agentpov TopBar */}
      <div className="border-om-border bg-om-panel relative flex h-12 shrink-0 items-center gap-2 border-b px-3.5">
        <div
          aria-hidden="true"
          className="om-prism-hairline pointer-events-none absolute inset-x-0 bottom-0 h-px opacity-75"
        />

        {/* Left: Traffic lights + 3-segment breadcrumb (agentpov / agent / project) */}
        <div className="flex min-w-0 items-center gap-1.5">
          <div className="flex shrink-0 items-center gap-2.5">
            <div className="flex items-center gap-1.5">
              <span className="size-2.5 rounded-full bg-[#ff5f57]/90" />
              <span className="size-2.5 rounded-full bg-[#febc2e]/90" />
              <span className="size-2.5 rounded-full bg-[#28c840]/90" />
            </div>
            <span className="bg-om-border h-4 w-px" />
            <div className="flex items-center gap-1.5">
              <LogoIcon className="size-6 shrink-0" />
              <span className="text-om-text text-sm font-bold tracking-[-0.02em]">
                agentpov
              </span>
            </div>
          </div>

          <MiniSlash />

          <span className="text-om-text inline-flex h-7 shrink-0 items-center gap-1.5 rounded-md px-2 text-xs font-medium">
            {ActiveLogo ? (
              <ActiveLogo
                className={`size-3 shrink-0 ${activeAgent.colorClass ?? ""}`}
              />
            ) : null}
            <span className="whitespace-nowrap">{activeAgent.name}</span>
            <MiniChevrons />
          </span>

          <MiniSlash />

          <span
            className={`text-om-text inline-flex h-7 min-w-0 items-center gap-1.5 rounded-md px-2 font-mono text-[11px] font-medium ${
              active === 0 ? "bg-om-raised" : ""
            }`}
          >
            <MiniFolder />
            <span className="truncate">shop-api</span>
            <MiniChevrons />
          </span>
        </div>

        {/* Right: Pane toggles */}
        <div className="ml-auto hidden shrink-0 items-center gap-1 sm:flex">
          <MiniPaneToggle side="left" active />
          <MiniPaneToggle side="right" active={active === 2} />
        </div>
      </div>

      {/* Step body */}
      {active === 0 ? <StepOpenProject /> : null}
      {active === 1 ? <StepSelectFile /> : null}
      {active === 2 ? <StepReadSource /> : null}
      {active === 3 ? <StepToolbox /> : null}
    </div>
  );
}
