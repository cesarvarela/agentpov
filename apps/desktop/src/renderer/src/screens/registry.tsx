/**
 * The one place that knows every provider's screen: it picks the screen
 * from the context's `agent`, and each screen sees only its own provider's
 * context; and it picks the source pane's view of a file, the file owner's
 * own or the shared one. Shared desktop code reaches provider screens
 * through here.
 */
import type { AgentContext, AgentId } from "@agentpov/core";
import type { FileRoute } from "@agentpov/core/files";

import { sharedViewers, type SourceViewer } from "../viewers";
import { AntigravityScreen, antigravityViewers } from "./antigravity";
import { ClaudeCodeScreen, claudeCodeViewers } from "./claude-code";
import { CodexScreen, codexViewers } from "./codex";
import { GrokBuildScreen, grokBuildViewers } from "./grok-build";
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

/** Each provider's own source-pane views, by the kind its files are routed as. */
const OWN_VIEWERS: { readonly [Id in AgentId]: Readonly<Partial<Record<string, SourceViewer>>> } = {
  "claude-code": claudeCodeViewers,
  codex: codexViewers,
  antigravity: antigravityViewers,
  "grok-build": grokBuildViewers,
};

/**
 * How the source pane shows a file routed as `route`: its owner's own view
 * of the kind, else the shared one; `null` for plain text. A `settings` file
 * always has an owner, and only its owner knows which keys it reads, so
 * there is no shared settings view.
 */
export function viewerFor(route: Pick<FileRoute, "kind" | "owner">): SourceViewer | null {
  if (route.kind === "text") return null;
  const own = route.owner ? OWN_VIEWERS[route.owner][route.kind] : undefined;
  return own ?? sharedViewers[route.kind] ?? null;
}
