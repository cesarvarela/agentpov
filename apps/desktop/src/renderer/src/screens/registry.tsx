/**
 * The one place that knows every provider's screen: it picks the screen
 * from the context's `agent`, and each screen sees only its own provider's
 * context. Shared desktop code reaches provider screens through here.
 */
import type { AgentContext } from "@agentpov/core";

import { AntigravityScreen } from "./antigravity";
import { ClaudeCodeScreen } from "./claude-code";
import { CodexScreen } from "./codex";
import { GrokBuildScreen } from "./grok-build";
import type { ScreenProps } from "./types";

export type { ScreenProps } from "./types";

export interface ProviderScreenProps extends ScreenProps<AgentContext | null> {
  /**
   * What the provider's screen set for this session, kept by the shell
   * without looking inside; a screen that keeps one gets it back here.
   */
  session?: unknown;
  onSessionChange?: (session: unknown) => void;
  onRefresh?: () => void;
}

/** The screen for whichever provider resolved `context`. */
export function ProviderScreen({
  session,
  onSessionChange,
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
      return <GrokBuildScreen {...props} context={context} />;
    case "codex":
      return (
        <CodexScreen
          {...props}
          context={context}
          session={session}
          onSessionChange={onSessionChange}
          onRefresh={onRefresh}
        />
      );
  }
}
