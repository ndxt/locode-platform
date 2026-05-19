import type {
  ModelAdapter,
  ModelRequest,
  ModelStreamEvent,
  WebSearchSource,
} from './types.js'
import { resolveModelProviderProfile } from './modelProfiles/registry.js'
import type { ModelProviderProfile } from './modelProfiles/types.js'
import { debug, normalizeError } from './modelDebug.js'
import {
  buildResponsesRequestBody,
  stringValue,
  toOpenAIMessages,
  toOpenAITool,
  toOpenAIResponsesTool,
} from './modelRequest.js'
import { fetchModelResponse } from './modelRetry.js'
import {
  appendWebSearchSystemPrompt,
  extractWebSearchQuery,
  extractWebSearchSources,
  resolveWebSearchConfig,
  type OpenAICompatibleWebSearchOptions,
  type ResolvedWebSearchConfig,
} from './modelWebSearch.js'
import {
  addModelOutputToolCall,
  createAggregatedModelOutput,
  extractReasoning,
  extractToolCalls,
  formatAggregatedModelOutput,
  mergeReasoning,
  parseSse,
  shouldEmitThinking,
  summarizeChunk,
} from './modelStreamParser.js'

export interface OpenAICompatibleModelAdapterOptions {
  provider?: string
  profile?: string | ModelProviderProfile
  baseURL: string
  apiKey?: string
  model: string
  temperature?: number
  topP?: number
  headers?: Record<string, string>
  timeoutMs?: number
  maxTokens?: number
  maxTokensField?: 'max_tokens' | 'max_completion_tokens'
  debug?: boolean
  debugRaw?: boolean
  debugSink?: (label: string, payload: Record<string, unknown>) => void
  debugSinkRaw?: boolean
  toolChoice?: unknown
  includeUsage?: boolean
  maxRetries?: number
  retryBaseDelayMs?: number
  retryMaxDelayMs?: number
  retryStatusCodes?: number[]
  fallbackModel?: string
  replayReasoningContent?: boolean
  webSearch?: OpenAICompatibleWebSearchOptions
}

export function createOpenAICompatibleModelAdapter(
  options: OpenAICompatibleModelAdapterOptions,
): ModelAdapter {
  let requestCounter = 0

  return {
    async *stream(request: ModelRequest): AsyncIterable<ModelStreamEvent> {
      const requestId = `model_${Date.now().toString(36)}_${requestCounter++}`
      const controller = new AbortController()
      const abort = () => controller.abort()
      request.signal?.addEventListener('abort', abort, { once: true })
      const timeout =
        options.timeoutMs !== undefined
          ? setTimeout(() => controller.abort(), options.timeoutMs)
          : undefined

      const modelOutput = createAggregatedModelOutput(requestId)
      const url = `${options.baseURL.replace(/\/$/, '')}/chat/completions`
      let activeModel = request.model ?? options.model
      const profile = resolveModelProviderProfile({
        provider: stringValue(options.provider) ?? stringValue(request.metadata?.provider),
        profile: options.profile,
        baseURL: options.baseURL,
        model: activeModel,
      })
      const webSearch = resolveWebSearchConfig({
        options: options.webSearch,
        profile,
        model: activeModel,
        baseURL: options.baseURL,
      })
      const system = appendWebSearchSystemPrompt(request.system, webSearch)
      const messages = toOpenAIMessages(system, request.messages, {
        profile,
        replayReasoningContent: options.replayReasoningContent,
      })
      const tools = request.tools.map(toOpenAITool)

      try {
        if (webSearch?.mode === 'responses_web_search') {
          yield* streamResponsesModel({
            options,
            request,
            requestId,
            profile,
            messages,
            webSearch,
            signal: controller.signal,
            modelOutput,
            activeModel,
            setModel: model => {
              activeModel = model
            },
          })
          return
        }

        const response = await fetchModelResponse({
          options,
          request,
          requestId,
          url,
          profile,
          messages,
          tools,
          signal: controller.signal,
          model: activeModel,
          setModel: model => {
            activeModel = model
          },
        })
        if (response.type === 'error') {
          debug(options, 'output', {
            ...formatAggregatedModelOutput(modelOutput),
            error: normalizeError(response.error),
          })
          yield { type: 'error', error: response.error }
          return
        }

        const messageId = `msg_${cryptoRandom()}`
        modelOutput.messageId = messageId
        yield { type: 'message_start', messageId }
        const chatWebSearchState = createChatWebSearchState(options.provider ?? profile.id)
        for await (const payload of parseSse(response.response.body as ReadableStream<Uint8Array>)) {
          if (payload === '[DONE]') break
          modelOutput.chunks += 1
          let json: any
          try {
            json = JSON.parse(payload)
          } catch {
            continue
          }
          if (webSearch?.mode === 'chat_enable_search') {
            for (const webSearchEvent of chatWebSearchEvents(json, chatWebSearchState)) {
              yield webSearchEvent
            }
          }
          const choice = json.choices?.[0]
          const delta = choice?.delta ?? {}
          const toolCalls = extractToolCalls(json)
          const usage = json.usage
          if (usage !== undefined && usage !== null) modelOutput.usage = usage
          debug(options, 'chunk', summarizeChunk(json, toolCalls))
          const reasoning = extractReasoning(json, profile)
          if (reasoning) {
            const reasoningDelta = mergeReasoning(modelOutput, reasoning)
            if (reasoningDelta && shouldEmitThinking(request.thinking)) {
              yield { type: 'thinking_delta', text: reasoningDelta, raw: json }
            }
          }
          if (typeof delta.content === 'string') {
            modelOutput.text += delta.content
            yield { type: 'text_delta', text: delta.content, raw: json }
          }
          for (const toolCall of toolCalls) {
            addModelOutputToolCall(modelOutput, toolCall)
            yield {
              type: 'tool_use_delta',
              index: toolCall.index,
              toolUseId: toolCall.id,
              name: toolCall.name,
              inputDelta: toolCall.inputDelta,
              raw: json,
            }
          }
          if (choice?.finish_reason) {
            modelOutput.stopReason = choice.finish_reason
            yield {
              type: 'message_stop',
              stopReason: choice.finish_reason,
              usage: modelOutput.usage,
              reasoning: modelOutput.reasoning || undefined,
              raw: json,
            }
          } else if (usage !== undefined && usage !== null) {
            yield {
              type: 'message_stop',
              stopReason: modelOutput.stopReason,
              usage,
              reasoning: modelOutput.reasoning || undefined,
              raw: json,
            }
          }
        }
        debug(options, 'output', formatAggregatedModelOutput(modelOutput))
      } catch (error) {
        debug(options, 'output', {
          ...formatAggregatedModelOutput(modelOutput),
          error: normalizeError(error),
        })
        yield { type: 'error', error }
      } finally {
        if (timeout) clearTimeout(timeout)
        request.signal?.removeEventListener('abort', abort)
      }
    },
  }
}

function cryptoRandom(): string {
  return Math.random().toString(36).slice(2)
}

async function* streamResponsesModel(input: {
  options: OpenAICompatibleModelAdapterOptions
  request: ModelRequest
  requestId: string
  profile: ModelProviderProfile
  messages: unknown[]
  webSearch: ResolvedWebSearchConfig
  signal: AbortSignal
  modelOutput: ReturnType<typeof createAggregatedModelOutput>
  activeModel: string
  setModel(model: string): void
}): AsyncIterable<ModelStreamEvent> {
  const url = `${input.options.baseURL.replace(/\/$/, '')}/responses`
  const responseTools = input.request.tools.map(toOpenAIResponsesTool)
  const response = await fetchModelResponse({
    options: input.options,
    request: input.request,
    requestId: input.requestId,
    url,
    profile: input.profile,
    messages: input.messages,
    tools: responseTools,
    signal: input.signal,
    model: input.activeModel,
    setModel: input.setModel,
    buildRequestBody: model => buildResponsesRequestBody(
      input.options,
      input.profile,
      input.request,
      model,
      input.messages,
      responseTools,
      input.webSearch,
    ),
    debugMaxTokensField: input.options.maxTokens === undefined ? undefined : 'max_output_tokens',
  })
  if (response.type === 'error') {
    debug(input.options, 'output', {
      ...formatAggregatedModelOutput(input.modelOutput),
      error: normalizeError(response.error),
    })
    yield { type: 'error', error: response.error }
    return
  }

  const messageId = `msg_${cryptoRandom()}`
  input.modelOutput.messageId = messageId
  yield { type: 'message_start', messageId }

  const state = createResponsesStreamState(input.options.provider ?? input.profile.id)
  let sawStop = false
  for await (const payload of parseSse(response.response.body as ReadableStream<Uint8Array>)) {
    if (payload === '[DONE]') break
    input.modelOutput.chunks += 1
    let json: any
    try {
      json = JSON.parse(payload)
    } catch {
      continue
    }
    debug(input.options, 'chunk', summarizeResponsesChunk(json))
    for (const event of responsesModelEvents(json, state, input.modelOutput)) {
      if (event.type === 'message_stop') sawStop = true
      yield event
    }
  }
  if (!sawStop) {
    yield {
      type: 'message_stop',
      stopReason: input.modelOutput.stopReason,
      usage: input.modelOutput.usage,
      reasoning: input.modelOutput.reasoning || undefined,
    }
  }
  debug(input.options, 'output', formatAggregatedModelOutput(input.modelOutput))
}

type WebSearchRuntimeState = {
  provider?: string
  webSearchId: string
  started: boolean
  ended: boolean
  query?: string
  sources: WebSearchSource[]
}

type ResponsesStreamState = {
  provider?: string
  webSearches: Map<string, WebSearchRuntimeState>
  functionArgumentDeltas: Set<string>
}

function createChatWebSearchState(provider?: string): WebSearchRuntimeState {
  return {
    provider,
    webSearchId: `websearch_${cryptoRandom()}`,
    started: false,
    ended: false,
    sources: [],
  }
}

function createResponsesStreamState(provider?: string): ResponsesStreamState {
  return {
    provider,
    webSearches: new Map(),
    functionArgumentDeltas: new Set(),
  }
}

function chatWebSearchEvents(
  json: unknown,
  state: WebSearchRuntimeState,
): ModelStreamEvent[] {
  const sources = extractWebSearchSources(json)
  const query = extractWebSearchQuery(json)
  if (query) state.query = query
  if (sources.length === 0) return []
  mergeSources(state, sources)
  const events: ModelStreamEvent[] = []
  if (!state.started) {
    state.started = true
    events.push({
      type: 'web_search_start',
      webSearchId: state.webSearchId,
      query: state.query,
      provider: state.provider,
      raw: json,
    })
  }
  events.push({
    type: 'web_search_progress',
    webSearchId: state.webSearchId,
    query: state.query,
    resultCount: state.sources.length,
    sources: state.sources,
    raw: json,
  })
  if (!state.ended) {
    state.ended = true
    events.push({
      type: 'web_search_end',
      webSearchId: state.webSearchId,
      query: state.query,
      resultCount: state.sources.length,
      sources: state.sources,
      raw: json,
    })
  }
  return events
}

function responsesModelEvents(
  json: any,
  state: ResponsesStreamState,
  modelOutput: ReturnType<typeof createAggregatedModelOutput>,
): ModelStreamEvent[] {
  const out: ModelStreamEvent[] = []
  const type = typeof json?.type === 'string' ? json.type : ''
  const item = json?.item

  if (typeof json?.usage === 'object' && json.usage) modelOutput.usage = json.usage

  if (type === 'response.output_text.delta' && typeof json.delta === 'string') {
    modelOutput.text += json.delta
    out.push({ type: 'text_delta', text: json.delta, raw: json })
  }
  if (type.includes('reasoning') && type.endsWith('.delta') && typeof json.delta === 'string') {
    modelOutput.reasoning += json.delta
    out.push({ type: 'thinking_delta', text: json.delta, raw: json })
  }

  if ((type === 'response.output_item.added' || type === 'response.output_item.done') && isWebSearchItem(item)) {
    const webSearchState = responsesWebSearchState(state, json)
    const query = extractWebSearchQuery(item)
    if (query) webSearchState.query = query
    const sources = extractWebSearchSources(item)
    if (sources.length > 0) mergeSources(webSearchState, sources)
    if (!webSearchState.started) {
      webSearchState.started = true
      out.push({
        type: 'web_search_start',
        webSearchId: webSearchState.webSearchId,
        query: webSearchState.query,
        provider: webSearchState.provider,
        raw: json,
      })
    }
    if (sources.length > 0) {
      out.push({
        type: 'web_search_progress',
        webSearchId: webSearchState.webSearchId,
        query: webSearchState.query,
        resultCount: webSearchState.sources.length,
        sources: webSearchState.sources,
        raw: json,
      })
    }
    if (type === 'response.output_item.done' && !webSearchState.ended) {
      webSearchState.ended = true
      out.push({
        type: 'web_search_end',
        webSearchId: webSearchState.webSearchId,
        query: webSearchState.query,
        resultCount: webSearchState.sources.length,
        sources: webSearchState.sources,
        raw: json,
      })
    }
  }

  const annotationSources = extractWebSearchSources(json)
  if (annotationSources.length > 0) {
    const webSearchState = firstOrCreateResponsesWebSearchState(state)
    mergeSources(webSearchState, annotationSources)
    if (!webSearchState.started) {
      webSearchState.started = true
      out.push({
        type: 'web_search_start',
        webSearchId: webSearchState.webSearchId,
        query: webSearchState.query,
        provider: webSearchState.provider,
        raw: json,
      })
    }
    out.push({
      type: 'web_search_progress',
      webSearchId: webSearchState.webSearchId,
      query: webSearchState.query,
      resultCount: webSearchState.sources.length,
      sources: webSearchState.sources,
      raw: json,
    })
  }

  if ((type === 'response.output_item.added' || type === 'response.output_item.done') && isFunctionCallItem(item)) {
    const id = stringValue(item.id) ?? stringValue(item.call_id) ?? stringValue(json.item_id)
    const index = typeof json.output_index === 'number' ? json.output_index : undefined
    const name = stringValue(item.name)
    const argumentsText = stringValue(item.arguments) ?? stringValue(item.input)
    const key = id ?? `index:${index ?? 0}`
    out.push({ type: 'tool_use_delta', index, toolUseId: id, name, raw: json })
    if (type === 'response.output_item.done' && argumentsText && !state.functionArgumentDeltas.has(key)) {
      addModelOutputToolCall(modelOutput, { index, id, name, inputDelta: argumentsText })
      out.push({ type: 'tool_use_delta', index, toolUseId: id, name, inputDelta: argumentsText, raw: json })
    }
  }

  if (type === 'response.function_call_arguments.delta' && typeof json.delta === 'string') {
    const id = stringValue(json.item_id) ?? stringValue(json.call_id)
    const index = typeof json.output_index === 'number' ? json.output_index : undefined
    const key = id ?? `index:${index ?? 0}`
    state.functionArgumentDeltas.add(key)
    addModelOutputToolCall(modelOutput, { index, id, inputDelta: json.delta })
    out.push({ type: 'tool_use_delta', index, toolUseId: id, inputDelta: json.delta, raw: json })
  }

  if (type === 'response.completed' || type === 'response.failed' || type === 'response.incomplete') {
    modelOutput.stopReason = responseStopReason(json)
    const usage = json.response?.usage ?? json.usage
    if (usage !== undefined && usage !== null) modelOutput.usage = usage
    out.push({
      type: 'message_stop',
      stopReason: modelOutput.stopReason,
      usage: modelOutput.usage,
      reasoning: modelOutput.reasoning || undefined,
      raw: json,
    })
  }

  return out
}

function responsesWebSearchState(state: ResponsesStreamState, json: any): WebSearchRuntimeState {
  const id = stringValue(json?.item?.id) ?? stringValue(json?.item_id) ?? `websearch_${state.webSearches.size}`
  const existing = state.webSearches.get(id)
  if (existing) return existing
  const created = {
    provider: state.provider,
    webSearchId: id,
    started: false,
    ended: false,
    sources: [],
  }
  state.webSearches.set(id, created)
  return created
}

function firstOrCreateResponsesWebSearchState(state: ResponsesStreamState): WebSearchRuntimeState {
  const first = state.webSearches.values().next().value as WebSearchRuntimeState | undefined
  if (first) return first
  const created = {
    provider: state.provider,
    webSearchId: `websearch_${cryptoRandom()}`,
    started: false,
    ended: false,
    sources: [],
  }
  state.webSearches.set(created.webSearchId, created)
  return created
}

function mergeSources(state: WebSearchRuntimeState, sources: WebSearchSource[]): void {
  const seen = new Set(state.sources.map(source => source.url))
  for (const source of sources) {
    if (seen.has(source.url)) continue
    seen.add(source.url)
    state.sources.push(source)
  }
}

function isWebSearchItem(value: unknown): boolean {
  const record = objectValue(value)
  const type = stringValue(record?.type)
  return Boolean(type?.includes('web_search'))
}

function isFunctionCallItem(value: unknown): boolean {
  const record = objectValue(value)
  return stringValue(record?.type) === 'function_call'
}

function responseStopReason(json: any): string | null {
  const status = stringValue(json?.response?.status) ?? stringValue(json?.status)
  if (status === 'completed') return 'stop'
  if (status === 'failed') return 'error'
  if (status === 'incomplete') return 'incomplete'
  return status ?? null
}

function summarizeResponsesChunk(json: any): Record<string, unknown> {
  return {
    id: json?.response?.id ?? json?.id,
    type: json?.type,
    hasDelta: typeof json?.delta === 'string' && json.delta.length > 0,
    itemType: json?.item?.type,
    usage: json?.response?.usage ?? json?.usage,
    raw: json,
  }
}

function objectValue(value: unknown): Record<string, unknown> | undefined {
  return value && typeof value === 'object' && !Array.isArray(value)
    ? value as Record<string, unknown>
    : undefined
}
