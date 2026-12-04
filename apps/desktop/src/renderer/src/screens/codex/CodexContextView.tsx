import type { ReactNode } from "react";
import type { CodexCapability, CodexContext, CodexSessionOptions } from "@agentpov/core";
import type { FileDetail } from "../../hooks/useProject";
import type { SourceTarget } from "../../hooks/useSource";
import { codexCapabilityDetail, codexContextMarkdown, codexDiagnosticText } from "./codex";
import { codexRowViewer } from "./viewers";
import { capabilityRow, codexLayerLabel, codexSourceKey, instructionRow, requirementsRow, settingRow, settingsLayerRow, type CodexRowEnv } from "./entries";
import { basename, dirname, displayPath, languageOf } from "../../lib/paths";
import { ChipRow, CONTROL_CLASS, Diagnostics, EmptyRow, FilterableList, LoadingGlyph, Panel, RefreshButton, SectionDivider, SettingChip, SKILL_GROUP_THRESHOLD } from "../../kit";
import { CopyError, CopySummaryButton, CoverageNotes, FileTitleButton, FolderTitle, ScreenHeader, ScreenIntro, ScreenScroll, TitleLine, TitleMeta, useCopySummary } from "../../frame";
import { CubeIcon, DocIcon, ExternalLinkIcon, HookIcon, PlayIcon, PluginIcon, SandboxIcon, ShieldIcon, StyleIcon } from "../../components/Icons";

interface Props {
  context: CodexContext;
  detail: FileDetail | null;
  homeDir: string;
  loading: boolean;
  session: CodexSessionOptions;
  onSessionChange: (session: CodexSessionOptions) => void;
  onRefresh: () => void;
  onOpenSource: (target: SourceTarget) => void;
  activeSourceKey: string | null;
}

/** One capability panel: its counts by state, a filter for long lists, and rows grouped by layer past the threshold. */
function Capabilities({ title, icon, items, note, group = false, env }: {
  title: string; icon: ReactNode; items: CodexCapability[]; note: string; group?: boolean; env: CodexRowEnv;
}) {
  const names = new Set<string>();
  const duplicateNames = new Set<string>();
  for (const item of items) {
    if (names.has(item.name)) duplicateNames.add(item.name);
    names.add(item.name);
  }
  const rows = (visible: CodexCapability[]) => visible.map((item, index) => capabilityRow(item, index, title, duplicateNames, env));
  const states = ["disabled", "shadowed", "needs-review", "invalid"] as const;
  const summary = [String(items.length), ...states.map(state => {
    const count = items.filter(item => item.state === state).length;
    return count ? `${count} ${state.replaceAll("-", " ")}` : null;
  }).filter(Boolean)].join(" · ");
  return <Panel title={title} icon={icon} note={<span title={`${summary} · ${note}`}>{summary} · {note}</span>}>
    {items.length === 0 ? <EmptyRow text="No local entries found." /> :
      <FilterableList items={items} label={title === "MCP servers" ? title : title.toLowerCase()} searchText={item =>
        [item.name, codexCapabilityDetail(title, item), item.path, item.layer, item.state.replaceAll("-", " ")].join(" ")
      }>
        {visible => group && items.length > SKILL_GROUP_THRESHOLD ?
          [...new Set(visible.map(item => item.layer))].map(layer => <div key={layer} className="flex flex-col">
            <SectionDivider label={codexLayerLabel(layer)} />
            {rows(visible.filter(item => item.layer === layer))}
          </div>) : rows(visible)}
      </FilterableList>}
  </Panel>;
}

export function CodexContextView({ context, detail, homeDir, loading, session, onSessionChange, onRefresh, onOpenSource, activeSourceKey }: Props) {
  const { copied, copyError, copy } = useCopySummary(context);
  const selectedDirectory = context.targetKind === "directory" ? context.file : dirname(context.file);
  const pathLabel = (path: string) => displayPath(path, context.folder, homeDir);
  const env: CodexRowEnv = { activeSourceKey, onOpenSource, pathLabel };
  const permissionKeys = ["approval_policy", "approvals_reviewer"];
  const sandboxKeys = ["sandbox_mode", "default_permissions", "permissions", "sandbox_workspace_write", "network"];
  const matching = (keys: string[]) => context.effectiveSettings.filter(item => keys.some(key => item.key === key || item.key.startsWith(`${key}.`)));
  const permissions = matching(permissionKeys);
  const sandbox = matching(sandboxKeys);
  const model = context.effectiveSettings.find(item => item.key === "model");
  const blocked = context.startupErrors.length > 0;
  const isFolder = context.targetKind === "directory";

  return <ScreenScroll busy={loading}>
    <ScreenHeader>
      <TitleLine>
        {isFolder ? <FolderTitle label={basename(context.file)} title={context.file} trailingSlash={context.file !== context.folder} /> : <>
          <FileTitleButton dir={<>{pathLabel(dirname(context.file))}/</>}
            onOpen={() => onOpenSource({ key: `file:${context.file}`, path: context.file, viewer: codexRowViewer(context.file) })}>
            <span className="font-mono text-[17px] font-medium underline-offset-4 group-hover:underline">{basename(context.file)}</span>
          </FileTitleButton>
          <TitleMeta>{languageOf(basename(context.file))}{detail ? ` · ${detail.lines} lines` : ""}</TitleMeta>
        </>}
      </TitleLine>
      {blocked ? <div role="alert" className="border-om-deny text-om-text rounded-md border px-3 py-2 text-xs">
        <strong>Startup blocked</strong>
        <p className="mt-1">These are files found on disk. Resolve the startup errors to use this configuration.</p>
        <ul className="mt-1 list-disc pl-4">{context.startupErrors.map((error, index) => <li key={index}>{codexDiagnosticText(error)}</li>)}</ul>
      </div> : <ScreenIntro>Codex reads project instructions from the startup directory and its parents.</ScreenIntro>}
      <ChipRow actions={<>
        <RefreshButton loading={loading} onRefresh={onRefresh} />
        <CopySummaryButton copied={copied} onCopy={() => void copy(codexContextMarkdown(context))} />
      </>}>
        <SettingChip label="model" value={model ? String(model.value) : "runtime default"}
          title={model?.path ?? "No explicit model configured"} active={!!model && activeSourceKey === codexSourceKey(model, "model")}
          onOpen={model ? () => onOpenSource({ key: codexSourceKey(model, "model"), path: model.path, viewer: codexRowViewer(model.path), tomlKey: "model" }) : undefined} />
      </ChipRow>
      <CopyError message={copyError} />
      <div className="flex flex-wrap items-center gap-2 text-[11px]">
        <span className="text-om-muted">Startup directory</span>
        <span className="min-w-0 truncate font-mono" title={context.workingDirectory}>{pathLabel(context.workingDirectory)}</span>
        {selectedDirectory !== context.workingDirectory && <button className={CONTROL_CLASS} type="button"
          onClick={() => onSessionChange({ ...session, workingDirectory: selectedDirectory })}>Use selected folder</button>}
        {context.workingDirectory !== context.folder && selectedDirectory !== context.folder && <button className={CONTROL_CLASS} type="button"
          onClick={() => onSessionChange({ ...session, workingDirectory: context.folder })}>Use opened folder</button>}
      </div>
      <fieldset className="border-om-border flex min-w-0 flex-wrap items-center gap-x-4 gap-y-2 rounded-md border px-3 pb-2 pt-1 text-xs">
        <legend className="text-om-text px-1 font-medium">Session preview</legend>
        <label className="flex items-center gap-1.5">Profile
          <select className={CONTROL_CLASS} value={session.profile ?? ""} onChange={event => onSessionChange({ ...session, profile: event.target.value || undefined })}>
            <option value="">Base configuration</option>
            {context.profiles.map(profile => <option key={profile} value={profile}>{profile}</option>)}
          </select>
        </label>
        <label className="flex items-center gap-1.5">Project trust
          <select className={CONTROL_CLASS} value={session.trustOverride === undefined ? "recorded" : session.trustOverride ? "trusted" : "untrusted"}
            onChange={event => onSessionChange({ ...session, trustOverride: event.target.value === "recorded" ? undefined : event.target.value === "trusted" })}>
            <option value="recorded">{context.trustPreview ? "Use recorded trust" : `Recorded · ${context.trust}`}</option>
            <option value="trusted">Preview trusted</option>
            <option value="untrusted">Preview untrusted</option>
          </select>
        </label>
      </fieldset>
    </ScreenHeader>

    <Panel icon={<DocIcon className="text-om-muted" />} title="Instructions" note={blocked ? `${context.instructions.length} files found` : `${context.instructions.filter(item => item.state === "loaded" || item.state === "truncated").length} · startup chain`}>
      {context.instructions.length === 0 ? <EmptyRow text="No instruction files found in the startup chain." /> :
        context.instructions.map(item => instructionRow(item, blocked, env))}
      {!blocked && context.instructions.some(item => item.state === "loaded" || item.state === "truncated") &&
        <div className="text-om-muted flex items-center gap-1.5 px-3 py-1.5 text-[11px]">
          <LoadingGlyph loading="always" reason="Included at startup" /> Included at startup
        </div>}
    </Panel>
    <Panel icon={<ShieldIcon className="text-om-muted" />} title="Permissions" note="configured approval policy">
      {permissions.length ? permissions.map(item => settingRow(item, env)) : <EmptyRow text="No explicit approval policy; runtime defaults apply." />}
      {context.requirements.map(item => requirementsRow(item, env))}
    </Panel>
    <Panel icon={<SandboxIcon className="text-om-muted" />} title="Sandbox" note="requested configuration · runtime may constrain">
      {sandbox.length ? sandbox.map(item => settingRow(item, env)) : <EmptyRow text="No explicit sandbox settings; runtime defaults apply." />}
    </Panel>
    <Capabilities title="Hooks" icon={<HookIcon className="text-om-muted" />} items={context.hooks} note="plugin contributions excluded · non-managed hooks require review" env={env} />
    <Capabilities title="Plugins" icon={<PluginIcon className="text-om-muted" />} items={context.plugins} note="local configuration · bundled capabilities excluded" env={env} />
    <Capabilities title="Skills" icon={<PlayIcon className="text-om-muted" />} items={context.skills} note="invocation-based · plugin contributions excluded" group env={env} />
    <Capabilities title="Subagents" icon={<CubeIcon className="text-om-muted" />} items={context.agents} note="local definitions · built-ins and plugin contributions excluded" env={env} />
    <Capabilities title="MCP servers" icon={<ExternalLinkIcon className="text-om-muted" />} items={context.mcpServers} note="configured servers · plugin contributions excluded" env={env} />
    <Capabilities title="Command rule files" icon={<ShieldIcon className="text-om-muted" />} items={context.ruleFiles} note="source inspection; rules are not evaluated" env={env} />
    <Panel icon={<StyleIcon className="text-om-muted" />} title="Settings" note="layers from lower to higher precedence">
      {context.settings.length === 0 ? <EmptyRow text="No config.toml files found." /> : context.settings.map(layer => settingsLayerRow(layer, env))}
      <details className="border-om-border/60 border-t">
        <summary className="text-om-muted cursor-pointer px-3 py-2 text-[11px]">Merged settings · {context.effectiveSettings.length}</summary>
        {context.effectiveSettings.map(item => settingRow(item, env))}
      </details>
    </Panel>
    <Diagnostics diagnostics={context.diagnostics.map(codexDiagnosticText)} />
    <CoverageNotes summary="Inspection coverage" notes={context.limitations}>
      <p className="mt-2 break-all font-mono">Codex home: {context.codexHome}<br />Project root: {context.projectRoot}</p>
    </CoverageNotes>
  </ScreenScroll>;
}
