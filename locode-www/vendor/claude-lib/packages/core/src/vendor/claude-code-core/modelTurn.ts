import type { ModelStreamEvent, WebSearchSource } from '../../adapters/types.js'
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

type WebSearchAccumulator = {
  id: string
  provider?: string
  query?: string
  resultCount?: number
  sources: WebSearchSource[]
  started: boolean
  ended: boolean
}

export type TurnWebSearch = {
  id: string
  provider?: string
  query?: string
  resultCount?: number
  sources?: WebSearchSource[]
}

export type TurnResult = {
  messageId: string
  text: string
  reasoning?: string
  toolCalls: RuntimeToolCall[]
  webSearches?: TurnWebSearch[]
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
  compactMessages(options: CompactSessionOptions): Promise<AgentStreamEvent>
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
  const webSearchAccumulators = new Map<string, WebSearchAccumulator>()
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
    yield await input.compactMessages({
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

  let promptTooLongRetried = false
  while (true) {
    try {
      messageId = createMessageId('assistant')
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
        if (event.type === 'web_search_start') {
          const accumulator = upsertWebSearch(webSearchAccumulators, event.webSearchId, {
            provider: event.provider,
            query: event.query,
          })
          if (!accumulator.started) {
            accumulator.started = true
            yield {
              type: 'tool_use_start',
              toolUseId: accumulator.id,
              toolName: 'WebSearch',
              input: webSearchInput(accumulator),
              agentId,
            }
          }
          continue
        }
        if (event.type === 'web_search_progress') {
          const accumulator = upsertWebSearch(webSearchAccumulators, event.webSearchId, {
            query: event.query,
            resultCount: event.resultCount,
            sources: event.sources,
          })
          if (!accumulator.started) {
            accumulator.started = true
            yield {
              type: 'tool_use_start',
              toolUseId: accumulator.id,
              toolName: 'WebSearch',
              input: webSearchInput(accumulator),
              agentId,
            }
          }
          yield {
            type: 'tool_progress',
            toolUseId: accumulator.id,
            toolName: 'WebSearch',
            progress: webSearchProgress(accumulator),
            agentId,
          }
          if (accumulator.ended) {
            yield {
              type: 'tool_result',
              toolUseId: accumulator.id,
              toolName: 'WebSearch',
              result: webSearchResult(accumulator),
              agentId,
            }
          }
          continue
        }
        if (event.type === 'web_search_end') {
          const accumulator = upsertWebSearch(webSearchAccumulators, event.webSearchId, {
            query: event.query,
            resultCount: event.resultCount,
            sources: event.sources,
          })
          if (!accumulator.started) {
            accumulator.started = true
            yield {
              type: 'tool_use_start',
              toolUseId: accumulator.id,
              toolName: 'WebSearch',
              input: webSearchInput(accumulator),
              agentId,
            }
          }
          if (!accumulator.ended) {
            accumulator.ended = true
            yield {
              type: 'tool_result',
              toolUseId: accumulator.id,
              toolName: 'WebSearch',
              result: webSearchResult(accumulator),
              agentId,
            }
          }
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
      break
    } catch (error) {
      const canRetry = !promptTooLongRetried &&
        isPromptTooLongError(error) &&
        text.length === 0 &&
        reasoning.length === 0 &&
        toolAccumulators.size === 0 &&
        webSearchAccumulators.size === 0
      if (!canRetry) throw error
      promptTooLongRetried = true
      const compactEvent = await input.compactMessages({
        reason: 'auto',
        ...container.context?.compact,
      })
      yield compactEvent
      await input.persistTranscript()
      if (!compactEventCompacted(compactEvent)) throw error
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
      yield contextUsage
      if (shouldBlockContext(contextUsage)) {
        throw new Error(
          `Context budget exceeded: estimated ${contextUsage.inputTokensEstimate} input tokens, blockAt=${contextUsage.blockAt}.`,
        )
      }
    }
  }

  return {
    messageId,
    text,
    reasoning,
    stopReason,
    usage,
    toolCalls: parseToolCalls(toolAccumulators),
    webSearches: webSearchResults(webSearchAccumulators),
  }
}

function compactEventCompacted(event: AgentStreamEvent): boolean {
  if (event.type !== 'compact_boundary') return false
  const metadata = event.metadata
  return Boolean(metadata && typeof metadata === 'object' && 'compacted' in metadata && metadata.compacted)
}

function isPromptTooLongError(error: unknown): boolean {
  if (!(error instanceof Error)) return false
  const normalized = `${error.name} ${error.message}`.toLowerCase()
  return normalized.includes('prompt_too_long') ||
    (normalized.includes('prompt') && normalized.includes('too long')) ||
    normalized.includes('maximum context') ||
    normalized.includes('context length')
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

function upsertWebSearch(
  accumulators: Map<string, WebSearchAccumulator>,
  id: string,
  update: {
    provider?: string
    query?: string
    resultCount?: number
    sources?: WebSearchSource[]
  },
): WebSearchAccumulator {
  const accumulator = accumulators.get(id) ?? {
    id,
    sources: [],
    started: false,
    ended: false,
  }
  if (update.provider) accumulator.provider = update.provider
  if (update.query) accumulator.query = update.query
  if (update.resultCount !== undefined) accumulator.resultCount = update.resultCount
  if (update.sources?.length) {
    const seen = new Set(accumulator.sources.map(source => source.url))
    for (const source of update.sources) {
      if (seen.has(source.url)) continue
      seen.add(source.url)
      accumulator.sources.push(source)
    }
    accumulator.resultCount = update.resultCount ?? accumulator.sources.length
  }
  accumulators.set(id, accumulator)
  return accumulator
}

function webSearchInput(accumulator: WebSearchAccumulator): Record<string, unknown> {
  return {
    ...(accumulator.query ? { query: accumulator.query } : {}),
    ...(accumulator.provider ? { provider: accumulator.provider } : {}),
  }
}

function webSearchProgress(accumulator: WebSearchAccumulator): Record<string, unknown> {
  if (accumulator.sources.length > 0 || accumulator.resultCount !== undefined) {
    return {
      type: 'search_results_received',
      ...(accumulator.query ? { query: accumulator.query } : {}),
      resultCount: accumulator.resultCount ?? accumulator.sources.length,
      sources: accumulator.sources,
    }
  }
  return {
    type: 'query_update',
    ...(accumulator.query ? { query: accumulator.query } : {}),
  }
}

function webSearchResult(accumulator: WebSearchAccumulator): Record<string, unknown> {
  return {
    ...(accumulator.query ? { query: accumulator.query } : {}),
    ...(accumulator.provider ? { provider: accumulator.provider } : {}),
    resultCount: accumulator.resultCount ?? accumulator.sources.length,
    sources: accumulator.sources,
  }
}

function webSearchResults(accumulators: Map<string, WebSearchAccumulator>): TurnWebSearch[] | undefined {
  const results = [...accumulators.values()]
    .filter(accumulator => accumulator.started || accumulator.sources.length > 0)
    .map(accumulator => ({
      id: accumulator.id,
      ...(accumulator.provider ? { provider: accumulator.provider } : {}),
      ...(accumulator.query ? { query: accumulator.query } : {}),
      resultCount: accumulator.resultCount ?? accumulator.sources.length,
      ...(accumulator.sources.length > 0 ? { sources: accumulator.sources } : {}),
    }))
  return results.length > 0 ? results : undefined
}
