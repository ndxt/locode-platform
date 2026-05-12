import { ClaudeCodeRuntime } from './ClaudeCodeRuntime.js'
import { RuntimeAttachmentStore } from './attachments.js'
import { RuntimeMemoryLoader } from './memory.js'
import { RuntimeWebFetchClient } from './webFetch.js'
import type { ClaudeCodeAgentRuntime, CreateRuntimeOptions } from './types.js'
import type { RuntimeServiceFactories } from './services.js'

export async function createNodeClaudeCodeAgentRuntime(
  options: CreateRuntimeOptions,
): Promise<ClaudeCodeAgentRuntime> {
  const services: RuntimeServiceFactories = {
    createAttachmentService(input) {
      return new RuntimeAttachmentStore(input)
    },
    createMemoryService(input) {
      return new RuntimeMemoryLoader(input)
    },
    createWebFetchService(input) {
      return new RuntimeWebFetchClient(input)
    },
    ...options.services,
  }
  return new ClaudeCodeRuntime({
    ...options,
    services,
  })
}
