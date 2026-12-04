import type { CodexContext, CodexSessionOptions } from "@agentpov/core";

import type { ScreenProps } from "../types";
import { CodexContextView } from "./CodexContextView";

/**
 * The session preview Codex's screen drives: profile, trust, startup
 * directory. The shell keeps it opaque and hands back only what this screen
 * set; core's Codex provider reads it again, checking each field.
 */
export interface CodexSessionProps {
  session?: unknown;
  onSessionChange?: (session: CodexSessionOptions) => void;
  /** Re-resolve the context. */
  onRefresh?: () => void;
}

const noop = () => {};

/** Codex's screen: kit rows in its own layout, one view for files and folders. */
export function CodexScreen({
  context,
  detail,
  homeDir,
  loading,
  activeSourceKey,
  onOpenSource,
  session = {},
  onSessionChange = noop,
  onRefresh = noop,
}: ScreenProps<CodexContext> & CodexSessionProps) {
  return (
    <CodexContextView
      context={context}
      detail={detail}
      homeDir={homeDir}
      loading={loading}
      session={session as CodexSessionOptions}
      onSessionChange={onSessionChange}
      onRefresh={onRefresh}
      activeSourceKey={activeSourceKey}
      onOpenSource={onOpenSource}
    />
  );
}
