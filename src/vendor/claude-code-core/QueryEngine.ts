import { randomUUID } from 'node:crypto'
import type { ModelStreamEvent } from '../../adapters/types.js'
import type { AgentDefinition } from '../../protocol/agents.js'
import type { AgentStreamEvent, RuntimeMessage, UserInput } from '../../protocol/events.js'
import type { RuntimeToolCall } from '../../protocol/tools.js'
import type { RuntimeContainer } from '../../runtime/RuntimeContainer.js'
import { RuntimeAppStateStore } from '../../runtime/RuntimeAppState.js'
import { RuntimeEventBus } from '../../runtime/RuntimeEventBus.js'
import { FileStateCache } from '../../runtime/fileState.js'
import { createToolPool } from '../../tools/createToolPool.js'
import type { RuntimeTool, ToolExecutionContext, ToolExecutionResult } from '../../tools/types.js'
import { toolError } from '../../tools/types.js'
import { buildSystemPrompt } from './systemPrompt.js'

type ToolAccumulator = {
  index: number
  id?: string
  name?: string
  inputText: string
}

type TurnResult = {
  messageId: string
  text: string
  toolCalls: RuntimeToolCall[]
  stopReason?: string | null
  usage?: unknown
}

type RunModelTurnOptions = {
  toolChoice?: unknown
}

const MAX_OUTPUT_TOKENS_RECOVERY_LIMIT = 3

export interface QueryEngineOptions {
  container: RuntimeContainer
  tools: RuntimeTool[]
  messages?: RuntimeMessage[]
  agentId?: string
  parentToolUseId?: string
  agentPrompt?: string
}

export class QueryEngine {
  private readonly container: RuntimeContainer
  private readonly tools: RuntimeTool[]
  private readonly messages: RuntimeMessage[]
  private readonly agentId?: string
  private readonly parentToolUseId?: string
  private readonly agentPrompt?: string

  constructor(options: QueryEngineOptions) {
    this.container = options.container
    this.tools = options.tools
    this.messages = options.messages ?? []
    this.agentId = options.agentId
    this.parentToolUseId = options.parentToolUseId
    this.agentPrompt = options.agentPrompt
  }

  getMessages(): RuntimeMessage[] {
    return this.messages.map(message => ({
      ...message,
      toolCalls: message.toolCalls?.map(call => ({ ...call })),
      metadata: message.metadata ? { ...message.metadata } : undefined,
    }))
  }

  async *submitMessage(input: string | UserInput): AsyncGenerator<AgentStreamEvent, string> {
    const text = typeof input === 'string' ? input : input.text
    this.messages.push({
      id: createMessageId('user'),
      role: 'user',
      content: text,
      metadata: typeof input === 'string' ? undefined : input.metadata,
    })
    await this.persistTranscript()

    let finalText = ''
    let stopReason: string | null | undefined
    let usage: unknown
    let outputTokenRecoveries = 0

    for (let turn = 0; turn < this.container.maxTurns; turn++) {
      if (this.container.abortController.signal.aborted) {
        const reason = this.container.abortController.signal.reason
        yield runtimeError(`Interrupted${reason ? `: ${String(reason)}` : ''}`, this.agentId)
        yield finalResult(this.container.sessionId, finalText, true, 'interrupted', usage)
        await this.persistTranscript()
        return finalText
      }

      let assistant: TurnResult
      try {
        assistant = yield* this.runModelTurn()
        if (this.needsRequiredToolChoiceRetry(assistant)) {
          assistant = yield* this.runModelTurn({ toolChoice: 'required' })
        }
      } catch (error) {
        yield runtimeError(errorToMessage(error), this.agentId, error)
        yield finalResult(this.container.sessionId, finalText, true, 'error', usage, [
          errorToMessage(error),
        ])
        await this.persistTranscript()
        return finalText
      }

      finalText = assistant.text
      stopReason = assistant.stopReason
      usage = assistant.usage
      const outputLimitHit = isOutputTokenLimitStopReason(assistant.stopReason)
      const assistantToolCalls = outputLimitHit ? [] : assistant.toolCalls
      this.messages.push({
        id: assistant.messageId,
        role: 'assistant',
        content: assistant.text,
        toolCalls: assistantToolCalls,
        metadata: {
          stopReason: assistant.stopReason,
          usage: assistant.usage,
          ...(outputLimitHit && assistant.toolCalls.length > 0
            ? { droppedToolCallsDueToOutputLimit: assistant.toolCalls.length }
            : {}),
        },
      })
      await this.persistTranscript()
      yield {
        type: 'assistant_message',
        messageId: assistant.messageId,
        text: assistant.text,
        content: assistantToolCalls.length
          ? [{ type: 'text', text: assistant.text }, ...assistantToolCalls]
          : [{ type: 'text', text: assistant.text }],
        agentId: this.agentId,
      }

      if (outputLimitHit) {
        if (outputTokenRecoveries < MAX_OUTPUT_TOKENS_RECOVERY_LIMIT) {
          outputTokenRecoveries += 1
          this.messages.push({
            id: createMessageId('user'),
            role: 'user',
            content: outputTokenRecoveryMessage(
              outputTokenRecoveries,
              MAX_OUTPUT_TOKENS_RECOVERY_LIMIT,
            ),
            metadata: {
              runtime: 'max_output_tokens_recovery',
              stopReason: assistant.stopReason,
              attempt: outputTokenRecoveries,
            },
          })
          await this.persistTranscript()
          continue
        }

        const message = `Model hit the output token limit ${MAX_OUTPUT_TOKENS_RECOVERY_LIMIT} times and did not finish the turn.`
        yield runtimeError(message, this.agentId)
        yield finalResult(this.container.sessionId, assistant.text, true, stopReason, usage, [message])
        await this.persistTranscript()
        return assistant.text
      }

      if (assistantToolCalls.length === 0 && isToolStopReason(assistant.stopReason)) {
        const message =
          'Model finished with tool_calls but did not include a parseable tool call payload, even after retrying once with tool_choice=required. Enable MODEL_DEBUG=1 to inspect provider stream chunks, or use a model/provider that supports OpenAI function calling.'
        yield runtimeError(message, this.agentId)
        yield finalResult(this.container.sessionId, assistant.text, true, stopReason, usage, [message])
        await this.persistTranscript()
        return assistant.text
      }

      if (assistantToolCalls.length === 0) {
        yield finalResult(this.container.sessionId, assistant.text, false, stopReason, usage)
        await this.persistTranscript()
        return assistant.text
      }

      for (const toolCall of assistantToolCalls) {
        const result = yield* this.executeToolCall(toolCall)
        this.messages.push({
          id: createMessageId('tool'),
          role: 'tool',
          content: result.content,
          toolCallId: toolCall.id,
          name: toolCall.name,
          metadata: result.data === undefined ? undefined : { data: result.data },
        })
        await this.persistTranscript()
      }
    }

    yield runtimeError(`Maximum agent turns reached (${this.container.maxTurns}).`, this.agentId)
    yield finalResult(this.container.sessionId, finalText, true, 'max_turns', usage, [
      'Maximum agent turns reached.',
    ])
    await this.persistTranscript()
    return finalText
  }

  private async *runModelTurn(
    options: RunModelTurnOptions = {},
  ): AsyncGenerator<AgentStreamEvent, TurnResult> {
    const tools = this.visibleTools()
    const system = buildSystemPrompt({
      cwd: this.container.cwd,
      tools,
      agents: this.container.agents,
      skills: this.container.skills,
      agentPrompt: this.agentPrompt,
    })
    const toolAccumulators = new Map<string, ToolAccumulator>()
    let messageId = createMessageId('assistant')
    let text = ''
    let stopReason: string | null | undefined
    let usage: unknown

    for await (const event of this.container.adapters.model.stream({
      model: this.container.model,
      system,
      messages: this.messages,
      tools: tools.map(tool => ({
        name: tool.name,
        description: tool.description,
        inputSchema: tool.inputSchema,
      })),
      toolChoice: options.toolChoice,
      thinking: this.container.thinking,
      signal: this.container.abortController.signal,
      metadata: this.container.metadata,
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
          agentId: this.agentId,
          parentToolUseId: this.parentToolUseId,
        }
        continue
      }
      if (event.type === 'thinking_delta') {
        yield {
          type: 'thinking_delta',
          messageId,
          text: event.text,
          redacted: event.redacted,
          agentId: this.agentId,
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
      stopReason,
      usage,
      toolCalls: parseToolCalls(toolAccumulators),
    }
  }

  private async *executeToolCall(
    toolCall: RuntimeToolCall,
  ): AsyncGenerator<AgentStreamEvent, ToolExecutionResult> {
    yield {
      type: 'tool_use_start',
      toolUseId: toolCall.id,
      toolName: toolCall.name,
      input: toolCall.input,
      agentId: this.agentId,
    }

    const tool = this.visibleTools().find(candidate => candidate.name === toolCall.name)
    if (!tool) {
      const result = toolError(`Tool is not available: ${toolCall.name}`)
      yield {
        type: 'tool_result',
        toolUseId: toolCall.id,
        toolName: toolCall.name,
        result: result.content,
        isError: true,
        agentId: this.agentId,
      }
      return result
    }

    const context: ToolExecutionContext = {
      container: this.container,
      toolUseId: toolCall.id,
      agentId: this.agentId,
      runSubagent: input => this.runSubagent(input),
    }

    let result: ToolExecutionResult
    try {
      result = yield* drainTool(tool.execute(toolCall.input, context))
    } catch (error) {
      result = toolError(errorToMessage(error), error)
    }

    yield {
      type: 'tool_result',
      toolUseId: toolCall.id,
      toolName: toolCall.name,
      result: result.data ?? result.content,
      isError: result.isError,
      agentId: this.agentId,
    }
    return result
  }

  private async *runSubagent(input: {
    agentType: string
    description: string
    prompt: string
    model?: string
    maxTurns?: number
    parentToolUseId?: string
  }): AsyncGenerator<AgentStreamEvent, string> {
    const definition = this.findAgent(input.agentType)
    const agentId = `agent_${randomUUID()}`
    yield {
      type: 'subagent_start',
      agentId,
      agentType: input.agentType,
      description: input.description,
      async: false,
      parentToolUseId: input.parentToolUseId,
    }

    const childContainer: RuntimeContainer = {
      ...this.container,
      sessionId: this.container.sessionId,
      model:
        input.model ??
        (definition?.model && definition.model !== 'inherit' ? definition.model : this.container.model),
      maxTurns: input.maxTurns ?? definition?.maxTurns ?? this.container.maxTurns,
      appState: new RuntimeAppStateStore({
        permissionMode: definition?.permissionMode ?? this.container.appState.get().permissionMode,
        todos: [],
      }),
      eventBus: new RuntimeEventBus(),
      fileState: new FileStateCache(),
      abortController: this.container.abortController,
      metadata: {
        ...this.container.metadata,
        parentSessionId: this.container.sessionId,
        parentAgentId: this.agentId,
        agentType: input.agentType,
      },
    }
    const childTools = createToolPool(childContainer).filter(tool =>
      toolAllowedForAgent(tool.name, definition),
    )
    const childEngine = new QueryEngine({
      container: childContainer,
      tools: childTools,
      agentId,
      parentToolUseId: input.parentToolUseId,
      agentPrompt: definition?.prompt ?? defaultAgentPrompt(input.agentType),
    })

    let text = ''
    let isError = false
    for await (const event of childEngine.submitMessage(input.prompt)) {
      if (event.type === 'result') {
        text = event.text
        isError = event.isError
      }
      yield {
        type: 'subagent_event',
        agentId,
        event,
      }
    }

    await this.container.adapters.storage?.appendSidechainTranscript(
      agentId,
      childEngine.getMessages(),
      this.agentId ?? null,
    )
    yield {
      type: 'subagent_result',
      agentId,
      result: text,
      isError,
    }
    return text
  }

  private visibleTools(): RuntimeTool[] {
    const definition = this.agentId ? undefined : undefined
    return this.tools.filter(tool => toolAllowedForAgent(tool.name, definition))
  }

  private needsRequiredToolChoiceRetry(assistant: TurnResult): boolean {
    return assistant.toolCalls.length === 0 && isToolStopReason(assistant.stopReason)
  }

  private findAgent(name: string): AgentDefinition | undefined {
    return this.container.agents.find(agent => agent.name === name)
  }

  private async persistTranscript(): Promise<void> {
    if (this.agentId) return
    const storage = this.container.adapters.storage
    if (!storage) return
    const messages = this.getMessages()
    const metadata = {
      cwd: this.container.cwd,
      model: this.container.model,
      ...(this.container.metadata ?? {}),
    }
    if (storage.writeTranscript) {
      await storage.writeTranscript(this.container.sessionId, messages, metadata)
      return
    }
    await storage.appendTranscript(this.container.sessionId, messages)
  }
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

function createMessageId(prefix: string): string {
  return `${prefix}_${randomUUID()}`
}

function finalResult(
  sessionId: string,
  text: string,
  isError: boolean,
  stopReason?: string | null,
  usage?: unknown,
  errors?: string[],
): AgentStreamEvent {
  return {
    type: 'result',
    sessionId,
    text,
    isError,
    stopReason,
    usage,
    errors,
  }
}

function runtimeError(message: string, agentId?: string, error?: unknown): AgentStreamEvent {
  return {
    type: 'runtime_error',
    message,
    error,
    agentId,
  }
}

function errorToMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error)
}

function isToolStopReason(stopReason?: string | null): boolean {
  return stopReason === 'tool_calls' || stopReason === 'function_call'
}

function isOutputTokenLimitStopReason(stopReason?: string | null): boolean {
  return (
    stopReason === 'length' ||
    stopReason === 'max_tokens' ||
    stopReason === 'max_output_tokens' ||
    stopReason === 'model_context_window_exceeded'
  )
}

function outputTokenRecoveryMessage(attempt: number, limit: number): string {
  return [
    `Output token limit hit during the previous assistant message. Recovery attempt ${attempt}/${limit}.`,
    'Resume directly with no apology and no recap.',
    'If the user requested workspace changes, stop writing long prose and make smaller tool calls now.',
    'Break remaining work into smaller steps and continue from the exact point where the previous response was cut off.',
  ].join(' ')
}

function toolAllowedForAgent(toolName: string, definition?: AgentDefinition): boolean {
  if (!definition) return true
  if (definition.disallowedTools?.includes(toolName)) return false
  if (definition.tools && definition.tools.length > 0) return definition.tools.includes(toolName)
  return true
}

function defaultAgentPrompt(agentType: string): string {
  return `You are the ${agentType} sub-agent. Complete the delegated task and return a concise result.`
}

function assertNeverModelEvent(event: never): never {
  throw new Error(`Unhandled model stream event: ${JSON.stringify(event)}`)
}
