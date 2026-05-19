import { ClaudeCodeRuntime } from './ClaudeCodeRuntime.js'
import type { ClaudeCodeAgentRuntime, CreateRuntimeOptions } from './types.js'

export async function createClaudeCodeAgentRuntime(
  options: CreateRuntimeOptions,
): Promise<ClaudeCodeAgentRuntime> {
  return new ClaudeCodeRuntime(options)
}
