import { AGENTS, Button, LogoIcon } from "@agentpov/ui";
import type { ReactNode } from "react";

import { Shot } from "./shot";
import app from "./shots/app.webp";
import appPhone from "./shots/app-phone.webp";
import env from "./shots/env.webp";
import envPhone from "./shots/env-phone.webp";
import hooks from "./shots/hooks.webp";
import hooksPhone from "./shots/hooks-phone.webp";
import tools from "./shots/tools.webp";
import toolsPhone from "./shots/tools-phone.webp";

const REPO_URL = "https://github.com/cesarvarela/agentpov";
// Stable asset name (see apps/desktop/electron-builder.yml), so this always
// resolves to the newest release.
const DOWNLOAD_URL = `${REPO_URL}/releases/latest/download/agentpov-mac.dmg`;

const footerLinks = [
  { label: "Download", href: DOWNLOAD_URL },
  { label: "Releases", href: `${REPO_URL}/releases` },
  { label: "Issues", href: `${REPO_URL}/issues` },
  { label: "MIT license", href: `${REPO_URL}/blob/main/LICENSE` },
];

/** What each agent's screen covers, from packages/core/*.md. */
const coverage = [
  {
    id: "claude-code",
    reads:
      "CLAUDE.md files, rules and memory. Permission rules, with the verdict for the selected file. Hooks, skills, subagents, plugins and MCP servers.",
  },
  {
    id: "codex",
    reads:
      "The AGENTS.md files loaded at startup, config.toml with its profiles and project trust, hooks, skills, custom agents and MCP servers.",
  },
  {
    id: "antigravity",
    reads:
      "AGENTS.md, GEMINI.md and .agents/rules. Permissions and the terminal sandbox. Hooks, skills, subagents, plugins and MCP servers.",
  },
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

/** One question about the demo project, answered by a capture of the app. */
function Answer({
  question,
  children,
  shot,
}: {
  question: string;
  children: ReactNode;
  shot: ReactNode;
}) {
  return (
    <section className="grid gap-6 lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)] lg:gap-16">
      <div>
        <h2 className="text-2xl font-semibold tracking-tight text-balance">
          {question}
        </h2>
        <p className="text-muted-foreground mt-3 max-w-[46ch] leading-relaxed">
          {children}
        </p>
      </div>
      <div className="min-w-0">{shot}</div>
    </section>
  );
}

export default function Home() {
  return (
    <div className="mx-auto w-full max-w-6xl px-5 sm:px-8">
      <header className="flex items-center justify-between py-6">
        <span className="inline-flex items-center gap-2.5 font-semibold">
          <LogoIcon className="size-7" />
          agentpov
        </span>
        <a
          href={REPO_URL}
          className="text-muted-foreground hover:text-foreground focus-visible:outline-ring rounded-sm text-sm focus-visible:outline-2 focus-visible:outline-offset-4"
        >
          GitHub
        </a>
      </header>

      <main>
        <section className="grid items-end gap-x-16 gap-y-8 pt-10 pb-10 sm:pt-16 lg:grid-cols-[minmax(0,7fr)_minmax(0,5fr)]">
          <h1 className="text-[2.5rem] leading-[1.05] font-semibold tracking-[-0.03em] text-balance sm:text-6xl">
            See your project from your agent&rsquo;s point of view
          </h1>
          <div>
            <p className="text-muted-foreground max-w-[46ch] text-lg leading-relaxed">
              Pick a file or folder. agentpov lists the instructions, permission
              rules and hooks that apply to it, and the file each one comes
              from.
            </p>
            <div className="mt-6 flex flex-wrap items-center gap-x-5 gap-y-3">
              <Button size="lg" asChild>
                <a href={DOWNLOAD_URL}>
                  <DownloadIcon className="size-4" />
                  Download for macOS
                </a>
              </Button>
              <span className="text-muted-foreground text-sm">
                Free. macOS 13 or later.
              </span>
            </div>
          </div>
        </section>

        <figure>
          <Shot
            src={app}
            phone={appPhone}
            priority
            alt="agentpov showing src/api/payments.ts as Claude Code sees it: four instruction files, the permission rules that match, one hook, and the text of the selected payments rule."
          />
          <figcaption className="text-muted-foreground mt-3 text-sm">
            Four instruction files reach{" "}
            <code className="text-foreground font-mono text-[0.9em]">
              payments.ts
            </code>
            . Two load at startup, two when Claude reads the file.
          </figcaption>
        </figure>

        <div className="mt-24 flex flex-col gap-20 sm:mt-32 sm:gap-28">
          <Answer
            question="Can the agent read .env?"
            shot={
              <Shot
                src={env}
                phone={envPhone}
                alt="Permissions panel for .env: Edit, Read and Write are denied, each with the rule that decided it."
              />
            }
          >
            Not in this project. Each tool shows its verdict, the rule that
            decided it and the settings file that rule is in. Click the rule to
            open the file at that line.
          </Answer>

          <Answer
            question="What runs when it edits a file?"
            shot={
              <Shot
                src={hooks}
                phone={hooksPhone}
                alt="Hooks panel: a PostToolUse hook matching Edit or Write runs pnpm lint --fix."
              />
            }
          >
            The linter. Hooks are filtered to the ones that fire for the file
            you picked, with the command each one runs.
          </Answer>

          <Answer
            question="Which skills, subagents and MCP servers does it have?"
            shot={
              <Shot
                src={tools}
                phone={toolsPhone}
                alt="Skills, Subagents and MCP servers panels, each entry marked as personal or project."
              />
            }
          >
            Select the folder to list them. Each one is marked personal or
            project, so you can tell what a teammate gets from the repo and what
            only exists on your machine.
          </Answer>
        </div>

        <section className="mt-24 sm:mt-32">
          <h2 className="text-2xl font-semibold tracking-tight">
            Supported agents
          </h2>
          <dl className="border-om-border mt-6 border-t">
            {coverage.map(({ id, reads }) => {
              const agent = AGENTS.find((entry) => entry.id === id)!;
              const Logo = agent.Logo;
              return (
                <div
                  key={id}
                  className="border-om-border grid gap-2 border-b py-5 sm:grid-cols-[12rem_minmax(0,1fr)] sm:gap-8"
                >
                  <dt className="flex items-center gap-2.5 self-start font-medium">
                    {Logo ? (
                      <Logo className={`size-4 ${agent.colorClass ?? ""}`} />
                    ) : null}
                    {agent.name}
                  </dt>
                  <dd className="text-muted-foreground max-w-[70ch] leading-relaxed">
                    {reads}
                  </dd>
                </div>
              );
            })}
          </dl>
        </section>

        <section className="mt-20 max-w-[68ch] pb-24 sm:mt-24 sm:pb-32">
          <h2 className="text-2xl font-semibold tracking-tight">
            How it gets its answers
          </h2>
          <div className="text-muted-foreground mt-4 flex flex-col gap-4 leading-relaxed">
            <p>
              agentpov reads the config files on disk, on your Mac or on another
              machine over SSH. It doesn&rsquo;t start the agent, run your hooks
              or connect to MCP servers. There is no account and no telemetry.
            </p>
            <p>
              That also means it can&rsquo;t see what only exists in a running
              session, such as command-line flags or permissions you granted
              along the way.
            </p>
          </div>
        </section>
      </main>

      <footer className="border-om-border text-muted-foreground flex flex-col gap-4 border-t py-8 text-sm sm:flex-row sm:justify-between">
        <span>
          Made by{" "}
          <a
            href="https://github.com/cesarvarela"
            className="hover:text-foreground underline underline-offset-4"
          >
            Cesar Varela
          </a>
        </span>
        <nav aria-label="Footer" className="flex flex-wrap gap-x-6 gap-y-2">
          {footerLinks.map((link) => (
            <a
              key={link.label}
              href={link.href}
              className="hover:text-foreground whitespace-nowrap"
            >
              {link.label}
            </a>
          ))}
        </nav>
      </footer>
    </div>
  );
}
