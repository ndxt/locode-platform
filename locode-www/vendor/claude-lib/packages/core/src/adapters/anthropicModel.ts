import type {
  ModelAdapter,
  ModelRequest,
  ModelStreamEvent,
  WebSearchSource,
} from './types.js'
import type { RuntimeContentBlock, RuntimeMessage } from '../protocol/events.js'
import type { RuntimeToolSchema } from '../protocol/tools.js'
import { debug, normalizeError, type ModelDebugOptions } from './modelDebug.js'
import {
  addModelOutputToolCall,
  createAggregatedModelOutput,
  formatAggregatedModelOutput,
  parseSse,
  shouldEmitThinking,
} from './modelStreamParser.js'
import {
  appendWebSearchSystemPrompt,
  type ModelNativeWebSearchOptions,
} from './modelWebSearch.js'

export interface AnthropicCompatibleModelAdapterOptions extends ModelDebugOptions {
  provider?: string
  baseURL?: string
  apiKey?: string
  model: string
  temperature?: number
  topP?: number
  headers?: Record<string, string>
  timeoutMs?: number
  maxTokens?: number
  toolChoice?: unknown
  maxRetries?: number
  retryBaseDelayMs?: number
  retryMaxDelayMs?: number
  retryStatusCodes?: number[]
  fallbackModel?: string
  anthropicVersion?: string
  anthropicBeta?: string | string[]
  webSearch?: ModelNativeWebSearchOptions
}

type AnthropicContentBlockState = {
  index: number
  type?: string
  id?: string
  name?: string
  inputText: string
}

type AnthropicWebSearchState = {
  webSearchId: string
  provider?: string
  started: boolean
  ended: boolean
  query?: string
  sources: WebSearchSource[]
}

type AnthropicStreamState = {
  contentBlocks: Map<number, AnthropicContentBlockState>
  webSearches: Map<string, AnthropicWebSearchState>
  stopReason?: string | null
  usage?: unknown
}

const DEFAULT_ANTHROPIC_BASE_URL = 'https://api.anthropic.com'
const DEFAULT_ANTHROPIC_VERSION = '2023-06-01'
const DEFAULT_ANTHROPIC_MAX_TOKENS = 8192
const EFFORT_BETA_HEADER = 'effort-2025-11-24'

export function createAnthropicCompatibleModelAdapter(
  options: AnthropicCompatibleModelAdapterOptions,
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
      const activeModel = request.model ?? options.model
      const body = buildAnthropicRequestBody(options, request, activeModel)
      const url = anthropicMessagesUrl(options.baseURL)

      try {
        debug(options, 'request', {
          requestId,
          url,
          model: activeModel,
          provider: options.provider,
          messageCount: request.messages.length,
          toolCount: request.tools.length,
          toolChoice: body.tool_choice,
          maxTokens: body.max_tokens,
          temperature: options.temperature,
          topP: options.topP,
        })
        debug(options, 'input', { requestId, url, body })
        const response = await fetchAnthropicResponse({
          options,
          url,
          body,
          signal: controller.signal,
          model: activeModel,
          request,
        })
        if (response.type === 'error') {
          debug(options, 'output', {
            ...formatAggregatedModelOutput(modelOutput),
            error: normalizeError(response.error),
          })
          yield { type: 'error', error: response.error }
          return
        }

        const state: AnthropicStreamState = {
          contentBlocks: new Map(),
          webSearches: new Map(),
        }
        let sawStop = false
        for await (const payload of parseSse(response.response.body as ReadableStream<Uint8Array>)) {
          if (payload === '[DONE]') break
          modelOutput.chunks += 1
          let json: any
          try {
            json = JSON.parse(payload)
          } catch {
            continue
          }
          debug(options, 'chunk', summarizeAnthropicChunk(json))
          for (const event of anthropicModelEvents(json, state, modelOutput, options, request)) {
            if (event.type === 'message_stop') sawStop = true
            yield event
          }
        }
        if (!sawStop) {
          yield {
            type: 'message_stop',
            stopReason: modelOutput.stopReason ?? state.stopReason,
            usage: modelOutput.usage ?? state.usage,
            reasoning: modelOutput.reasoning || undefined,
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

export function buildAnthropicRequestBody(
  options: AnthropicCompatibleModelAdapterOptions,
  request: ModelRequest,
  model: string,
): Record<string, unknown> {
  const webSearchTools = anthropicWebSearchTools(options.webSearch)
  const tools = [
    ...webSearchTools,
    ...request.tools.map(toAnthropicTool),
  ]
  const maxTokens = options.maxTokens ?? DEFAULT_ANTHROPIC_MAX_TOKENS
  const thinking = anthropicThinkingConfig(request, model, maxTokens)
  const effort = anthropicEffortConfig(request, model)
  return {
    model,
    stream: true,
    system: appendWebSearchSystemPrompt(
      request.system,
      webSearchTools.length > 0 ? { mode: 'responses_web_search' } : undefined,
    ),
    messages: toAnthropicMessages(request.messages),
    max_tokens: maxTokens,
    ...(thinking ? { thinking } : {}),
    ...(effort ? { output_config: { effort } } : {}),
    ...(tools.length > 0 ? { tools } : {}),
    ...(tools.length > 0 ? { tool_choice: toAnthropicToolChoice(request.toolChoice ?? options.toolChoice) } : {}),
    ...(options.temperature !== undefined ? { temperature: options.temperature } : {}),
    ...(options.topP !== undefined ? { top_p: options.topP } : {}),
  }
}

function toAnthropicMessages(messages: RuntimeMessage[]): unknown[] {
  const out: unknown[] = []

  for (let index = 0; index < messages.length; index += 1) {
    const message = messages[index]
    if (message.role === 'assistant') {
      const toolCalls = (message.toolCalls ?? []).filter(call => call.id && call.name)
      const hasText = typeof message.content === 'string' && message.content.length > 0
      const toolResultGroup = toolCalls.length > 0
        ? collectImmediateToolResults(messages, index, toolCalls.map(call => call.id))
        : undefined
      const content: unknown[] = []
      if (hasText) content.push({ type: 'text', text: message.content })
      if (toolCalls.length > 0) {
        for (const call of toolCalls) {
          content.push({
            type: 'tool_use',
            id: call.id,
            name: call.name,
            input: call.input ?? {},
          })
        }
      }
      if (content.length > 0) {
        out.push({ role: 'assistant', content })
      }
      if (toolResultGroup?.complete) {
        out.push({
          role: 'user',
          content: toolResultGroup.messages.map(toolMessage => ({
            type: 'tool_result',
            tool_use_id: toolMessage.toolCallId,
            content: toolMessage.content,
          })),
        })
        index = toolResultGroup.endIndex
      }
      continue
    }

    if (message.role === 'tool') continue

    out.push({
      role: message.role,
      content: message.contentBlocks?.length
        ? message.contentBlocks.map(toAnthropicContentBlock)
        : [{ type: 'text', text: message.content }],
    })
  }

  return out
}

function collectImmediateToolResults(
  messages: RuntimeMessage[],
  assistantIndex: number,
  toolCallIds: string[],
): { complete: boolean; messages: RuntimeMessage[]; endIndex: number } {
  const expected = new Set(toolCallIds)
  const seen = new Set<string>()
  const toolMessages: RuntimeMessage[] = []
  let index = assistantIndex + 1

  while (index < messages.length) {
    const candidate = messages[index]
    if (candidate.role !== 'tool') break
    const id = candidate.toolCallId
    if (!id || !expected.has(id) || seen.has(id)) break
    seen.add(id)
    toolMessages.push(candidate)
    index += 1
    if (seen.size === expected.size) {
      return { complete: true, messages: toolMessages, endIndex: index - 1 }
    }
  }

  return { complete: false, messages: [], endIndex: assistantIndex }
}

function toAnthropicContentBlock(block: RuntimeContentBlock): unknown {
  if (block.type === 'text') return { type: 'text', text: block.text }
  if (block.data) {
    return {
      type: 'image',
      source: {
        type: 'base64',
        media_type: block.mimeType ?? 'image/png',
        data: block.data,
      },
    }
  }
  return {
    type: 'image',
    source: {
      type: 'url',
      url: block.uri,
    },
  }
}

function toAnthropicTool(tool: RuntimeToolSchema): unknown {
  return {
    name: tool.name,
    description: tool.description,
    input_schema: tool.inputSchema,
  }
}

function toAnthropicToolChoice(value: unknown): unknown {
  if (value === 'required') return { type: 'any' }
  if (value === 'auto' || value === undefined || value === null) return { type: 'auto' }
  return value
}

function anthropicThinkingConfig(
  request: ModelRequest,
  model: string,
  maxTokens: number,
): Record<string, unknown> | undefined {
  const options = request.thinking
  if (!options) return undefined
  if (options.enabled === false || options.type === 'disabled') return undefined
  if (!modelSupportsAnthropicThinking(model)) return undefined

  if (options.type === 'adaptive') {
    return modelSupportsAnthropicAdaptiveThinking(model) ? { type: 'adaptive' } : undefined
  }

  if (options.type === 'enabled' || options.budgetTokens !== undefined) {
    const budgetTokens = clampThinkingBudget(options.budgetTokens ?? maxTokens - 1, maxTokens)
    return budgetTokens > 0
      ? { type: 'enabled', budget_tokens: budgetTokens }
      : undefined
  }

  if (options.enabled === true) {
    if (modelSupportsAnthropicAdaptiveThinking(model)) return { type: 'adaptive' }
    const budgetTokens = clampThinkingBudget(maxTokens - 1, maxTokens)
    return budgetTokens > 0
      ? { type: 'enabled', budget_tokens: budgetTokens }
      : undefined
  }

  return undefined
}

function anthropicEffortConfig(request: ModelRequest, model: string): string | undefined {
  const effort = request.thinking?.effort
  if (!effort || request.thinking?.enabled === false || request.thinking?.type === 'disabled') {
    return undefined
  }
  if (!modelSupportsAnthropicEffort(model)) return undefined
  if (effort === 'max' && !modelSupportsAnthropicMaxEffort(model)) return 'high'
  return effort
}

function clampThinkingBudget(value: number, maxTokens: number): number {
  if (!Number.isFinite(value)) return 0
  return Math.max(0, Math.min(Math.floor(value), maxTokens - 1))
}

function modelSupportsAnthropicThinking(model: string): boolean {
  const normalized = normalizeModelName(model)
  if (normalized.includes('claude-3-')) return false
  return normalized.includes('sonnet-4') ||
    normalized.includes('opus-4') ||
    normalized.includes('haiku-4-5')
}

function modelSupportsAnthropicAdaptiveThinking(model: string): boolean {
  const normalized = normalizeModelName(model)
  return normalized.includes('sonnet-4-6') ||
    normalized.includes('opus-4-6') ||
    normalized.includes('sonnet-4-7') ||
    normalized.includes('opus-4-7')
}

function modelSupportsAnthropicEffort(model: string): boolean {
  const normalized = normalizeModelName(model)
  return normalized.includes('sonnet-4-6') ||
    normalized.includes('opus-4-6') ||
    normalized.includes('sonnet-4-7') ||
    normalized.includes('opus-4-7')
}

function modelSupportsAnthropicMaxEffort(model: string): boolean {
  const normalized = normalizeModelName(model)
  return normalized.includes('opus-4-6') || normalized.includes('opus-4-7')
}

function normalizeModelName(model: string): string {
  return model.toLowerCase().replace(/[_.]/g, '-')
}

function anthropicWebSearchTools(options: ModelNativeWebSearchOptions | undefined): unknown[] {
  if (!options || options.enabled === false) return []
  if (options.enabled !== true && !options.mode) return []
  if (options.mode && options.mode !== 'auto') return []
  const searchOptions = options.searchOptions ?? {}
  return [{
    type: 'web_search_20250305',
    name: 'web_search',
    ...normalizeAnthropicWebSearchOptions(searchOptions),
  }]
}

function normalizeAnthropicWebSearchOptions(options: Record<string, unknown>): Record<string, unknown> {
  const out: Record<string, unknown> = {}
  copyOption(out, options, 'max_uses', 'maxUses')
  copyOption(out, options, 'allowed_domains', 'allowedDomains')
  copyOption(out, options, 'blocked_domains', 'blockedDomains')
  copyOption(out, options, 'user_location', 'userLocation')
  return out
}

function copyOption(
  out: Record<string, unknown>,
  options: Record<string, unknown>,
  snakeKey: string,
  camelKey: string,
): void {
  if (options[snakeKey] !== undefined) out[snakeKey] = options[snakeKey]
  else if (options[camelKey] !== undefined) out[snakeKey] = options[camelKey]
}

function anthropicModelEvents(
  json: any,
  state: AnthropicStreamState,
  modelOutput: ReturnType<typeof createAggregatedModelOutput>,
  options: AnthropicCompatibleModelAdapterOptions,
  request: ModelRequest,
): ModelStreamEvent[] {
  const out: ModelStreamEvent[] = []
  const type = stringValue(json?.type)

  if (type === 'message_start') {
    const messageId = stringValue(json?.message?.id) ?? `msg_${cryptoRandom()}`
    modelOutput.messageId = messageId
    const usage = json?.message?.usage
    if (usage !== undefined && usage !== null) {
      state.usage = usage
      modelOutput.usage = usage
    }
    out.push({ type: 'message_start', messageId, raw: json })
    return out
  }

  if (type === 'content_block_start') {
    const index = typeof json?.index === 'number' ? json.index : state.contentBlocks.size
    const block = objectValue(json?.content_block)
    const blockType = stringValue(block?.type)
    const blockState: AnthropicContentBlockState = {
      index,
      type: blockType,
      id: stringValue(block?.id) ?? stringValue(block?.tool_use_id),
      name: stringValue(block?.name),
      inputText: isEmptyObject(block?.input) ? '' : serializePartialInput(block?.input),
    }
    state.contentBlocks.set(index, blockState)

    if (blockType === 'tool_use') {
      addModelOutputToolCall(modelOutput, {
        index,
        id: blockState.id,
        name: blockState.name,
        inputDelta: blockState.inputText,
      })
      out.push({
        type: 'tool_use_delta',
        index,
        toolUseId: blockState.id,
        name: blockState.name,
        inputDelta: blockState.inputText,
        raw: json,
      })
    }

    if (blockType === 'server_tool_use' && blockState.name === 'web_search') {
      const webSearchState = upsertAnthropicWebSearch(state, blockState.id ?? `websearch_${index}`, {
        provider: options.provider,
        query: extractQuery(block?.input),
      })
      emitWebSearchStart(out, webSearchState, json)
    }

    if (blockType === 'web_search_tool_result') {
      const webSearchState = upsertAnthropicWebSearch(
        state,
        stringValue(block?.tool_use_id) ?? stringValue(block?.id) ?? `websearch_${index}`,
        {
          provider: options.provider,
          sources: extractAnthropicWebSearchSources(block),
        },
      )
      emitWebSearchStart(out, webSearchState, json)
      emitWebSearchProgress(out, webSearchState, json)
      emitWebSearchEnd(out, webSearchState, json)
    }
    return out
  }

  if (type === 'content_block_delta') {
    const index = typeof json?.index === 'number' ? json.index : 0
    const blockState = state.contentBlocks.get(index)
    const delta = objectValue(json?.delta)
    const deltaType = stringValue(delta?.type)

    if (deltaType === 'text_delta' && typeof delta?.text === 'string') {
      modelOutput.text += delta.text
      out.push({ type: 'text_delta', text: delta.text, raw: json })
    }
    if (deltaType === 'thinking_delta' && typeof delta?.thinking === 'string') {
      modelOutput.reasoning += delta.thinking
      if (shouldEmitThinking(request.thinking)) {
        out.push({ type: 'thinking_delta', text: delta.thinking, raw: json })
      }
    }
    if (deltaType === 'input_json_delta' && typeof delta?.partial_json === 'string') {
      if (blockState?.type === 'tool_use') {
        blockState.inputText += delta.partial_json
        addModelOutputToolCall(modelOutput, {
          index,
          id: blockState.id,
          name: blockState.name,
          inputDelta: delta.partial_json,
        })
        out.push({
          type: 'tool_use_delta',
          index,
          toolUseId: blockState.id,
          name: blockState.name,
          inputDelta: delta.partial_json,
          raw: json,
        })
      }
      if (blockState?.type === 'server_tool_use' && blockState.name === 'web_search') {
        blockState.inputText += delta.partial_json
        const parsed = parseJsonObject(blockState.inputText)
        const query = extractQuery(parsed)
        if (query) {
          const webSearchState = upsertAnthropicWebSearch(state, blockState.id ?? `websearch_${index}`, { query })
          emitWebSearchStart(out, webSearchState, json)
        }
      }
    }

    const sources = extractAnthropicWebSearchSources(json)
    if (sources.length > 0) {
      const webSearchState = firstOrCreateAnthropicWebSearch(state, options.provider)
      mergeSources(webSearchState, sources)
      emitWebSearchStart(out, webSearchState, json)
      emitWebSearchProgress(out, webSearchState, json)
    }
    return out
  }

  if (type === 'content_block_stop') {
    const index = typeof json?.index === 'number' ? json.index : 0
    const blockState = state.contentBlocks.get(index)
    if (blockState?.type === 'web_search_tool_result') {
      const webSearchState = firstOrCreateAnthropicWebSearch(state, options.provider)
      emitWebSearchEnd(out, webSearchState, json)
    }
    return out
  }

  if (type === 'message_delta') {
    state.stopReason = stringValue(json?.delta?.stop_reason) ?? state.stopReason
    state.usage = json?.usage ?? state.usage
    modelOutput.stopReason = state.stopReason
    if (state.usage !== undefined && state.usage !== null) modelOutput.usage = state.usage
    return out
  }

  if (type === 'message_stop') {
    modelOutput.stopReason = state.stopReason ?? modelOutput.stopReason
    modelOutput.usage = state.usage ?? modelOutput.usage
    out.push({
      type: 'message_stop',
      stopReason: modelOutput.stopReason,
      usage: modelOutput.usage,
      reasoning: modelOutput.reasoning || undefined,
      raw: json,
    })
    return out
  }

  if (type === 'error') {
    out.push({ type: 'error', error: anthropicStreamError(json), raw: json } as ModelStreamEvent)
  }

  return out
}

async function fetchAnthropicResponse(input: {
  options: AnthropicCompatibleModelAdapterOptions
  url: string
  body: Record<string, unknown>
  signal: AbortSignal
  model: string
  request: ModelRequest
}): Promise<{ type: 'ok'; response: Response } | { type: 'error'; error: Error }> {
  const maxRetries = Math.max(0, input.options.maxRetries ?? 0)
  const retryStatusCodes = new Set(input.options.retryStatusCodes ?? [429, 500, 502, 503, 504, 529])
  let model = input.model
  let usingFallback = false
  let attempt = 0

  while (true) {
    const body = { ...input.body, model }
    try {
      const response = await fetch(input.url, {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          'anthropic-version': input.options.anthropicVersion ?? DEFAULT_ANTHROPIC_VERSION,
          ...anthropicBetaHeader(input.options, input.request, model),
          ...(input.options.apiKey ? { 'x-api-key': input.options.apiKey } : {}),
          ...input.options.headers,
        },
        body: JSON.stringify(body),
        signal: input.signal,
      })
      if (response.ok && response.body) return { type: 'ok', response }

      const text = await response.text().catch(() => '')
      if (attempt < maxRetries && retryStatusCodes.has(response.status)) {
        await delayForRetry(input.options, attempt)
        attempt += 1
        continue
      }
      if (input.options.fallbackModel && !usingFallback) {
        usingFallback = true
        model = input.options.fallbackModel
        attempt = 0
        continue
      }
      return { type: 'error', error: modelRequestError(response.status, text) }
    } catch (error) {
      if (input.signal.aborted) {
        return { type: 'error', error: error instanceof Error ? error : new Error(String(error)) }
      }
      if (attempt < maxRetries && isRetryableNetworkError(error)) {
        await delayForRetry(input.options, attempt)
        attempt += 1
        continue
      }
      if (input.options.fallbackModel && !usingFallback) {
        usingFallback = true
        model = input.options.fallbackModel
        attempt = 0
        continue
      }
      return { type: 'error', error: error instanceof Error ? error : new Error(String(error)) }
    }
  }
}

function anthropicMessagesUrl(baseURL = DEFAULT_ANTHROPIC_BASE_URL): string {
  const normalized = baseURL.replace(/\/$/, '')
  if (normalized.endsWith('/messages')) return normalized
  if (normalized.endsWith('/v1')) return `${normalized}/messages`
  return `${normalized}/v1/messages`
}

function anthropicBetaHeader(
  options: AnthropicCompatibleModelAdapterOptions,
  request: ModelRequest,
  model: string,
): Record<string, string> {
  const values = betaHeaderValues(options.anthropicBeta)
  if (anthropicEffortConfig(request, model)) values.push(EFFORT_BETA_HEADER)
  const unique = [...new Set(values.map(value => value.trim()).filter(Boolean))]
  return unique.length > 0 ? { 'anthropic-beta': unique.join(',') } : {}
}

function betaHeaderValues(value: string | string[] | undefined): string[] {
  if (!value) return []
  return Array.isArray(value) ? value : value.split(',')
}

function modelRequestError(status: number, body: string): Error {
  const normalized = body.toLowerCase()
  const code =
    normalized.includes('prompt') && (normalized.includes('too long') || normalized.includes('maximum context'))
      ? 'prompt_too_long'
      : `http_${status}`
  const error = new Error(`Model request failed (${code}): ${status} ${body}`)
  error.name = code
  return error
}

function isRetryableNetworkError(error: unknown): boolean {
  if (!(error instanceof Error)) return true
  return error.name !== 'AbortError'
}

async function delayForRetry(
  options: AnthropicCompatibleModelAdapterOptions,
  attempt: number,
): Promise<void> {
  const base = options.retryBaseDelayMs ?? 500
  const max = options.retryMaxDelayMs ?? 8000
  const delay = Math.min(max, base * 2 ** attempt)
  await new Promise(resolve => setTimeout(resolve, delay))
}

function summarizeAnthropicChunk(json: any): Record<string, unknown> {
  return {
    id: json?.message?.id,
    type: json?.type,
    index: json?.index,
    blockType: json?.content_block?.type,
    deltaType: json?.delta?.type,
    stopReason: json?.delta?.stop_reason,
    usage: json?.usage ?? json?.message?.usage,
    raw: json,
  }
}

function upsertAnthropicWebSearch(
  state: AnthropicStreamState,
  id: string,
  update: {
    provider?: string
    query?: string
    sources?: WebSearchSource[]
  },
): AnthropicWebSearchState {
  const existing = state.webSearches.get(id) ?? {
    webSearchId: id,
    provider: update.provider,
    started: false,
    ended: false,
    sources: [],
  }
  if (update.provider) existing.provider = update.provider
  if (update.query) existing.query = update.query
  if (update.sources?.length) mergeSources(existing, update.sources)
  state.webSearches.set(id, existing)
  return existing
}

function firstOrCreateAnthropicWebSearch(
  state: AnthropicStreamState,
  provider?: string,
): AnthropicWebSearchState {
  const first = state.webSearches.values().next().value as AnthropicWebSearchState | undefined
  if (first) return first
  return upsertAnthropicWebSearch(state, `websearch_${cryptoRandom()}`, { provider })
}

function emitWebSearchStart(
  out: ModelStreamEvent[],
  state: AnthropicWebSearchState,
  raw: unknown,
): void {
  if (state.started) return
  state.started = true
  out.push({
    type: 'web_search_start',
    webSearchId: state.webSearchId,
    query: state.query,
    provider: state.provider,
    raw,
  })
}

function emitWebSearchProgress(
  out: ModelStreamEvent[],
  state: AnthropicWebSearchState,
  raw: unknown,
): void {
  if (state.sources.length === 0) return
  out.push({
    type: 'web_search_progress',
    webSearchId: state.webSearchId,
    query: state.query,
    resultCount: state.sources.length,
    sources: state.sources,
    raw,
  })
}

function emitWebSearchEnd(
  out: ModelStreamEvent[],
  state: AnthropicWebSearchState,
  raw: unknown,
): void {
  if (state.ended) return
  state.ended = true
  out.push({
    type: 'web_search_end',
    webSearchId: state.webSearchId,
    query: state.query,
    resultCount: state.sources.length,
    sources: state.sources,
    raw,
  })
}

function mergeSources(state: AnthropicWebSearchState, sources: WebSearchSource[]): void {
  const seen = new Set(state.sources.map(source => source.url))
  for (const source of sources) {
    if (seen.has(source.url)) continue
    seen.add(source.url)
    state.sources.push(source)
  }
}

function extractAnthropicWebSearchSources(value: unknown): WebSearchSource[] {
  const sources: WebSearchSource[] = []
  const seen = new Set<string>()
  for (const candidate of anthropicSourceCandidates(value)) {
    const source = normalizeAnthropicSource(candidate)
    if (!source || seen.has(source.url)) continue
    seen.add(source.url)
    sources.push(source)
  }
  return sources
}

function anthropicSourceCandidates(value: unknown): unknown[] {
  const record = objectValue(value)
  if (!record) return []
  const out: unknown[] = []
  collectArray(out, record.content)
  collectArray(out, record.citations)
  const delta = objectValue(record.delta)
  if (delta?.citation !== undefined) out.push(delta.citation)
  collectArray(out, delta?.citations)
  collectArray(out, objectValue(record.content_block)?.content)
  collectArray(out, objectValue(record.content_block)?.citations)
  return out
}

function normalizeAnthropicSource(value: unknown): WebSearchSource | undefined {
  const record = objectValue(value)
  if (!record) return undefined
  const type = stringValue(record.type)
  if (
    type &&
    type !== 'web_search_result' &&
    type !== 'web_search_result_location' &&
    type !== 'citation'
  ) {
    return undefined
  }
  const url = stringValue(record.url)
  if (!url) return undefined
  return {
    url,
    title: stringValue(record.title),
    snippet: stringValue(record.cited_text) ?? stringValue(record.text) ?? stringValue(record.snippet),
  }
}

function collectArray(out: unknown[], value: unknown): void {
  if (Array.isArray(value)) out.push(...value)
}

function extractQuery(value: unknown): string | undefined {
  const record = objectValue(value)
  if (!record) return undefined
  return stringValue(record.query) ?? stringValue(record.search_query) ?? stringValue(record.searchQuery)
}

function serializePartialInput(input: unknown): string {
  if (typeof input === 'string') return input
  if (input === undefined || input === null) return ''
  return JSON.stringify(input)
}

function isEmptyObject(value: unknown): boolean {
  return Boolean(
    value &&
      typeof value === 'object' &&
      !Array.isArray(value) &&
      Object.keys(value as Record<string, unknown>).length === 0,
  )
}

function parseJsonObject(value: string): unknown {
  if (!value.trim()) return undefined
  try {
    return JSON.parse(value)
  } catch {
    return undefined
  }
}

function anthropicStreamError(json: any): Error {
  const error = json?.error
  const message = stringValue(error?.message) ?? stringValue(json?.message) ?? 'Anthropic stream error'
  const out = new Error(message)
  out.name = stringValue(error?.type) ?? stringValue(json?.type) ?? 'anthropic_error'
  return out
}

function cryptoRandom(): string {
  return Math.random().toString(36).slice(2)
}

function objectValue(value: unknown): Record<string, unknown> | undefined {
  return value && typeof value === 'object' && !Array.isArray(value)
    ? value as Record<string, unknown>
    : undefined
}

function stringValue(value: unknown): string | undefined {
  return typeof value === 'string' && value.length > 0 ? value : undefined
}
