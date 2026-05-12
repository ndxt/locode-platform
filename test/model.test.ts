import { describe, expect, it, vi } from 'vitest'
import { createOpenAICompatibleModelAdapter } from '../src/adapters/model.js'

describe('OpenAI-compatible model adapter', () => {
  it('maps text, reasoning, and chunked tool_calls deltas', async () => {
    const frames = [
      {
        choices: [
          {
            delta: { reasoning_content: 'thinking ', content: 'hello ' },
          },
        ],
      },
      {
        choices: [
          {
            delta: {
              tool_calls: [
                { index: 0, id: 'call_1', function: { name: 'Read', arguments: '{"file_' } },
              ],
            },
          },
        ],
      },
      {
        choices: [
          {
            delta: {
              tool_calls: [
                { index: 0, function: { arguments: 'path":"a.txt"}' } },
              ],
            },
            finish_reason: 'tool_calls',
          },
        ],
      },
    ]
    const body = new ReadableStream<Uint8Array>({
      start(controller) {
        const encoder = new TextEncoder()
        for (const frame of frames) {
          controller.enqueue(encoder.encode(`data: ${JSON.stringify(frame)}\n\n`))
        }
        controller.enqueue(encoder.encode('data: [DONE]\n\n'))
        controller.close()
      },
    })
    const fetchMock = vi.fn(async () => new Response(body, { status: 200 }))
    vi.stubGlobal('fetch', fetchMock)

    const adapter = createOpenAICompatibleModelAdapter({
      baseURL: 'https://example.test/v1',
      apiKey: 'key',
      model: 'model-a',
    })
    const events = []
    for await (const event of adapter.stream({
      model: 'model-b',
      system: 'system',
      messages: [],
      tools: [
        {
          name: 'Read',
          description: 'read',
          inputSchema: { type: 'object', properties: {}, additionalProperties: false },
        },
      ],
      thinking: { mode: 'provider-blocks' },
    })) {
      events.push(event)
    }

    expect(fetchMock).toHaveBeenCalledWith(
      'https://example.test/v1/chat/completions',
      expect.objectContaining({ method: 'POST' }),
    )
    expect(JSON.parse(String(fetchMock.mock.calls[0]?.[1]?.body))).toMatchObject({
      tool_choice: 'auto',
      stream_options: { include_usage: true },
    })
    expect(events.some(event => event.type === 'thinking_delta' && event.text === 'thinking ')).toBe(true)
    expect(events.some(event => event.type === 'text_delta' && event.text === 'hello ')).toBe(true)
    expect(events.filter(event => event.type === 'tool_use_delta')).toHaveLength(2)
    expect(events.at(-1)).toMatchObject({ type: 'message_stop', stopReason: 'tool_calls' })

    vi.unstubAllGlobals()
  })

  it('captures usage from the final streaming usage chunk', async () => {
    const usage = { prompt_tokens: 11, completion_tokens: 7, total_tokens: 18 }
    const frames = [
      {
        choices: [{ delta: { content: 'done' }, finish_reason: 'stop' }],
        usage: null,
      },
      {
        choices: [],
        usage,
      },
    ]
    const body = new ReadableStream<Uint8Array>({
      start(controller) {
        const encoder = new TextEncoder()
        for (const frame of frames) {
          controller.enqueue(encoder.encode(`data: ${JSON.stringify(frame)}\n\n`))
        }
        controller.enqueue(encoder.encode('data: [DONE]\n\n'))
        controller.close()
      },
    })
    const fetchMock = vi.fn(async () => new Response(body, { status: 200 }))
    vi.stubGlobal('fetch', fetchMock)

    const adapter = createOpenAICompatibleModelAdapter({
      baseURL: 'https://example.test/v1',
      model: 'model-a',
    })
    const events = []
    for await (const event of adapter.stream({
      system: 'system',
      messages: [],
      tools: [],
    })) {
      events.push(event)
    }

    expect(events.filter(event => event.type === 'message_stop')).toHaveLength(2)
    expect(events.at(-1)).toMatchObject({ type: 'message_stop', stopReason: 'stop', usage })

    vi.unstubAllGlobals()
  })

  it('retries retryable HTTP failures', async () => {
    const body = new ReadableStream<Uint8Array>({
      start(controller) {
        const encoder = new TextEncoder()
        controller.enqueue(encoder.encode('data: {"choices":[{"delta":{"content":"ok"},"finish_reason":"stop"}]}\n\n'))
        controller.enqueue(encoder.encode('data: [DONE]\n\n'))
        controller.close()
      },
    })
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(new Response('busy', { status: 429 }))
      .mockResolvedValueOnce(new Response(body, { status: 200 }))
    vi.stubGlobal('fetch', fetchMock)

    const adapter = createOpenAICompatibleModelAdapter({
      baseURL: 'https://example.test/v1',
      model: 'model-a',
      maxRetries: 1,
      retryBaseDelayMs: 0,
    })
    const events = []
    for await (const event of adapter.stream({
      system: 'system',
      messages: [],
      tools: [],
    })) {
      events.push(event)
    }

    expect(fetchMock).toHaveBeenCalledTimes(2)
    expect(events.some(event => event.type === 'text_delta' && event.text === 'ok')).toBe(true)

    vi.unstubAllGlobals()
  })

  it('falls back to the configured fallback model after a failed request', async () => {
    const body = new ReadableStream<Uint8Array>({
      start(controller) {
        const encoder = new TextEncoder()
        controller.enqueue(encoder.encode('data: {"choices":[{"delta":{"content":"fallback"},"finish_reason":"stop"}]}\n\n'))
        controller.enqueue(encoder.encode('data: [DONE]\n\n'))
        controller.close()
      },
    })
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(new Response('bad gateway', { status: 502 }))
      .mockResolvedValueOnce(new Response(body, { status: 200 }))
    vi.stubGlobal('fetch', fetchMock)

    const adapter = createOpenAICompatibleModelAdapter({
      baseURL: 'https://example.test/v1',
      model: 'primary-model',
      fallbackModel: 'fallback-model',
    })
    const events = []
    for await (const event of adapter.stream({
      system: 'system',
      messages: [],
      tools: [],
    })) {
      events.push(event)
    }
    const firstBody = JSON.parse(String(fetchMock.mock.calls[0]?.[1]?.body))
    const secondBody = JSON.parse(String(fetchMock.mock.calls[1]?.[1]?.body))

    expect(firstBody.model).toBe('primary-model')
    expect(secondBody.model).toBe('fallback-model')
    expect(events.some(event => event.type === 'text_delta' && event.text === 'fallback')).toBe(true)

    vi.unstubAllGlobals()
  })
})
