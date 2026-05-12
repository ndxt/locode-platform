import type {
  ModelAdapter,
  ModelRequest,
  ModelStreamEvent,
  ThinkingRuntimeOptions,
} from './types.js'
import { resolveModelProviderProfile } from './modelProfiles/registry.js'
import type { ModelProviderProfile } from './modelProfiles/types.js'
import type { RuntimeContentBlock, RuntimeMessage } from '../protocol/events.js'
import type { RuntimeToolSchema } from '../protocol/tools.js'

const DEFAULT_TEMPERATURE = 0.3
const DEFAULT_TOP_P = 0.95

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

      const modelOutput: AggregatedModelOutput = {
        requestId,
        text: '',
        reasoning: '',
        toolCalls: new Map(),
        chunks: 0,
      }
      const url = `${options.baseURL.replace(/\/$/, '')}/chat/completions`
      let activeModel = request.model ?? options.model
      const profile = resolveModelProviderProfile({
        provider: stringValue(options.provider) ?? stringValue(request.metadata?.provider),
        profile: options.profile,
        baseURL: options.baseURL,
        model: activeModel,
      })
      const messages = toOpenAIMessages(request.system, request.messages, {
        profile,
        replayReasoningContent: options.replayReasoningContent,
      })
      const tools = request.tools.map(toOpenAITool)

      try {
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
        for await (const payload of parseSse(response.response.body as ReadableStream<Uint8Array>)) {
          if (payload === '[DONE]') break
          modelOutput.chunks += 1
          let json: any
          try {
            json = JSON.parse(payload)
          } catch {
            continue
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

type NormalizedToolCall = {
  index?: number
  id?: string
  name?: string
  inputDelta?: string
}

type ExtractedReasoning = {
  text: string
  source: 'delta' | 'message' | 'root'
}

type AggregatedModelOutput = {
  requestId: string
  messageId?: string
  text: string
  reasoning: string
  toolCalls: Map<string, { index?: number; id?: string; name?: string; arguments: string }>
  chunks: number
  stopReason?: string | null
  usage?: unknown
}

function debug(
  options: OpenAICompatibleModelAdapterOptions,
  label: string,
  payload: Record<string, unknown>,
): void {
  if (!options.debug && !options.debugRaw && !options.debugSink) return
  const sinkValue = options.debugSinkRaw ? payload : redactDebugPayload(payload)
  try {
    options.debugSink?.(label, sinkValue)
  } catch {
    // Debug sinks must never affect model streaming.
  }
  const value = options.debugRaw ? payload : redactDebugPayload(payload)
  if (options.debug || options.debugRaw) console.error(`[model:${label}] ${JSON.stringify(value)}`)
}

async function fetchModelResponse(input: {
  options: OpenAICompatibleModelAdapterOptions
  request: ModelRequest
  requestId: string
  url: string
  profile: ModelProviderProfile
  messages: unknown[]
  tools: unknown[]
  signal: AbortSignal
  model: string
  setModel(model: string): void
}): Promise<{ type: 'ok'; response: Response } | { type: 'error'; error: Error }> {
  const maxRetries = Math.max(0, input.options.maxRetries ?? 0)
  const retryStatusCodes = new Set(
    input.options.retryStatusCodes ?? input.profile.request?.retryStatusCodes ?? [429, 500, 502, 503, 504, 529],
  )
  let model = input.model
  let usingFallback = false
  let attempt = 0

  while (true) {
    const requestBody = buildRequestBody(
      input.options,
      input.profile,
      input.request,
      model,
      input.messages,
      input.tools,
    )
    debug(input.options, 'request', {
      requestId: input.requestId,
      url: input.url,
      model,
      profile: input.profile.id,
      attempt,
      messageCount: input.request.messages.length,
      toolCount: input.request.tools.length,
      toolChoice: resolveToolChoice(input.options, input.profile, input.request),
      maxTokens: input.options.maxTokens,
      maxTokensField: resolveMaxTokensField(input.options, input.profile),
      temperature: resolveTemperature(input.options),
      topP: resolveTopP(input.options),
    })
    debug(input.options, 'input', {
      requestId: input.requestId,
      url: input.url,
      body: requestBody,
    })

    try {
      const response = await fetch(input.url, {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          ...(input.options.apiKey ? { authorization: `Bearer ${input.options.apiKey}` } : {}),
          ...input.options.headers,
        },
        body: JSON.stringify(requestBody),
        signal: input.signal,
      })
      if (response.ok && response.body) {
        input.setModel(model)
        return { type: 'ok', response }
      }

      const body = await response.text().catch(() => '')
      const error = modelRequestError(response.status, body)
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
      return { type: 'error', error }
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

function buildRequestBody(
  options: OpenAICompatibleModelAdapterOptions,
  profile: ModelProviderProfile,
  request: ModelRequest,
  model: string,
  messages: unknown[],
  tools: unknown[],
): Record<string, unknown> {
  return {
    model,
    stream: true,
    ...(resolveIncludeUsage(options, profile) === false
      ? {}
      : { stream_options: { include_usage: true } }),
    messages,
    tools,
    ...(request.tools.length > 0
      ? { tool_choice: resolveToolChoice(options, profile, request) }
      : {}),
    ...(options.maxTokens !== undefined
      ? { [resolveMaxTokensField(options, profile)]: options.maxTokens }
      : {}),
    temperature: resolveTemperature(options),
    top_p: resolveTopP(options),
  }
}

function resolveTemperature(options: OpenAICompatibleModelAdapterOptions): number {
  return options.temperature ?? DEFAULT_TEMPERATURE
}

function resolveTopP(options: OpenAICompatibleModelAdapterOptions): number {
  return options.topP ?? DEFAULT_TOP_P
}

function resolveIncludeUsage(
  options: OpenAICompatibleModelAdapterOptions,
  profile: ModelProviderProfile,
): boolean {
  return options.includeUsage ?? profile.request?.includeUsage ?? true
}

function resolveMaxTokensField(
  options: OpenAICompatibleModelAdapterOptions,
  profile: ModelProviderProfile,
): 'max_tokens' | 'max_completion_tokens' {
  return options.maxTokensField ?? profile.request?.maxTokensField ?? 'max_tokens'
}

function resolveToolChoice(
  options: OpenAICompatibleModelAdapterOptions,
  profile: ModelProviderProfile,
  request: ModelRequest,
): unknown {
  return request.toolChoice ?? options.toolChoice ?? profile.request?.toolChoice ?? 'auto'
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

async function delayForRetry(options: OpenAICompatibleModelAdapterOptions, attempt: number): Promise<void> {
  const base = options.retryBaseDelayMs ?? 500
  const max = options.retryMaxDelayMs ?? 8000
  const delay = Math.min(max, base * 2 ** attempt)
  await new Promise(resolve => setTimeout(resolve, delay))
}

function addModelOutputToolCall(
  output: AggregatedModelOutput,
  toolCall: NormalizedToolCall,
): void {
  const key = toolCall.index === undefined ? (toolCall.id ?? 'index:0') : `index:${toolCall.index}`
  const existing =
    output.toolCalls.get(key) ??
    ({
      index: toolCall.index,
      id: toolCall.id,
      name: toolCall.name,
      arguments: '',
    } satisfies { index?: number; id?: string; name?: string; arguments: string })
  if (toolCall.index !== undefined) existing.index = toolCall.index
  if (toolCall.id) existing.id = toolCall.id
  if (toolCall.name) existing.name = toolCall.name
  if (toolCall.inputDelta) existing.arguments += toolCall.inputDelta
  output.toolCalls.set(key, existing)
}

function formatAggregatedModelOutput(output: AggregatedModelOutput): Record<string, unknown> {
  return {
    requestId: output.requestId,
    messageId: output.messageId,
    stopReason: output.stopReason,
    usage: output.usage,
    chunks: output.chunks,
    text: output.text,
    textLength: output.text.length,
    reasoning: output.reasoning,
    reasoningLength: output.reasoning.length,
    toolCalls: [...output.toolCalls.values()]
      .sort((a, b) => (a.index ?? 0) - (b.index ?? 0))
      .map(toolCall => ({
        ...toolCall,
        parsedArguments: parseJsonObject(toolCall.arguments),
      })),
  }
}

function parseJsonObject(value: string): unknown {
  if (!value.trim()) return undefined
  try {
    return JSON.parse(value)
  } catch {
    return undefined
  }
}

function normalizeError(error: unknown): Record<string, unknown> {
  if (error instanceof Error) {
    return {
      name: error.name,
      message: error.message,
      stack: error.stack,
    }
  }
  return { message: String(error) }
}

function summarizeChunk(
  json: any,
  toolCalls = extractToolCalls(json),
): Record<string, unknown> {
  const choice = json.choices?.[0]
  const delta = choice?.delta ?? {}
  return {
    id: json.id,
    finishReason: choice?.finish_reason,
    hasContent: typeof delta.content === 'string' && delta.content.length > 0,
    contentLength: typeof delta.content === 'string' ? delta.content.length : 0,
    hasReasoning:
      typeof delta.reasoning_content === 'string' ||
      typeof delta.reasoning === 'string' ||
      typeof delta.thinking === 'string' ||
      typeof choice?.message?.reasoning_content === 'string' ||
      typeof choice?.message?.reasoning === 'string' ||
      typeof choice?.message?.thinking === 'string',
    hasMessageToolCalls: Array.isArray(choice?.message?.tool_calls),
    hasLegacyFunctionCall: Boolean(delta.function_call ?? choice?.message?.function_call),
    toolCallCount: toolCalls.length,
    toolCallNames: toolCalls.map(toolCall => toolCall.name).filter(Boolean),
    usage: json.usage ?? undefined,
    raw: json,
  }
}

function redactDebugPayload(payload: Record<string, unknown>): Record<string, unknown> {
  const { raw: _raw, ...rest } = payload
  return rest
}

function shouldEmitThinking(options?: ThinkingRuntimeOptions): boolean {
  return options?.mode === 'provider-blocks'
}

function extractToolCalls(json: any): NormalizedToolCall[] {
  const choice = json.choices?.[0]
  const delta = choice?.delta ?? {}
  const message = choice?.message ?? {}
  const out: NormalizedToolCall[] = []

  for (const toolCall of arrays(delta.tool_calls, message.tool_calls, json.tool_calls).flat()) {
    const normalized = normalizeToolCall(toolCall, out.length)
    if (normalized) out.push(normalized)
  }

  const legacyFunctionCall = delta.function_call ?? message.function_call ?? json.function_call
  if (legacyFunctionCall) {
    const normalized = normalizeFunctionCall(legacyFunctionCall, out.length)
    if (normalized) out.push(normalized)
  }

  return out
}

function extractReasoning(json: any, profile: ModelProviderProfile): ExtractedReasoning | undefined {
  const fields = profile.reasoning?.outputFields ?? ['reasoning_content', 'reasoning', 'thinking']
  const choice = json.choices?.[0]
  const delta = choice?.delta ?? {}
  const message = choice?.message ?? {}
  for (const field of fields) {
    const value = delta[field]
    if (typeof value === 'string') return { text: value, source: 'delta' }
  }
  for (const field of fields) {
    const value = message[field]
    if (typeof value === 'string') return { text: value, source: 'message' }
  }
  for (const field of fields) {
    const value = json[field]
    if (typeof value === 'string') return { text: value, source: 'root' }
  }
  return undefined
}

function mergeReasoning(output: AggregatedModelOutput, reasoning: ExtractedReasoning): string {
  if (reasoning.source === 'delta') {
    output.reasoning += reasoning.text
    return reasoning.text
  }
  const previous = output.reasoning
  output.reasoning = reasoning.text
  if (!previous) return reasoning.text
  if (reasoning.text.startsWith(previous)) return reasoning.text.slice(previous.length)
  return reasoning.text === previous ? '' : reasoning.text
}

function arrays(...values: unknown[]): unknown[][] {
  return values.filter(Array.isArray) as unknown[][]
}

function normalizeToolCall(value: any, indexFallback: number): NormalizedToolCall | undefined {
  if (!value || typeof value !== 'object') return undefined
  const fn = value.function && typeof value.function === 'object' ? value.function : value
  const input = fn.arguments ?? value.arguments ?? value.input ?? value.parameters ?? ''
  return {
    index: typeof value.index === 'number' ? value.index : indexFallback,
    id: stringValue(value.id ?? value.call_id ?? value.tool_call_id),
    name: stringValue(fn.name ?? value.name),
    inputDelta: serializeToolInput(input),
  }
}

function normalizeFunctionCall(value: any, index: number): NormalizedToolCall | undefined {
  if (!value || typeof value !== 'object') return undefined
  return {
    index,
    id: stringValue(value.id ?? value.call_id ?? value.tool_call_id),
    name: stringValue(value.name),
    inputDelta: serializeToolInput(value.arguments ?? value.input ?? value.parameters ?? ''),
  }
}

function serializeToolInput(input: unknown): string {
  if (typeof input === 'string') return input
  if (input === undefined || input === null) return ''
  return JSON.stringify(input)
}

function stringValue(value: unknown): string | undefined {
  return typeof value === 'string' && value.length > 0 ? value : undefined
}

function toOpenAITool(tool: RuntimeToolSchema): unknown {
  return {
    type: 'function',
    function: {
      name: tool.name,
      description: tool.description,
      parameters: tool.inputSchema,
    },
  }
}

function toOpenAIMessages(
  system: string,
  messages: RuntimeMessage[],
  options: {
    profile: ModelProviderProfile
    replayReasoningContent?: boolean
  },
): unknown[] {
  const out: unknown[] = [{ role: 'system', content: system }]
  const activeToolCallIds = new Set<string>()

  for (const message of messages) {
    if (message.role === 'assistant') {
      const toolCalls = (message.toolCalls ?? []).filter(call => call.id && call.name)
      const hasText = typeof message.content === 'string' && message.content.length > 0
      if (!hasText && toolCalls.length === 0) continue

      const reasoningContent = reasoningContentFromMessage(message)
      const replayField = reasoningReplayField(message, options.profile, options.replayReasoningContent)
      const openAIMessage: Record<string, unknown> = {
        role: 'assistant',
        content: hasText ? message.content : null,
      }
      if (
        replayField &&
        (reasoningContent !== undefined ||
          shouldReplayEmptyToolCallReasoning(message, options.profile))
      ) {
        openAIMessage[replayField] = reasoningContent ?? ''
      }
      if (toolCalls.length > 0) {
        openAIMessage.tool_calls = toolCalls.map(call => {
          activeToolCallIds.add(call.id)
          return {
            id: call.id,
            type: 'function',
            function: {
              name: call.name,
              arguments: JSON.stringify(call.input ?? {}),
            },
          }
        })
      }
      out.push(openAIMessage)
      continue
    }

    if (message.role === 'tool') {
      if (!message.toolCallId || !activeToolCallIds.has(message.toolCallId)) continue
      out.push({
        role: 'tool',
        tool_call_id: message.toolCallId,
        content: message.content,
      })
      continue
    }

    out.push({
      role: message.role,
      content: message.contentBlocks?.length
        ? toOpenAIContentBlocks(message.contentBlocks)
        : message.content,
    })
  }

  return out
}

function toOpenAIContentBlocks(blocks: RuntimeContentBlock[]): unknown[] {
  return blocks.map(block => {
    if (block.type === 'text') return { type: 'text', text: block.text }
    return {
      type: 'image_url',
      image_url: {
        url: block.uri ?? `data:${block.mimeType ?? 'image/png'};base64,${block.data}`,
      },
    }
  })
}

function reasoningReplayField(
  message: RuntimeMessage,
  profile: ModelProviderProfile,
  override?: boolean,
): string | undefined {
  const replay =
    override === true
      ? 'always'
      : override === false
        ? 'never'
        : profile.reasoning?.replay ?? 'never'
  if (replay === 'never') return undefined
  if (replay === 'assistant_tool_calls' && !message.toolCalls?.length) return undefined
  return profile.reasoning?.replayField ?? 'reasoning_content'
}

function reasoningContentFromMessage(message: RuntimeMessage): string | undefined {
  const value = message.metadata?.reasoningContent
  return typeof value === 'string' ? value : undefined
}

function shouldReplayEmptyToolCallReasoning(
  message: RuntimeMessage,
  profile: ModelProviderProfile,
): boolean {
  return Boolean(
    message.toolCalls?.length &&
      profile.reasoning?.replayEmptyToolCallReasoning === true,
  )
}

async function* parseSse(body: ReadableStream<Uint8Array>): AsyncIterable<string> {
  const decoder = new TextDecoder()
  const reader = body.getReader()
  let buffer = ''
  while (true) {
    const { value, done } = await reader.read()
    if (done) break
    buffer += decoder.decode(value, { stream: true })
    let index: number
    while ((index = buffer.indexOf('\n\n')) !== -1) {
      const frame = buffer.slice(0, index)
      buffer = buffer.slice(index + 2)
      const data = frame
        .split(/\r?\n/)
        .filter(line => line.startsWith('data:'))
        .map(line => line.slice(5).trim())
        .join('\n')
      if (data) yield data
    }
  }
}

function cryptoRandom(): string {
  return Math.random().toString(36).slice(2)
}
