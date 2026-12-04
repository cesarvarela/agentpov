/**
 * The one place that knows every provider's screen: it picks the screen
 * from the context's `agent`, and each screen sees only its own provider's
 * context. Shared desktop code reaches provider screens through here.
 */
import type { AgentContext, CodexSessionOptions } from "@agentpov/core";

import { ContextView } from "../components/ContextView";
import { AntigravityScreen } from "./antigravity";
import { ClaudeCodeScreen } from "./claude-code";
import { CodexScreen } from "./codex";
import type { ScreenProps } from "./types";

export type { ScreenProps } from "./types";

export interface ProviderScreenProps extends ScreenProps<AgentContext | null> {
  /** Codex's session preview; the other screens have none. */
  codexSession?: CodexSessionOptions;
  onCodexSessionChange?: (session: CodexSessionOptions) => void;
  onRefresh?: () => void;
}

/** The screen for whichever provider resolved `context`. */
export function ProviderScreen({
  codexSession,
  onCodexSessionChange,
  onRefresh,
  ...props
}: ProviderScreenProps) {
  const { context } = props;
  // With no context at all (a failed resolution) no provider has spoken;
  // the screen keeps the wording it had before providers had screens.
  if (context === null) return <ClaudeCodeScreen {...props} context={null} />;
  switch (context.agent) {
    case "claude-code":
      return <ClaudeCodeScreen {...props} context={context} />;
    case "antigravity":
      return <AntigravityScreen {...props} context={context} />;
    case "grok-build":
      return <ContextView {...props} context={context} />;
    case "codex":
      return (
        <CodexScreen
          {...props}
          context={context}
          session={codexSession}
          onSessionChange={onCodexSessionChange}
          onRefresh={onRefresh}
        />
      );
  }
}
