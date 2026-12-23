import type { AgentId } from "@agentpov/core";
import { isProviderId } from "@agentpov/core/files";
import { AGENTS } from "@agentpov/ui";

/** Can this agent be picked: it has a provider and isn't marked as coming. */
export function isSelectableAgent(id: unknown): id is AgentId {
  return isProviderId(id) && AGENTS.some((entry) => entry.id === id && entry.supported);
}
