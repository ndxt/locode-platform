import type { ModelStreamEvent } from '../../adapters/types.js'
import type { AgentStreamEvent, RuntimeMessage } from '../../protocol/events.js'
import type { RuntimeToolCall } from '../../protocol/tools.js'
import type { RuntimeContainer } from '../../runtime/RuntimeContainer.js'
import { randomUUID } from '../../runtime/ids.js'
import {
  analyzeContextUsage,
  shouldAutoCompact,
  shouldBlockContext,
} from '../../runtime/contextBudget.js'
import type { CompactSessionOptions } from '../../runtime/types.js'
import type { RuntimeTool } from '../../tools/types.js'
import { buildSystemPrompt } from './systemPrompt.js'
import {
  assertNeverModelEvent,
  createMessageId,
} from './queryHelpers.js'

type ToolAccumulator = {
  index: number
  id?: string
  name?: string
  inputText: string
}

export type TurnResult = {
  messageId: string
  text: string
  reasoning?: string
  toolCalls: RuntimeToolCall[]
  stopReason?: string | null
  usage?: unknown
}

export type RunModelTurnOptions = {
  toolChoice?: unknown
}

export async function* runModelTurn(input: {
  container: RuntimeContainer
  tools: RuntimeTool[]
  messages: RuntimeMessage[]
  agentId?: string
  parentToolUseId?: string
  agentPrompt?: string
  options?: RunModelTurnOptions
  compactMessages(options: CompactSessionOptions): AgentStreamEvent
  persistTranscript(): Promise<void>
}): AsyncGenerator<AgentStreamEvent, TurnResult> {
  const {
    container,
    tools,
    messages,
    agentId,
    parentToolUseId,
    agentPrompt,
  } = input
  const memory = await container.memoryLoader?.loadSystemPromptBlock()
  const appState = container.appState.get()
  const system = buildSystemPrompt({
    cwd: container.currentDirectory,
    tools,
    agents: container.agents,
    skills: container.skills,
    agentPrompt,
    memory,
    appState,
    planMode: container.planMode,
  })
  if (appState.planModeExitNotice) {
    container.appState.set(prev => ({ ...prev, planModeExitNotice: undefined }))
  }
  const toolAccumulators = new Map<string, ToolAccumulator>()
  let messageId = createMessageId('assistant')
  let text = ''
  let reasoning = ''
  let stopReason: string | null | undefined
  let usage: unknown
  const modelTools = tools.map(tool => ({
    name: tool.name,
    description: tool.description,
    inputSchema: tool.inputSchema,
  }))
  let contextUsage = await analyzeContextUsage({
    adapter: container.adapters.model,
    context: container.context,
    request: {
      sessionId: container.sessionId,
      model: container.model,
      system,
      messages,
      tools: modelTools,
      agentId,
    },
  })
  if (shouldAutoCompact(contextUsage)) {
    yield input.compactMessages({
      reason: 'auto',
      ...container.context?.compact,
    })
    await input.persistTranscript()
    contextUsage = await analyzeContextUsage({
      adapter: container.adapters.model,
      context: container.context,
      request: {
        sessionId: container.sessionId,
        model: container.model,
        system,
        messages,
        tools: modelTools,
        agentId,
      },
      compacted: true,
    })
  }
  yield contextUsage
  if (shouldBlockContext(contextUsage)) {
    throw new Error(
      `Context budget exceeded: estimated ${contextUsage.inputTokensEstimate} input tokens, blockAt=${contextUsage.blockAt}.`,
    )
  }

  for await (const event of container.adapters.model.stream({
    model: container.model,
    system,
    messages,
    tools: modelTools,
    toolChoice: input.options?.toolChoice,
    thinking: container.thinking,
    signal: container.abortController.signal,
    metadata: container.metadata,
  })) {
    if (event.type === 'message_start') {
      messageId = event.messageId
      continue
    }
    if (event.type === 'text_delta') {
      text += event.text
      yield {
        type: 'assistant_text_delta',
        messageId,
        text: event.text,
        agentId,
        parentToolUseId,
      }
      continue
    }
    if (event.type === 'thinking_delta') {
      if (event.text) reasoning += event.text
      yield {
        type: 'thinking_delta',
        messageId,
        text: event.text,
        redacted: event.redacted,
        agentId,
      }
      continue
    }
    if (event.type === 'tool_use_delta') {
      const key = toolKey(event)
      const existing = toolAccumulators.get(key)
      const accumulator =
        existing ??
        ({
          index: event.index ?? toolAccumulators.size,
          id: event.toolUseId,
          name: event.name,
          inputText: '',
        } satisfies ToolAccumulator)
      if (event.toolUseId) accumulator.id = event.toolUseId
      if (event.name) accumulator.name = event.name
      if (event.inputDelta) accumulator.inputText += event.inputDelta
      toolAccumulators.set(key, accumulator)
      continue
    }
    if (event.type === 'message_stop') {
      stopReason = event.stopReason
      usage = event.usage
      if (event.reasoning !== undefined) reasoning = event.reasoning
      continue
    }
    if (event.type === 'error') {
      throw event.error
    }
    assertNeverModelEvent(event)
  }

  return {
    messageId,
    text,
    reasoning,
    stopReason,
    usage,
    toolCalls: parseToolCalls(toolAccumulators),
  }
}

function parseToolCalls(accumulators: Map<string, ToolAccumulator>): RuntimeToolCall[] {
  return [...accumulators.values()]
    .sort((a, b) => a.index - b.index)
    .map(accumulator => {
      const inputText = accumulator.inputText.trim()
      let input: unknown = {}
      if (inputText.length > 0) {
        try {
          input = JSON.parse(inputText)
        } catch {
          input = { _raw: accumulator.inputText }
        }
      }
      return {
        id: accumulator.id ?? `toolu_${randomUUID()}`,
        name: accumulator.name ?? 'unknown',
        input,
      }
    })
}

function toolKey(event: Extract<ModelStreamEvent, { type: 'tool_use_delta' }>): string {
  return event.index === undefined ? (event.toolUseId ?? 'index:0') : `index:${event.index}`
}
