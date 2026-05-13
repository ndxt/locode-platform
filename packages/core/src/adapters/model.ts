import type {
  ModelAdapter,
  ModelRequest,
  ModelStreamEvent,
} from './types.js'
import { resolveModelProviderProfile } from './modelProfiles/registry.js'
import type { ModelProviderProfile } from './modelProfiles/types.js'
import { debug, normalizeError } from './modelDebug.js'
import {
  stringValue,
  toOpenAIMessages,
  toOpenAITool,
} from './modelRequest.js'
import { fetchModelResponse } from './modelRetry.js'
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

function cryptoRandom(): string {
  return Math.random().toString(36).slice(2)
}
