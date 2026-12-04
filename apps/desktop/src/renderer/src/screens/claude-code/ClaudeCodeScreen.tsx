import type { ClaudeCodeContext } from "@agentpov/core";

import { TargetViews } from "../../frame";
import type { ScreenProps } from "../types";
import { FileView } from "./FileView";
import { FolderView } from "./FolderView";

/**
 * Claude Code's screen: the file view for a selected file, the folder view
 * for a folder. Also shown with no context at all, whichever provider was
 * picked (see `NO_CONTEXT_TEXT`).
 */
export function ClaudeCodeScreen({ target, ...props }: ScreenProps<ClaudeCodeContext | null>) {
  return (
    <TargetViews
      target={target}
      folder={(path) => <FolderView {...props} target={path} />}
      file={(path) => <FileView {...props} file={path} />}
    />
  );
}
