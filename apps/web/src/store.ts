import { create } from 'zustand'
import type { AgentStreamEvent } from '@local/claude-code-agent-runtime/browser'

export type PermissionRequestEvent = Extract<AgentStreamEvent, { type: 'permission_request' }>

export interface ChatMessage {
  id: string
  role: 'user' | 'assistant'
  text: string
  streaming?: boolean
}

export interface RuntimeEventRecord {
  id: string
  event: AgentStreamEvent
  createdAt: number
}

interface AppState {
  messages: ChatMessage[]
  events: RuntimeEventRecord[]
  pendingPermission?: PermissionRequestEvent
  running: boolean
  addUserMessage(text: string): void
  addRuntimeEvent(event: AgentStreamEvent): void
  clearPermission(): void
  setRunning(running: boolean): void
}

export const useAppStore = create<AppState>((set, get) => ({
  messages: [],
  events: [],
  running: false,
  addUserMessage(text) {
    set(state => ({
      messages: [
        ...state.messages,
        { id: `user_${Date.now()}_${Math.random().toString(36).slice(2)}`, role: 'user', text },
      ],
    }))
  },
  addRuntimeEvent(event) {
    const record: RuntimeEventRecord = {
      id: `event_${Date.now()}_${Math.random().toString(36).slice(2)}`,
      event,
      createdAt: Date.now(),
    }
    const messages = nextMessages(get().messages, event)
    set(state => ({
      events: [...state.events, record].slice(-300),
      messages,
      pendingPermission: event.type === 'permission_request' ? event : state.pendingPermission,
    }))
  },
  clearPermission() {
    set({ pendingPermission: undefined })
  },
  setRunning(running) {
    set({ running })
  },
}))

function nextMessages(messages: ChatMessage[], event: AgentStreamEvent): ChatMessage[] {
  if (event.type === 'assistant_text_delta') {
    const existing = messages.find(message => message.id === event.messageId)
    if (existing) {
      return messages.map(message =>
        message.id === event.messageId
          ? { ...message, text: message.text + event.text, streaming: true }
          : message,
      )
    }
    return [
      ...messages,
      { id: event.messageId, role: 'assistant', text: event.text, streaming: true },
    ]
  }
  if (event.type === 'assistant_message') {
    const existing = messages.find(message => message.id === event.messageId)
    if (existing) {
      return messages.map(message =>
        message.id === event.messageId
          ? { ...message, text: event.text || message.text, streaming: false }
          : message,
      )
    }
    if (!event.text) return messages
    return [...messages, { id: event.messageId, role: 'assistant', text: event.text }]
  }
  if (event.type === 'result') {
    return messages.map(message => message.role === 'assistant' ? { ...message, streaming: false } : message)
  }
  return messages
}
