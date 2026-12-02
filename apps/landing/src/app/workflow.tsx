"use client";

import { useState } from "react";

import { WorkflowPreview } from "./workflow-preview";

interface Step {
  title: string;
  body: string;
  activeClass: string;
  numClass: string;
}

const steps: Step[] = [
  {
    title: "Open a project",
    body: "Pick a local folder or open one over SSH. The tree marks every file that carries instructions or rules.",
    activeClass: "border-om-orange-border bg-om-orange-bg",
    numClass: "text-om-orange",
  },
  {
    title: "Select a file",
    body: "See the instructions, memory, permission rules and hooks that apply to exactly that path, and how each one loads.",
    activeClass: "border-om-amber-border bg-om-amber-bg",
    numClass: "text-om-amber",
  },
  {
    title: "Read the source",
    body: "Click any row to open the file it came from beside the context, rendered or raw, and jump to it in your editor.",
    activeClass: "border-om-teal-border bg-om-teal-bg",
    numClass: "text-om-teal",
  },
  {
    title: "Check the toolbox",
    body: "Every skill, subagent and MCP server available in this folder, grouped by where it was defined.",
    activeClass: "border-om-violet-border bg-om-violet-bg",
    numClass: "text-om-violet",
  },
];

export function Workflow() {
  const [active, setActive] = useState(0);

  return (
    <section id="how-it-works" className="scroll-mt-24 flex flex-col gap-6">
      <div className="flex flex-col gap-1.5 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="text-om-muted font-mono text-xs tracking-wider uppercase">
            Walkthrough
          </p>
          <h2 className="mt-1 text-2xl font-semibold tracking-tight sm:text-3xl">
            How it works
          </h2>
        </div>
        <p className="text-muted-foreground text-sm">
          Four clicks from mystery config to full visibility.
        </p>
      </div>

      <ol className="grid gap-2.5 sm:grid-cols-4">
        {steps.map((item, index) => {
          const selected = index === active;
          return (
            <li key={item.title}>
              <button
                type="button"
                onClick={() => setActive(index)}
                aria-pressed={selected}
                className={`flex h-full w-full cursor-pointer flex-col gap-1.5 rounded-xl border p-4 text-left transition-all ${
                  selected
                    ? `${item.activeClass} shadow-sm`
                    : "border-border bg-card/80 hover:bg-om-raised hover:border-om-border"
                }`}
              >
                <span
                  className={`font-mono text-xs font-medium ${selected ? item.numClass : "text-muted-foreground"}`}
                >
                  {String(index + 1).padStart(2, "0")}
                </span>
                <span className="text-foreground font-medium">
                  {item.title}
                </span>
                <span className="text-muted-foreground text-xs leading-relaxed">
                  {item.body}
                </span>
              </button>
            </li>
          );
        })}
      </ol>

      <div className="relative">
        <div
          aria-hidden="true"
          className="prism-aurora pointer-events-none absolute -inset-4 -z-10 rounded-3xl opacity-45 blur-2xl"
        />
        <div className="prism-border rounded-2xl p-px shadow-2xl shadow-black/50">
          <div className="bg-om-bg overflow-hidden rounded-[15px]">
            <WorkflowPreview active={active} />
          </div>
        </div>
      </div>
    </section>
  );
}
