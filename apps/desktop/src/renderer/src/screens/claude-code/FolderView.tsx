import type { ClaudeCodeContext } from "@agentpov/core";

import {
  FolderHooksPanel,
  FolderInstructionsPanel,
  FolderPermissionsPanel,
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
  WorkflowsPanel,
} from "../../kit";
import { FolderScreen, ScreenFooter } from "../../frame";
import {
  folderTitle,
  memoryDir,
  screenEnv,
  splitByFlags,
} from "../../lib/derive";
import type { ScreenProps } from "../types";
import {
  NO_CONTEXT_TEXT,
  hookView,
  instructionEntries,
  instructionRow,
  MCP_NOTE_STATES,
  MCP_OFF_STATES,
  MCP_PLAIN_STATES,
  memoryEntries,
  outputStyleRow,
  pluginOrigin,
  SKILL_SOURCE_LABEL,
  SKILL_SOURCE_ORDER,
  workflowRow,
} from "./entries";

/**
 * What an agent already carries when it walks into a folder: the instructions
 * loaded for it, every permission rule that could cover something inside it,
 * and the hooks, skills, subagents and MCP servers available there.
 */
export function FolderView({
  context,
  folder,
  target,
  homeDir,
  loading,
  activeSourceKey,
  onOpenSource,
}: Omit<ScreenProps<ClaudeCodeContext | null>, "target" | "detail"> & {
  /** Absolute path of the selected folder. */
  target: string;
}) {
  const env = screenEnv(folder, homeDir, activeSourceKey, onOpenSource);
  const title = folderTitle(folder, target, homeDir);
  const { isRoot } = title;
  const showEmptyMemory = context?.conclusions.showEmptyMemory ?? NO_CONTEXT_TEXT.showEmptyMemory;

  // Same split as the file view: CLAUDE.md and its imports here, memory files
  // in their own panel.
  const instructions = context ? instructionEntries(context) : [];
  // Which of them the folder itself adds is Claude Code's decision
  // (`addedByFolder`, one per `memory` entry).
  const split = splitByFlags(
    instructions,
    context
      ? instructions.map((entry) => context.conclusions.addedByFolder[context.memory.indexOf(entry)] === true)
      : [],
  );
  const memory = context ? memoryEntries(context) : [];

  return (
    <FolderScreen
      {...title}
      rootIntro={context?.conclusions.text.folderIntro ?? NO_CONTEXT_TEXT.folderIntro}
      chips={
        context ? (
          <SessionChipRow
            chips={context.conclusions.sessionChips}
            trust={context.conclusions.text.trust}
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

      <MemoryPanel
        dir={memoryDir(memory, homeDir)}
        entries={memory}
        showEmpty={showEmptyMemory}
        env={env}
      />

      <FolderPermissionsPanel
        isRoot={isRoot}
        loading={loading}
        rules={context?.permissions ?? null}
        notes={context?.conclusions.ruleNotes ?? []}
        aimsAtFolder={context?.conclusions.ruleAimsAtFolder ?? []}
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
          lists={pluginListsOf(context)}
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
        off={stateCounts(context?.mcpServers ?? [], MCP_NOTE_STATES)}
        status={(server) => serverStatus(server, MCP_OFF_STATES, MCP_PLAIN_STATES)}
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
