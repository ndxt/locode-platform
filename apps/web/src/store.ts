import { create } from 'zustand'
import type { AgentStreamEvent, PermissionDecision, RuntimeAttachment } from '@local/claude-code-agent-runtime/browser'
import {
  appendUserTimelineItem,
  appendLocalContextTimelineItem,
  appendLocalSystemTimelineItem,
  createRuntimeEventRecord,
  reduceTimelineEvent,
  resolveTimelinePermission,
  type LatestContextUsage,
  type PermissionRequestEvent,
  type RuntimeEventRecord,
  type TimelineItem,
} from '@local/claude-code-agent-web-ui'

interface AppState {
  timelineItems: TimelineItem[]
  rawEvents: RuntimeEventRecord[]
  pendingPermission?: PermissionRequestEvent
  running: boolean
  addUserMessage(text: string, attachments?: RuntimeAttachment[]): void
  addLocalSystemMessage(title: string, detail?: string): void
  addLocalContextUsage(usage: LatestContextUsage): void
  addRuntimeEvent(event: AgentStreamEvent): void
  hydrateConversation(items: TimelineItem[], rawEvents?: RuntimeEventRecord[]): void
  clearPermission(decision?: PermissionDecision): void
  clearConversation(): void
  setRunning(running: boolean): void
}

export const useAppStore = create<AppState>((set, get) => {
  let pendingDeltaEvents: AgentStreamEvent[] = []
  let pendingDeltaFlush: ReturnType<typeof scheduleFrame> | undefined

  function applyRuntimeEvents(events: AgentStreamEvent[]) {
    set(state => {
      let timelineItems = state.timelineItems
      let pendingPermission = state.pendingPermission
      const records = events.map(event => createRuntimeEventRecord(event))
      for (const event of events) {
        timelineItems = reduceTimelineEvent(timelineItems, event)
        pendingPermission = event.type === 'permission_request'
          ? event
          : event.type === 'permission_resolved' && pendingPermission?.requestId === event.requestId
            ? undefined
            : pendingPermission
      }
      return {
        rawEvents: [...state.rawEvents, ...records].slice(-300),
        timelineItems,
        pendingPermission,
      }
    })
  }

  function flushPendingDeltaEvents() {
    if (pendingDeltaEvents.length === 0) return
    const events = pendingDeltaEvents
    pendingDeltaEvents = []
    pendingDeltaFlush = undefined
    applyRuntimeEvents(events)
  }

  function enqueueRuntimeEvent(event: AgentStreamEvent) {
    if (event.type !== 'assistant_text_delta' && event.type !== 'thinking_delta') {
      flushPendingDeltaEvents()
      applyRuntimeEvents([event])
      return
    }
    pendingDeltaEvents.push(event)
    pendingDeltaFlush ??= scheduleFrame(flushPendingDeltaEvents)
  }

  return {
    timelineItems: [],
    rawEvents: [],
    running: false,
    addUserMessage(text, attachments = []) {
      flushPendingDeltaEvents()
      set(state => ({
        timelineItems: appendUserTimelineItem(state.timelineItems, text, attachments),
      }))
    },
    addLocalSystemMessage(title, detail) {
      flushPendingDeltaEvents()
      set(state => ({
        timelineItems: appendLocalSystemTimelineItem(state.timelineItems, title, detail),
      }))
    },
    addLocalContextUsage(usage) {
      flushPendingDeltaEvents()
      set(state => ({
        timelineItems: appendLocalContextTimelineItem(state.timelineItems, usage),
      }))
    },
    addRuntimeEvent(event) {
      enqueueRuntimeEvent(event)
    },
    hydrateConversation(items, rawEvents = []) {
      flushPendingDeltaEvents()
      set({
        timelineItems: items,
        rawEvents,
        pendingPermission: undefined,
        running: false,
      })
    },
    clearPermission(decision) {
      flushPendingDeltaEvents()
      const pending = get().pendingPermission
      set(state => ({
        pendingPermission: undefined,
        timelineItems: pending && decision
          ? resolveTimelinePermission(state.timelineItems, pending.requestId, decision)
          : state.timelineItems,
      }))
    },
    clearConversation() {
      pendingDeltaEvents = []
      pendingDeltaFlush?.cancel()
      pendingDeltaFlush = undefined
      set({
        timelineItems: [],
        rawEvents: [],
        pendingPermission: undefined,
        running: false,
      })
    },
    setRunning(running) {
      if (!running) flushPendingDeltaEvents()
      set({ running })
    },
  }
})

export type { PermissionRequestEvent, RuntimeEventRecord, TimelineItem }

function scheduleFrame(callback: () => void): { cancel(): void } {
  if (typeof requestAnimationFrame === 'function' && typeof cancelAnimationFrame === 'function') {
    const handle = requestAnimationFrame(callback)
    return { cancel: () => cancelAnimationFrame(handle) }
  }
  const handle = setTimeout(callback, 16)
  return { cancel: () => clearTimeout(handle) }
}
