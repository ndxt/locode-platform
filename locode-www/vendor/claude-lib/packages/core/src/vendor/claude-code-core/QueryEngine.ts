import type { AgentDefinition } from '../../protocol/agents.js'
import type { AgentStreamEvent, RuntimeMessage, UserInput } from '../../protocol/events.js'
import type { RuntimeToolCall } from '../../protocol/tools.js'
import { createToolRegistryContext, type RuntimeContainer } from '../../runtime/RuntimeContainer.js'
import { RuntimeAppStateStore } from '../../runtime/RuntimeAppState.js'
import { RuntimeEventBus } from '../../runtime/RuntimeEventBus.js'
import { FileStateCache } from '../../runtime/fileState.js'
import { randomUUID } from '../../runtime/ids.js'
import { listRuntimeSkills } from '../../runtime/skills.js'
import type { SkillEffort, SkillToolDefinition } from '../../protocol/skills.js'
import { skillToolRuntimeName } from '../../skills/skillToolManifest.js'
import type { CompactSessionOptions } from '../../runtime/types.js'
import type { RuntimeTool, ToolContextPatch, ToolExecutionResult } from '../../tools/types.js'
import { runModelTurn, type RunModelTurnOptions, type TurnResult } from './modelTurn.js'
import { handlePlanSlashCommand } from './planSlashCommands.js'
import {
  createMessageId,
  defaultAgentPrompt,
  errorToMessage,
  finalResult,
  isOutputTokenLimitStopReason,
  isToolStopReason,
  outputTokenRecoveryMessage,
  runtimeError,
  toolAllowedForAgent,
} from './queryHelpers.js'
import {
  compactMessages as compactRuntimeMessages,
  cloneRuntimeMessages,
  persistTranscript as persistRuntimeTranscript,
} from './transcript.js'
import { executeToolCall, toolResultMetadata } from './toolExecution.js'
import {
  MODEL_STREAM_INCOMPLETE_CODE,
  MODEL_PROVIDER_INCOMPLETE_CODE,
  isStructuredModelError,
} from '../../adapters/modelErrors.js'
import {
  createAgentTraceContext,
  createChildAgentTraceContext,
  emitAgentTrace,
  toAgentTraceError,
  type AgentTraceContext,
} from '../../protocol/trace.js'

const MAX_OUTPUT_TOKENS_RECOVERY_LIMIT = 3
const AGENT_TOOL_NAME = 'Agent'
const MAX_PARALLEL_AGENT_TOOL_CALLS = 4

type ExecutedToolCall = {
  toolCall: RuntimeToolCall
  result: ToolExecutionResult
}

type ActiveToolCallRunner = {
  index: number
  toolCall: RuntimeToolCall
  iterator: AsyncGenerator<AgentStreamEvent, ToolExecutionResult>
  next: Promise<IteratorResult<AgentStreamEvent, ToolExecutionResult>>
}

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
  private tools: RuntimeTool[]
  private readonly messages: RuntimeMessage[]
  private readonly agentId?: string
  private readonly parentToolUseId?: string
  private readonly agentPrompt?: string
  private activeTrace?: AgentTraceContext

  constructor(options: QueryEngineOptions) {
    this.container = options.container
    this.tools = options.tools
    this.messages = options.messages ?? []
    this.agentId = options.agentId
    this.parentToolUseId = options.parentToolUseId
    this.agentPrompt = options.agentPrompt
  }

  getMessages(): RuntimeMessage[] {
    return cloneRuntimeMessages(this.messages)
  }

  async compact(options: CompactSessionOptions = {}): Promise<AgentStreamEvent> {
    const event = await this.compactMessages(options)
    await this.persistTranscript()
    return event
  }

  async *submitMessage(input: string | UserInput): AsyncGenerator<AgentStreamEvent, string> {
    const startedAt = Date.now()
    const suppliedTrace = typeof input === 'string' ? undefined : input.trace
    const runTrace = createAgentTraceContext({
      ...suppliedTrace,
      sessionId: this.container.sessionId,
      rootSessionId: suppliedTrace?.rootSessionId ?? suppliedTrace?.sessionId ?? this.container.sessionId,
      agentId: this.agentId ?? suppliedTrace?.agentId,
      spanId: suppliedTrace?.spanId ?? `span_${randomUUID()}`,
    })
    this.activeTrace = runTrace
    emitAgentTrace(this.container.adapters.trace, {
      source: 'core.runtime',
      level: 'info',
      category: 'run',
      name: 'agent.run.started',
      context: runTrace,
      data: { model: this.container.model, agentId: this.agentId, engineId: 'claude' },
    })
    const makeFinalResult = (
      text: string,
      isError: boolean,
      resultStopReason?: string | null,
      resultUsage?: unknown,
      errors?: string[],
    ): AgentStreamEvent => {
      const trace = this.activeTrace ?? runTrace
      const durationMs = Math.max(0, Date.now() - startedAt)
      emitAgentTrace(this.container.adapters.trace, {
        source: 'core.runtime',
        level: isError ? 'error' : 'info',
        category: 'run',
        name: isError ? 'agent.run.failed' : 'agent.run.completed',
        context: trace,
        durationMs,
        data: { stopReason: resultStopReason, usage: resultUsage, errors },
      })
      return finalResult(this.container.sessionId, text, isError, resultStopReason, resultUsage, {
        errors,
        durationMs,
        trace,
      })
    }

    const planCommand = await handlePlanSlashCommand(input, this.container)
    if (planCommand.type === 'result') {
      yield makeFinalResult(planCommand.text, false, 'command')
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
      const turnTrace = createAgentTraceContext({
        ...runTrace,
        turnId: `turn_${turn + 1}_${randomUUID()}`,
        spanId: `span_${randomUUID()}`,
        parentSpanId: runTrace.spanId,
        modelRequestId: undefined,
        toolUseId: undefined,
      })
      this.activeTrace = turnTrace
      emitAgentTrace(this.container.adapters.trace, {
        source: 'core.runtime',
        level: 'info',
        category: 'turn',
        name: 'agent.turn.started',
        context: turnTrace,
        data: { turn: turn + 1 },
      })
      if (this.container.abortController.signal.aborted) {
        const reason = this.container.abortController.signal.reason
        yield runtimeError(
          `Interrupted${reason ? `: ${String(reason)}` : ''}`,
          this.agentId,
          undefined,
          turnTrace,
        )
        emitAgentTrace(this.container.adapters.trace, {
          source: 'core.runtime',
          level: 'warn',
          category: 'turn',
          name: 'agent.turn.failed',
          context: turnTrace,
          data: { stopReason: 'interrupted' },
        })
        yield makeFinalResult(finalText, true, 'interrupted', usage)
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
        const partial = partialAssistantResult(error)
        if (partial) {
          finalText = partial.text
          this.activeTrace = createAgentTraceContext({
            ...turnTrace,
            modelRequestId: partial.modelRequestId ?? turnTrace.modelRequestId,
            spanId: partial.spanId ?? turnTrace.spanId,
            parentSpanId: partial.parentSpanId ?? turnTrace.parentSpanId,
          })
          yield {
            type: 'assistant_message',
            messageId: partial.messageId,
            text: partial.text,
            content: [{ type: 'text', text: partial.text }],
            agentId: this.agentId,
          }
        }
        emitAgentTrace(this.container.adapters.trace, {
          source: 'core.runtime',
          level: 'error',
          category: 'turn',
          name: 'agent.turn.failed',
          context: turnTrace,
          data: { stopReason: partial?.status ?? 'error' },
          error: toAgentTraceError(error),
        })
        yield runtimeError(errorToMessage(error), this.agentId, error, this.activeTrace)
        yield makeFinalResult(finalText, true, partial?.status ?? 'error', usage, [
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
            ...(assistant.webSearches?.length ? { webSearches: assistant.webSearches } : {}),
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
        yield makeFinalResult(assistant.text, true, stopReason, usage, [message])
        await this.persistTranscript()
        return assistant.text
      }

      if (assistantToolCalls.length === 0 && isToolStopReason(assistant.stopReason)) {
        const message =
          'Model finished with tool_calls but did not include a parseable tool call payload, even after retrying once with tool_choice=required. Enable MODEL_DEBUG=1 to inspect provider stream chunks, or use a model/provider that supports OpenAI function calling.'
        yield runtimeError(message, this.agentId)
        yield makeFinalResult(assistant.text, true, stopReason, usage, [message])
        await this.persistTranscript()
        return assistant.text
      }

      if (assistantToolCalls.length === 0) {
        emitAgentTrace(this.container.adapters.trace, {
          source: 'core.runtime',
          level: 'info',
          category: 'turn',
          name: 'agent.turn.completed',
          context: turnTrace,
          data: { stopReason, usage, toolCallCount: 0 },
        })
        yield makeFinalResult(assistant.text, false, stopReason, usage)
        await this.persistTranscript()
        return assistant.text
      }

      const pendingNewMessages: RuntimeMessage[] = []
      yield* this.executeToolCallBatches(assistantToolCalls, pendingNewMessages)
      if (pendingNewMessages.length > 0) {
        this.messages.push(...pendingNewMessages)
        await this.persistTranscript()
      }
      emitAgentTrace(this.container.adapters.trace, {
        source: 'core.runtime',
        level: 'info',
        category: 'turn',
        name: 'agent.turn.completed',
        context: turnTrace,
        data: { stopReason, usage, toolCallCount: assistantToolCalls.length },
      })
    }

    yield runtimeError(`Maximum agent turns reached (${this.container.maxTurns}).`, this.agentId)
    yield makeFinalResult(finalText, true, 'max_turns', usage, [
      'Maximum agent turns reached.',
    ])
    await this.persistTranscript()
    return finalText
  }

  private async *runModelTurn(
    options: RunModelTurnOptions = {},
  ): AsyncGenerator<AgentStreamEvent, TurnResult> {
    const parentTrace = this.activeTrace ?? createAgentTraceContext({
      sessionId: this.container.sessionId,
      agentId: this.agentId,
    })
    const trace = createAgentTraceContext({
      ...parentTrace,
      modelRequestId: `model_${randomUUID()}`,
      spanId: `span_${randomUUID()}`,
      parentSpanId: parentTrace.spanId,
    })
    this.activeTrace = trace
    emitAgentTrace(this.container.adapters.trace, {
      source: 'core.runtime',
      level: 'info',
      category: 'model',
      name: 'model.turn.started',
      context: trace,
      data: { model: this.container.model, toolChoice: options.toolChoice },
    })
    try {
      const result = yield* runModelTurn({
        container: this.container,
        tools: this.visibleTools(),
        messages: this.messages,
        agentId: this.agentId,
        parentToolUseId: this.parentToolUseId,
        agentPrompt: this.agentPrompt,
        options,
        trace,
        compactMessages: compactOptions => this.compactMessages(compactOptions),
        persistTranscript: () => this.persistTranscript(),
      })
      emitAgentTrace(this.container.adapters.trace, {
        source: 'core.runtime',
        level: 'info',
        category: 'model',
        name: 'model.turn.completed',
        context: trace,
        data: { stopReason: result.stopReason, usage: result.usage },
      })
      return result
    } catch (error) {
      emitAgentTrace(this.container.adapters.trace, {
        source: 'core.runtime',
        level: 'error',
        category: 'model',
        name: 'model.turn.failed',
        context: trace,
        error: toAgentTraceError(error),
      })
      throw error
    }
  }

  private async *runSubagent(input: {
    agentType: string
    description: string
    prompt: string
    model?: string
    allowedTools?: string[]
    effort?: SkillEffort
    maxTurns?: number
    parentToolUseId?: string
  }): AsyncGenerator<AgentStreamEvent, string> {
    const definition = this.findAgent(input.agentType)
    const agentId = `agent_${randomUUID()}`
    const parentTrace = this.activeTrace ?? createAgentTraceContext({
      sessionId: this.container.sessionId,
      agentId: this.agentId,
    })
    const childTrace = createChildAgentTraceContext(parentTrace, {
      agentId,
      sessionId: this.container.sessionId,
      spanId: `span_${randomUUID()}`,
      parentSpanId: parentTrace.spanId,
    })
    emitAgentTrace(this.container.adapters.trace, {
      source: 'core.runtime',
      level: 'info',
      category: 'subagent',
      name: 'subagent.started',
      context: childTrace,
      data: { agentType: input.agentType, description: input.description },
    })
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
        skillAllowedTools: input.allowedTools,
        skillEffort: input.effort,
      }),
      eventBus: new RuntimeEventBus(),
      fileState: new FileStateCache(),
      abortController: this.container.abortController,
      metadata: {
        ...this.container.metadata,
        parentSessionId: this.container.sessionId,
        parentAgentId: this.agentId,
        agentType: input.agentType,
        ...(input.effort !== undefined ? { effort: input.effort } : {}),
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
    for await (const event of childEngine.submitMessage({ text: input.prompt, trace: childTrace })) {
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
      this.container.sessionId,
    )
    emitAgentTrace(this.container.adapters.trace, {
      source: 'core.runtime',
      level: isError ? 'error' : 'info',
      category: 'subagent',
      name: isError ? 'subagent.failed' : 'subagent.completed',
      context: childTrace,
      data: { agentType: input.agentType },
    })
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

  private async *executeToolCallBatches(
    toolCalls: RuntimeToolCall[],
    pendingNewMessages: RuntimeMessage[],
  ): AsyncGenerator<AgentStreamEvent, void> {
    for (const batch of partitionToolCalls(toolCalls)) {
      const executed = yield* this.executeToolCallBatch(batch)
      await this.recordToolResults(executed, pendingNewMessages)
    }
  }

  private async *executeToolCallBatch(
    toolCalls: RuntimeToolCall[],
  ): AsyncGenerator<AgentStreamEvent, ExecutedToolCall[]> {
    if (toolCalls.length === 1) {
      const toolCall = toolCalls[0]!
      const result = yield* this.executeSingleToolCall(toolCall)
      return [{ toolCall, result }]
    }
    return yield* this.executeParallelToolCalls(toolCalls)
  }

  private executeSingleToolCall(
    toolCall: RuntimeToolCall,
  ): AsyncGenerator<AgentStreamEvent, ToolExecutionResult> {
    return executeToolCall({
      toolCall,
      tools: this.visibleTools(),
      container: this.container,
      agentId: this.agentId,
      runSubagent: subagentInput => this.runSubagent(subagentInput),
      trace: this.activeTrace,
    })
  }

  private async *executeParallelToolCalls(
    toolCalls: RuntimeToolCall[],
  ): AsyncGenerator<AgentStreamEvent, ExecutedToolCall[]> {
    const runners: ActiveToolCallRunner[] = toolCalls.map((toolCall, index) => {
      const iterator = this.executeSingleToolCall(toolCall)
      return {
        index,
        toolCall,
        iterator,
        next: iterator.next(),
      }
    })
    const results: Array<ToolExecutionResult | undefined> = new Array(toolCalls.length)

    while (runners.length > 0) {
      const { runner, step } = await Promise.race(
        runners.map(runner => runner.next.then(step => ({ runner, step }))),
      )
      if (step.done) {
        results[runner.index] = step.value
        runners.splice(runners.indexOf(runner), 1)
        continue
      }
      runner.next = runner.iterator.next()
      yield step.value
    }

    return toolCalls.map((toolCall, index) => ({
      toolCall,
      result: results[index]!,
    }))
  }

  private async recordToolResults(
    executed: ExecutedToolCall[],
    pendingNewMessages: RuntimeMessage[],
  ): Promise<void> {
    for (const { toolCall, result } of executed) {
      this.messages.push({
        id: createMessageId('tool'),
        role: 'tool',
        content: result.content,
        toolCallId: toolCall.id,
        name: toolCall.name,
        metadata: toolResultMetadata(result),
      })
      this.applyContextPatch(result.contextPatch)
      if (result.contextPatch?.activeSkillTools?.length) {
        this.refreshToolPool()
      }
      if (result.contextPatch?.refreshSkills) {
        await this.refreshSkills()
      }
      if (result.newMessages?.length) {
        pendingNewMessages.push(...cloneRuntimeMessages(result.newMessages))
      }
    }
    await this.persistTranscript()
  }

  private needsRequiredToolChoiceRetry(assistant: TurnResult): boolean {
    return assistant.toolCalls.length === 0 && isToolStopReason(assistant.stopReason)
  }

  private findAgent(name: string): AgentDefinition | undefined {
    return this.container.agents.find(agent => agent.name === name)
  }

  private async persistTranscript(): Promise<void> {
    const checkpointTrace = this.activeTrace
      ? createAgentTraceContext({
          ...this.activeTrace,
          spanId: `span_${randomUUID()}`,
          parentSpanId: this.activeTrace.spanId,
        })
      : undefined
    if (checkpointTrace) {
      emitAgentTrace(this.container.adapters.trace, {
        source: 'core.runtime',
        level: 'debug',
        category: 'checkpoint',
        name: 'session.checkpoint.started',
        context: checkpointTrace,
        data: { messageCount: this.messages.length, sidechain: Boolean(this.agentId) },
      })
    }
    try {
      await persistRuntimeTranscript({
        container: this.container,
        agentId: this.agentId,
        messages: this.messages,
      })
      if (checkpointTrace) {
        emitAgentTrace(this.container.adapters.trace, {
          source: 'core.runtime',
          level: 'debug',
          category: 'checkpoint',
          name: 'session.checkpoint.persisted',
          context: checkpointTrace,
          data: { messageCount: this.messages.length, sidechain: Boolean(this.agentId) },
        })
      }
    } catch (error) {
      if (checkpointTrace) {
        emitAgentTrace(this.container.adapters.trace, {
          source: 'core.runtime',
          level: 'error',
          category: 'checkpoint',
          name: 'session.checkpoint.failed',
          context: checkpointTrace,
          data: { messageCount: this.messages.length, sidechain: Boolean(this.agentId) },
          error: toAgentTraceError(error),
        })
      }
      throw error
    }
  }

  private compactMessages(options: CompactSessionOptions): Promise<AgentStreamEvent> {
    return compactRuntimeMessages({
      container: this.container,
      messages: this.messages,
      options,
      trace: this.activeTrace,
    })
  }

  private applyContextPatch(patch: ToolContextPatch | undefined): void {
    if (!patch) return
    if (patch.model) {
      this.container.model = patch.model
      this.container.metadata = {
        ...(this.container.metadata ?? {}),
        model: patch.model,
      }
    }
    if (patch.effort !== undefined) {
      this.container.appState.set(prev => ({
        ...prev,
        skillEffort: patch.effort,
      }))
      this.container.metadata = {
        ...(this.container.metadata ?? {}),
        effort: patch.effort,
      }
    }
    if (patch.allowedTools?.length) {
      this.container.appState.set(prev => ({
        ...prev,
        skillAllowedTools: unique([...(prev.skillAllowedTools ?? []), ...patch.allowedTools!]),
      }))
    }
    if (patch.activeSkillTools?.length) {
      this.container.appState.set(prev => ({
        ...prev,
        activeSkillTools: uniqueSkillTools([
          ...(prev.activeSkillTools ?? []),
          ...patch.activeSkillTools!,
        ]),
      }))
    }
  }

  private refreshToolPool(): void {
    this.tools = this.container.createToolsForSession(createToolRegistryContext(this.container))
  }

  async refreshSkills(): Promise<void> {
    this.container.skills = await listRuntimeSkills({
      skills: this.container.adapters.skills,
      mcp: this.container.adapters.mcp,
      cwd: this.container.currentDirectory,
      workspace: this.container.adapters.workspace,
    })
  }
}

function partialAssistantResult(error: unknown): {
  messageId: string
  text: string
  status: 'incomplete' | 'error' | 'aborted'
  modelRequestId?: string
  spanId?: string
  parentSpanId?: string
} | undefined {
  if (!error || typeof error !== 'object') return undefined
  const details = (error as { details?: unknown }).details
  if (!details || typeof details !== 'object') return undefined
  const partial = (details as { partialAssistant?: unknown }).partialAssistant
  if (!partial || typeof partial !== 'object') return undefined
  const value = partial as Record<string, unknown>
  if (typeof value.messageId !== 'string' || typeof value.text !== 'string') return undefined
  const status =
    value.status === 'incomplete' || value.status === 'aborted' || value.status === 'error'
      ? value.status
      : isStructuredModelError(error) &&
          (error.code === MODEL_STREAM_INCOMPLETE_CODE ||
            error.code === MODEL_PROVIDER_INCOMPLETE_CODE)
        ? 'incomplete'
        : 'error'
  return {
    messageId: value.messageId,
    text: value.text,
    status,
    ...(typeof value.modelRequestId === 'string'
      ? { modelRequestId: value.modelRequestId }
      : {}),
    ...(typeof value.spanId === 'string' ? { spanId: value.spanId } : {}),
    ...(typeof value.parentSpanId === 'string'
      ? { parentSpanId: value.parentSpanId }
      : {}),
  }
}

function partitionToolCalls(toolCalls: RuntimeToolCall[]): RuntimeToolCall[][] {
  const batches: RuntimeToolCall[][] = []
  let agentBatch: RuntimeToolCall[] = []

  for (const toolCall of toolCalls) {
    if (isAgentToolCall(toolCall)) {
      agentBatch.push(toolCall)
      if (agentBatch.length >= MAX_PARALLEL_AGENT_TOOL_CALLS) {
        batches.push(agentBatch)
        agentBatch = []
      }
      continue
    }
    if (agentBatch.length > 0) {
      batches.push(agentBatch)
      agentBatch = []
    }
    batches.push([toolCall])
  }

  if (agentBatch.length > 0) batches.push(agentBatch)
  return batches
}

function isAgentToolCall(toolCall: RuntimeToolCall): boolean {
  return toolCall.name === AGENT_TOOL_NAME
}

function unique<T>(items: T[]): T[] {
  return [...new Set(items)]
}

function uniqueSkillTools(items: SkillToolDefinition[]): SkillToolDefinition[] {
  const seen = new Set<string>()
  const out: SkillToolDefinition[] = []
  for (const item of items) {
    const name = skillToolRuntimeName(item.skillName, item.name)
    if (seen.has(name)) continue
    seen.add(name)
    out.push(item)
  }
  return out
}
