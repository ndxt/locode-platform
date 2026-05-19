import type { ModelProviderProfile } from './modelProfiles/types.js'
import type { ThinkingRuntimeOptions } from './types.js'

export type NormalizedToolCall = {
  index?: number
  id?: string
  name?: string
  inputDelta?: string
}

type ExtractedReasoning = {
  text: string
  source: 'delta' | 'message' | 'root'
}

export type AggregatedModelOutput = {
  requestId: string
  messageId?: string
  text: string
  reasoning: string
  toolCalls: Map<string, { index?: number; id?: string; name?: string; arguments: string }>
  chunks: number
  stopReason?: string | null
  usage?: unknown
}

export function createAggregatedModelOutput(requestId: string): AggregatedModelOutput {
  return {
    requestId,
    text: '',
    reasoning: '',
    toolCalls: new Map(),
    chunks: 0,
  }
}

export function addModelOutputToolCall(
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

export function formatAggregatedModelOutput(output: AggregatedModelOutput): Record<string, unknown> {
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

export function summarizeChunk(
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

export function shouldEmitThinking(options?: ThinkingRuntimeOptions): boolean {
  return options?.mode === 'provider-blocks'
}

export function extractToolCalls(json: any): NormalizedToolCall[] {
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

export function extractReasoning(
  json: any,
  profile: ModelProviderProfile,
): ExtractedReasoning | undefined {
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

export function mergeReasoning(output: AggregatedModelOutput, reasoning: ExtractedReasoning): string {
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

export async function* parseSse(body: ReadableStream<Uint8Array>): AsyncIterable<string> {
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

function parseJsonObject(value: string): unknown {
  if (!value.trim()) return undefined
  try {
    return JSON.parse(value)
  } catch {
    return undefined
  }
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
