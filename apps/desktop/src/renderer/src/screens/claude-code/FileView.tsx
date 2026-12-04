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
import { fileHeader, memoryDir, screenEnv } from "../../lib/derive";
import type { ScreenProps } from "../types";
import {
  NO_CONTEXT_TEXT,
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
  const { header, subject } = fileHeader(file, folder, homeDir, activeSourceKey, onOpenSource);
  const text = context?.conclusions.text ?? NO_CONTEXT_TEXT;
  const showEmptyMemory = context?.conclusions.showEmptyMemory ?? NO_CONTEXT_TEXT.showEmptyMemory;

  const instructions = context ? instructionEntries(context) : [];
  const memory = context ? memoryEntries(context) : [];

  return (
    <FileScreen
      {...header}
      detail={detail}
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

      <MemoryPanel
        dir={memoryDir(memory, homeDir)}
        entries={memory}
        showEmpty={showEmptyMemory}
        env={env}
      />

      <FilePermissionsPanel
        loading={loading}
        resolved={
          context
            ? {
                verdicts: context.conclusions.verdicts,
                denyRules: context.conclusions.denyRules,
                ruleNotes: context.conclusions.ruleNotes,
                rules: context.permissions,
                settings: context.settings,
                subject,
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
        hooks={context?.hooks ?? []}
        describe={hookView}
        env={env}
      />

      <ScreenFooter diagnostics={context?.diagnostics ?? []} legend={context !== null} />
    </FileScreen>
  );
}
