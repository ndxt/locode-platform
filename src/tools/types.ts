import type { AgentStreamEvent } from '../protocol/events.js'
import type { RuntimeToolSchema } from '../protocol/tools.js'
import type { RuntimeContainer } from '../runtime/RuntimeContainer.js'

export interface ToolExecutionResult {
  content: string
  isError?: boolean
  data?: unknown
  modelVisibleContent?: string
  fullResult?: unknown
}

export interface ToolExecutionContext {
  container: RuntimeContainer
  toolUseId: string
  agentId?: string
  runSubagent(input: {
    agentType: string
    description: string
    prompt: string
    model?: string
    maxTurns?: number
    parentToolUseId?: string
  }): AsyncGenerator<AgentStreamEvent, string>
}

export interface RuntimeTool extends RuntimeToolSchema {
  execute(
    input: unknown,
    context: ToolExecutionContext,
  ): AsyncGenerator<AgentStreamEvent, ToolExecutionResult>
}

export function toolResult(content: string, data?: unknown): ToolExecutionResult {
  return { content, data }
}

export function toolError(content: string, data?: unknown): ToolExecutionResult {
  return { content, isError: true, data }
}
