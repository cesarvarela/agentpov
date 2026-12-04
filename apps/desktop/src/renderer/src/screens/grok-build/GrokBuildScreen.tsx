import type { GrokBuildContext } from "@agentpov/core";

import {
  FileHooksPanel,
  FileInstructionsPanel,
  FilePermissionsPanel,
  FolderHooksPanel,
  FolderInstructionsPanel,
  FolderPermissionsPanel,
  layerOrPluginHookView,
  McpServersPanel,
  MemoryPanel,
  OutputStylesPanel,
  pluginListsOf,
  PluginsPanel,
  SandboxSection,
  serverStatus,
  SessionChipRow,
  SkillsPanel,
  stateCounts,
  SubagentsPanel,
} from "../../kit";
import { FileScreen, FolderScreen, ScreenFooter, TargetViews } from "../../frame";
import {
  fileHeader,
  folderTitle,
  screenEnv,
  splitByFlags,
} from "../../lib/derive";
import type { ScreenProps } from "../types";
import { instructionRow, MCP_OFF_STATES, SKILL_SOURCE_ORDER } from "./entries";

type ViewProps = Omit<ScreenProps<GrokBuildContext>, "target">;

/** Only the sandbox's on/off state is read: no paths, lists or verdict. */
const sandbox = (context: GrokBuildContext) => ({ enabled: context.sandbox.enabled });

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
  const { header, subject } = fileHeader(file, folder, homeDir, activeSourceKey, onOpenSource);
  const { conclusions } = context;

  return (
    <FileScreen
      {...header}
      detail={detail}
      chips={
        <SessionChipRow
          chips={conclusions.sessionChips}
          trust={conclusions.text.trust}
          note={context.effective.permissionMode.note}
          env={env}
        />
      }
    >
      <FileInstructionsPanel
        entries={context.memory}
        files={context.memory.length}
        rules={context.memory.filter((entry) => entry.kind === "rule").length}
        loading={loading}
        empty={conclusions.text.noInstructions.file}
        env={env}
        render={(entry, link) => instructionRow(entry, link, env)}
      />

      {/* No memory files: the panel shows empty, and only when the conclusions ask. */}
      <MemoryPanel dir={null} entries={[]} showEmpty={conclusions.showEmptyMemory} env={env} />

      <FilePermissionsPanel
        loading={loading}
        resolved={{
          verdicts: conclusions.verdicts,
          denyRules: conclusions.denyRules,
          ruleNotes: conclusions.ruleNotes,
          rules: context.permissions,
          settings: context.settings,
          subject,
        }}
        env={env}
      />

      <SandboxSection sandbox={sandbox(context)} text={conclusions.sandbox} targetKind="file" env={env} />

      <FileHooksPanel
        scope={conclusions.text.editHooks}
        empty={conclusions.text.noEditHooks}
        hooks={context.hooks}
        describe={layerOrPluginHookView}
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
  const title = folderTitle(folder, target, homeDir);
  const { isRoot } = title;
  const { conclusions } = context;
  // The folder's own instructions are Grok Build's decision (`addedByFolder`).
  const split = splitByFlags(context.memory, conclusions.addedByFolder);

  return (
    <FolderScreen
      {...title}
      rootIntro={conclusions.text.folderIntro}
      chips={
        <SessionChipRow
          chips={conclusions.sessionChips}
          trust={conclusions.text.trust}
          note={context.effective.permissionMode.note}
          env={env}
        />
      }
    >
      <FolderInstructionsPanel
        isRoot={isRoot}
        own={split.own}
        inherited={split.inherited}
        loading={loading}
        empty={conclusions.text.noInstructions.folder}
        env={env}
        render={(entry, link) => instructionRow(entry, link, env)}
      />

      <MemoryPanel dir={null} entries={[]} showEmpty={conclusions.showEmptyMemory} env={env} />

      <FolderPermissionsPanel
        isRoot={isRoot}
        loading={loading}
        rules={context.permissions}
        notes={conclusions.ruleNotes}
        aimsAtFolder={conclusions.ruleAimsAtFolder}
        env={env}
      />

      <SandboxSection sandbox={sandbox(context)} text={conclusions.sandbox} targetKind="directory" env={env} />

      <FolderHooksPanel isRoot={isRoot} hooks={context.hooks} describe={layerOrPluginHookView} env={env} />

      <PluginsPanel
        isRoot={isRoot}
        plugins={context.plugins}
        // Every plugin comes from a plugin folder.
        origin={() => "directory"}
        lists={pluginListsOf(context)}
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
        off={stateCounts(context.mcpServers, MCP_OFF_STATES)}
        status={(server) => serverStatus(server, MCP_OFF_STATES)}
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
