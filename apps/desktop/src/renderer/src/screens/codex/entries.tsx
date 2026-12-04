/**
 * What Codex's screen decides about its entries before the kit draws them:
 * a layer's badge, where a row opens in the source pane (file, TOML key),
 * a capability's state word and whether it takes the entry out of play.
 */
import { Fragment } from "react";
import type { CodexCapability, CodexInstruction, CodexLayer, CodexSetting, CodexSettingsLayer, CodexSource } from "@agentpov/core";

import type { SourceTarget } from "../../hooks/useSource";
import { codexDisplayValue, codexKey, codexRowViewer } from "./viewers";
import { basename, formatBytes } from "../../lib/paths";
import { CountedFileRow, DescribedEntryRow, InstructionFileRow, SettingValueRow } from "../../kit";
import { codexCapabilityDetail, codexDiagnosticText } from "./codex";

/** Which row the source pane shows, how to open another, and how to shorten a path. */
export interface CodexRowEnv {
  activeSourceKey: string | null;
  onOpenSource: (target: SourceTarget) => void;
  pathLabel: (path: string) => string;
}

const LAYER_LABELS: Record<CodexLayer, string> = {
  system: "System",
  user: "User",
  profile: "Profile",
  project: "Project",
  managed: "Managed",
  requirements: "Requirements",
};

/** `Profile` for `profile`: a Codex layer as its badge spells it. */
export function codexLayerLabel(layer: CodexLayer): string {
  return LAYER_LABELS[layer];
}

export const codexSourceKey = (source: CodexSource, name = "") => `codex:${source.path}:${name}`;

/**
 * A row's link to the source pane: the file, the TOML key to reveal, and the
 * entry's name to find in it.
 */
function sourceLink(env: CodexRowEnv, source: CodexSource, name = "", tomlKey?: string) {
  const key = codexSourceKey(source, name);
  return {
    active: env.activeSourceKey === key,
    onOpen: () => env.onOpenSource({ key, path: source.path, viewer: codexRowViewer(source.path), tomlKey, matches: name ? [name] : undefined }),
  };
}

/** `User  approval_policy  on-request  ~/.codex/config.toml`: one merged setting. */
export function settingRow(item: CodexSetting, env: CodexRowEnv) {
  const value = codexDisplayValue(item.key, item.value);
  return <SettingValueRow key={item.key} badge={codexLayerLabel(item.layer)} keyName={item.key} value={value}
    note={env.pathLabel(item.path)} noteTitle={item.path} valueYieldsLast title={`${item.key}: ${value}\n${item.path}`}
    {...sourceLink(env, item, item.key, item.key)} />;
}

/** One file of the startup instruction chain; no glyph when it is not in context. */
export function instructionRow(item: CodexInstruction, blocked: boolean, env: CodexRowEnv) {
  const inContext = item.state === "loaded" || item.state === "truncated";
  return <InstructionFileRow key={item.path} badge={codexLayerLabel(item.layer)} path={env.pathLabel(item.path)}
    loading={!blocked && inContext ? "always" : null} reason={item.reason} dim={!inContext}
    note={!blocked && item.state !== "loaded" ? { text: item.state, title: item.reason } : undefined}
    size={formatBytes(item.bytes)} title={blocked ? item.path : `${item.reason}\n${item.path}`}
    {...sourceLink(env, item)} />;
}

/** A managed requirements file, and whether its constraints apply. */
export function requirementsRow(item: CodexSettingsLayer, env: CodexRowEnv) {
  return <CountedFileRow key={item.path} badge={codexLayerLabel(item.layer)} path={env.pathLabel(item.path)}
    count={item.active ? "managed constraints" : "invalid file"} title={item.path} {...sourceLink(env, item)} />;
}

/** A config.toml layer, faded when the runtime ignores it. */
export function settingsLayerRow(layer: CodexSettingsLayer, env: CodexRowEnv) {
  const reason = layer.reason && codexDiagnosticText(layer.reason);
  return <CountedFileRow key={layer.path} badge={codexLayerLabel(layer.layer)} path={env.pathLabel(layer.path)}
    off={layer.active ? undefined : { note: "ignored", title: reason ?? "ignored" }}
    title={`${layer.reason ? codexDiagnosticText(layer.reason) : "Active configuration layer"}\n${layer.path}`}
    {...sourceLink(env, layer)} />;
}

/**
 * One skill, subagent, plugin, MCP server, hook or rule file. A disabled or
 * shadowed entry is out of play (faded, struck through); needs review and
 * invalid only get their word. A name found more than once shows where each
 * comes from on a second line. An MCP server lists where each of its fields
 * was set.
 */
export function capabilityRow(item: CodexCapability, index: number, group: string, duplicateNames: Set<string>, env: CodexRowEnv) {
  const plugin = group === "Plugins";
  const server = group === "MCP servers";
  const at = plugin ? item.name.lastIndexOf("@") : -1;
  const displayName = at > 0 ? item.name.slice(0, at) : item.name;
  const description = at > 0 ? item.name.slice(at + 1) : codexCapabilityDetail(group, item);
  const fields = Object.entries(item.sources ?? {});
  const section = server ? "mcp_servers" : plugin ? "plugins" : group === "Hooks" ? "hooks" : undefined;
  const base = section && item.path.endsWith(".toml") ? codexKey(section, item.name) : undefined;
  const reason = item.reason && codexDiagnosticText(item.reason);
  const state = item.state.replaceAll("-", " ");
  return <Fragment key={`${item.path}:${item.name}:${index}`}>
    <DescribedEntryRow badge={codexLayerLabel(item.layer)} name={displayName} description={description || basename(item.path)}
      facts={duplicateNames.has(item.name) ? [env.pathLabel(item.path)] : []}
      off={item.state === "configured" ? null : { note: state, title: reason ?? state }}
      struck={item.state === "disabled" || item.state === "shadowed"}
      title={[displayName, description, reason, item.path].filter(Boolean).join("\n")}
      {...sourceLink(env, item, item.name, base)} />
    {server && fields.length > 0 && <details className="border-om-border/60 ml-4 border-l">
      <summary className="text-om-muted cursor-pointer px-3 py-1 text-[11px]">Sources for {item.name} · {fields.length} fields</summary>
      {fields.map(([field, source]) => <SettingValueRow key={field} badge={codexLayerLabel(source.layer)} keyName={field} value=""
        note={env.pathLabel(source.path)} noteTitle={source.path} title={source.path} valueYieldsLast
        {...sourceLink(env, source, base + "." + field, base + "." + field)} />)}
    </details>}
  </Fragment>;
}
