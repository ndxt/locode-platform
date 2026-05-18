import {
  createClaudeCodeAgentRuntime,
  type ClaudeCodeAgentRuntime,
  type CreateRuntimeOptions,
  type RuntimeServiceFactories,
} from '@local/claude-code-agent-core'

export async function createNodeClaudeCodeAgentRuntime(
  options: CreateRuntimeOptions,
): Promise<ClaudeCodeAgentRuntime> {
  const services: RuntimeServiceFactories = {
    async createAttachmentService(input) {
      const { RuntimeAttachmentStore } = await import('./attachments.js')
      return new RuntimeAttachmentStore(input)
    },
    async createMemoryService(input) {
      const { RuntimeMemoryLoader } = await import('./memory.js')
      return new RuntimeMemoryLoader(input)
    },
    async createWebFetchService(input) {
      try {
        const { RuntimeWebFetchClient } = await import('./webFetch.js')
        return new RuntimeWebFetchClient(input)
      } catch (error) {
        throw optionalNodeFeatureError('webFetch', ['lru-cache', 'turndown'], error)
      }
    },
    ...options.services,
  }
  return createClaudeCodeAgentRuntime({
    ...options,
    services,
  })
}

function optionalNodeFeatureError(feature: string, packages: string[], cause: unknown): Error {
  const error = new Error(
    `Node ${feature} support requires optional peer dependencies: ${packages.join(', ')}.`,
  )
  const withCause = error as Error & { cause?: unknown }
  withCause.cause = cause
  return error
}
