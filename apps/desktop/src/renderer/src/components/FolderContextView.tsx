import {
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
  WorkflowsPanel,
} from "../kit";
import { FolderScreen, ScreenFooter } from "../frame";
import {
  NO_CONTEXT_TEXT,
  folderTitle,
  instructionEntries,
  memoryDir,
  memoryEntries,
  ruleTargetsFolder,
  screenEnv,
  splitFolderEntries,
  type ScreenContext,
} from "../lib/derive";
import type { SourceTarget } from "../hooks/useSource";
import {
  hookView,
  instructionRow,
  mcpOffParts,
  mcpStatus,
  outputStyleRow,
  pluginOrigin,
  SKILL_SOURCE_LABEL,
  SKILL_SOURCE_ORDER,
  workflowRow,
} from "./ContextPanels";

interface FolderContextViewProps {
  context: ScreenContext | null;
  /** Project root. */
  folder: string;
  /** Absolute path of the selected folder. */
  target: string;
  homeDir: string;
  loading: boolean;
  activeSourceKey: string | null;
  onOpenSource: (target: SourceTarget) => void;
}

/**
 * What an agent already carries when it walks into a folder: the instructions
 * loaded for it, every permission rule that could cover something inside it,
 * and the hooks, skills, subagents and MCP servers available there.
 */
export function FolderContextView({
  context,
  folder,
  target,
  homeDir,
  loading,
  activeSourceKey,
  onOpenSource,
}: FolderContextViewProps) {
  const env = screenEnv(folder, homeDir, activeSourceKey, onOpenSource);
  const { isRoot, label } = folderTitle(folder, target, homeDir);
  const showEmptyMemory = context?.conclusions.showEmptyMemory ?? NO_CONTEXT_TEXT.showEmptyMemory;

  // Same split as the file view: CLAUDE.md and its imports here, memory files
  // in their own panel. Root sees one undivided list; a subfolder leads with
  // what it adds on top of the root and shows the rest as inherited.
  const instructions = context ? instructionEntries(context) : [];
  const split = isRoot
    ? { own: [], inherited: instructions }
    : splitFolderEntries(instructions, target);
  const memory = context ? memoryEntries(context) : [];

  return (
    <FolderScreen
      isRoot={isRoot}
      label={label}
      title={target}
      rootIntro={context?.conclusions.text.folderIntro ?? NO_CONTEXT_TEXT.folderIntro}
      chips={
        context ? (
          <SessionChipRow
            conclusions={context.conclusions}
            note={context.effective?.permissionMode.note}
            env={env}
          />
        ) : null
      }
    >
      <FolderInstructionsPanel
        isRoot={isRoot}
        setting={context?.conclusions.instructionFiles}
        own={split.own}
        inherited={split.inherited}
        loading={loading}
        empty={context?.conclusions.text.noInstructions.folder ?? NO_CONTEXT_TEXT.noInstructions.folder}
        env={env}
        render={(entry, link) => instructionRow(entry, link, env)}
      />

      {showEmptyMemory || memory.length > 0 ? (
        <MemoryPanel dir={memoryDir(memory, homeDir)} entries={memory} env={env} />
      ) : null}

      <FolderPermissionsPanel
        isRoot={isRoot}
        loading={loading}
        rules={context?.permissions ?? null}
        notes={context?.conclusions.ruleNotes ?? []}
        targetsFolder={(rule) => ruleTargetsFolder(rule, folder, target, homeDir)}
        env={env}
      />

      <SandboxSection
        sandbox={context?.sandbox}
        text={context?.conclusions.sandbox}
        targetKind="directory"
        env={env}
      />

      <FolderHooksPanel
        isRoot={isRoot}
        hooks={context?.hooks ?? []}
        describe={hookView}
        env={env}
      />

      {context ? (
        <PluginsPanel
          isRoot={isRoot}
          plugins={context.plugins}
          origin={pluginOrigin}
          lists={{
            rules: context.memory,
            skills: context.skills,
            agents: context.agents,
            hooks: context.hooks,
            mcpServers: context.mcpServers,
            outputStyles: context.outputStyles ?? [],
            workflows: context.workflows ?? [],
          }}
          env={env}
        />
      ) : null}

      <SkillsPanel
        isRoot={isRoot}
        skills={context?.skills ?? []}
        order={SKILL_SOURCE_ORDER}
        label={(source) => SKILL_SOURCE_LABEL[source]}
        env={env}
      />

      <SubagentsPanel
        isRoot={isRoot}
        agents={context?.agents ?? []}
        env={env}
      />

      <McpServersPanel
        isRoot={isRoot}
        servers={context?.mcpServers ?? []}
        off={mcpOffParts(context?.mcpServers ?? [])}
        status={mcpStatus}
        env={env}
      />

      <OutputStylesPanel
        setting={context?.effective?.outputStyle}
        styles={context?.outputStyles ?? []}
        env={env}
        render={outputStyleRow}
      />

      <WorkflowsPanel
        isRoot={isRoot}
        workflows={context?.workflows ?? []}
        env={env}
        render={(workflow, link) => workflowRow(workflow, link, env)}
      />

      <ScreenFooter diagnostics={context?.diagnostics ?? []} legend={context !== null} />
    </FolderScreen>
  );
}
