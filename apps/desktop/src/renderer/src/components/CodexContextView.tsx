import { Fragment, useEffect, useState, type ReactNode } from "react";
import { Badge, ScrollArea } from "@agentpov/ui";
import type { CodexCapability, CodexContext, CodexSessionOptions, CodexSetting, CodexSource } from "@agentpov/core";
import type { FileDetail } from "../hooks/useProject";
import type { SourceTarget } from "../hooks/useSource";
import { codexCapabilityDetail, codexContextMarkdown, codexDiagnosticText, codexDisplayValue, codexKey } from "../lib/codex";
import { basename, dirname, displayPath, formatBytes, languageOf } from "../lib/paths";
import { Diagnostics, EmptyRow, LoadingGlyph, OffNote, Panel, RowButton, SectionDivider, SettingChip, SKILL_GROUP_THRESHOLD } from "./ContextPanels";
import { CubeIcon, DocIcon, ExternalLinkIcon, HookIcon, PlayIcon, PluginIcon, SandboxIcon, ShieldIcon, StyleIcon } from "./Icons";
import { RefreshButton } from "../kit/RefreshButton";
import { FilterableList } from "../kit/FilterableList";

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

const CONTROL = "border-om-border bg-om-bg text-om-text h-6 rounded-[4px] border px-2 text-[11px] disabled:opacity-50";
const sourceKey = (source: CodexSource, name = "") => `codex:${source.path}:${name}`;

type SourceActions = Pick<Props, "activeSourceKey" | "onOpenSource">;

function SourceRow({ source, name = "", matches, tomlKey, dim, title, height = "h-8", children, activeSourceKey, onOpenSource }: SourceActions & {
  source: CodexSource; name?: string; matches?: string[]; tomlKey?: string; dim?: boolean; title?: string; height?: string; children: ReactNode;
}) {
  const key = sourceKey(source, name);
  return <RowButton active={activeSourceKey === key} dim={dim} height={height} title={title ?? source.path}
    onClick={() => onOpenSource({ key, path: source.path, codex: true, tomlKey, matches: matches ?? (name ? [name] : undefined) })}>
    <Badge className="w-[66px] shrink-0 justify-center">{source.layer}</Badge>
    {children}
  </RowButton>;
}

function SettingRows({ items, ...actions }: SourceActions & { items: CodexSetting[] }) {
  return <>{items.map(item => <SourceRow key={item.key} source={item} name={item.key} tomlKey={item.key} {...actions}
    title={`${item.key}: ${codexDisplayValue(item.key, item.value)}\n${item.path}`}>
    <span className="min-w-0 flex-1 truncate font-mono text-[11px]">{item.key}</span>
    <span className="text-om-muted max-w-[50%] truncate font-mono text-[11px]">{codexDisplayValue(item.key, item.value)}</span>
  </SourceRow>)}</>;
}

function CapabilityRows({ items, group, duplicateNames, sourceLabel, ...actions }: SourceActions & {
  items: CodexCapability[]; group: string; duplicateNames: Set<string>; sourceLabel: (path: string) => string;
}) {
  return <>{items.map((item, index) => {
    const plugin = group === "Plugins";
    const server = group === "MCP servers";
    const at = plugin ? item.name.lastIndexOf("@") : -1;
    const displayName = at > 0 ? item.name.slice(0, at) : item.name;
    const description = at > 0 ? item.name.slice(at + 1) : codexCapabilityDetail(group, item);
    const fields = Object.entries(item.sources ?? {});
    const section = server ? "mcp_servers" : plugin ? "plugins" : group === "Hooks" ? "hooks" : undefined;
    const base = section && item.path.endsWith(".toml") ? codexKey(section, item.name) : undefined;
    const dim = item.state === "disabled" || item.state === "shadowed";
    const reason = item.reason && codexDiagnosticText(item.reason);
    return <Fragment key={`${item.path}:${item.name}:${index}`}>
      <SourceRow source={item} name={item.name} tomlKey={base} dim={dim} {...actions}
        height={duplicateNames.has(item.name) ? "min-h-[42px] py-1.5" : "h-8"}
        title={[displayName, description, reason, item.path].filter(Boolean).join("\n")}>
        <span className={`w-[38%] max-w-[320px] shrink-0 truncate font-mono text-xs ${dim ? "line-through" : ""}`}>{displayName}</span>
        <span className="text-om-muted flex min-w-0 flex-1 flex-col text-[11px]">
          <span className="truncate">{description || basename(item.path)}</span>
          {duplicateNames.has(item.name) && <span className="truncate font-mono text-[10px]">{sourceLabel(item.path)}</span>}
        </span>
        {item.state !== "configured" && <OffNote text={item.state.replaceAll("-", " ")} title={reason} />}
      </SourceRow>
      {server && fields.length > 0 && <details className="border-om-border/60 ml-4 border-l">
        <summary className="text-om-muted cursor-pointer px-3 py-1 text-[11px]">Sources for {item.name} · {fields.length} fields</summary>
        {fields.map(([field, source]) => <SourceRow key={field} source={source} name={base + "." + field}
          tomlKey={base + "." + field} {...actions}>
          <span className="min-w-0 truncate font-mono text-[11px]">{field}</span>
          <span className="text-om-muted ml-auto truncate text-[11px]">{sourceLabel(source.path)}</span>
        </SourceRow>)}
      </details>}
    </Fragment>;
  })}</>;
}

function Capabilities({ title, icon, items, note, group = false, sourceLabel, ...actions }: SourceActions & {
  title: string; icon: ReactNode; items: CodexCapability[]; note: string; group?: boolean;
  sourceLabel: (path: string) => string;
}) {
  const names = new Set<string>();
  const duplicateNames = new Set<string>();
  for (const item of items) {
    if (names.has(item.name)) duplicateNames.add(item.name);
    names.add(item.name);
  }
  const rowProps = { ...actions, sourceLabel, duplicateNames, group: title };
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
            <SectionDivider label={layer} />
            <CapabilityRows items={visible.filter(item => item.layer === layer)} {...rowProps} />
          </div>) : <CapabilityRows items={visible} {...rowProps} />}
      </FilterableList>}
  </Panel>;
}

export function CodexContextView({ context, detail, homeDir, loading, session, onSessionChange, onRefresh, onOpenSource, activeSourceKey }: Props) {
  const [copied, setCopied] = useState(false);
  const [copyError, setCopyError] = useState<string | null>(null);
  useEffect(() => {
    setCopied(false);
    setCopyError(null);
  }, [context]);
  const selectedDirectory = context.targetKind === "directory" ? context.file : dirname(context.file);
  const pathLabel = (path: string) => displayPath(path, context.folder, homeDir);
  const actions = { activeSourceKey, onOpenSource };
  const permissionKeys = ["approval_policy", "approvals_reviewer"];
  const sandboxKeys = ["sandbox_mode", "default_permissions", "permissions", "sandbox_workspace_write", "network"];
  const matching = (keys: string[]) => context.effectiveSettings.filter(item => keys.some(key => item.key === key || item.key.startsWith(`${key}.`)));
  const permissions = matching(permissionKeys);
  const sandbox = matching(sandboxKeys);
  const model = context.effectiveSettings.find(item => item.key === "model");
  const blocked = context.startupErrors.length > 0;
  const isFolder = context.targetKind === "directory";
  async function copy() {
    try { await navigator.clipboard.writeText(codexContextMarkdown(context)); setCopied(true); setCopyError(null); }
    catch { setCopyError("Could not copy to the clipboard."); }
  }

  return <ScrollArea className="flex flex-1 flex-col gap-3.5 px-5 py-4" aria-busy={loading}>
    <div className="flex shrink-0 flex-col gap-2.5">
      <div className="flex flex-wrap items-baseline gap-2">
        {isFolder ? <>
          <span className="font-mono text-[17px] font-medium" title={context.file}>{basename(context.file)}{context.file === context.folder ? "" : "/"}</span>
          <Badge variant="amber">folder</Badge>
        </> : <>
          <button type="button" title="View file source" className="group flex cursor-pointer flex-wrap items-baseline gap-2 text-left"
            onClick={() => onOpenSource({ key: `file:${context.file}`, path: context.file, codex: true })}>
            <span className="text-om-muted font-mono text-xs">{pathLabel(dirname(context.file))}/</span>
            <span className="font-mono text-[17px] font-medium underline-offset-4 group-hover:underline">{basename(context.file)}</span>
          </button>
          <span className="text-om-muted text-[11px]">{languageOf(basename(context.file))}{detail ? ` · ${detail.lines} lines` : ""}</span>
        </>}
      </div>
      {blocked ? <div role="alert" className="border-om-deny text-om-text rounded-md border px-3 py-2 text-xs">
        <strong>Startup blocked</strong>
        <p className="mt-1">These are files found on disk. Resolve the startup errors to use this configuration.</p>
        <ul className="mt-1 list-disc pl-4">{context.startupErrors.map((error, index) => <li key={index}>{codexDiagnosticText(error)}</li>)}</ul>
      </div> : <p className="text-om-muted text-xs">Codex reads project instructions from the startup directory and its parents.</p>}
      <div className="flex flex-wrap items-center gap-1.5">
        <SettingChip label="model" value={model ? String(model.value) : "runtime default"}
          title={model?.path ?? "No explicit model configured"} active={!!model && activeSourceKey === sourceKey(model, "model")}
          onOpen={model ? () => onOpenSource({ key: sourceKey(model, "model"), path: model.path, codex: true, tomlKey: "model" }) : undefined} />
        <RefreshButton loading={loading} onRefresh={onRefresh} />
        <button className={CONTROL} type="button" onClick={() => void copy()}>{copied ? "Copied" : "Copy summary"}</button>
      </div>
      {copyError && <p role="alert" className="text-om-deny text-xs">{copyError}</p>}
      <div className="flex flex-wrap items-center gap-2 text-[11px]">
        <span className="text-om-muted">Startup directory</span>
        <span className="min-w-0 truncate font-mono" title={context.workingDirectory}>{pathLabel(context.workingDirectory)}</span>
        {selectedDirectory !== context.workingDirectory && <button className={CONTROL} type="button"
          onClick={() => onSessionChange({ ...session, workingDirectory: selectedDirectory })}>Use selected folder</button>}
        {context.workingDirectory !== context.folder && selectedDirectory !== context.folder && <button className={CONTROL} type="button"
          onClick={() => onSessionChange({ ...session, workingDirectory: context.folder })}>Use opened folder</button>}
      </div>
      <fieldset className="border-om-border flex min-w-0 flex-wrap items-center gap-x-4 gap-y-2 rounded-md border px-3 pb-2 pt-1 text-xs">
        <legend className="text-om-text px-1 font-medium">Session preview</legend>
        <label className="flex items-center gap-1.5">Profile
          <select className={CONTROL} value={session.profile ?? ""} onChange={event => onSessionChange({ ...session, profile: event.target.value || undefined })}>
            <option value="">Base configuration</option>
            {context.profiles.map(profile => <option key={profile} value={profile}>{profile}</option>)}
          </select>
        </label>
        <label className="flex items-center gap-1.5">Project trust
          <select className={CONTROL} value={session.trustOverride === undefined ? "recorded" : session.trustOverride ? "trusted" : "untrusted"}
            onChange={event => onSessionChange({ ...session, trustOverride: event.target.value === "recorded" ? undefined : event.target.value === "trusted" })}>
            <option value="recorded">{context.trustPreview ? "Use recorded trust" : `Recorded · ${context.trust}`}</option>
            <option value="trusted">Preview trusted</option>
            <option value="untrusted">Preview untrusted</option>
          </select>
        </label>
      </fieldset>
    </div>

    <Panel icon={<DocIcon className="text-om-muted" />} title="Instructions" note={blocked ? `${context.instructions.length} files found` : `${context.instructions.filter(item => item.state === "loaded" || item.state === "truncated").length} · startup chain`}>
      {context.instructions.length === 0 ? <EmptyRow text="No instruction files found in the startup chain." /> : context.instructions.map(item =>
        <SourceRow key={item.path} source={item} {...actions} dim={item.state !== "loaded" && item.state !== "truncated"} title={blocked ? item.path : `${item.reason}\n${item.path}`}>
          {!blocked && (item.state === "loaded" || item.state === "truncated") ? <LoadingGlyph loading="always" reason={item.reason} /> : <span className="w-4 shrink-0" />}
          <span className="min-w-0 flex-1 truncate font-mono text-xs">{pathLabel(item.path)}</span>
          {!blocked && item.state !== "loaded" && <OffNote text={item.state} title={item.reason} />}
          <span className="text-om-muted shrink-0 text-[11px]">{formatBytes(item.bytes)}</span>
        </SourceRow>)}
      {!blocked && context.instructions.some(item => item.state === "loaded" || item.state === "truncated") &&
        <div className="text-om-muted flex items-center gap-1.5 px-3 py-1.5 text-[11px]">
          <LoadingGlyph loading="always" reason="Included at startup" /> Included at startup
        </div>}
    </Panel>
    <Panel icon={<ShieldIcon className="text-om-muted" />} title="Permissions" note="configured approval policy">
      {permissions.length ? <SettingRows items={permissions} {...actions} /> : <EmptyRow text="No explicit approval policy; runtime defaults apply." />}
      {context.requirements.map(item => <SourceRow key={item.path} source={item} {...actions}>
        <span className="min-w-0 flex-1 truncate font-mono text-xs">{pathLabel(item.path)}</span>
        <OffNote text={item.active ? "managed constraints" : "invalid file"} />
      </SourceRow>)}
    </Panel>
    <Panel icon={<SandboxIcon className="text-om-muted" />} title="Sandbox" note="requested configuration · runtime may constrain">
      {sandbox.length ? <SettingRows items={sandbox} {...actions} /> : <EmptyRow text="No explicit sandbox settings; runtime defaults apply." />}
    </Panel>
    <Capabilities sourceLabel={pathLabel} title="Hooks" icon={<HookIcon className="text-om-muted" />} items={context.hooks} note="plugin contributions excluded · non-managed hooks require review" {...actions} />
    <Capabilities sourceLabel={pathLabel} title="Plugins" icon={<PluginIcon className="text-om-muted" />} items={context.plugins} note="local configuration · bundled capabilities excluded" {...actions} />
    <Capabilities sourceLabel={pathLabel} title="Skills" icon={<PlayIcon className="text-om-muted" />} items={context.skills} note="invocation-based · plugin contributions excluded" group {...actions} />
    <Capabilities sourceLabel={pathLabel} title="Subagents" icon={<CubeIcon className="text-om-muted" />} items={context.agents} note="local definitions · built-ins and plugin contributions excluded" {...actions} />
    <Capabilities sourceLabel={pathLabel} title="MCP servers" icon={<ExternalLinkIcon className="text-om-muted" />} items={context.mcpServers} note="configured servers · plugin contributions excluded" {...actions} />
    <Capabilities sourceLabel={pathLabel} title="Command rule files" icon={<ShieldIcon className="text-om-muted" />} items={context.ruleFiles} note="source inspection; rules are not evaluated" {...actions} />
    <Panel icon={<StyleIcon className="text-om-muted" />} title="Settings" note="layers from lower to higher precedence">
      {context.settings.length === 0 ? <EmptyRow text="No config.toml files found." /> : context.settings.map(layer =>
        <SourceRow key={layer.path} source={layer} {...actions} dim={!layer.active} title={`${layer.reason ? codexDiagnosticText(layer.reason) : "Active configuration layer"}\n${layer.path}`}>
          <span className="min-w-0 flex-1 truncate font-mono text-xs">{pathLabel(layer.path)}</span>
          {!layer.active && <OffNote text="ignored" title={layer.reason && codexDiagnosticText(layer.reason)} />}
        </SourceRow>)}
      <details className="border-om-border/60 border-t">
        <summary className="text-om-muted cursor-pointer px-3 py-2 text-[11px]">Merged settings · {context.effectiveSettings.length}</summary>
        <SettingRows items={context.effectiveSettings} {...actions} />
      </details>
    </Panel>
    <Diagnostics diagnostics={context.diagnostics.map(codexDiagnosticText)} />
    <details className="text-om-muted shrink-0 text-[11px]">
      <summary className="cursor-pointer">Inspection coverage</summary>
      <ul className="mt-2 list-disc space-y-1 pl-4">{context.limitations.map(note => <li key={note}>{note}</li>)}</ul>
      <p className="mt-2 break-all font-mono">Codex home: {context.codexHome}<br />Project root: {context.projectRoot}</p>
    </details>
  </ScrollArea>;
}
