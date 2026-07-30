# Pi upstream provenance

- Repository: https://github.com/earendil-works/pi
- Release: `v0.83.0`
- Commit: `845d6ff`
- License: MIT
- Upstream packages studied: `packages/agent` (`@earendil-works/pi-agent-core`) and the browser-safe message/stream types from `packages/ai`.

`src/upstream` is a deliberately small TypeScript adaptation of Pi's Agent loop and
AgentHarness lifecycle. It keeps the Pi execution model—stream one assistant turn,
execute typed tool calls, append tool results, and continue—while replacing Pi's
provider and Node environment layers with Locode's existing `ModelAdapter`,
`WorkspaceAdapter`, and `RuntimeTool` contracts.

The following upstream areas are intentionally excluded:

- coding-agent CLI, configuration directory, shell and terminal UI
- Node filesystem/path/process adapters
- built-in provider authentication and API-key loading
- Pi's native MCP integration

Project-specific adapters live outside `src/upstream`. When updating Pi, compare
the upstream event loop, abort behavior, parallel/sequential tool semantics, and
message finalization before changing the pinned version above.

## Adapted file manifest

- `src/upstream/agentHarness.ts`
  - Adapted from the lifecycle and event semantics of
    `packages/agent/src/agent.ts`, `agent-loop.ts`, and `types.ts`.
  - Uses Locode `ModelAdapter` and `RuntimeMessage` instead of Pi provider
    packages.

## Local patch summary

- Browser `AbortSignal` is propagated through model turns and parent Fork Skill
  cancellation.
- Tool calls execute sequentially so Locode workspace mutations preserve order.
- Harness lifecycle events are translated once; domain tools may emit file,
  workspace, Skill, and permission events but duplicate generic tool
  start/result events are discarded.
- Node providers, shell execution, configuration directories, authentication,
  and native MCP loading are removed.
