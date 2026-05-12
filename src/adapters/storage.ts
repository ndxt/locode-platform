import type { RuntimeMessage } from '../protocol/events.js'
import type { StorageAdapter } from './types.js'

export function createMemoryStorageAdapter(): StorageAdapter {
  const transcripts = new Map<string, RuntimeMessage[]>()
  const sidechains = new Map<string, RuntimeMessage[]>()
  const metadata = new Map<string, Record<string, unknown>>()

  return {
    async appendTranscript(sessionId, messages) {
      transcripts.set(sessionId, [...(transcripts.get(sessionId) ?? []), ...messages])
    },
    async readTranscript(sessionId) {
      return [...(transcripts.get(sessionId) ?? [])]
    },
    async appendSidechainTranscript(agentId, messages) {
      sidechains.set(agentId, [...(sidechains.get(agentId) ?? []), ...messages])
    },
    async readSidechainTranscript(agentId) {
      return [...(sidechains.get(agentId) ?? [])]
    },
    async writeAgentMetadata(agentId, value) {
      metadata.set(agentId, { ...value })
    },
    async readAgentMetadata(agentId) {
      const value = metadata.get(agentId)
      return value ? { ...value } : undefined
    },
  }
}
