import type { ModelAdapter } from '@local/claude-code-agent-runtime/browser'

type ModelRequest = Parameters<ModelAdapter['stream']>[0]
type ModelStreamEvent = ModelAdapter['stream'] extends (request: never) => AsyncIterable<infer Event>
  ? Event
  : never

export interface ProxyModelAdapterOptions {
  endpoint?: string
  provider?: string
  model?: string
  headers?: Record<string, string>
}

export function createProxyModelAdapter(options: ProxyModelAdapterOptions = {}): ModelAdapter {
  const endpoint = options.endpoint ?? '/api/model/stream'
  return {
    async *stream(request: ModelRequest): AsyncIterable<ModelStreamEvent> {
      const { signal: _signal, ...serializableRequest } = request
      let response: Response
      try {
        response = await fetch(endpoint, {
          method: 'POST',
          headers: {
            'content-type': 'application/json',
            ...(options.headers ?? {}),
          },
          body: JSON.stringify({
            provider: options.provider,
            model: request.model ?? options.model,
            request: serializableRequest,
          }),
          signal: request.signal,
        })
      } catch (error) {
        yield { type: 'error', error }
        return
      }
      if (!response.ok || !response.body) {
        yield {
          type: 'error',
          error: new Error(`Model proxy failed: ${response.status} ${response.statusText}`),
        }
        return
      }

      const decoder = new TextDecoder()
      const reader = response.body.getReader()
      let buffer = ''
      try {
        while (true) {
          const { value, done } = await reader.read()
          if (done) break
          buffer += decoder.decode(value, { stream: true })
          let newline = buffer.indexOf('\n')
          while (newline !== -1) {
            const line = buffer.slice(0, newline).trim()
            buffer = buffer.slice(newline + 1)
            if (line) yield parseModelEvent(line)
            newline = buffer.indexOf('\n')
          }
        }
        buffer += decoder.decode()
        if (buffer.trim()) yield parseModelEvent(buffer.trim())
      } catch (error) {
        yield { type: 'error', error }
      }
    },
  }
}

function parseModelEvent(line: string): ModelStreamEvent {
  const parsed = JSON.parse(line) as ModelStreamEvent
  if (parsed.type === 'error') {
    const raw = parsed.error
    return {
      type: 'error',
      error: raw instanceof Error ? raw : new Error(errorMessage(raw)),
    } as ModelStreamEvent
  }
  return parsed
}

function errorMessage(value: unknown): string {
  if (!value) return 'Unknown model proxy error'
  if (typeof value === 'string') return value
  if (typeof value === 'object' && 'message' in value) return String((value as { message: unknown }).message)
  return JSON.stringify(value)
}
