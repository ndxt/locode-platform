import type { AgentStreamEvent } from '../../protocol/events.js'
import type { PermissionDecision, ToolPermissionRequest } from '../../protocol/permissions.js'
import type { SkillEffort } from '../../protocol/skills.js'
import type { RuntimeToolCall } from '../../protocol/tools.js'
import type { RuntimeContainer } from '../../runtime/RuntimeContainer.js'
import { createRuntimeSkillProvider } from '../../runtime/skills.js'
import type {
  RuntimeTool,
  ToolExecutionContext,
  ToolExecutionResult,
  ToolPermissionService,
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
    allowedTools?: string[]
    effort?: SkillEffort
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
  const eventResult = result.isError || modelContent.truncated
    ? result.content
    : result.data ?? result.content

  yield {
    type: 'tool_result',
    toolUseId: toolCall.id,
    toolName: toolCall.name,
    result: eventResult,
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
  if (result.contextPatch !== undefined) metadata.contextPatch = result.contextPatch
  if (result.newMessages?.length) metadata.newMessages = result.newMessages.length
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
  const skillsProvider = createRuntimeSkillProvider(container.adapters)
  return {
    sessionId: container.sessionId,
    cwd: container.cwd,
    currentDirectory: container.currentDirectory,
    workspace: container.adapters.workspace,
    permissionChannel: createPermissionService(container),
    appState: container.appState,
    fileState: container.fileState,
    abortSignal: container.abortController.signal,
    planMode: container.planMode,
    attachmentStore: container.attachmentStore,
    webFetch: container.webFetch,
    webFetchClient: container.webFetchClient,
    skillsProvider,
    activateSkillsForPaths: async paths => {
      await skillsProvider?.activateForPaths?.(paths, {
        cwd: container.currentDirectory,
        workspace: container.adapters.workspace,
      })
    },
    mcp: container.adapters.mcp,
    lsp: container.adapters.lsp,
  }
}

function createPermissionService(container: RuntimeContainer): ToolPermissionService {
  return {
    async *request(request: Omit<ToolPermissionRequest, 'sessionId'>) {
      if (!request.forceAsk && isAllowedByActiveSkill(request.toolName, container.appState.get().skillAllowedTools)) {
        const decision: PermissionDecision = { behavior: 'allow' }
        yield {
          type: 'permission_resolved',
          requestId: request.requestId,
          decision,
        }
        return decision
      }
      return yield* container.permissionChannel.request(request)
    },
  }
}

function isAllowedByActiveSkill(toolName: string, allowedTools: string[] | undefined): boolean {
  if (!allowedTools?.length) return false
  const normalizedTool = normalizeToolName(toolName)
  return allowedTools.some(allowed => {
    const normalizedAllowed = normalizeToolName(allowed)
    return normalizedAllowed === '*' ||
      normalizedAllowed === normalizedTool ||
      normalizedAllowed === `${normalizedTool}:*`
  })
}

function normalizeToolName(value: string): string {
  return value.trim().split(/[(:\s]/, 1)[0] ?? value.trim()
}
