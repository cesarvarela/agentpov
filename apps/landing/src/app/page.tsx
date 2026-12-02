import { AGENTS, Button, LogoIcon } from "@agentpov/ui";

import { Workflow } from "./workflow";
import { WorksWith } from "./works-with";

const REPO_URL = "https://github.com/cesarvarela/agentpov";
// Stable asset name (see apps/desktop/electron-builder.yml), so this always
// resolves to the newest release.
const DOWNLOAD_URL = `${REPO_URL}/releases/latest/download/agentpov-mac.dmg`;

const footerLinks = [
  { label: "Download", href: DOWNLOAD_URL },
  { label: "Releases", href: `${REPO_URL}/releases` },
  { label: "GitHub", href: REPO_URL },
  { label: "Report an issue", href: `${REPO_URL}/issues` },
];

function DownloadIcon({ className }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 16 16"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.6"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      className={className}
    >
      <path d="M8 2.5v7.5m0 0L5.25 7.25M8 10l2.75-2.75M2.75 12.75h10.5" />
    </svg>
  );
}

function GitHubIcon({ className }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="currentColor"
      aria-hidden="true"
      className={className}
    >
      <path d="M12 .5A11.5 11.5 0 0 0 .5 12.2c0 5.18 3.35 9.57 8 11.12.58.11.8-.25.8-.56v-2c-3.25.72-3.94-1.59-3.94-1.59-.53-1.36-1.3-1.72-1.3-1.72-1.06-.74.08-.72.08-.72 1.18.08 1.8 1.22 1.8 1.22 1.04 1.81 2.74 1.29 3.41.98.1-.76.41-1.29.74-1.59-2.6-.3-5.33-1.32-5.33-5.86 0-1.3.46-2.36 1.21-3.19-.12-.3-.53-1.52.12-3.16 0 0 .99-.32 3.24 1.22a11.1 11.1 0 0 1 5.9 0c2.25-1.54 3.24-1.22 3.24-1.22.65 1.64.24 2.86.12 3.16.75.83 1.21 1.89 1.21 3.19 0 4.55-2.73 5.56-5.34 5.85.42.37.79 1.09.79 2.2v3.26c0 .31.21.68.81.56a11.53 11.53 0 0 0 7.99-11.12A11.5 11.5 0 0 0 12 .5Z" />
    </svg>
  );
}

export default function Home() {
  return (
    <div className="relative flex min-h-full flex-1 flex-col overflow-x-clip">
      {/* Subtle architectural dot-grid + iridescent aurora in the hero backdrop */}
      <div
        aria-hidden="true"
        className="dot-grid pointer-events-none absolute inset-x-0 top-0 h-[560px] opacity-55 [mask-image:radial-gradient(ellipse_70%_70%_at_50%_20%,black_20%,transparent_100%)]"
      />
      <div
        aria-hidden="true"
        className="prism-aurora pointer-events-none absolute -top-28 left-1/2 h-[440px] w-[780px] -translate-x-1/2 rounded-full opacity-65 blur-3xl"
      />

      {/* Top Navigation */}
      <header className="border-om-border/70 bg-om-bg/75 sticky top-0 z-30 border-b backdrop-blur-md">
        <div className="mx-auto flex h-14 w-full max-w-5xl items-center justify-between px-6">
          <a
            href="#"
            className="inline-flex items-center gap-2.5 text-base font-bold tracking-[-0.02em]"
          >
            <LogoIcon className="size-7" />
            <span>agentpov</span>
          </a>

          <nav className="flex items-center gap-5 text-sm">
            <a
              href="#how-it-works"
              className="text-muted-foreground hover:text-foreground hidden transition-colors sm:inline"
            >
              How it works
            </a>
            <a
              href={REPO_URL}
              target="_blank"
              rel="noopener noreferrer"
              className="text-muted-foreground hover:text-foreground inline-flex items-center gap-1.5 transition-colors"
            >
              <GitHubIcon className="size-4" />
              <span className="hidden sm:inline">GitHub</span>
            </a>
            <Button size="sm" asChild>
              <a href={DOWNLOAD_URL}>
                <DownloadIcon className="size-3.5" />
                Download
              </a>
            </Button>
          </nav>
        </div>
      </header>

      <main className="relative mx-auto flex w-full max-w-5xl flex-1 flex-col gap-20 px-6 pt-16 pb-24 sm:pt-20">
        {/* Centered Hero */}
        <section className="flex flex-col items-center gap-6 text-center">
          {/* Tactile macOS App Icon Medallion */}
          <div className="relative">
            <div
              aria-hidden="true"
              className="prism-aurora pointer-events-none absolute -inset-6 rounded-full opacity-80 blur-2xl"
            />
            <div className="prism-border relative size-[84px] rounded-[22px] p-px shadow-2xl shadow-black/60">
              <div className="from-om-raised to-om-bg flex size-full items-center justify-center rounded-[21px] bg-gradient-to-b">
                <LogoIcon className="size-14" />
              </div>
            </div>
          </div>

          <WorksWith />

          <h1 className="max-w-3xl text-4xl font-semibold tracking-[-0.03em] text-balance sm:text-6xl sm:leading-[1.08]">
            See your project from your{" "}
            <span className="prism-text">agent&rsquo;s point of view</span>.
          </h1>

          <p className="text-muted-foreground max-w-2xl text-base leading-relaxed text-balance sm:text-lg">
            Pick any file or folder and agentpov shows what your coding agent
            works with there: the instructions and memory it reads, the
            permission rules and hooks that apply, and the skills, subagents and
            MCP servers it can reach.
          </p>

          <div className="flex flex-col items-center gap-2.5 pt-1">
            <div className="flex flex-wrap items-center justify-center gap-3">
              <Button size="lg" className="shadow-lg shadow-black/30" asChild>
                <a href={DOWNLOAD_URL}>
                  <DownloadIcon className="size-4" />
                  Download for macOS
                </a>
              </Button>
              <Button size="lg" variant="outline" asChild>
                <a href={REPO_URL} target="_blank" rel="noopener noreferrer">
                  <GitHubIcon className="size-4" />
                  View on GitHub
                </a>
              </Button>
            </div>
            <p className="text-muted-foreground font-mono text-xs">
              macOS 13+ · Apple Silicon &amp; Intel · Free &amp; MIT open source
            </p>
          </div>
        </section>

        {/* Interactive Walkthrough */}
        <Workflow />

        {/* Feature Cards with Mini UI Previews */}
        <section className="flex flex-col gap-6">
          <div className="flex flex-col gap-1.5 sm:flex-row sm:items-end sm:justify-between">
            <div>
              <p className="text-om-muted font-mono text-xs tracking-wider uppercase">
                Everything resolved
              </p>
              <h2 className="mt-1 text-2xl font-semibold tracking-tight sm:text-3xl">
                Every layer, in one glance
              </h2>
            </div>
            <p className="text-muted-foreground text-sm">
              No guessing which file won or why a rule fired.
            </p>
          </div>

          <div className="grid gap-4 sm:grid-cols-3">
            {/* 1. Instructions */}
            <article className="border-om-border bg-om-panel/90 flex flex-col justify-between gap-5 rounded-2xl border p-5">
              <div className="flex flex-col gap-2">
                <div className="flex items-center justify-between">
                  <h3 className="text-om-amber text-base font-semibold">
                    Instructions
                  </h3>
                  <span className="text-om-muted font-mono text-[11px]">
                    What it&rsquo;s told
                  </span>
                </div>
                <p className="text-muted-foreground text-sm leading-relaxed">
                  Every instruction and memory file that reaches this path, from
                  org-wide policy down to the folder itself, in precedence
                  order.
                </p>
              </div>

              <div className="border-om-border bg-om-bg flex flex-col gap-1.5 rounded-xl border p-3 font-mono text-[11px]">
                <div className="flex items-center gap-2">
                  <span className="border-om-border text-om-muted rounded-[4px] border px-1.5 py-0.5 text-[9px]">
                    USER
                  </span>
                  <span className="bg-om-teal size-2 shrink-0 rounded-full" />
                  <span className="text-om-text truncate">
                    ~/.claude/CLAUDE.md
                  </span>
                </div>
                <div className="flex items-center gap-2">
                  <span className="border-om-border text-om-muted rounded-[4px] border px-1.5 py-0.5 text-[9px]">
                    PROJECT
                  </span>
                  <span className="bg-om-teal size-2 shrink-0 rounded-full" />
                  <span className="text-om-text truncate">CLAUDE.md</span>
                </div>
                <div className="flex items-center gap-2">
                  <span className="border-om-border text-om-muted rounded-[4px] border px-1.5 py-0.5 text-[9px]">
                    MEMORY
                  </span>
                  <span className="border-om-violet size-2 shrink-0 rounded-full border border-dashed" />
                  <span className="text-om-muted truncate">
                    memory/patterns.md
                  </span>
                </div>
              </div>
            </article>

            {/* 2. Permissions */}
            <article className="border-om-border bg-om-panel/90 flex flex-col justify-between gap-5 rounded-2xl border p-5">
              <div className="flex flex-col gap-2">
                <div className="flex items-center justify-between">
                  <h3 className="text-om-teal text-base font-semibold">
                    Permissions
                  </h3>
                  <span className="text-om-muted font-mono text-[11px]">
                    What it may do
                  </span>
                </div>
                <p className="text-muted-foreground text-sm leading-relaxed">
                  Which allow, ask or deny rule decides each tool call on this
                  path, and which rules a higher layer overrides.
                </p>
              </div>

              <div className="border-om-border bg-om-bg flex flex-col gap-1.5 rounded-xl border p-3 font-mono text-[11px]">
                <div className="flex items-center gap-2">
                  <span className="bg-om-allow-bg border-om-allow-border text-om-allow rounded-full border px-2 py-0.5 text-[10px]">
                    allow
                  </span>
                  <span className="text-om-text truncate">Read(src/**)</span>
                </div>
                <div className="flex items-center gap-2">
                  <span className="border-om-border text-om-muted rounded-full border px-2 py-0.5 text-[10px]">
                    ask
                  </span>
                  <span className="text-om-muted truncate">
                    Bash(git push*)
                  </span>
                </div>
                <div className="flex items-center gap-2">
                  <span className="bg-om-deny-bg border-om-deny-border text-om-deny rounded-full border px-2 py-0.5 text-[10px]">
                    deny
                  </span>
                  <span className="text-om-text truncate">Read(.env*)</span>
                </div>
              </div>
            </article>

            {/* 3. Hooks & tools */}
            <article className="border-om-border bg-om-panel/90 flex flex-col justify-between gap-5 rounded-2xl border p-5">
              <div className="flex flex-col gap-2">
                <div className="flex items-center justify-between">
                  <h3 className="text-om-violet text-base font-semibold">
                    Hooks &amp; tools
                  </h3>
                  <span className="text-om-muted font-mono text-[11px]">
                    What runs beside it
                  </span>
                </div>
                <p className="text-muted-foreground text-sm leading-relaxed">
                  The hooks that fire when the agent edits here, plus the
                  skills, subagents and MCP servers it can reach, grouped by
                  source.
                </p>
              </div>

              <div className="border-om-border bg-om-bg flex flex-wrap gap-1.5 rounded-xl border p-3 font-mono text-[11px]">
                <span className="border-om-border bg-om-panel text-om-text rounded-md border px-2 py-1">
                  PreToolUse
                </span>
                <span className="border-om-teal-border bg-om-teal-bg text-om-teal rounded-md border px-2 py-1">
                  skills
                </span>
                <span className="border-om-violet-border bg-om-violet-bg text-om-violet rounded-md border px-2 py-1">
                  subagents
                </span>
                <span className="border-om-amber-border bg-om-amber-bg text-om-amber rounded-md border px-2 py-1">
                  MCP servers
                </span>
                <span className="border-om-border bg-om-panel text-om-muted rounded-md border px-2 py-1">
                  plugins
                </span>
              </div>
            </article>
          </div>
        </section>

        {/* Multi-Agent Ecosystem Strip */}
        <section className="border-om-border bg-om-panel/70 flex flex-col items-center justify-between gap-4 rounded-2xl border px-6 py-5 sm:flex-row">
          <div className="text-center sm:text-left">
            <h2 className="text-sm font-semibold">
              Built for a multi-agent workflow
            </h2>
            <p className="text-muted-foreground mt-0.5 text-xs">
              Inspect Claude Code, Codex, Antigravity and Grok Build configuration.
            </p>
          </div>
          <div className="flex flex-wrap items-center justify-center gap-x-5 gap-y-2 select-none">
            {AGENTS.map((agent) => {
              const Logo = agent.Logo;
              return (
                <span
                  key={agent.id}
                  className={
                    agent.supported
                      ? "text-foreground inline-flex items-center gap-1.5 font-mono text-xs font-medium"
                      : "text-om-muted inline-flex items-center gap-1.5 font-mono text-xs opacity-60"
                  }
                >
                  {Logo ? (
                    <Logo className={`size-3.5 ${agent.colorClass ?? ""}`} />
                  ) : null}
                  {agent.name}
                  {!agent.supported ? (
                    <span className="text-[10px] opacity-70">soon</span>
                  ) : null}
                </span>
              );
            })}
          </div>
        </section>

        {/* Closing CTA Card */}
        <section className="prism-border relative rounded-2xl p-px">
          <div className="bg-om-panel relative flex flex-col items-center gap-5 overflow-hidden rounded-[15px] px-6 py-12 text-center">
            <div
              aria-hidden="true"
              className="prism-aurora pointer-events-none absolute inset-0 opacity-35 blur-3xl"
            />
            <LogoIcon className="relative size-12" />
            <div className="relative flex flex-col items-center gap-2">
              <h2 className="text-2xl font-semibold tracking-tight sm:text-3xl">
                Stop guessing what your agent sees.
              </h2>
              <p className="text-muted-foreground max-w-lg text-sm sm:text-base">
                Open a local repository or connect over SSH in seconds—no
                telemetry, no accounts, runs entirely on your Mac.
              </p>
            </div>
            <div className="relative flex flex-wrap items-center justify-center gap-3">
              <Button size="lg" asChild>
                <a href={DOWNLOAD_URL}>
                  <DownloadIcon className="size-4" />
                  Download for macOS
                </a>
              </Button>
              <Button size="lg" variant="outline" asChild>
                <a href={REPO_URL} target="_blank" rel="noopener noreferrer">
                  <GitHubIcon className="size-4" />
                  Star on GitHub
                </a>
              </Button>
            </div>
          </div>
        </section>
      </main>

      <footer className="border-om-border/70 border-t">
        <div className="mx-auto flex w-full max-w-5xl flex-col gap-6 px-6 py-10 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex flex-col gap-1">
            <span className="inline-flex items-center gap-2 font-semibold">
              <LogoIcon className="size-5" />
              <span className="text-foreground">agentpov</span>
            </span>
            <span className="text-muted-foreground text-sm">
              Your project, from your agent&rsquo;s point of view.
            </span>
            <span className="text-muted-foreground text-xs">
              MIT licensed · Made with ❤️ by{" "}
              <a
                href="https://github.com/cesarvarela"
                target="_blank"
                rel="noopener noreferrer"
                className="hover:text-foreground underline underline-offset-2"
              >
                Cesar Varela
              </a>
            </span>
          </div>
          <nav className="flex flex-wrap gap-x-6 gap-y-2 text-sm">
            {footerLinks.map((link) => (
              <a
                key={link.label}
                href={link.href}
                {...(link.href === DOWNLOAD_URL
                  ? {}
                  : { target: "_blank", rel: "noopener noreferrer" })}
                className="text-muted-foreground hover:text-foreground transition-colors"
              >
                {link.label}
              </a>
            ))}
          </nav>
        </div>
      </footer>
    </div>
  );
}
