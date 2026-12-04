import type { GrokBuildContext } from "@agentpov/core";

import {
  FileHooksPanel,
  FileInstructionsPanel,
  FilePermissionsPanel,
  FolderHooksPanel,
  FolderInstructionsPanel,
  FolderPermissionsPanel,
  McpServersPanel,
  MemoryPanel,
  OutputStylesPanel,
  PluginsPanel,
  SandboxSection,
  SessionChipRow,
  SkillsPanel,
  SubagentsPanel,
} from "../../kit";
import { FileScreen, FolderScreen, ScreenFooter, TargetViews } from "../../frame";
import {
  fileTitle,
  folderTitle,
  ruleTargetsFolder,
  screenEnv,
  splitFolderEntries,
  type ScreenEnv,
} from "../../lib/derive";
import type { ScreenProps } from "../types";
import {
  hookView,
  instructionRow,
  mcpOffParts,
  mcpStatus,
  pluginLists,
  SKILL_SOURCE_ORDER,
} from "./entries";

type ViewProps = Omit<ScreenProps<GrokBuildContext>, "target">;

/** Only the sandbox's on/off state is read: no paths, lists or verdict. */
const sandbox = (context: GrokBuildContext) => ({ enabled: context.sandbox.enabled });

/**
 * Grok Build has no memory files, so its Memory panel only ever shows empty,
 * and only when its conclusions ask for it.
 */
function EmptyMemoryPanel({ context, env }: { context: GrokBuildContext; env: ScreenEnv }) {
  return context.conclusions.showEmptyMemory ? <MemoryPanel dir={null} entries={[]} env={env} /> : null;
}

/** Everything that shapes Grok Build's next tool call on one file. */
function FileView({
  context,
  detail,
  folder,
  file,
  homeDir,
  loading,
  activeSourceKey,
  onOpenSource,
}: ViewProps & { file: string }) {
  const env = screenEnv(folder, homeDir, activeSourceKey, onOpenSource);
  const title = fileTitle(file, folder, homeDir);
  const { conclusions } = context;
  const sourceKey = `file:${file}`;

  return (
    <FileScreen
      dir={title.dir}
      name={title.name}
      nameTitle={title.rel}
      active={activeSourceKey === sourceKey}
      onOpen={() => onOpenSource({ key: sourceKey, path: file })}
      language={title.language}
      detail={detail}
      chips={
        <SessionChipRow conclusions={conclusions} note={context.effective.permissionMode.note} env={env} />
      }
    >
      <FileInstructionsPanel
        setting={conclusions.instructionFiles}
        entries={context.memory}
        files={context.memory.length}
        rules={context.memory.filter((entry) => entry.kind === "rule").length}
        loading={loading}
        empty={conclusions.text.noInstructions.file}
        env={env}
        render={(entry, link) => instructionRow(entry, link, env)}
      />

      <EmptyMemoryPanel context={context} env={env} />

      <FilePermissionsPanel
        loading={loading}
        resolved={{
          conclusions,
          rules: context.permissions,
          settings: context.settings,
          subject: title.rel,
        }}
        env={env}
      />

      <SandboxSection sandbox={sandbox(context)} text={conclusions.sandbox} targetKind="file" env={env} />

      <FileHooksPanel
        scope={conclusions.text.editHooks}
        empty={conclusions.text.noEditHooks}
        hooks={context.hooks.filter((hook) => hook.firesOnEdit)}
        describe={hookView}
        env={env}
      />

      <ScreenFooter diagnostics={context.diagnostics} legend />
    </FileScreen>
  );
}

/**
 * What Grok Build already carries when it walks into a folder: the
 * instructions loaded for it, every permission rule that could cover
 * something inside it, and the hooks, plugins, skills, subagents and MCP
 * servers available.
 */
function FolderView({
  context,
  folder,
  target,
  homeDir,
  loading,
  activeSourceKey,
  onOpenSource,
}: Omit<ViewProps, "detail"> & { target: string }) {
  const env = screenEnv(folder, homeDir, activeSourceKey, onOpenSource);
  const { isRoot, label } = folderTitle(folder, target, homeDir);
  const { conclusions } = context;
  // Root sees one undivided list; a subfolder leads with what it adds on top
  // of the root and shows the rest as inherited.
  const split = isRoot
    ? { own: [], inherited: context.memory }
    : splitFolderEntries(context.memory, target);

  return (
    <FolderScreen
      isRoot={isRoot}
      label={label}
      title={target}
      rootIntro={conclusions.text.folderIntro}
      chips={
        <SessionChipRow conclusions={conclusions} note={context.effective.permissionMode.note} env={env} />
      }
    >
      <FolderInstructionsPanel
        isRoot={isRoot}
        setting={conclusions.instructionFiles}
        own={split.own}
        inherited={split.inherited}
        loading={loading}
        empty={conclusions.text.noInstructions.folder}
        env={env}
        render={(entry, link) => instructionRow(entry, link, env)}
      />

      <EmptyMemoryPanel context={context} env={env} />

      <FolderPermissionsPanel
        isRoot={isRoot}
        loading={loading}
        rules={context.permissions}
        notes={conclusions.ruleNotes}
        targetsFolder={(rule) => ruleTargetsFolder(rule, folder, target, homeDir)}
        env={env}
      />

      <SandboxSection sandbox={sandbox(context)} text={conclusions.sandbox} targetKind="directory" env={env} />

      <FolderHooksPanel isRoot={isRoot} hooks={context.hooks} describe={hookView} env={env} />

      <PluginsPanel
        isRoot={isRoot}
        plugins={context.plugins}
        // Every plugin comes from a plugin folder.
        origin={() => "directory"}
        lists={pluginLists(context)}
        env={env}
      />

      <SkillsPanel
        isRoot={isRoot}
        skills={context.skills}
        order={SKILL_SOURCE_ORDER}
        label={(source) => source}
        env={env}
      />

      <SubagentsPanel isRoot={isRoot} agents={context.agents} env={env} />

      <McpServersPanel
        isRoot={isRoot}
        servers={context.mcpServers}
        off={mcpOffParts(context.mcpServers)}
        status={mcpStatus}
        env={env}
      />

      {/* No style files, but a setting can still name a built-in style. */}
      <OutputStylesPanel setting={context.effective.outputStyle} env={env} />

      <ScreenFooter diagnostics={context.diagnostics} legend />
    </FolderScreen>
  );
}

/** Grok Build's screen: the file view for a selected file, the folder view for a folder. */
export function GrokBuildScreen({ target, ...props }: ScreenProps<GrokBuildContext>) {
  return (
    <TargetViews
      target={target}
      folder={(path) => <FolderView {...props} target={path} />}
      file={(path) => <FileView {...props} file={path} />}
    />
  );
}
