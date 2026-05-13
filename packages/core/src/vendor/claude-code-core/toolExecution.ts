import type { AgentStreamEvent } from '../../protocol/events.js'
import type { RuntimeToolCall } from '../../protocol/tools.js'
import type { RuntimeContainer } from '../../runtime/RuntimeContainer.js'
import type {
  RuntimeTool,
  ToolExecutionContext,
  ToolExecutionResult,
  ToolServices,
} from '../../tools/types.js'
import { toolError } from '../../tools/types.js'
import { errorToMessage } from './queryHelpers.js'

export async function* executeToolCall(input: {
  toolCall: RuntimeToolCall
  tools: RuntimeTool[]
  container: RuntimeContainer
  agentId?: string
  runSubagent(input: {
    agentType: string
    description: string
    prompt: string
    model?: string
    maxTurns?: number
    parentToolUseId?: string
  }): AsyncGenerator<AgentStreamEvent, string>
}): AsyncGenerator<AgentStreamEvent, ToolExecutionResult> {
  const { toolCall, tools, container, agentId } = input
  yield {
    type: 'tool_use_start',
    toolUseId: toolCall.id,
    toolName: toolCall.name,
    input: toolCall.input,
    agentId,
  }

  const tool = tools.find(candidate => candidate.name === toolCall.name)
  if (!tool) {
    const result = toolError(`Tool is not available: ${toolCall.name}`)
    yield {
      type: 'tool_result',
      toolUseId: toolCall.id,
      toolName: toolCall.name,
      result: result.content,
      isError: true,
      agentId,
    }
    return result
  }

  const context: ToolExecutionContext = {
    services: createToolServices(container),
    toolUseId: toolCall.id,
    agentId,
    runSubagent: subagentInput => input.runSubagent(subagentInput),
  }

  let result: ToolExecutionResult
  try {
    result = yield* drainTool(tool.execute(toolCall.input, context))
  } catch (error) {
    result = toolError(errorToMessage(error), error)
  }
  const modelContent = applyToolResultBudget(result, container.context?.toolResultBudget)

  yield {
    type: 'tool_result',
    toolUseId: toolCall.id,
    toolName: toolCall.name,
    result: modelContent.truncated ? result.content : result.data ?? result.content,
    isError: result.isError,
    agentId,
  }
  return {
    ...result,
    content: modelContent.content,
    modelVisibleContent: modelContent.content,
    fullResult: modelContent.truncated ? result.content : result.fullResult,
  }
}

export function toolResultMetadata(result: ToolExecutionResult): Record<string, unknown> | undefined {
  const metadata: Record<string, unknown> = {}
  if (result.data !== undefined) metadata.data = result.data
  if (result.fullResult !== undefined) metadata.fullResult = result.fullResult
  if (result.modelVisibleContent !== undefined && result.modelVisibleContent !== result.content) {
    metadata.modelVisibleContent = result.modelVisibleContent
  }
  return Object.keys(metadata).length > 0 ? metadata : undefined
}

function applyToolResultBudget(
  result: ToolExecutionResult,
  budget?: { maxModelChars?: number; preserveFullResult?: boolean },
): { content: string; truncated: boolean } {
  const configured = budget?.maxModelChars
  if (!configured || configured <= 0 || result.content.length <= configured) {
    return { content: result.modelVisibleContent ?? result.content, truncated: false }
  }
  const head = Math.max(0, Math.floor(configured * 0.65))
  const tail = Math.max(0, configured - head)
  const content = [
    result.content.slice(0, head),
    `\n\n[Tool result truncated for model context: ${result.content.length} chars total, ${configured} chars shown. Narrow the request or use offsets/includes for more detail.]\n\n`,
    result.content.slice(result.content.length - tail),
  ].join('')
  return { content, truncated: true }
}

async function* drainTool(
  generator: AsyncGenerator<AgentStreamEvent, ToolExecutionResult>,
): AsyncGenerator<AgentStreamEvent, ToolExecutionResult> {
  while (true) {
    const step = await generator.next()
    if (step.done === true) return step.value
    yield step.value
  }
}

function createToolServices(container: RuntimeContainer): ToolServices {
  return {
    sessionId: container.sessionId,
    cwd: container.cwd,
    currentDirectory: container.currentDirectory,
    workspace: container.adapters.workspace,
    permissionChannel: container.permissionChannel,
    appState: container.appState,
    fileState: container.fileState,
    abortSignal: container.abortController.signal,
    planMode: container.planMode,
    attachmentStore: container.attachmentStore,
    webFetch: container.webFetch,
    webFetchClient: container.webFetchClient,
    skillsProvider: container.adapters.skills,
    mcp: container.adapters.mcp,
    lsp: container.adapters.lsp,
  }
}
