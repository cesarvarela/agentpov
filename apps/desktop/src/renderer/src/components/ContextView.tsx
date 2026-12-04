import { ScrollArea } from "@agentpov/ui";
import type { SettingsEntry } from "@agentpov/core";

import {
  NO_CONTEXT_TEXT,
  editHooks,
  instructionEntries,
  isInstructionFile,
  layerLabel,
  memoryEntries,
  plural,
  type ScreenContext,
} from "../lib/derive";
import { basename, dirname, displayPath, languageOf, relativeTo, rowPath } from "../lib/paths";
import type { FileDetail, SelectedTarget } from "../hooks/useProject";
import type { SourceTarget } from "../hooks/useSource";
import {
  CountedFileRow,
  Diagnostics,
  EmptyRow,
  LoadingLegend,
  Panel,
  SectionDivider,
  VerdictRow,
} from "../kit";
import {
  HookRow,
  InstructionFilesRow,
  InstructionRow,
  MemoryRow,
  PermissionRow,
  SessionSettingsRow,
  hookSource,
  instructionKey,
  instructionSource,
  layerRank,
  ruleSourceMatches,
} from "./ContextPanels";
import { FolderContextView } from "./FolderContextView";
import { SandboxPanel } from "./SandboxPanel";
import { DocIcon, HookIcon, MemoryIcon, ShieldIcon } from "./Icons";

interface FileContextViewProps {
  context: ScreenContext | null;
  detail: FileDetail | null;
  folder: string;
  /** Absolute path of the selected file. */
  file: string;
  homeDir: string;
  loading: boolean;
  activeSourceKey: string | null;
  onOpenSource: (target: SourceTarget) => void;
}

/** Everything that shapes an agent's next tool call on one file. */
function FileContextView({
  context,
  detail,
  folder,
  file,
  homeDir,
  loading,
  activeSourceKey,
  onOpenSource,
}: FileContextViewProps) {
  const rel = relativeTo(file, folder) ?? file;
  const dirLabel = `${displayPath(dirname(file), null, homeDir)}/`;
  const name = basename(file);

  const instructions = context ? instructionEntries(context) : [];
  // CLAUDE.md, AGENTS.md, `.claude/rules` files and the managed `claudeMd`
  // text; imports are counted inside the file that pulls them in.
  const instructionFiles = instructions.filter(isInstructionFile).length;
  const ruleFiles = instructions.filter((entry) => entry.kind === "rule").length;
  const memory = context ? memoryEntries(context) : [];
  const hooks = context ? editHooks(context) : [];
  // The provider's verdicts, each with the `Tool(path)` call it judges.
  const verdicts = (context?.conclusions.verdicts ?? []).map((verdict) => ({
    ...verdict,
    call: `${verdict.tool}(${rel})`,
  }));
  // Deny rules that hit this file (or something it imports) and were not
  // overridden, minus any already shown as a resolved verdict above.
  const denyRules = (context?.conclusions.denyRules ?? []).filter(
    (rule) => !verdicts.some((verdict) => verdict.call === rule.rule),
  );
  // Rules whose specifier hits this file, overridden ones included.
  const matching = context
    ? context.permissions.filter((rule) => rule.matchesFile)
    : [];
  const ignored = context
    ? context.permissions.filter((rule) => rule.ignored).length
    : 0;
  const disabledHooks = hooks.filter((hook) => hook.disabled).length;
  const settingsFiles: SettingsEntry[] = context
    ? [...context.settings].sort(
        (a, b) => layerRank(a.layer) - layerRank(b.layer),
      )
    : [];

  return (
    <ScrollArea className="flex flex-1 flex-col gap-3.5 px-5 py-4">
      <div className="flex shrink-0 flex-col gap-2.5">
        <div className="flex flex-wrap items-baseline gap-2">
          <button
            type="button"
            onClick={() => onOpenSource({ key: `file:${file}`, path: file })}
            title="View file source"
            className="group flex cursor-pointer flex-wrap items-baseline gap-2 text-left"
          >
            <span className="text-om-muted font-mono text-xs">{dirLabel}</span>
            <span
              className={`font-mono text-[17px] font-medium underline-offset-4 group-hover:underline ${
                activeSourceKey === `file:${file}`
                  ? "text-om-amber"
                  : "group-hover:text-om-amber"
              }`}
              title={rel}
            >
              {name}
            </span>
          </button>
          <span className="text-om-muted text-[11px]">
            {languageOf(name)}
            {detail ? ` · ${detail.lines} lines` : ""}
            {detail?.truncated ? " (truncated)" : ""}
          </span>
        </div>
        {context ? (
          <SessionSettingsRow
            context={context}
            folder={folder}
            homeDir={homeDir}
            activeSourceKey={activeSourceKey}
            onOpenSource={onOpenSource}
          />
        ) : null}
      </div>

      <div className="flex flex-col gap-3.5">
        <Panel
          icon={<DocIcon className="text-om-muted" />}
          title="Instructions"
          note={
            instructions.length > 0
              ? `${instructionFiles} files${
                  ruleFiles > 0
                    ? ` · ${ruleFiles} rule${ruleFiles === 1 ? "" : "s"}`
                    : ""
                } · ordered by precedence, lowest first`
              : undefined
          }
        >
          {context ? (
            <InstructionFilesRow
              context={context}
              folder={folder}
              homeDir={homeDir}
              activeSourceKey={activeSourceKey}
              onOpenSource={onOpenSource}
            />
          ) : null}
          {instructions.length === 0 ? (
            <EmptyRow
              text={
                loading
                  ? "Resolving…"
                  : (context?.conclusions.text.noInstructions.file ??
                    NO_CONTEXT_TEXT.noInstructions.file)
              }
            />
          ) : (
            instructions.map((entry) => {
              const key = instructionKey(entry);
              return (
                <InstructionRow
                  key={key}
                  entry={entry}
                  folder={folder}
                  homeDir={homeDir}
                  active={activeSourceKey === key}
                  onOpen={() => onOpenSource(instructionSource(entry, key))}
                />
              );
            })
          )}
        </Panel>

        {(context?.conclusions.showEmptyMemory ?? NO_CONTEXT_TEXT.showEmptyMemory) ||
        memory.length > 0 ? (
          <Panel
            icon={<MemoryIcon className="text-om-muted" />}
            title="Memory"
            note={
              memory[0] ? (
                <span className="font-mono">
                  {displayPath(dirname(memory[0].path), null, homeDir)}/
                </span>
              ) : undefined
            }
          >
            {memory.length === 0 ? (
              <EmptyRow text="No memory files for this project." />
            ) : (
              memory.map((entry) => (
                <MemoryRow
                  key={entry.path}
                  entry={entry}
                  active={activeSourceKey === `memory:${entry.path}`}
                  onOpen={() =>
                    onOpenSource({
                      key: `memory:${entry.path}`,
                      path: entry.path,
                      layer: entry.layer,
                    })
                  }
                />
              ))
            )}
          </Panel>
        ) : null}

        <Panel
          icon={<ShieldIcon className="text-om-muted" />}
          title="Permissions"
          note={
            context
              ? `${matching.length} matching of ${plural(context.permissions.length, "rule")}${
                  ignored > 0 ? ` · ${ignored} ignored` : ""
                }`
              : undefined
          }
        >
          {!context ? (
            <EmptyRow text={loading ? "Resolving…" : "No verdicts resolved."} />
          ) : (
            <>
              {verdicts.map((verdict) => {
                const rule = verdict.rule;
                const key = `verdict:${verdict.tool}`;
                return (
                  <VerdictRow
                    key={key}
                    decision={verdict.decision}
                    call={verdict.tool}
                    callTitle={verdict.call}
                    explanation={
                      rule
                        ? `from ${rule.rule} · ${layerLabel(rule.layer)} · ${rowPath(
                            rule.path,
                            folder,
                            homeDir,
                          )}`
                        : (verdict.reason ?? "")
                    }
                    active={activeSourceKey === key}
                    onOpen={
                      rule
                        ? () =>
                            onOpenSource({
                              key,
                              path: rule.path,
                              layer: rule.layer,
                              matches: ruleSourceMatches(rule),
                            })
                        : undefined
                    }
                  />
                );
              })}
              {denyRules.map((rule, index) => {
                const key = `verdict:deny:${rule.path}:${rule.rule}:${index}`;
                return (
                  <VerdictRow
                    key={key}
                    decision="deny"
                    call={rule.rule}
                    explanation={`from ${rule.rule} · ${layerLabel(rule.layer)} · ${rowPath(
                      rule.path,
                      folder,
                      homeDir,
                    )}`}
                    active={activeSourceKey === key}
                    onOpen={() =>
                      onOpenSource({
                        key,
                        path: rule.path,
                        layer: rule.layer,
                        matches: ruleSourceMatches(rule),
                      })
                    }
                  />
                );
              })}

              <SectionDivider label="Matching rules" />
              {matching.length === 0 ? (
                <EmptyRow text="No rule matches this file." />
              ) : (
                matching.map((rule, index) => {
                  const key = `permission:${rule.path}:${rule.rule}:${index}`;
                  return (
                    <PermissionRow
                      key={key}
                      rule={rule}
                      targetKind="file"
                      note={context.conclusions.ruleNotes[context.permissions.indexOf(rule)]}
                      folder={folder}
                      homeDir={homeDir}
                      active={activeSourceKey === key}
                      onOpen={() =>
                        onOpenSource({
                          key,
                          path: rule.path,
                          layer: rule.layer,
                          matches: ruleSourceMatches(rule),
                        })
                      }
                    />
                  );
                })
              )}

              <SectionDivider label="Settings files" />
              {settingsFiles.length === 0 ? (
                <EmptyRow text="No settings files found." />
              ) : (
                settingsFiles.map((entry) => {
                  const key = `settings:${entry.path}`;
                  const count = context.permissions.filter(
                    (rule) => rule.path === entry.path,
                  ).length;
                  return (
                    <CountedFileRow
                      key={key}
                      badge={layerLabel(entry.layer)}
                      path={rowPath(entry.path, folder, homeDir)}
                      count={`${count} rule${count === 1 ? "" : "s"}`}
                      title={entry.path}
                      active={activeSourceKey === key}
                      onOpen={() =>
                        onOpenSource({
                          key,
                          path: entry.path,
                          layer: entry.layer,
                        })
                      }
                    />
                  );
                })
              )}
            </>
          )}
        </Panel>

        <SandboxPanel
          sandbox={context?.sandbox}
          text={context?.conclusions.sandbox}
          targetKind="file"
          folder={folder}
          homeDir={homeDir}
          activeSourceKey={activeSourceKey}
          onOpenSource={onOpenSource}
        />

        <Panel
          icon={<HookIcon className="text-om-muted" />}
          title="Hooks"
          note={`${
            context?.conclusions.text.editHooks ?? NO_CONTEXT_TEXT.editHooks
          }${disabledHooks > 0 ? ` · ${disabledHooks} disabled` : ""}`}
        >
          {hooks.length === 0 ? (
            <EmptyRow
              text={
                context?.conclusions.text.noEditHooks ?? NO_CONTEXT_TEXT.noEditHooks
              }
            />
          ) : (
            hooks.map((hook, index) => {
              const key = `hook:${hook.path}:${hook.event}:${index}`;
              return (
                <HookRow
                  key={key}
                  hook={hook}
                  showTimeout
                  active={activeSourceKey === key}
                  onOpen={() => onOpenSource(hookSource(hook, key))}
                />
              );
            })
          )}
        </Panel>

        <Diagnostics diagnostics={context?.diagnostics ?? []} />

        {context ? <LoadingLegend /> : null}
      </div>
    </ScrollArea>
  );
}

interface ContextViewProps {
  context: ScreenContext | null;
  detail: FileDetail | null;
  folder: string;
  /** Selected tree row; a folder gets the folder view, a file the file view. */
  target: SelectedTarget | null;
  homeDir: string;
  loading: boolean;
  /** Key of the row currently shown in the source pane, if any. */
  activeSourceKey: string | null;
  onOpenSource: (target: SourceTarget) => void;
}

/** Picks the file or the folder view for whatever the tree has selected. */
export function ContextView({
  context,
  detail,
  folder,
  target,
  homeDir,
  loading,
  activeSourceKey,
  onOpenSource,
}: ContextViewProps) {
  if (!target) {
    return (
      <div className="flex flex-1 flex-col items-center justify-center gap-2 px-8 text-center">
        <p className="text-om-text text-sm">Open a folder to get started.</p>
        <p className="text-om-muted max-w-sm text-xs">
          agentpov will show the instructions, memory, permission rules and
          hooks that apply to it.
        </p>
      </div>
    );
  }

  if (target.kind === "directory") {
    return (
      <FolderContextView
        context={context}
        folder={folder}
        target={target.path}
        homeDir={homeDir}
        loading={loading}
        activeSourceKey={activeSourceKey}
        onOpenSource={onOpenSource}
      />
    );
  }

  return (
    <FileContextView
      context={context}
      detail={detail}
      folder={folder}
      file={target.path}
      homeDir={homeDir}
      loading={loading}
      activeSourceKey={activeSourceKey}
      onOpenSource={onOpenSource}
    />
  );
}
