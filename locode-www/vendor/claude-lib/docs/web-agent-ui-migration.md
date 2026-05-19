# Web Agent UI Migration Guide

This guide documents the internal package boundary for embedding the agent runtime and the React chat UI in another system. The current target is workspace-internal reuse, not publishing a standalone npm SDK.

## Package Roles

- `@local/claude-code-agent-core`: browser-safe runtime, protocol contracts, tools, skills, permissions, sessions, and adapter interfaces.
- `@local/claude-code-agent-runtime`: compatibility package. Use `@local/claude-code-agent-runtime/browser` in browser UI code and `@local/claude-code-agent-runtime/node` or the package root in Node-only code.
- `@local/claude-code-agent-web`: browser platform adapters, including IndexedDB workspace/storage/attachments, browser providers, proxy model, proxy MCP, proxy web fetch, and path helpers.
- `@local/claude-code-agent-web-ui`: reusable React workbench and chat UI. It exposes UI components, the UI event bus, timeline reducers, model option helpers, command helpers, and public view types.
- `apps/web`: host application composition. Do not use it as an SDK and do not import app files from another system.

Do not import `packages/*/src` paths from consumers. Use only package public exports so browser and Node conditions keep working.

## Recommended Data Flow

Use the UI package as a controlled view. The host owns runtime creation, persistence, permissions, and session switching.

```text
AgentStreamEvent
  -> reduceTimelineEvent or reduceTimelineStateEvent
  -> ChatSnapshot.items
  -> ChatPanel
  -> WebUiEvent
  -> host action or runtime session method
```

The host should keep these pieces separate:

- Runtime host: creates `ClaudeCodeAgentRuntime` with platform adapters.
- Event store: converts `AgentStreamEvent` into `TimelineItem[]` and tracks `pendingPermission`, `running`, and raw event records.
- UI snapshot builder: creates `ChatSnapshot` from store state and host state.
- UI event handler: handles `WebUiEvent` and calls runtime/session/workspace actions.

## Minimal Chat Integration

Import the UI CSS once at the app entrypoint.

```ts
import '@local/claude-code-agent-web-ui/styles.css'
```

Create a bus, subscribe to UI events, and pass a `ChatSnapshot` into `ChatPanel`.

```tsx
import { useEffect, useMemo, useState } from 'react'
import {
  ChatPanel,
  createRuntimeEventRecord,
  createWebUiEventBus,
  reduceTimelineEvent,
  type ChatSnapshot,
  type RuntimeEventRecord,
  type TimelineItem,
  type WebUiEvent,
} from '@local/claude-code-agent-web-ui'
import type { AgentStreamEvent } from '@local/claude-code-agent-runtime/browser'

function AgentChat({ host }: { host: RuntimeHost }) {
  const bus = useMemo(() => createWebUiEventBus(), [])
  const [items, setItems] = useState<TimelineItem[]>([])
  const [rawEvents, setRawEvents] = useState<RuntimeEventRecord[]>([])

  useEffect(() => bus.subscribe(event => {
    void handleWebUiEvent(host, event)
  }), [bus, host])

  function appendRuntimeEvent(event: AgentStreamEvent) {
    setItems(current => reduceTimelineEvent(current, event))
    setRawEvents(current => [...current, createRuntimeEventRecord(event)].slice(-300))
  }

  const snapshot: ChatSnapshot = {
    items,
    rawEvents,
    pendingPermission: host.pendingPermission,
    running: host.running,
    runStartedAt: host.runStartedAt,
    runElapsedOffsetMs: host.runElapsedOffsetMs,
    hostStatus: host.status,
    modelOptions: host.modelOptions,
    modelSelection: host.modelSelection,
    modelSelectorFocusToken: host.modelSelectorFocusToken,
    subagentsEnabled: host.subagentsEnabled,
    thinkingEnabled: host.thinkingEnabled,
    thinkingEffort: host.thinkingEffort,
    prompt: host.prompt,
    attachments: host.attachments,
    atSuggestions: host.atSuggestions,
    commandSuggestions: host.commandSuggestions,
    statusItems: host.statusItems,
    contextUsage: host.contextUsage,
    canSend: host.canSend,
    canClearSessionHistory: host.canClearSessionHistory,
    currentSessionId: host.currentSessionId,
    currentSessionTitle: host.currentSessionTitle,
    sessions: host.sessions,
    canManageSessions: host.canManageSessions,
  }

  return <ChatPanel snapshot={snapshot} bus={bus} />
}
```

The example omits the exact `RuntimeHost` implementation on purpose. The host should map UI events to the system-specific runtime/session APIs:

```ts
async function handleWebUiEvent(host: RuntimeHost, event: WebUiEvent) {
  switch (event.type) {
    case 'chat.send':
      await host.sendPrompt()
      return
    case 'chat.stop':
      host.interrupt()
      return
    case 'permission.resolve':
      await host.resolvePermission(event.decision, event.options)
      return
    case 'chat.model.select':
      host.setModelSelection(event.selection)
      return
    case 'chat.session.new':
      await host.createSession()
      return
    case 'chat.session.select':
      await host.selectSession(event.sessionId)
      return
    case 'chat.session.rename':
      await host.renameSession(event.sessionId, event.title)
      return
    case 'chat.session.delete':
      await host.deleteSession(event.sessionId)
      return
    default:
      host.handleWorkbenchEvent(event)
  }
}
```

## Runtime and Browser Adapters

Browser integrations should use browser-safe exports only.

```ts
import { createClaudeCodeAgentRuntime } from '@local/claude-code-agent-runtime/browser'
import {
  createBrowserAgentProvider,
  createBrowserSkillProvider,
  createIndexedDbAttachmentServiceFactory,
  createIndexedDbStorageAdapter,
  createIndexedDbWorkspaceAdapter,
  createProxyModelAdapter,
} from '@local/claude-code-agent-web'
```

The host is responsible for providing:

- A workspace adapter for file reads/writes.
- A storage adapter for transcripts, sidechains, metadata, and sessions.
- A model adapter or proxy model adapter.
- A permission adapter that bridges `permission_request` events to the UI.
- Optional services for attachments, memory, web fetch, MCP, LSP, agents, and skills.

Keep runtime adapters outside `@local/claude-code-agent-web-ui`. The UI package should not know how a host stores files, calls models, or enforces permissions.

## Chat Snapshot Notes

- `items` are display-ready timeline items. Use `reduceTimelineEvent` for simple array state or `reduceTimelineStateEvent` when the host wants normalized state.
- `rawEvents` are only for debug display and can be capped.
- `pendingPermission` should be the active runtime permission request. When it changes, only permission cards need active-state updates.
- `contextUsage` feeds the header context ring and `/context` status. The UI calculates display percentages from public fields.
- `sessions` are host-managed. The UI only emits create/select/rename/delete events.
- `attachments` should be runtime attachments created by host adapter logic, not raw app-private objects.

## Permissions

The UI renders permission requests from timeline items and resolves them through `permission.resolve`. The host must decide what `allowAll` means.

Keep dangerous permission scopes separate. For example, write/edit/create allow-all and delete allow-all should be tracked independently by the host permission adapter.

## Sessions

The chat header supports:

- Creating a new local session.
- Selecting a saved session.
- Renaming the current session title.
- Deleting a session.

The UI does not directly touch IndexedDB. A browser host can use `@local/claude-code-agent-web` storage/session helpers; another system can map the same UI events to its own store.

## Model Options and Context

Use `normalizeModelOptions`, `normalizeSelection`, and `modelContextForSelection` from the UI package when the host consumes `/api/model/options`-style data.

The UI only displays context usage. Runtime context budgets and automatic compaction must be configured when creating the runtime host.

## Migration Checklist

- Import CSS from `@local/claude-code-agent-web-ui/styles.css`.
- Build a host-owned `ChatSnapshot`.
- Subscribe to `WebUiEventBus` and handle every event used by the enabled panes.
- Feed runtime stream events into the exported timeline reducer helpers.
- Use package public exports only; do not import app shell or source-private paths.
- Run `pnpm -r check`, `pnpm check:browser`, `pnpm test`, and `pnpm test:exports` after changing exports or package boundaries.
