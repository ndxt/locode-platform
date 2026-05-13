import type { AgentStreamEvent } from '../protocol/events.js'

export class RuntimeEventBus {
  private listeners = new Set<(event: AgentStreamEvent) => void>()

  emit(event: AgentStreamEvent): void {
    for (const listener of this.listeners) listener(event)
  }

  subscribe(listener: (event: AgentStreamEvent) => void): () => void {
    this.listeners.add(listener)
    return () => this.listeners.delete(listener)
  }
}
