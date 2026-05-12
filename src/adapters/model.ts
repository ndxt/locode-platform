import type {
  ModelAdapter,
  ModelRequest,
  ModelStreamEvent,
  ThinkingRuntimeOptions,
} from './types.js'
import type { RuntimeMessage } from '../protocol/events.js'
import type { RuntimeToolSchema } from '../protocol/tools.js'

export interface OpenAICompatibleModelAdapterOptions {
  baseURL: string
  apiKey?: string
  model: string
  headers?: Record<string, string>
  timeoutMs?: number
}

export function createOpenAICompatibleModelAdapter(
  options: OpenAICompatibleModelAdapterOptions,
): ModelAdapter {
  return {
    async *stream(request: ModelRequest): AsyncIterable<ModelStreamEvent> {
      const controller = new AbortController()
      const abort = () => controller.abort()
      request.signal?.addEventListener('abort', abort, { once: true })
      const timeout =
        options.timeoutMs !== undefined
          ? setTimeout(() => controller.abort(), options.timeoutMs)
          : undefined

      try {
        const response = await fetch(`${options.baseURL.replace(/\/$/, '')}/chat/completions`, {
          method: 'POST',
          headers: {
            'content-type': 'application/json',
            ...(options.apiKey ? { authorization: `Bearer ${options.apiKey}` } : {}),
            ...options.headers,
          },
          body: JSON.stringify({
            model: request.model ?? options.model,
            stream: true,
            messages: toOpenAIMessages(request.system, request.messages),
            tools: request.tools.map(toOpenAITool),
          }),
          signal: controller.signal,
        })

        if (!response.ok || !response.body) {
          const body = await response.text().catch(() => '')
          yield { type: 'error', error: new Error(`Model request failed: ${response.status} ${body}`) }
          return
        }

        const messageId = `msg_${cryptoRandom()}`
        yield { type: 'message_start', messageId }
        for await (const payload of parseSse(response.body)) {
          if (payload === '[DONE]') break
          let json: any
          try {
            json = JSON.parse(payload)
          } catch {
            continue
          }
          const choice = json.choices?.[0]
          const delta = choice?.delta ?? {}
          const reasoning = delta.reasoning_content ?? delta.reasoning ?? delta.thinking
          if (typeof reasoning === 'string' && shouldEmitThinking(request.thinking)) {
            yield { type: 'thinking_delta', text: reasoning, raw: json }
          }
          if (typeof delta.content === 'string') {
            yield { type: 'text_delta', text: delta.content, raw: json }
          }
          for (const toolCall of delta.tool_calls ?? []) {
            yield {
              type: 'tool_use_delta',
              index: toolCall.index,
              toolUseId: toolCall.id,
              name: toolCall.function?.name,
              inputDelta: toolCall.function?.arguments ?? '',
              raw: json,
            }
          }
          if (choice?.finish_reason) {
            yield {
              type: 'message_stop',
              stopReason: choice.finish_reason,
              usage: json.usage,
              raw: json,
            }
          }
        }
      } catch (error) {
        yield { type: 'error', error }
      } finally {
        if (timeout) clearTimeout(timeout)
        request.signal?.removeEventListener('abort', abort)
      }
    },
  }
}

function shouldEmitThinking(options?: ThinkingRuntimeOptions): boolean {
  return options?.mode === 'provider-blocks'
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

function toOpenAIMessages(system: string, messages: RuntimeMessage[]): unknown[] {
  return [
    { role: 'system', content: system },
    ...messages.map(message => {
      if (message.role === 'assistant') {
        return {
          role: 'assistant',
          content: message.content || null,
          ...(message.toolCalls?.length
            ? {
                tool_calls: message.toolCalls.map(call => ({
                  id: call.id,
                  type: 'function',
                  function: {
                    name: call.name,
                    arguments: JSON.stringify(call.input ?? {}),
                  },
                })),
              }
            : {}),
        }
      }
      if (message.role === 'tool') {
        return {
          role: 'tool',
          tool_call_id: message.toolCallId,
          content: message.content,
        }
      }
      return {
        role: message.role,
        content: message.content,
      }
    }),
  ]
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
