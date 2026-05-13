import { create } from 'zustand'
import type { AgentStreamEvent, PermissionDecision, RuntimeAttachment } from '@local/claude-code-agent-runtime/browser'
import {
  appendUserTimelineItem,
  appendLocalSystemTimelineItem,
  createRuntimeEventRecord,
  reduceTimelineEvent,
  resolveTimelinePermission,
} from './chat/timelineReducer.js'
import type { PermissionRequestEvent, RuntimeEventRecord, TimelineItem } from './chat/types.js'

interface AppState {
  timelineItems: TimelineItem[]
  rawEvents: RuntimeEventRecord[]
  pendingPermission?: PermissionRequestEvent
  running: boolean
  addUserMessage(text: string, attachments?: RuntimeAttachment[]): void
  addLocalSystemMessage(title: string, detail?: string): void
  addRuntimeEvent(event: AgentStreamEvent): void
  clearPermission(decision?: PermissionDecision): void
  setRunning(running: boolean): void
}

export const useAppStore = create<AppState>((set, get) => ({
  timelineItems: [],
  rawEvents: [],
  running: false,
  addUserMessage(text, attachments = []) {
    set(state => ({
      timelineItems: appendUserTimelineItem(state.timelineItems, text, attachments),
    }))
  },
  addLocalSystemMessage(title, detail) {
    set(state => ({
      timelineItems: appendLocalSystemTimelineItem(state.timelineItems, title, detail),
    }))
  },
  addRuntimeEvent(event) {
    const record = createRuntimeEventRecord(event)
    set(state => ({
      rawEvents: [...state.rawEvents, record].slice(-300),
      timelineItems: reduceTimelineEvent(state.timelineItems, event),
      pendingPermission: event.type === 'permission_request'
        ? event
        : event.type === 'permission_resolved' && state.pendingPermission?.requestId === event.requestId
          ? undefined
          : state.pendingPermission,
    }))
  },
  clearPermission(decision) {
    const pending = get().pendingPermission
    set(state => ({
      pendingPermission: undefined,
      timelineItems: pending && decision
        ? resolveTimelinePermission(state.timelineItems, pending.requestId, decision)
        : state.timelineItems,
    }))
  },
  setRunning(running) {
    set({ running })
  },
}))

export type { PermissionRequestEvent, RuntimeEventRecord, TimelineItem }
