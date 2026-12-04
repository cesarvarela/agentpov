import {
  FileHooksPanel,
  FileInstructionsPanel,
  FilePermissionsPanel,
  MemoryPanel,
  SandboxSection,
  SessionChipRow,
} from "../kit";
import { FileScreen, ScreenFooter, TargetViews } from "../frame";
import {
  NO_CONTEXT_TEXT,
  editHooks,
  fileTitle,
  instructionEntries,
  isInstructionFile,
  memoryDir,
  memoryEntries,
  screenEnv,
  type ScreenContext,
} from "../lib/derive";
import type { FileDetail, SelectedTarget } from "../hooks/useProject";
import type { SourceTarget } from "../hooks/useSource";
import { hookView, instructionRow } from "./ContextPanels";
import { FolderContextView } from "./FolderContextView";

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
export function ContextView({ target, ...props }: ContextViewProps) {
  return (
    <TargetViews
      target={target}
      folder={(path) => <FolderContextView {...props} target={path} />}
      file={(path) => <FileContextView {...props} file={path} />}
    />
  );
}
