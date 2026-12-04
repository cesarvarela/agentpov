import type { ClaudeCodeContext } from "@agentpov/core";

import {
  FileHooksPanel,
  FileInstructionsPanel,
  FilePermissionsPanel,
  MemoryPanel,
  SandboxSection,
  SessionChipRow,
} from "../../kit";
import { FileScreen, ScreenFooter } from "../../frame";
import { fileTitle, memoryDir, screenEnv } from "../../lib/derive";
import type { ScreenProps } from "../types";
import {
  NO_CONTEXT_TEXT,
  editHooks,
  hookView,
  instructionEntries,
  instructionRow,
  isInstructionFile,
  memoryEntries,
} from "./entries";

/** Everything that shapes Claude Code's next tool call on one file. */
export function FileView({
  context,
  detail,
  folder,
  file,
  homeDir,
  loading,
  activeSourceKey,
  onOpenSource,
}: Omit<ScreenProps<ClaudeCodeContext | null>, "target"> & {
  /** Absolute path of the selected file. */
  file: string;
}) {
  const env = screenEnv(folder, homeDir, activeSourceKey, onOpenSource);
  const title = fileTitle(file, folder, homeDir);
  const text = context?.conclusions.text ?? NO_CONTEXT_TEXT;
  const showEmptyMemory = context?.conclusions.showEmptyMemory ?? NO_CONTEXT_TEXT.showEmptyMemory;

  const instructions = context ? instructionEntries(context) : [];
  const memory = context ? memoryEntries(context) : [];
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
        context ? (
          <SessionChipRow
            conclusions={context.conclusions}
            note={context.effective?.permissionMode.note}
            env={env}
          />
        ) : null
      }
    >
      <FileInstructionsPanel
        setting={context?.conclusions.instructionFiles}
        entries={instructions}
        // CLAUDE.md, AGENTS.md, `.claude/rules` files and the managed
        // `claudeMd` text; imports are counted inside the file that pulls
        // them in.
        files={instructions.filter(isInstructionFile).length}
        rules={instructions.filter((entry) => entry.kind === "rule").length}
        loading={loading}
        empty={text.noInstructions.file}
        env={env}
        render={(entry, link) => instructionRow(entry, link, env)}
      />

      {showEmptyMemory || memory.length > 0 ? (
        <MemoryPanel dir={memoryDir(memory, homeDir)} entries={memory} env={env} />
      ) : null}

      <FilePermissionsPanel
        loading={loading}
        resolved={
          context
            ? {
                conclusions: context.conclusions,
                rules: context.permissions,
                settings: context.settings,
                subject: title.rel,
              }
            : null
        }
        env={env}
      />

      <SandboxSection
        sandbox={context?.sandbox}
        text={context?.conclusions.sandbox}
        targetKind="file"
        env={env}
      />

      <FileHooksPanel
        scope={text.editHooks}
        empty={text.noEditHooks}
        hooks={context ? editHooks(context) : []}
        describe={hookView}
        env={env}
      />

      <ScreenFooter diagnostics={context?.diagnostics ?? []} legend={context !== null} />
    </FileScreen>
  );
}
