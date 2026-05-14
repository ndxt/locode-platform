import { describe, expect, it, vi } from 'vitest'
import { createOpenAICompatibleModelAdapter } from '../packages/core/src/adapters/model.js'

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
    expect(JSON.parse(String(fetchMock.mock.calls[0]?.[1]?.body))).not.toHaveProperty('temperature')
    expect(JSON.parse(String(fetchMock.mock.calls[0]?.[1]?.body))).not.toHaveProperty('top_p')
    expect(events.some(event => event.type === 'thinking_delta' && event.text === 'thinking ')).toBe(true)
    expect(events.some(event => event.type === 'text_delta' && event.text === 'hello ')).toBe(true)
    expect(events.filter(event => event.type === 'tool_use_delta')).toHaveLength(2)
    expect(events.at(-1)).toMatchObject({
      type: 'message_stop',
      stopReason: 'tool_calls',
      reasoning: 'thinking ',
    })

    vi.unstubAllGlobals()
  })

  it('sends sampling parameters when explicitly configured', async () => {
    const body = new ReadableStream<Uint8Array>({
      start(controller) {
        const encoder = new TextEncoder()
        controller.enqueue(encoder.encode('data: {"choices":[{"delta":{"content":"ok"},"finish_reason":"stop"}]}\n\n'))
        controller.enqueue(encoder.encode('data: [DONE]\n\n'))
        controller.close()
      },
    })
    const fetchMock = vi.fn(async () => new Response(body, { status: 200 }))
    vi.stubGlobal('fetch', fetchMock)

    const adapter = createOpenAICompatibleModelAdapter({
      baseURL: 'https://example.test/v1',
      model: 'model-a',
      temperature: 0.1,
      topP: 0.8,
    })
    for await (const _event of adapter.stream({
      system: 'system',
      messages: [],
      tools: [],
    })) {
      // drain stream
    }

    expect(JSON.parse(String(fetchMock.mock.calls[0]?.[1]?.body))).toMatchObject({
      temperature: 0.1,
      top_p: 0.8,
    })

    vi.unstubAllGlobals()
  })

  it('sends inline image data URLs before local attachment URIs', async () => {
    const body = new ReadableStream<Uint8Array>({
      start(controller) {
        const encoder = new TextEncoder()
        controller.enqueue(encoder.encode('data: {"choices":[{"delta":{"content":"ok"},"finish_reason":"stop"}]}\n\n'))
        controller.enqueue(encoder.encode('data: [DONE]\n\n'))
        controller.close()
      },
    })
    const fetchMock = vi.fn(async () => new Response(body, { status: 200 }))
    const debugSink = vi.fn()
    vi.stubGlobal('fetch', fetchMock)

    const adapter = createOpenAICompatibleModelAdapter({
      baseURL: 'https://example.test/v1',
      model: 'model-a',
      debugSink,
    })
    for await (const _event of adapter.stream({
      system: 'system',
      messages: [{
        id: 'u1',
        role: 'user',
        content: 'see image',
        contentBlocks: [
          { type: 'text', text: 'see image' },
          {
            type: 'image',
            mimeType: 'image/png',
            data: 'AQID',
            uri: 'C:/workspace/ui.png',
          },
        ],
      }],
      tools: [],
    })) {
      // drain stream
    }

    const requestBody = JSON.parse(String(fetchMock.mock.calls[0]?.[1]?.body))
    expect(requestBody.messages[1].content[1].image_url.url).toBe('data:image/png;base64,AQID')

    const debugInput = debugSink.mock.calls.find(([label]) => label === 'input')?.[1] as any
    expect(debugInput.body.messages[1].content[1].image_url.url).toBe('data:image/png;base64,<redacted>')

    vi.unstubAllGlobals()
  })

  it('keeps remote image URLs when no inline image data is present', async () => {
    const body = new ReadableStream<Uint8Array>({
      start(controller) {
        const encoder = new TextEncoder()
        controller.enqueue(encoder.encode('data: {"choices":[{"delta":{"content":"ok"},"finish_reason":"stop"}]}\n\n'))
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
    for await (const _event of adapter.stream({
      system: 'system',
      messages: [{
        id: 'u1',
        role: 'user',
        content: 'see image',
        contentBlocks: [
          { type: 'text', text: 'see image' },
          {
            type: 'image',
            mimeType: 'image/png',
            data: '',
            uri: 'https://cdn.example.test/ui.png',
          },
        ],
      }],
      tools: [],
    })) {
      // drain stream
    }

    const requestBody = JSON.parse(String(fetchMock.mock.calls[0]?.[1]?.body))
    expect(requestBody.messages[1].content[1].image_url.url).toBe('https://cdn.example.test/ui.png')

    vi.unstubAllGlobals()
  })

  it('replays assistant reasoning_content for DeepSeek-compatible requests', async () => {
    const body = new ReadableStream<Uint8Array>({
      start(controller) {
        const encoder = new TextEncoder()
        controller.enqueue(encoder.encode('data: {"choices":[{"delta":{"content":"ok"},"finish_reason":"stop"}]}\n\n'))
        controller.enqueue(encoder.encode('data: [DONE]\n\n'))
        controller.close()
      },
    })
    const fetchMock = vi.fn(async () => new Response(body, { status: 200 }))
    vi.stubGlobal('fetch', fetchMock)

    const adapter = createOpenAICompatibleModelAdapter({
      provider: 'deepseek',
      baseURL: 'https://api.deepseek.com',
      model: 'deepseek-v4-pro',
    })
    for await (const _event of adapter.stream({
      system: 'system',
      messages: [
        { id: 'u1', role: 'user', content: 'hello' },
        {
          id: 'a1',
          role: 'assistant',
          content: 'I will read.',
          toolCalls: [{ id: 'call_1', name: 'Read', input: { file_path: 'a.txt' } }],
          metadata: { reasoningContent: 'need to inspect file' },
        },
        {
          id: 't1',
          role: 'tool',
          content: 'file result',
          toolCallId: 'call_1',
          name: 'Read',
        },
      ],
      tools: [],
      metadata: { provider: 'deepseek' },
    })) {
      // drain stream
    }

    const requestBody = JSON.parse(String(fetchMock.mock.calls[0]?.[1]?.body))
    expect(requestBody.messages[2]).toMatchObject({
      role: 'assistant',
      reasoning_content: 'need to inspect file',
    })

    vi.unstubAllGlobals()
  })

  it('replays empty reasoning_content for MiMo tool-call history in thinking mode', async () => {
    const body = new ReadableStream<Uint8Array>({
      start(controller) {
        const encoder = new TextEncoder()
        controller.enqueue(encoder.encode('data: {"choices":[{"delta":{"content":"ok"},"finish_reason":"stop"}]}\n\n'))
        controller.enqueue(encoder.encode('data: [DONE]\n\n'))
        controller.close()
      },
    })
    const fetchMock = vi.fn(async () => new Response(body, { status: 200 }))
    vi.stubGlobal('fetch', fetchMock)

    const adapter = createOpenAICompatibleModelAdapter({
      provider: 'mi',
      baseURL: 'https://api.xiaomimimo.com/v1',
      model: 'mimo-v2-flash',
    })
    for await (const _event of adapter.stream({
      system: 'system',
      messages: [
        { id: 'u1', role: 'user', content: 'read attachment' },
        {
          id: 'a1',
          role: 'assistant',
          content: 'I will read.',
          toolCalls: [{ id: 'call_1', name: 'ReadAttachment', input: { id: 'att_1' } }],
        },
        {
          id: 't1',
          role: 'tool',
          content: 'attachment result',
          toolCallId: 'call_1',
          name: 'ReadAttachment',
        },
      ],
      tools: [],
    })) {
      // drain stream
    }

    const requestBody = JSON.parse(String(fetchMock.mock.calls[0]?.[1]?.body))
    expect(requestBody.messages[2]).toMatchObject({
      role: 'assistant',
      reasoning_content: '',
    })

    vi.unstubAllGlobals()
  })

  it('captures message-level reasoning_content snapshots from streaming payloads', async () => {
    const body = new ReadableStream<Uint8Array>({
      start(controller) {
        const encoder = new TextEncoder()
        controller.enqueue(encoder.encode(
          'data: {"choices":[{"message":{"reasoning_content":"snapshot reasoning"},"finish_reason":"stop"}]}\n\n',
        ))
        controller.enqueue(encoder.encode('data: [DONE]\n\n'))
        controller.close()
      },
    })
    const fetchMock = vi.fn(async () => new Response(body, { status: 200 }))
    vi.stubGlobal('fetch', fetchMock)

    const adapter = createOpenAICompatibleModelAdapter({
      provider: 'mi',
      baseURL: 'https://api.xiaomimimo.com/v1',
      model: 'mimo-v2-flash',
    })
    const events = []
    for await (const event of adapter.stream({
      system: 'system',
      messages: [],
      tools: [],
    })) {
      events.push(event)
    }

    expect(events.at(-1)).toMatchObject({
      type: 'message_stop',
      reasoning: 'snapshot reasoning',
    })

    vi.unstubAllGlobals()
  })

  it('skips invalid empty assistant history entries and orphan tool results', async () => {
    const body = new ReadableStream<Uint8Array>({
      start(controller) {
        const encoder = new TextEncoder()
        controller.enqueue(encoder.encode('data: {"choices":[{"delta":{"content":"ok"},"finish_reason":"stop"}]}\n\n'))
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
    for await (const _event of adapter.stream({
      system: 'system',
      messages: [
        { id: 'u1', role: 'user', content: 'hello' },
        {
          id: 'a-empty',
          role: 'assistant',
          content: '',
          metadata: { reasoningContent: 'hidden reasoning only' },
        },
        {
          id: 't-orphan',
          role: 'tool',
          content: 'orphan result',
          toolCallId: 'missing_call',
          name: 'Read',
        },
        {
          id: 'a-tool',
          role: 'assistant',
          content: '',
          toolCalls: [{ id: 'call_1', name: 'Read', input: { file_path: 'a.txt' } }],
        },
        {
          id: 't1',
          role: 'tool',
          content: 'file result',
          toolCallId: 'call_1',
          name: 'Read',
        },
      ],
      tools: [],
    })) {
      // drain stream
    }

    const requestBody = JSON.parse(String(fetchMock.mock.calls[0]?.[1]?.body))
    const requestMessages = requestBody.messages as any[]
    expect(requestMessages.map(message => message.role)).toEqual([
      'system',
      'user',
      'assistant',
      'tool',
    ])
    expect(requestMessages[2]).toMatchObject({
      role: 'assistant',
      content: null,
      tool_calls: [
        {
          id: 'call_1',
          type: 'function',
          function: { name: 'Read', arguments: '{"file_path":"a.txt"}' },
        },
      ],
    })
    expect(requestMessages[2]).not.toHaveProperty('reasoning_content')
    expect(requestMessages[3]).toMatchObject({
      role: 'tool',
      tool_call_id: 'call_1',
      content: 'file result',
    })

    vi.unstubAllGlobals()
  })

  it('drops dangling assistant tool-call history before sending OpenAI-compatible requests', async () => {
    const body = new ReadableStream<Uint8Array>({
      start(controller) {
        const encoder = new TextEncoder()
        controller.enqueue(encoder.encode('data: {"choices":[{"delta":{"content":"ok"},"finish_reason":"stop"}]}\n\n'))
        controller.enqueue(encoder.encode('data: [DONE]\n\n'))
        controller.close()
      },
    })
    const fetchMock = vi.fn(async () => new Response(body, { status: 200 }))
    vi.stubGlobal('fetch', fetchMock)

    const adapter = createOpenAICompatibleModelAdapter({
      provider: 'deepseek',
      baseURL: 'https://api.deepseek.com',
      model: 'deepseek-v4-pro',
    })
    for await (const _event of adapter.stream({
      system: 'system',
      messages: [
        { id: 'u1', role: 'user', content: 'hello' },
        {
          id: 'a-dangling',
          role: 'assistant',
          content: '',
          toolCalls: [{ id: 'call_1', name: 'Read', input: { file_path: 'a.txt' } }],
        },
        { id: 'u2', role: 'user', content: 'continue' },
      ],
      tools: [],
    })) {
      // drain stream
    }

    const requestBody = JSON.parse(String(fetchMock.mock.calls[0]?.[1]?.body))
    expect(requestBody.messages.map((message: any) => message.role)).toEqual([
      'system',
      'user',
      'user',
    ])
    expect(JSON.stringify(requestBody.messages)).not.toContain('tool_calls')

    vi.unstubAllGlobals()
  })

  it('drops interleaved incomplete tool-call history instead of replaying invalid tool order', async () => {
    const body = new ReadableStream<Uint8Array>({
      start(controller) {
        const encoder = new TextEncoder()
        controller.enqueue(encoder.encode('data: {"choices":[{"delta":{"content":"ok"},"finish_reason":"stop"}]}\n\n'))
        controller.enqueue(encoder.encode('data: [DONE]\n\n'))
        controller.close()
      },
    })
    const fetchMock = vi.fn(async () => new Response(body, { status: 200 }))
    vi.stubGlobal('fetch', fetchMock)

    const adapter = createOpenAICompatibleModelAdapter({
      provider: 'deepseek',
      baseURL: 'https://api.deepseek.com',
      model: 'deepseek-v4-pro',
    })
    for await (const _event of adapter.stream({
      system: 'system',
      messages: [
        { id: 'u1', role: 'user', content: 'hello' },
        {
          id: 'a-tools',
          role: 'assistant',
          content: '',
          toolCalls: [
            { id: 'call_1', name: 'Skill', input: { name: 'locode' } },
            { id: 'call_2', name: 'Read', input: { file_path: 'a.txt' } },
          ],
        },
        { id: 't1', role: 'tool', content: 'skill loaded', toolCallId: 'call_1', name: 'Skill' },
        { id: 'skill-meta', role: 'user', content: 'Skill instructions', metadata: { runtime: 'skill' } },
        { id: 't2', role: 'tool', content: 'file result', toolCallId: 'call_2', name: 'Read' },
      ],
      tools: [],
    })) {
      // drain stream
    }

    const requestBody = JSON.parse(String(fetchMock.mock.calls[0]?.[1]?.body))
    expect(requestBody.messages.map((message: any) => message.role)).toEqual([
      'system',
      'user',
      'user',
    ])
    expect(requestBody.messages.at(-1)).toMatchObject({
      role: 'user',
      content: 'Skill instructions',
    })
    expect(JSON.stringify(requestBody.messages)).not.toContain('tool_calls')
    expect(JSON.stringify(requestBody.messages)).not.toContain('tool_call_id')

    vi.unstubAllGlobals()
  })

  it('does not replay reasoning_content for Qwen-compatible profile', async () => {
    const body = new ReadableStream<Uint8Array>({
      start(controller) {
        const encoder = new TextEncoder()
        controller.enqueue(encoder.encode('data: {"choices":[{"delta":{"content":"ok"},"finish_reason":"stop"}]}\n\n'))
        controller.enqueue(encoder.encode('data: [DONE]\n\n'))
        controller.close()
      },
    })
    const fetchMock = vi.fn(async () => new Response(body, { status: 200 }))
    vi.stubGlobal('fetch', fetchMock)

    const adapter = createOpenAICompatibleModelAdapter({
      provider: 'qwen',
      baseURL: 'https://coding.dashscope.aliyuncs.com/v1',
      model: 'qwen3.6-plus',
    })
    for await (const _event of adapter.stream({
      system: 'system',
      messages: [
        {
          id: 'a1',
          role: 'assistant',
          content: 'I will read.',
          toolCalls: [{ id: 'call_1', name: 'Read', input: { file_path: 'a.txt' } }],
          metadata: { reasoningContent: 'provider reasoning' },
        },
      ],
      tools: [],
    })) {
      // drain stream
    }

    const requestBody = JSON.parse(String(fetchMock.mock.calls[0]?.[1]?.body))
    expect(requestBody.messages[1]).not.toHaveProperty('reasoning_content')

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
