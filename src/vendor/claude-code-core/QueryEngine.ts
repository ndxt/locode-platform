import type { ModelStreamEvent } from '../../adapters/types.js'
import type { AgentDefinition } from '../../protocol/agents.js'
import type { AgentStreamEvent, RuntimeMessage, UserInput } from '../../protocol/events.js'
import type { RuntimeToolCall } from '../../protocol/tools.js'
import { createToolRegistryContext, type RuntimeContainer } from '../../runtime/RuntimeContainer.js'
import {
  analyzeContextUsage,
  shouldAutoCompact,
  shouldBlockContext,
} from '../../runtime/contextBudget.js'
import {
  enterPlanModeState,
  exitPlanModeState,
  readPlanFile,
} from '../../runtime/planMode.js'
import { RuntimeAppStateStore } from '../../runtime/RuntimeAppState.js'
import { RuntimeEventBus } from '../../runtime/RuntimeEventBus.js'
import { FileStateCache } from '../../runtime/fileState.js'
import { randomUUID } from '../../runtime/ids.js'
import type { CompactSessionOptions } from '../../runtime/types.js'
import type {
  RuntimeTool,
  ToolExecutionContext,
  ToolExecutionResult,
  ToolServices,
} from '../../tools/types.js'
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
  reasoning?: string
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
      contentBlocks: message.contentBlocks?.map(block => ({ ...block })),
      toolCalls: message.toolCalls?.map(call => ({ ...call })),
      metadata: message.metadata ? { ...message.metadata } : undefined,
    }))
  }

  async compact(options: CompactSessionOptions = {}): Promise<AgentStreamEvent> {
    const event = this.compactMessages(options)
    await this.persistTranscript()
    return event
  }

  async *submitMessage(input: string | UserInput): AsyncGenerator<AgentStreamEvent, string> {
    const planCommand = await this.handlePlanSlashCommand(input)
    if (planCommand.type === 'result') {
      yield finalResult(this.container.sessionId, planCommand.text, false, 'command')
      return planCommand.text
    }
    const submittedInput = planCommand.input
    const text = typeof submittedInput === 'string' ? submittedInput : submittedInput.text
    const prepared = await this.container.attachmentStore?.prepare(
      text,
      typeof submittedInput === 'string' ? undefined : submittedInput.attachments,
    )
    const content = prepared?.text ?? text
    this.messages.push({
      id: createMessageId('user'),
      role: 'user',
      content,
      contentBlocks: prepared?.contentBlocks,
      metadata:
        typeof submittedInput === 'string'
          ? undefined
          : {
              ...submittedInput.metadata,
              ...(prepared?.records?.length ? { attachments: prepared.records } : {}),
            },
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
      if (assistant.text.length > 0 || assistantToolCalls.length > 0) {
        this.messages.push({
          id: assistant.messageId,
          role: 'assistant',
          content: assistant.text,
          toolCalls: assistantToolCalls,
          metadata: {
            stopReason: assistant.stopReason,
            usage: assistant.usage,
            ...(assistant.reasoning ? { reasoningContent: assistant.reasoning } : {}),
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
          metadata: toolResultMetadata(result),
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
    const memory = await this.container.memoryLoader?.loadSystemPromptBlock()
    const appState = this.container.appState.get()
    const system = buildSystemPrompt({
      cwd: this.container.currentDirectory,
      tools,
      agents: this.container.agents,
      skills: this.container.skills,
      agentPrompt: this.agentPrompt,
      memory,
      appState,
      planMode: this.container.planMode,
    })
    if (appState.planModeExitNotice) {
      this.container.appState.set(prev => ({ ...prev, planModeExitNotice: undefined }))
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
      adapter: this.container.adapters.model,
      context: this.container.context,
      request: {
        sessionId: this.container.sessionId,
        model: this.container.model,
        system,
        messages: this.messages,
        tools: modelTools,
        agentId: this.agentId,
      },
    })
    if (shouldAutoCompact(contextUsage)) {
      yield this.compactMessages({
        reason: 'auto',
        ...this.container.context?.compact,
      })
      await this.persistTranscript()
      contextUsage = await analyzeContextUsage({
        adapter: this.container.adapters.model,
        context: this.container.context,
        request: {
          sessionId: this.container.sessionId,
          model: this.container.model,
          system,
          messages: this.messages,
          tools: modelTools,
          agentId: this.agentId,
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

    for await (const event of this.container.adapters.model.stream({
      model: this.container.model,
      system,
      messages: this.messages,
      tools: modelTools,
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
        if (event.text) reasoning += event.text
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
      services: createToolServices(this.container),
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
    const modelContent = applyToolResultBudget(result, this.container.context?.toolResultBudget)

    yield {
      type: 'tool_result',
      toolUseId: toolCall.id,
      toolName: toolCall.name,
      result: modelContent.truncated ? result.content : result.data ?? result.content,
      isError: result.isError,
      agentId: this.agentId,
    }
    return {
      ...result,
      content: modelContent.content,
      modelVisibleContent: modelContent.content,
      fullResult: modelContent.truncated ? result.content : result.fullResult,
    }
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

    const parentMode = this.container.appState.get().permissionMode
    const childContainer: RuntimeContainer = {
      ...this.container,
      sessionId: this.container.sessionId,
      model:
        input.model ??
        (definition?.model && definition.model !== 'inherit' ? definition.model : this.container.model),
      maxTurns: input.maxTurns ?? definition?.maxTurns ?? this.container.maxTurns,
      appState: new RuntimeAppStateStore({
        permissionMode: parentMode === 'plan' ? 'plan' : definition?.permissionMode ?? parentMode,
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
    const childTools = childContainer
      .createToolsForSession(createToolRegistryContext(childContainer))
      .filter(tool => toolAllowedForAgent(tool.name, definition))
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

  private async handlePlanSlashCommand(
    input: string | UserInput,
  ): Promise<{ type: 'continue'; input: string | UserInput } | { type: 'result'; text: string }> {
    const text = typeof input === 'string' ? input : input.text
    const parsed = parsePlanSlashCommand(text)
    if (!parsed) return { type: 'continue', input }
    if (!this.container.planMode.enabled) {
      return { type: 'result', text: 'Plan mode is disabled for this session.' }
    }

    if (parsed.action === 'exit') {
      return { type: 'result', text: await this.exitPlanModeFromCommand() }
    }

    const mode = this.container.appState.get().permissionMode
    if (mode !== 'plan') {
      this.container.appState.set(enterPlanModeState)
      if (!parsed.prompt) {
        return {
          type: 'result',
          text: `Enabled plan mode.\nPlan file: ${this.container.planMode.planFilePath}`,
        }
      }
      return {
        type: 'continue',
        input: replaceInputText(input, parsed.prompt),
      }
    }

    if (!parsed.prompt || parsed.action === 'show') {
      return { type: 'result', text: await this.formatCurrentPlanForCommand() }
    }

    return {
      type: 'continue',
      input: replaceInputText(input, parsed.prompt),
    }
  }

  private async exitPlanModeFromCommand(): Promise<string> {
    const appState = this.container.appState.get()
    if (appState.permissionMode !== 'plan') {
      return 'Plan mode is not active.'
    }
    const plan = await readPlanFile({
      workspace: this.container.adapters.workspace,
      planMode: this.container.planMode,
    })
    this.container.appState.set(prev =>
      exitPlanModeState(prev, {
        planFilePath: this.container.planMode.planFilePath,
        planExists: plan !== null,
      }),
    )
    return `Exited plan mode.\nPlan file: ${this.container.planMode.planFilePath}`
  }

  private async formatCurrentPlanForCommand(): Promise<string> {
    const plan = await readPlanFile({
      workspace: this.container.adapters.workspace,
      planMode: this.container.planMode,
    })
    if (!plan) {
      return `Already in plan mode. No plan written yet.\nPlan file: ${this.container.planMode.planFilePath}`
    }
    return `Current Plan\n${this.container.planMode.planFilePath}\n\n${plan}`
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
      cwd: this.container.currentDirectory,
      model: this.container.model,
      ...(this.container.metadata ?? {}),
    }
    if (storage.writeTranscript) {
      await storage.writeTranscript(this.container.sessionId, messages, metadata)
      return
    }
    await storage.appendTranscript(this.container.sessionId, messages)
  }

  private compactMessages(options: CompactSessionOptions): AgentStreamEvent {
    const keepLastMessages = Math.max(2, options.keepLastMessages ?? 12)
    const summaryMaxChars = Math.max(1000, options.summaryMaxChars ?? 8000)
    if (this.messages.length <= keepLastMessages) {
      return {
        type: 'compact_boundary',
        metadata: {
          reason: options.reason ?? 'manual',
          compacted: false,
          messageCountBefore: this.messages.length,
          messageCountAfter: this.messages.length,
        },
      }
    }

    const before = this.messages.length
    const retained = this.messages.slice(-keepLastMessages)
    const summarized = this.messages.slice(0, -keepLastMessages)
    while (
      retained.length > 0 &&
      retained[0]?.role === 'tool' &&
      summarized.length > 0
    ) {
      retained.unshift(summarized.pop() as RuntimeMessage)
    }
    const summary = buildCompactSummary({
      messages: summarized,
      reason: options.reason ?? 'manual',
      summaryMaxChars,
      agents: this.container.agents.map(agent => agent.name),
      skills: this.container.skills.filter(skill => !skill.hidden).map(skill => skill.name),
    })
    const summaryMessage: RuntimeMessage = {
      id: createMessageId('compact'),
      role: 'user',
      content: summary,
      metadata: {
        runtime: 'compact_summary',
        reason: options.reason ?? 'manual',
        summarizedMessages: summarized.length,
      },
    }
    this.messages.splice(0, this.messages.length, summaryMessage, ...retained)
    return {
      type: 'compact_boundary',
      metadata: {
        reason: options.reason ?? 'manual',
        compacted: true,
        messageCountBefore: before,
        messageCountAfter: this.messages.length,
        summarizedMessages: summarized.length,
        retainedMessages: retained.length,
      },
    }
  }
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

function toolResultMetadata(result: ToolExecutionResult): Record<string, unknown> | undefined {
  const metadata: Record<string, unknown> = {}
  if (result.data !== undefined) metadata.data = result.data
  if (result.fullResult !== undefined) metadata.fullResult = result.fullResult
  if (result.modelVisibleContent !== undefined && result.modelVisibleContent !== result.content) {
    metadata.modelVisibleContent = result.modelVisibleContent
  }
  return Object.keys(metadata).length > 0 ? metadata : undefined
}

function buildCompactSummary(input: {
  messages: RuntimeMessage[]
  reason: 'manual' | 'auto'
  summaryMaxChars: number
  agents: string[]
  skills: string[]
}): string {
  const lines = [
    `[Conversation compacted: reason=${input.reason}, summarizedMessages=${input.messages.length}]`,
    '',
    'The earlier conversation has been summarized to keep future model requests within context budget.',
    'Preserve the user intent, completed decisions, tool outcomes, and constraints below.',
    '',
    `Available agents at compaction time: ${input.agents.join(', ') || 'none'}`,
    `Available skills at compaction time: ${input.skills.join(', ') || 'none'}`,
    '',
    'Summary of compacted messages:',
  ]
  for (const message of input.messages) {
    const prefix = message.role === 'tool' && message.name ? `tool:${message.name}` : message.role
    const content = message.content.replace(/\s+/g, ' ').trim()
    if (!content) continue
    lines.push(`- ${prefix}: ${content.slice(0, 700)}`)
  }
  const summary = lines.join('\n')
  return summary.length <= input.summaryMaxChars
    ? summary
    : `${summary.slice(0, input.summaryMaxChars)}\n\n[Compact summary truncated to ${input.summaryMaxChars} chars.]`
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

function parsePlanSlashCommand(
  text: string,
): { action: 'enter' | 'exit' | 'show'; prompt?: string } | undefined {
  const trimmed = text.trim()
  if (trimmed === '/exit-plan') return { action: 'exit' }
  if (trimmed.startsWith('/exit-plan ')) return { action: 'exit' }
  if (trimmed !== '/plan' && !trimmed.startsWith('/plan ')) return undefined

  const rest = trimmed.slice('/plan'.length).trim()
  if (!rest || rest === 'status' || rest === 'show' || rest === 'open') {
    return { action: 'show' }
  }
  if (rest === 'off' || rest === 'exit' || rest === 'disable') {
    return { action: 'exit' }
  }
  return { action: 'enter', prompt: rest }
}

function replaceInputText(input: string | UserInput, text: string): string | UserInput {
  if (typeof input === 'string') return text
  return {
    ...input,
    text,
    metadata: {
      ...input.metadata,
      runtimeCommand: 'plan',
    },
  }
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
