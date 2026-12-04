# kitchen-sink fixture

Committed test fixture all-providers/kitchen-sink in the agentpov repo, copied out by `pnpm fixture run all-providers/kitchen-sink`.
Good targets: the folder itself, src/api/handler.ts, src/web/page.ts, src/legacy/old.ts,
secrets/key.txt (Read denied), secrets/public.txt (denied, then re-allowed locally).
Hooks append their event name to .hooks.log.
