import { describe, expect, it, vi } from 'vitest';
import {
  buildAnthropicRequestBody,
  createAnthropicCompatibleModelAdapter,
} from '../packages/core/src/adapters/anthropicModel.js';
import { createModelAdapter } from '../packages/core/src/adapters/modelFactory.js';
import { createOpenAICompatibleModelAdapter } from '../packages/core/src/adapters/model.js';
import { extractWebSearchQuery } from '../packages/core/src/adapters/modelWebSearch.js';
import {
  MODEL_PROVIDER_FAILED_CODE,
  MODEL_PROVIDER_INCOMPLETE_CODE,
  MODEL_MALFORMED_TOOL_CALL_CODE,
  MODEL_TOOL_CALL_ASSEMBLY_CONFLICT_CODE,
  MODEL_STREAM_INCOMPLETE_CODE,
  MODEL_STREAM_PARSE_ERROR_CODE,
  toolCallDiagnosticHash,
} from '../packages/core/src/adapters/modelErrors.js';
import { ToolCallAccumulator } from '../packages/core/src/adapters/toolCallAccumulator.js';
import type { AgentTraceEvent } from '../packages/core/src/protocol/trace.js';
import {
  retryDelayFromHeaders,
  type ModelAdmissionController,
  type ModelAdmissionReleaseOutcome,
  type ModelRetryAdmissionRequest,
} from '../packages/core/src/adapters/modelRetry.js';

describe('OpenAI-compatible model adapter', () => {
  it('uses the Zhipu native search tool and emits its structured citations', async () => {
    const searchToolCall = {
      type: 'web_search',
      search_query: 'GB 15603-2022',
      search_result: [
        {
          title: '国家标准|GB 15603-2022',
          link: 'https://openstd.samr.gov.cn/bzgk/std/newGbInfo?hcno=test',
          content: '危险化学品仓库储存通则。',
        },
      ],
    };
    const webSearchResult = {
      choices: [
        {
          delta: { tool_calls: [searchToolCall] },
        },
      ],
    };
    expect(
      extractWebSearchQuery({ choices: [{ message: { tool_calls: [searchToolCall] } }] }),
    ).toBe('GB 15603-2022');
    const body = new ReadableStream<Uint8Array>({
      start(controller) {
        const encoder = new TextEncoder();
        controller.enqueue(encoder.encode(`data: ${JSON.stringify(webSearchResult)}\n\n`));
        controller.enqueue(
          encoder.encode(
            'data: {"choices":[{"delta":{"content":"已找到官方标准页。"},"finish_reason":"stop"}]}\n\n',
          ),
        );
        controller.enqueue(encoder.encode('data: [DONE]\n\n'));
        controller.close();
      },
    });
    const fetchMock = vi.fn(async () => new Response(body, { status: 200 }));
    vi.stubGlobal('fetch', fetchMock);

    const adapter = createOpenAICompatibleModelAdapter({
      provider: 'zhipu',
      baseURL: 'https://open.bigmodel.cn/api/paas/v4',
      apiKey: 'key',
      model: 'glm-5.3',
      webSearch: { enabled: true, mode: 'chat_zhipu_web_search' },
    });
    const events = [];
    for await (const event of adapter.stream({
      system: 'system',
      messages: [{ id: 'q', role: 'user', content: 'Search GB 15603-2022' }],
      tools: [],
      metadata: { researchQuery: 'GB 15603-2022' },
    })) {
      events.push(event);
    }

    const requestBody = JSON.parse(String(fetchMock.mock.calls[0]?.[1]?.body));
    expect(requestBody.tools).toContainEqual({
      type: 'web_search',
      web_search: {
        search_query: 'GB 15603-2022',
        search_result: true,
      },
    });
    expect(events).toContainEqual(
      expect.objectContaining({
        type: 'web_search_end',
        query: 'GB 15603-2022',
        sources: [
          {
            url: 'https://openstd.samr.gov.cn/bzgk/std/newGbInfo?hcno=test',
            title: '国家标准|GB 15603-2022',
            snippet: '危险化学品仓库储存通则。',
          },
        ],
      }),
    );

    vi.unstubAllGlobals();
  });

  it('does not send the Zhipu native search tool through another provider profile', async () => {
    const body = new ReadableStream<Uint8Array>({
      start(controller) {
        const encoder = new TextEncoder();
        controller.enqueue(
          encoder.encode(
            'data: {"choices":[{"delta":{"content":"ok"},"finish_reason":"stop"}]}\n\n',
          ),
        );
        controller.enqueue(encoder.encode('data: [DONE]\n\n'));
        controller.close();
      },
    });
    const fetchMock = vi.fn(async () => new Response(body, { status: 200 }));
    vi.stubGlobal('fetch', fetchMock);
    const adapter = createOpenAICompatibleModelAdapter({
      provider: 'openai',
      baseURL: 'https://api.openai.com/v1',
      model: 'gpt-test',
      webSearch: { enabled: true, mode: 'chat_zhipu_web_search' },
    });
    for await (const event of adapter.stream({ system: 'system', messages: [], tools: [] }))
      void event;
    expect(JSON.parse(String(fetchMock.mock.calls[0]?.[1]?.body)).tools).toEqual([]);
    vi.unstubAllGlobals();
  });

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
              tool_calls: [{ index: 0, function: { arguments: 'path":"a.txt"}' } }],
            },
            finish_reason: 'tool_calls',
          },
        ],
      },
    ];
    const body = new ReadableStream<Uint8Array>({
      start(controller) {
        const encoder = new TextEncoder();
        for (const frame of frames) {
          controller.enqueue(encoder.encode(`data: ${JSON.stringify(frame)}\n\n`));
        }
        controller.enqueue(encoder.encode('data: [DONE]\n\n'));
        controller.close();
      },
    });
    const fetchMock = vi.fn(async () => new Response(body, { status: 200 }));
    vi.stubGlobal('fetch', fetchMock);

    const adapter = createOpenAICompatibleModelAdapter({
      baseURL: 'https://example.test/v1',
      apiKey: 'key',
      model: 'model-a',
    });
    const events = [];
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
      events.push(event);
    }

    expect(fetchMock).toHaveBeenCalledWith(
      'https://example.test/v1/chat/completions',
      expect.objectContaining({ method: 'POST' }),
    );
    expect(JSON.parse(String(fetchMock.mock.calls[0]?.[1]?.body))).toMatchObject({
      tool_choice: 'auto',
      stream_options: { include_usage: true },
    });
    expect(JSON.parse(String(fetchMock.mock.calls[0]?.[1]?.body))).not.toHaveProperty(
      'temperature',
    );
    expect(JSON.parse(String(fetchMock.mock.calls[0]?.[1]?.body))).not.toHaveProperty('top_p');
    expect(
      events.some((event) => event.type === 'thinking_delta' && event.text === 'thinking '),
    ).toBe(true);
    expect(events.some((event) => event.type === 'text_delta' && event.text === 'hello ')).toBe(
      true,
    );
    expect(events.filter((event) => event.type === 'tool_use_delta')).toHaveLength(2);
    expect(events.at(-1)).toMatchObject({
      type: 'message_stop',
      stopReason: 'tool_calls',
      reasoning: 'thinking ',
    });

    vi.unstubAllGlobals();
  });

  it('sends sampling parameters when explicitly configured', async () => {
    const body = new ReadableStream<Uint8Array>({
      start(controller) {
        const encoder = new TextEncoder();
        controller.enqueue(
          encoder.encode(
            'data: {"choices":[{"delta":{"content":"ok"},"finish_reason":"stop"}]}\n\n',
          ),
        );
        controller.enqueue(encoder.encode('data: [DONE]\n\n'));
        controller.close();
      },
    });
    const fetchMock = vi.fn(async () => new Response(body, { status: 200 }));
    vi.stubGlobal('fetch', fetchMock);

    const adapter = createOpenAICompatibleModelAdapter({
      baseURL: 'https://example.test/v1',
      model: 'model-a',
      temperature: 0.1,
      topP: 0.8,
    });
    for await (const event of adapter.stream({
      system: 'system',
      messages: [],
      tools: [],
    })) {
      void event;
    }

    expect(JSON.parse(String(fetchMock.mock.calls[0]?.[1]?.body))).toMatchObject({
      temperature: 0.1,
      top_p: 0.8,
    });

    vi.unstubAllGlobals();
  });

  it('sends inline image data URLs before local attachment URIs', async () => {
    const body = new ReadableStream<Uint8Array>({
      start(controller) {
        const encoder = new TextEncoder();
        controller.enqueue(
          encoder.encode(
            'data: {"choices":[{"delta":{"content":"ok"},"finish_reason":"stop"}]}\n\n',
          ),
        );
        controller.enqueue(encoder.encode('data: [DONE]\n\n'));
        controller.close();
      },
    });
    const fetchMock = vi.fn(async () => new Response(body, { status: 200 }));
    const debugSink = vi.fn();
    vi.stubGlobal('fetch', fetchMock);

    const adapter = createOpenAICompatibleModelAdapter({
      baseURL: 'https://example.test/v1',
      model: 'model-a',
      debugSink,
    });
    for await (const event of adapter.stream({
      system: 'system',
      messages: [
        {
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
        },
      ],
      tools: [],
    })) {
      void event;
    }

    const requestBody = JSON.parse(String(fetchMock.mock.calls[0]?.[1]?.body));
    expect(requestBody.messages[1].content[1].image_url.url).toBe('data:image/png;base64,AQID');

    const debugInput = debugSink.mock.calls.find(([label]) => label === 'input')?.[1] as {
      body: { messages: Array<{ content: Array<{ image_url: { url: string } }> }> };
    };
    expect(debugInput.body.messages[1].content[1].image_url.url).toBe(
      'data:image/png;base64,<redacted>',
    );

    vi.unstubAllGlobals();
  });

  it('keeps remote image URLs when no inline image data is present', async () => {
    const body = new ReadableStream<Uint8Array>({
      start(controller) {
        const encoder = new TextEncoder();
        controller.enqueue(
          encoder.encode(
            'data: {"choices":[{"delta":{"content":"ok"},"finish_reason":"stop"}]}\n\n',
          ),
        );
        controller.enqueue(encoder.encode('data: [DONE]\n\n'));
        controller.close();
      },
    });
    const fetchMock = vi.fn(async () => new Response(body, { status: 200 }));
    vi.stubGlobal('fetch', fetchMock);

    const adapter = createOpenAICompatibleModelAdapter({
      baseURL: 'https://example.test/v1',
      model: 'model-a',
    });
    for await (const event of adapter.stream({
      system: 'system',
      messages: [
        {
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
        },
      ],
      tools: [],
    })) {
      void event;
    }

    const requestBody = JSON.parse(String(fetchMock.mock.calls[0]?.[1]?.body));
    expect(requestBody.messages[1].content[1].image_url.url).toBe(
      'https://cdn.example.test/ui.png',
    );

    vi.unstubAllGlobals();
  });

  it('replays assistant reasoning_content for DeepSeek-compatible requests', async () => {
    const body = new ReadableStream<Uint8Array>({
      start(controller) {
        const encoder = new TextEncoder();
        controller.enqueue(
          encoder.encode(
            'data: {"choices":[{"delta":{"content":"ok"},"finish_reason":"stop"}]}\n\n',
          ),
        );
        controller.enqueue(encoder.encode('data: [DONE]\n\n'));
        controller.close();
      },
    });
    const fetchMock = vi.fn(async () => new Response(body, { status: 200 }));
    vi.stubGlobal('fetch', fetchMock);

    const adapter = createOpenAICompatibleModelAdapter({
      provider: 'deepseek',
      baseURL: 'https://api.deepseek.com',
      model: 'deepseek-v4-pro',
    });
    for await (const event of adapter.stream({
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
      void event;
    }

    const requestBody = JSON.parse(String(fetchMock.mock.calls[0]?.[1]?.body));
    expect(requestBody.messages[2]).toMatchObject({
      role: 'assistant',
      reasoning_content: 'need to inspect file',
    });

    vi.unstubAllGlobals();
  });

  it('replays empty reasoning_content for MiMo tool-call history in thinking mode', async () => {
    const body = new ReadableStream<Uint8Array>({
      start(controller) {
        const encoder = new TextEncoder();
        controller.enqueue(
          encoder.encode(
            'data: {"choices":[{"delta":{"content":"ok"},"finish_reason":"stop"}]}\n\n',
          ),
        );
        controller.enqueue(encoder.encode('data: [DONE]\n\n'));
        controller.close();
      },
    });
    const fetchMock = vi.fn(async () => new Response(body, { status: 200 }));
    vi.stubGlobal('fetch', fetchMock);

    const adapter = createOpenAICompatibleModelAdapter({
      provider: 'mi',
      baseURL: 'https://api.xiaomimimo.com/v1',
      model: 'mimo-v2-flash',
    });
    for await (const event of adapter.stream({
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
      void event;
    }

    const requestBody = JSON.parse(String(fetchMock.mock.calls[0]?.[1]?.body));
    expect(requestBody.messages[2]).toMatchObject({
      role: 'assistant',
      reasoning_content: '',
    });

    vi.unstubAllGlobals();
  });

  it('captures message-level reasoning_content snapshots from streaming payloads', async () => {
    const body = new ReadableStream<Uint8Array>({
      start(controller) {
        const encoder = new TextEncoder();
        controller.enqueue(
          encoder.encode(
            'data: {"choices":[{"message":{"reasoning_content":"snapshot reasoning"},"finish_reason":"stop"}]}\n\n',
          ),
        );
        controller.enqueue(encoder.encode('data: [DONE]\n\n'));
        controller.close();
      },
    });
    const fetchMock = vi.fn(async () => new Response(body, { status: 200 }));
    vi.stubGlobal('fetch', fetchMock);

    const adapter = createOpenAICompatibleModelAdapter({
      provider: 'mi',
      baseURL: 'https://api.xiaomimimo.com/v1',
      model: 'mimo-v2-flash',
    });
    const events = [];
    for await (const event of adapter.stream({
      system: 'system',
      messages: [],
      tools: [],
    })) {
      events.push(event);
    }

    expect(events.at(-1)).toMatchObject({
      type: 'message_stop',
      reasoning: 'snapshot reasoning',
    });

    vi.unstubAllGlobals();
  });

  it('skips invalid empty assistant history entries and orphan tool results', async () => {
    const body = new ReadableStream<Uint8Array>({
      start(controller) {
        const encoder = new TextEncoder();
        controller.enqueue(
          encoder.encode(
            'data: {"choices":[{"delta":{"content":"ok"},"finish_reason":"stop"}]}\n\n',
          ),
        );
        controller.enqueue(encoder.encode('data: [DONE]\n\n'));
        controller.close();
      },
    });
    const fetchMock = vi.fn(async () => new Response(body, { status: 200 }));
    vi.stubGlobal('fetch', fetchMock);

    const adapter = createOpenAICompatibleModelAdapter({
      baseURL: 'https://example.test/v1',
      model: 'model-a',
    });
    for await (const event of adapter.stream({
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
      void event;
    }

    const requestBody = JSON.parse(String(fetchMock.mock.calls[0]?.[1]?.body));
    const requestMessages = requestBody.messages as Array<Record<string, unknown>>;
    expect(requestMessages.map((message) => message.role)).toEqual([
      'system',
      'user',
      'assistant',
      'tool',
    ]);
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
    });
    expect(requestMessages[2]).not.toHaveProperty('reasoning_content');
    expect(requestMessages[3]).toMatchObject({
      role: 'tool',
      tool_call_id: 'call_1',
      content: 'file result',
    });

    vi.unstubAllGlobals();
  });

  it('drops dangling assistant tool-call history before sending OpenAI-compatible requests', async () => {
    const body = new ReadableStream<Uint8Array>({
      start(controller) {
        const encoder = new TextEncoder();
        controller.enqueue(
          encoder.encode(
            'data: {"choices":[{"delta":{"content":"ok"},"finish_reason":"stop"}]}\n\n',
          ),
        );
        controller.enqueue(encoder.encode('data: [DONE]\n\n'));
        controller.close();
      },
    });
    const fetchMock = vi.fn(async () => new Response(body, { status: 200 }));
    vi.stubGlobal('fetch', fetchMock);

    const adapter = createOpenAICompatibleModelAdapter({
      provider: 'deepseek',
      baseURL: 'https://api.deepseek.com',
      model: 'deepseek-v4-pro',
    });
    for await (const event of adapter.stream({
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
      void event;
    }

    const requestBody = JSON.parse(String(fetchMock.mock.calls[0]?.[1]?.body));
    const requestMessages = requestBody.messages as Array<Record<string, unknown>>;
    expect(requestMessages.map((message) => message.role)).toEqual(['system', 'user', 'user']);
    expect(JSON.stringify(requestMessages)).not.toContain('tool_calls');

    vi.unstubAllGlobals();
  });

  it('drops interleaved incomplete tool-call history instead of replaying invalid tool order', async () => {
    const body = new ReadableStream<Uint8Array>({
      start(controller) {
        const encoder = new TextEncoder();
        controller.enqueue(
          encoder.encode(
            'data: {"choices":[{"delta":{"content":"ok"},"finish_reason":"stop"}]}\n\n',
          ),
        );
        controller.enqueue(encoder.encode('data: [DONE]\n\n'));
        controller.close();
      },
    });
    const fetchMock = vi.fn(async () => new Response(body, { status: 200 }));
    vi.stubGlobal('fetch', fetchMock);

    const adapter = createOpenAICompatibleModelAdapter({
      provider: 'deepseek',
      baseURL: 'https://api.deepseek.com',
      model: 'deepseek-v4-pro',
    });
    for await (const event of adapter.stream({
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
        {
          id: 'skill-meta',
          role: 'user',
          content: 'Skill instructions',
          metadata: { runtime: 'skill' },
        },
        { id: 't2', role: 'tool', content: 'file result', toolCallId: 'call_2', name: 'Read' },
      ],
      tools: [],
    })) {
      void event;
    }

    const requestBody = JSON.parse(String(fetchMock.mock.calls[0]?.[1]?.body));
    const requestMessages = requestBody.messages as Array<Record<string, unknown>>;
    expect(requestMessages.map((message) => message.role)).toEqual(['system', 'user', 'user']);
    expect(requestMessages.at(-1)).toMatchObject({
      role: 'user',
      content: 'Skill instructions',
    });
    expect(JSON.stringify(requestBody.messages)).not.toContain('tool_calls');
    expect(JSON.stringify(requestBody.messages)).not.toContain('tool_call_id');

    vi.unstubAllGlobals();
  });

  it('does not replay reasoning_content for Qwen-compatible profile', async () => {
    const body = new ReadableStream<Uint8Array>({
      start(controller) {
        const encoder = new TextEncoder();
        controller.enqueue(
          encoder.encode(
            'data: {"choices":[{"delta":{"content":"ok"},"finish_reason":"stop"}]}\n\n',
          ),
        );
        controller.enqueue(encoder.encode('data: [DONE]\n\n'));
        controller.close();
      },
    });
    const fetchMock = vi.fn(async () => new Response(body, { status: 200 }));
    vi.stubGlobal('fetch', fetchMock);

    const adapter = createOpenAICompatibleModelAdapter({
      provider: 'qwen',
      baseURL: 'https://coding.dashscope.aliyuncs.com/v1',
      model: 'qwen3.6-plus',
    });
    for await (const event of adapter.stream({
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
      void event;
    }

    const requestBody = JSON.parse(String(fetchMock.mock.calls[0]?.[1]?.body));
    expect(requestBody.messages[1]).not.toHaveProperty('reasoning_content');

    vi.unstubAllGlobals();
  });

  it('captures usage from the final streaming usage chunk', async () => {
    const usage = { prompt_tokens: 11, completion_tokens: 7, total_tokens: 18 };
    const frames = [
      {
        choices: [{ delta: { content: 'done' }, finish_reason: 'stop' }],
        usage: null,
      },
      {
        choices: [],
        usage,
      },
    ];
    const body = new ReadableStream<Uint8Array>({
      start(controller) {
        const encoder = new TextEncoder();
        for (const frame of frames) {
          controller.enqueue(encoder.encode(`data: ${JSON.stringify(frame)}\n\n`));
        }
        controller.enqueue(encoder.encode('data: [DONE]\n\n'));
        controller.close();
      },
    });
    const fetchMock = vi.fn(async () => new Response(body, { status: 200 }));
    vi.stubGlobal('fetch', fetchMock);

    const adapter = createOpenAICompatibleModelAdapter({
      baseURL: 'https://example.test/v1',
      model: 'model-a',
    });
    const events = [];
    for await (const event of adapter.stream({
      system: 'system',
      messages: [],
      tools: [],
    })) {
      events.push(event);
    }

    expect(events.filter((event) => event.type === 'message_stop')).toHaveLength(1);
    expect(events.at(-1)).toMatchObject({ type: 'message_stop', stopReason: 'stop', usage });

    vi.unstubAllGlobals();
  });

  it('retries retryable HTTP failures', async () => {
    const body = new ReadableStream<Uint8Array>({
      start(controller) {
        const encoder = new TextEncoder();
        controller.enqueue(
          encoder.encode(
            'data: {"choices":[{"delta":{"content":"ok"},"finish_reason":"stop"}]}\n\n',
          ),
        );
        controller.enqueue(encoder.encode('data: [DONE]\n\n'));
        controller.close();
      },
    });
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(new Response('busy', { status: 429 }))
      .mockResolvedValueOnce(new Response(body, { status: 200 }));
    vi.stubGlobal('fetch', fetchMock);

    const traces: AgentTraceEvent[] = [];
    const adapter = createOpenAICompatibleModelAdapter({
      baseURL: 'https://example.test/v1',
      model: 'model-a',
      maxRetries: 1,
      retryBaseDelayMs: 0,
      trace: { emit: (event) => traces.push(event) },
    });
    const events = [];
    for await (const event of adapter.stream({
      system: 'system',
      messages: [],
      tools: [],
      trace: {
        traceId: 'trace-retry',
        runId: 'run-retry',
        rootRunId: 'run-retry',
        modelRequestId: 'model-retry',
        spanId: 'span-model-retry',
        parentSpanId: 'span-turn-retry',
      },
    })) {
      events.push(event);
    }

    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(events.some((event) => event.type === 'text_delta' && event.text === 'ok')).toBe(true);
    const attempts = traces.filter((event) => event.name === 'model.upstream.attempt.started');
    expect(attempts).toHaveLength(2);
    expect(new Set(attempts.map((event) => event.context.spanId)).size).toBe(2);
    expect(attempts.every((event) => event.context.parentSpanId === 'span-model-retry')).toBe(true);
    expect(attempts.every((event) => event.context.spanId !== event.context.parentSpanId)).toBe(
      true,
    );

    vi.unstubAllGlobals();
  });

  it('falls back to the configured fallback model after a failed request', async () => {
    const body = new ReadableStream<Uint8Array>({
      start(controller) {
        const encoder = new TextEncoder();
        controller.enqueue(
          encoder.encode(
            'data: {"choices":[{"delta":{"content":"fallback"},"finish_reason":"stop"}]}\n\n',
          ),
        );
        controller.enqueue(encoder.encode('data: [DONE]\n\n'));
        controller.close();
      },
    });
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(new Response('bad gateway', { status: 502 }))
      .mockResolvedValueOnce(new Response(body, { status: 200 }));
    vi.stubGlobal('fetch', fetchMock);

    const adapter = createOpenAICompatibleModelAdapter({
      baseURL: 'https://example.test/v1',
      model: 'primary-model',
      fallbackModel: 'fallback-model',
    });
    const events = [];
    for await (const event of adapter.stream({
      system: 'system',
      messages: [],
      tools: [],
    })) {
      events.push(event);
    }
    const firstBody = JSON.parse(String(fetchMock.mock.calls[0]?.[1]?.body));
    const secondBody = JSON.parse(String(fetchMock.mock.calls[1]?.[1]?.body));

    expect(firstBody.model).toBe('primary-model');
    expect(secondBody.model).toBe('fallback-model');
    expect(events.some((event) => event.type === 'text_delta' && event.text === 'fallback')).toBe(
      true,
    );

    vi.unstubAllGlobals();
  });

  it.each(['qwen3.6-plus', 'qwen3.5-plus'])(
    'keeps Coding Plan %s on Chat Completions in search auto mode',
    async (model) => {
      const fetchMock = vi.fn(
        async () =>
          new Response(
            'data: {"choices":[{"delta":{"content":"ok"},"finish_reason":"stop"}]}\n\ndata: [DONE]\n\n',
            { status: 200 },
          ),
      );
      vi.stubGlobal('fetch', fetchMock);
      try {
        const adapter = createOpenAICompatibleModelAdapter({
          provider: 'qwen',
          baseURL: 'https://coding.dashscope.aliyuncs.com/v1',
          model,
          webSearch: { enabled: true, mode: 'auto' },
        });
        for await (const event of adapter.stream({ system: 'system', messages: [], tools: [] })) {
          void event;
        }
        expect(fetchMock).toHaveBeenCalledWith(
          'https://coding.dashscope.aliyuncs.com/v1/chat/completions',
          expect.objectContaining({ method: 'POST' }),
        );
        const requestBody = JSON.parse(String(fetchMock.mock.calls[0]?.[1]?.body));
        expect(requestBody.enable_search).toBeUndefined();
        expect(requestBody.messages[0].content).not.toContain('Web Search rules:');
      } finally {
        vi.unstubAllGlobals();
      }
    },
  );

  it('injects DashScope Chat Completions web search options for qwen3.5-plus', async () => {
    const body = new ReadableStream<Uint8Array>({
      start(controller) {
        const encoder = new TextEncoder();
        controller.enqueue(
          encoder.encode(
            'data: {"choices":[{"delta":{"content":"ok"},"finish_reason":"stop"}]}\n\n',
          ),
        );
        controller.enqueue(encoder.encode('data: [DONE]\n\n'));
        controller.close();
      },
    });
    const fetchMock = vi.fn(async () => new Response(body, { status: 200 }));
    vi.stubGlobal('fetch', fetchMock);

    const adapter = createOpenAICompatibleModelAdapter({
      provider: 'qwen',
      baseURL: 'https://dashscope.aliyuncs.com/compatible-mode/v1',
      model: 'qwen3.5-plus',
      webSearch: {
        enabled: true,
        mode: 'auto',
        forcedSearch: false,
        searchOptions: { enable_source: true },
      },
    });
    for await (const event of adapter.stream({
      system: 'system',
      messages: [],
      tools: [],
    })) {
      void event;
    }

    expect(fetchMock).toHaveBeenCalledWith(
      'https://dashscope.aliyuncs.com/compatible-mode/v1/chat/completions',
      expect.objectContaining({ method: 'POST' }),
    );
    const requestBody = JSON.parse(String(fetchMock.mock.calls[0]?.[1]?.body));
    expect(requestBody).toMatchObject({
      enable_search: true,
      search_options: { enable_source: true, forced_search: false },
    });
    expect(requestBody.messages[0].content).toContain('Web Search rules:');

    vi.unstubAllGlobals();
  });

  it('injects Qwen Chat Completions thinking budget only on supported profiles', async () => {
    const body = new ReadableStream<Uint8Array>({
      start(controller) {
        const encoder = new TextEncoder();
        controller.enqueue(
          encoder.encode(
            'data: {"choices":[{"delta":{"content":"ok"},"finish_reason":"stop"}]}\n\n',
          ),
        );
        controller.enqueue(encoder.encode('data: [DONE]\n\n'));
        controller.close();
      },
    });
    const fetchMock = vi.fn(async () => new Response(body, { status: 200 }));
    vi.stubGlobal('fetch', fetchMock);

    const adapter = createOpenAICompatibleModelAdapter({
      provider: 'qwen',
      baseURL: 'https://dashscope.aliyuncs.com/compatible-mode/v1',
      model: 'qwen3.5-plus',
      webSearch: { enabled: true, mode: 'auto' },
    });
    for await (const event of adapter.stream({
      system: 'system',
      messages: [],
      tools: [],
      thinking: {
        mode: 'provider-blocks',
        enabled: true,
        type: 'enabled',
        budgetTokens: 1024,
      },
    })) {
      void event;
    }

    const requestBody = JSON.parse(String(fetchMock.mock.calls[0]?.[1]?.body));
    expect(requestBody).toMatchObject({
      enable_search: true,
      enable_thinking: true,
      thinking_budget: 1024,
    });

    vi.unstubAllGlobals();
  });

  it('enables DeepSeek V4 web search only for DashScope-compatible auto mode', async () => {
    const responseBody = () =>
      new ReadableStream<Uint8Array>({
        start(controller) {
          const encoder = new TextEncoder();
          controller.enqueue(
            encoder.encode(
              'data: {"choices":[{"delta":{"content":"ok"},"finish_reason":"stop"}]}\n\n',
            ),
          );
          controller.enqueue(encoder.encode('data: [DONE]\n\n'));
          controller.close();
        },
      });
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(new Response(responseBody(), { status: 200 }))
      .mockResolvedValueOnce(new Response(responseBody(), { status: 200 }));
    vi.stubGlobal('fetch', fetchMock);

    const official = createOpenAICompatibleModelAdapter({
      provider: 'deepseek',
      baseURL: 'https://api.deepseek.com',
      model: 'deepseek-v4-pro',
      webSearch: { enabled: true, mode: 'auto' },
    });
    for await (const event of official.stream({ system: 'system', messages: [], tools: [] })) {
      void event;
    }

    const dashscope = createOpenAICompatibleModelAdapter({
      provider: 'deepseek',
      baseURL: 'https://dashscope.aliyuncs.com/compatible-mode/v1',
      model: 'deepseek-v4-pro',
      webSearch: { enabled: true, mode: 'auto' },
    });
    for await (const event of dashscope.stream({ system: 'system', messages: [], tools: [] })) {
      void event;
    }

    const officialBody = JSON.parse(String(fetchMock.mock.calls[0]?.[1]?.body));
    const dashscopeBody = JSON.parse(String(fetchMock.mock.calls[1]?.[1]?.body));
    expect(officialBody).not.toHaveProperty('enable_search');
    expect(dashscopeBody).toMatchObject({ enable_search: true });

    vi.unstubAllGlobals();
  });

  it('uses Qwen Responses reasoning.effort and does not send thinking_budget', async () => {
    const body = new ReadableStream<Uint8Array>({
      start(controller) {
        const encoder = new TextEncoder();
        controller.enqueue(
          encoder.encode(
            'data: {"type":"response.completed","response":{"status":"completed"}}\n\n',
          ),
        );
        controller.enqueue(encoder.encode('data: [DONE]\n\n'));
        controller.close();
      },
    });
    const fetchMock = vi.fn(async () => new Response(body, { status: 200 }));
    vi.stubGlobal('fetch', fetchMock);

    const adapter = createOpenAICompatibleModelAdapter({
      provider: 'qwen',
      baseURL: 'https://dashscope.aliyuncs.com/compatible-mode/v1',
      model: 'qwen3.6-plus',
      webSearch: { enabled: true, mode: 'auto' },
    });
    for await (const event of adapter.stream({
      system: 'system',
      messages: [],
      tools: [],
      thinking: {
        mode: 'provider-blocks',
        enabled: true,
        budgetTokens: 1024,
        effort: 'max',
      },
    })) {
      void event;
    }

    const requestBody = JSON.parse(String(fetchMock.mock.calls[0]?.[1]?.body));
    expect(requestBody).toMatchObject({
      reasoning: { effort: 'high' },
    });
    expect(requestBody).not.toHaveProperty('enable_thinking');
    expect(requestBody).not.toHaveProperty('thinking_budget');

    vi.unstubAllGlobals();
  });

  it.each(['deepseek-v4-pro', 'deepseek-v4-flash', 'deepseek-flash'])(
    'maps official %s OpenAI-compatible thinking controls',
    async (model) => {
      const body = new ReadableStream<Uint8Array>({
        start(controller) {
          const encoder = new TextEncoder();
          controller.enqueue(
            encoder.encode(
              'data: {"choices":[{"delta":{"content":"ok"},"finish_reason":"stop"}]}\n\n',
            ),
          );
          controller.enqueue(encoder.encode('data: [DONE]\n\n'));
          controller.close();
        },
      });
      const fetchMock = vi.fn(async () => new Response(body, { status: 200 }));
      vi.stubGlobal('fetch', fetchMock);

      const adapter = createOpenAICompatibleModelAdapter({
        provider: 'deepseek',
        baseURL: 'https://api.deepseek.com',
        model,
      });
      for await (const event of adapter.stream({
        system: 'system',
        messages: [],
        tools: [],
        thinking: {
          mode: 'provider-blocks',
          enabled: true,
          effort: 'max',
        },
      })) {
        void event;
      }

      const requestBody = JSON.parse(String(fetchMock.mock.calls[0]?.[1]?.body));
      expect(requestBody).toMatchObject({
        thinking: { type: 'enabled' },
        reasoning_effort: 'max',
      });
      expect(requestBody).not.toHaveProperty('enable_thinking');
      expect(requestBody).not.toHaveProperty('thinking_budget');

      vi.unstubAllGlobals();
    },
  );

  it('maps OpenCode-hosted DeepSeek V4 thinking controls without web search params', async () => {
    const body = new ReadableStream<Uint8Array>({
      start(controller) {
        const encoder = new TextEncoder();
        controller.enqueue(
          encoder.encode(
            'data: {"choices":[{"delta":{"content":"ok"},"finish_reason":"stop"}]}\n\n',
          ),
        );
        controller.enqueue(encoder.encode('data: [DONE]\n\n'));
        controller.close();
      },
    });
    const fetchMock = vi.fn(async () => new Response(body, { status: 200 }));
    vi.stubGlobal('fetch', fetchMock);

    const adapter = createOpenAICompatibleModelAdapter({
      provider: 'opencode',
      baseURL: 'https://opencode.ai/zen/go/v1',
      model: 'deepseek-v4-flash',
    });
    for await (const event of adapter.stream({
      system: 'system',
      messages: [],
      tools: [],
      thinking: {
        mode: 'provider-blocks',
        enabled: true,
        effort: 'low',
      },
    })) {
      void event;
    }

    const requestBody = JSON.parse(String(fetchMock.mock.calls[0]?.[1]?.body));
    expect(requestBody).toMatchObject({
      thinking: { type: 'enabled' },
      reasoning_effort: 'high',
    });
    expect(requestBody).not.toHaveProperty('enable_search');
    expect(requestBody).not.toHaveProperty('thinking_budget');

    vi.unstubAllGlobals();
  });

  it('does not inject provider-native thinking controls for generic OpenAI-compatible models', async () => {
    const body = new ReadableStream<Uint8Array>({
      start(controller) {
        const encoder = new TextEncoder();
        controller.enqueue(
          encoder.encode(
            'data: {"choices":[{"delta":{"content":"ok"},"finish_reason":"stop"}]}\n\n',
          ),
        );
        controller.enqueue(encoder.encode('data: [DONE]\n\n'));
        controller.close();
      },
    });
    const fetchMock = vi.fn(async () => new Response(body, { status: 200 }));
    vi.stubGlobal('fetch', fetchMock);

    const adapter = createOpenAICompatibleModelAdapter({
      provider: 'openai',
      baseURL: 'https://api.openai.com/v1',
      model: 'gpt-4.1-mini',
    });
    for await (const event of adapter.stream({
      system: 'system',
      messages: [],
      tools: [],
      thinking: {
        mode: 'provider-blocks',
        enabled: true,
        budgetTokens: 1024,
        effort: 'high',
      },
    })) {
      void event;
    }

    const requestBody = JSON.parse(String(fetchMock.mock.calls[0]?.[1]?.body));
    expect(requestBody).not.toHaveProperty('enable_thinking');
    expect(requestBody).not.toHaveProperty('thinking_budget');
    expect(requestBody).not.toHaveProperty('thinking');
    expect(requestBody).not.toHaveProperty('reasoning_effort');
    expect(requestBody).not.toHaveProperty('reasoning');

    vi.unstubAllGlobals();
  });

  it('uses Responses API web_search tool for qwen3.6-plus auto mode', async () => {
    const body = new ReadableStream<Uint8Array>({
      start(controller) {
        const encoder = new TextEncoder();
        const frames = [
          {
            type: 'response.output_item.added',
            item: {
              id: 'ws_1',
              type: 'web_search_call',
              action: { query: 'current president France' },
            },
          },
          {
            type: 'response.output_item.done',
            item: {
              id: 'ws_1',
              type: 'web_search_call',
              results: [{ title: 'Result', url: 'https://example.test/result' }],
            },
          },
          { type: 'response.output_text.delta', delta: 'Emmanuel Macron' },
          {
            type: 'response.completed',
            response: {
              status: 'completed',
              usage: { input_tokens: 1, output_tokens: 2, total_tokens: 3 },
            },
          },
        ];
        for (const frame of frames)
          controller.enqueue(encoder.encode(`data: ${JSON.stringify(frame)}\n\n`));
        controller.enqueue(encoder.encode('data: [DONE]\n\n'));
        controller.close();
      },
    });
    const fetchMock = vi.fn(async () => new Response(body, { status: 200 }));
    vi.stubGlobal('fetch', fetchMock);

    const adapter = createOpenAICompatibleModelAdapter({
      provider: 'qwen',
      baseURL: 'https://dashscope.aliyuncs.com/compatible-mode/v1',
      model: 'qwen3.6-plus',
      webSearch: { enabled: true, mode: 'auto' },
    });
    const events = [];
    for await (const event of adapter.stream({
      system: 'system',
      messages: [],
      tools: [
        {
          name: 'Read',
          description: 'read',
          inputSchema: { type: 'object', properties: {}, additionalProperties: false },
        },
      ],
    })) {
      events.push(event);
    }

    expect(fetchMock).toHaveBeenCalledWith(
      'https://dashscope.aliyuncs.com/compatible-mode/v1/responses',
      expect.objectContaining({ method: 'POST' }),
    );
    const requestBody = JSON.parse(String(fetchMock.mock.calls[0]?.[1]?.body));
    expect(requestBody.tools).toEqual([
      { type: 'web_search' },
      {
        type: 'function',
        name: 'Read',
        description: 'read',
        parameters: { type: 'object', properties: {}, additionalProperties: false },
      },
    ]);
    expect(
      events.some(
        (event) => event.type === 'web_search_start' && event.query === 'current president France',
      ),
    ).toBe(true);
    expect(events.some((event) => event.type === 'web_search_end' && event.resultCount === 1)).toBe(
      true,
    );
    expect(
      events.some((event) => event.type === 'text_delta' && event.text === 'Emmanuel Macron'),
    ).toBe(true);

    vi.unstubAllGlobals();
  });

  it('maps Responses thinking, text, and function tool call deltas', async () => {
    const body = new ReadableStream<Uint8Array>({
      start(controller) {
        const encoder = new TextEncoder();
        const frames = [
          { type: 'response.reasoning.delta', delta: 'plan ' },
          { type: 'response.output_text.delta', delta: 'reading' },
          {
            type: 'response.output_item.added',
            output_index: 0,
            item: { id: 'call_1', type: 'function_call', name: 'Read' },
          },
          {
            type: 'response.function_call_arguments.delta',
            output_index: 0,
            item_id: 'call_1',
            delta: '{"file_path":"',
          },
          {
            type: 'response.function_call_arguments.delta',
            output_index: 0,
            item_id: 'call_1',
            delta: 'a.txt"}',
          },
          {
            type: 'response.output_item.done',
            output_index: 0,
            item: { id: 'call_1', type: 'function_call', name: 'Read' },
          },
          { type: 'response.completed', response: { status: 'completed' } },
        ];
        for (const frame of frames)
          controller.enqueue(encoder.encode(`data: ${JSON.stringify(frame)}\n\n`));
        controller.enqueue(encoder.encode('data: [DONE]\n\n'));
        controller.close();
      },
    });
    const fetchMock = vi.fn(async () => new Response(body, { status: 200 }));
    vi.stubGlobal('fetch', fetchMock);

    const adapter = createOpenAICompatibleModelAdapter({
      provider: 'qwen',
      baseURL: 'https://dashscope.aliyuncs.com/compatible-mode/v1',
      model: 'qwen3.6-plus',
      webSearch: { enabled: true, mode: 'responses_web_search' },
    });
    const events = [];
    for await (const event of adapter.stream({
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
      events.push(event);
    }

    expect(events.some((event) => event.type === 'thinking_delta' && event.text === 'plan ')).toBe(
      true,
    );
    expect(events.some((event) => event.type === 'text_delta' && event.text === 'reading')).toBe(
      true,
    );
    expect(events.some((event) => event.type === 'tool_use_delta' && event.name === 'Read')).toBe(
      true,
    );
    expect(
      events
        .filter((event) => event.type === 'tool_use_delta')
        .map((event) => event.inputDelta)
        .filter(Boolean)
        .join(''),
    ).toBe('{"file_path":"a.txt"}');
    expect(events.at(-1)).toMatchObject({ type: 'message_stop', stopReason: 'stop' });

    vi.unstubAllGlobals();
  });

  it('maps Chat Completions search_info chunks to web search events', async () => {
    const body = new ReadableStream<Uint8Array>({
      start(controller) {
        const encoder = new TextEncoder();
        controller.enqueue(
          encoder.encode(
            `data: ${JSON.stringify({
              choices: [
                {
                  delta: {
                    search_info: {
                      search_results: [
                        { title: 'Source A', url: 'https://example.test/a' },
                        { title: 'Source B', url: 'https://example.test/b' },
                      ],
                    },
                  },
                },
              ],
            })}\n\n`,
          ),
        );
        controller.enqueue(
          encoder.encode(
            'data: {"choices":[{"delta":{"content":"ok"},"finish_reason":"stop"}]}\n\n',
          ),
        );
        controller.enqueue(encoder.encode('data: [DONE]\n\n'));
        controller.close();
      },
    });
    const fetchMock = vi.fn(async () => new Response(body, { status: 200 }));
    vi.stubGlobal('fetch', fetchMock);

    const adapter = createOpenAICompatibleModelAdapter({
      provider: 'qwen',
      baseURL: 'https://dashscope.aliyuncs.com/compatible-mode/v1',
      model: 'qwen3.5-plus',
      webSearch: { enabled: true, mode: 'auto' },
    });
    const events = [];
    for await (const event of adapter.stream({ system: 'system', messages: [], tools: [] })) {
      events.push(event);
    }

    expect(events.some((event) => event.type === 'web_search_start')).toBe(true);
    expect(
      events.some((event) => event.type === 'web_search_progress' && event.resultCount === 2),
    ).toBe(true);
    expect(
      events.some(
        (event) =>
          event.type === 'web_search_end' && event.sources?.[0]?.url === 'https://example.test/a',
      ),
    ).toBe(true);

    vi.unstubAllGlobals();
  });

  it('reports [DONE] without finish_reason as an incomplete stream', async () => {
    const body = modelStream([
      'data: {"choices":[{"delta":{"content":"partial"}}]}\n\n',
      'data: [DONE]\n\n',
    ]);
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => new Response(body, { status: 200 })),
    );
    const adapter = createOpenAICompatibleModelAdapter({
      baseURL: 'http://localhost:11434/v1',
      model: 'small-local-model',
    });
    const events = [];
    for await (const event of adapter.stream({ system: 'system', messages: [], tools: [] })) {
      events.push(event);
    }

    expect(events.some((event) => event.type === 'text_delta' && event.text === 'partial')).toBe(
      true,
    );
    expect(events.filter((event) => event.type === 'message_stop')).toHaveLength(0);
    expect(events.at(-1)).toMatchObject({
      type: 'error',
      error: { code: MODEL_STREAM_INCOMPLETE_CODE },
      diagnostics: { transportEnd: 'done', protocolOutcome: 'missing_terminal' },
    });
    vi.unstubAllGlobals();
  });

  it('emits only one terminal event when a provider repeats finish_reason', async () => {
    const body = modelStream([
      'data: {"choices":[{"delta":{"content":"ok"},"finish_reason":"stop"}]}\n\n',
      'data: {"choices":[{"delta":{},"finish_reason":"stop"}],"usage":{"total_tokens":3}}\n\n',
      'data: [DONE]\n\n',
    ]);
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => new Response(body, { status: 200 })),
    );
    const adapter = createOpenAICompatibleModelAdapter({
      baseURL: 'https://example.test/v1',
      model: 'model-a',
    });
    const events = [];
    for await (const event of adapter.stream({ system: 'system', messages: [], tools: [] })) {
      events.push(event);
    }
    expect(events.filter((event) => event.type === 'message_stop')).toHaveLength(1);
    expect(events.filter((event) => event.type === 'error')).toHaveLength(0);
    vi.unstubAllGlobals();
  });

  it('reports malformed model JSON as a stable parse error', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => new Response(modelStream(['data: {not-json}\n\n']), { status: 200 })),
    );
    const adapter = createOpenAICompatibleModelAdapter({
      baseURL: 'https://example.test/v1',
      model: 'model-a',
    });
    const events = [];
    for await (const event of adapter.stream({ system: 'system', messages: [], tools: [] })) {
      events.push(event);
    }
    expect(events.at(-1)).toMatchObject({
      type: 'error',
      error: { code: MODEL_STREAM_PARSE_ERROR_CODE },
    });
    vi.unstubAllGlobals();
  });

  it('does not accept a terminal response with truncated tool JSON', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(
        async () =>
          new Response(
            modelStream([
              'data: {"choices":[{"delta":{"tool_calls":[{"index":0,"id":"call_1","function":{"name":"Read","arguments":"{\\"file_path\\":\\"a.txt\\""}}]},"finish_reason":"tool_calls"}]}\n\n',
              'data: [DONE]\n\n',
            ]),
            { status: 200 },
          ),
      ),
    );
    const adapter = createOpenAICompatibleModelAdapter({
      baseURL: 'https://example.test/v1',
      model: 'model-a',
    });
    const events = [];
    for await (const event of adapter.stream({ system: 'system', messages: [], tools: [] })) {
      events.push(event);
    }
    expect(events.filter((event) => event.type === 'message_stop')).toHaveLength(0);
    expect(events.at(-1)).toMatchObject({
      type: 'error',
      error: {
        code: MODEL_MALFORMED_TOOL_CALL_CODE,
        details: {
          toolName: 'Read',
          index: 0,
          conflictType: 'tool_call_json_invalid',
          primaryErrorCode: MODEL_MALFORMED_TOOL_CALL_CODE,
        },
      },
      diagnostics: { protocolOutcome: 'malformed_tool_json' },
    });
    vi.unstubAllGlobals();
  });

  it('emits delta and terminal snapshots without duplicating one logical tool call', async () => {
    const traces: AgentTraceEvent[] = [];
    vi.stubGlobal(
      'fetch',
      vi.fn(
        async () =>
          new Response(
            modelStream([
              `data: ${JSON.stringify({
                choices: [
                  {
                    delta: {
                      tool_calls: [
                        {
                          index: 0,
                          id: 'call_snapshot',
                          function: { name: 'Read', arguments: '{"file_' },
                        },
                      ],
                    },
                  },
                ],
              })}\n\n`,
              `data: ${JSON.stringify({
                choices: [
                  {
                    delta: {
                      tool_calls: [{ index: 0, function: { arguments: 'path":"a.txt"}' } }],
                    },
                    message: {
                      tool_calls: [
                        {
                          index: 0,
                          id: 'call_snapshot',
                          function: { name: 'Read', arguments: '{"file_path":"a.txt"}' },
                        },
                      ],
                    },
                    finish_reason: 'tool_calls',
                  },
                ],
              })}\n\n`,
              'data: [DONE]\n\n',
            ]),
            { status: 200 },
          ),
      ),
    );
    const adapter = createOpenAICompatibleModelAdapter({
      baseURL: 'https://example.test/v1',
      model: 'model-a',
      trace: { emit: (event) => traces.push(event) },
    });
    const events = [];
    for await (const event of adapter.stream({ system: 'system', messages: [], tools: [] })) {
      events.push(event);
    }

    const calls = new ToolCallAccumulator();
    for (const event of events) {
      if (event.type !== 'tool_use_delta') continue;
      calls.add({
        ...(event.index === undefined ? {} : { index: event.index }),
        ...(event.toolUseId ? { id: event.toolUseId } : {}),
        ...(event.name ? { name: event.name } : {}),
        ...(event.inputDelta === undefined ? {} : { inputText: event.inputDelta }),
        inputMode: event.inputMode,
        source: event.source,
      });
    }
    expect(events.filter((event) => event.type === 'error')).toHaveLength(0);
    expect(calls.values()).toHaveLength(1);
    expect(calls.values()[0]).toMatchObject({
      name: 'Read',
      inputText: '{"file_path":"a.txt"}',
      deltaCount: 2,
      snapshotCount: 1,
      duplicateCount: 1,
    });
    expect(
      traces.find((event) => event.name === 'model.request.completed')?.data?.toolAssembly,
    ).toMatchObject({
      candidateCount: 1,
      candidate0: {
        toolName: 'Read',
        argumentChars: 21,
        argumentHash: toolCallDiagnosticHash('{"file_path":"a.txt"}'),
        sourceCounts: { delta: 2, message: 1 },
      },
    });
    vi.unstubAllGlobals();
  });

  it('classifies conflicting terminal snapshots separately from malformed JSON', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(
        async () =>
          new Response(
            modelStream([
              `data: ${JSON.stringify({
                choices: [
                  {
                    delta: {
                      tool_calls: [
                        {
                          index: 0,
                          id: 'sensitive-call-id',
                          function: { name: 'Read', arguments: '{"file_path":"a.txt"}' },
                        },
                      ],
                    },
                    message: {
                      tool_calls: [
                        {
                          index: 0,
                          id: 'sensitive-call-id',
                          function: { name: 'Read', arguments: '{"file_path":"b.txt"}' },
                        },
                      ],
                    },
                    finish_reason: 'tool_calls',
                  },
                ],
              })}\n\n`,
              'data: [DONE]\n\n',
            ]),
            { status: 200 },
          ),
      ),
    );
    const adapter = createOpenAICompatibleModelAdapter({
      baseURL: 'https://example.test/v1',
      model: 'model-a',
    });
    const events = [];
    for await (const event of adapter.stream({ system: 'system', messages: [], tools: [] })) {
      events.push(event);
    }
    expect(events.at(-1)).toMatchObject({
      type: 'error',
      error: {
        code: MODEL_TOOL_CALL_ASSEMBLY_CONFLICT_CODE,
        details: {
          toolName: 'Read',
          conflictType: 'tool_call_snapshot_mismatch',
          primaryErrorCode: MODEL_TOOL_CALL_ASSEMBLY_CONFLICT_CODE,
        },
      },
    });
    const terminalError = events.at(-1) as {
      error?: { details?: Record<string, unknown> };
    };
    expect(JSON.stringify(terminalError.error?.details)).not.toContain('sensitive-call-id');
    expect(JSON.stringify(terminalError.error?.details)).not.toContain('b.txt');
    vi.unstubAllGlobals();
  });

  it.each(['length', 'max_tokens', 'max_output_tokens'])(
    'routes truncated tool JSON with %s to output-limit handling before JSON parsing',
    async (stopReason) => {
      vi.stubGlobal(
        'fetch',
        vi.fn(
          async () =>
            new Response(
              modelStream([
                `data: ${JSON.stringify({
                  choices: [
                    {
                      delta: {
                        tool_calls: [
                          {
                            index: 0,
                            id: 'truncated-call',
                            function: { name: 'Read', arguments: '{"file_path":' },
                          },
                        ],
                      },
                      finish_reason: stopReason,
                    },
                  ],
                })}\n\n`,
                'data: [DONE]\n\n',
              ]),
              { status: 200 },
            ),
        ),
      );
      const adapter = createOpenAICompatibleModelAdapter({
        baseURL: 'https://example.test/v1',
        model: 'model-a',
      });
      const events = [];
      for await (const event of adapter.stream({ system: 'system', messages: [], tools: [] })) {
        events.push(event);
      }
      expect(events.filter((event) => event.type === 'error')).toHaveLength(0);
      expect(events.at(-1)).toMatchObject({ type: 'message_stop', stopReason });
      vi.unstubAllGlobals();
    },
  );

  it.each([
    ['response.incomplete', MODEL_PROVIDER_INCOMPLETE_CODE, 'provider_incomplete'],
    ['response.failed', MODEL_PROVIDER_FAILED_CODE, 'provider_failed'],
  ] as const)('classifies %s as an error terminal', async (type, code, protocolOutcome) => {
    const body = modelStream([
      `data: ${JSON.stringify({ type, response: { id: 'resp_1', status: type.slice('response.'.length) } })}\n\n`,
    ]);
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => new Response(body, { status: 200 })),
    );
    const adapter = createOpenAICompatibleModelAdapter({
      provider: 'qwen',
      baseURL: 'https://dashscope.aliyuncs.com/compatible-mode/v1',
      model: 'qwen3.6-plus',
      webSearch: { enabled: true, mode: 'responses_web_search' },
    });
    const events = [];
    for await (const event of adapter.stream({ system: 'system', messages: [], tools: [] })) {
      events.push(event);
    }
    expect(events.filter((event) => event.type === 'message_stop')).toHaveLength(0);
    expect(events.at(-1)).toMatchObject({
      type: 'error',
      error: { code },
      diagnostics: { transportEnd: 'terminal', protocolOutcome },
    });
    vi.unstubAllGlobals();
  });
});

describe('Anthropic-compatible model adapter', () => {
  it('builds Messages API requests and maps streaming text, thinking, and tool use', async () => {
    const body = new ReadableStream<Uint8Array>({
      start(controller) {
        const encoder = new TextEncoder();
        const frames = [
          {
            type: 'message_start',
            message: { id: 'msg_1', usage: { input_tokens: 10, output_tokens: 0 } },
          },
          {
            type: 'content_block_delta',
            index: 0,
            delta: { type: 'thinking_delta', thinking: 'plan ' },
          },
          { type: 'content_block_delta', index: 1, delta: { type: 'text_delta', text: 'reading' } },
          {
            type: 'content_block_start',
            index: 2,
            content_block: { type: 'tool_use', id: 'toolu_1', name: 'Read', input: {} },
          },
          {
            type: 'content_block_delta',
            index: 2,
            delta: { type: 'input_json_delta', partial_json: '{"file_path":"' },
          },
          {
            type: 'content_block_delta',
            index: 2,
            delta: { type: 'input_json_delta', partial_json: 'a.txt"}' },
          },
          {
            type: 'message_delta',
            delta: { stop_reason: 'tool_use' },
            usage: { input_tokens: 10, output_tokens: 8 },
          },
          { type: 'message_stop' },
        ];
        for (const frame of frames)
          controller.enqueue(encoder.encode(`data: ${JSON.stringify(frame)}\n\n`));
        controller.close();
      },
    });
    const fetchMock = vi.fn(async () => new Response(body, { status: 200 }));
    vi.stubGlobal('fetch', fetchMock);

    const adapter = createAnthropicCompatibleModelAdapter({
      provider: 'anthropic',
      baseURL: 'https://api.anthropic.com',
      apiKey: 'key',
      model: 'claude-sonnet-4-20250514',
      maxTokens: 2048,
    });
    const events = [];
    for await (const event of adapter.stream({
      system: 'system prompt',
      messages: [
        { id: 'u1', role: 'user', content: 'inspect' },
        {
          id: 'a1',
          role: 'assistant',
          content: 'I will read.',
          toolCalls: [{ id: 'call_1', name: 'Read', input: { file_path: 'old.txt' } }],
        },
        { id: 't1', role: 'tool', content: 'old file', toolCallId: 'call_1', name: 'Read' },
      ],
      tools: [
        {
          name: 'Read',
          description: 'read',
          inputSchema: { type: 'object', properties: {}, additionalProperties: false },
        },
      ],
      thinking: { mode: 'provider-blocks' },
    })) {
      events.push(event);
    }

    expect(fetchMock).toHaveBeenCalledWith(
      'https://api.anthropic.com/v1/messages',
      expect.objectContaining({
        method: 'POST',
        headers: expect.objectContaining({
          'x-api-key': 'key',
          'anthropic-version': '2023-06-01',
        }),
      }),
    );
    const requestBody = JSON.parse(String(fetchMock.mock.calls[0]?.[1]?.body));
    expect(requestBody).toMatchObject({
      model: 'claude-sonnet-4-20250514',
      stream: true,
      system: 'system prompt',
      max_tokens: 2048,
      tool_choice: { type: 'auto' },
      tools: [
        {
          name: 'Read',
          description: 'read',
          input_schema: { type: 'object', properties: {}, additionalProperties: false },
        },
      ],
    });
    expect(requestBody.messages[1]).toMatchObject({
      role: 'assistant',
      content: [
        { type: 'text', text: 'I will read.' },
        { type: 'tool_use', id: 'call_1', name: 'Read', input: { file_path: 'old.txt' } },
      ],
    });
    expect(requestBody.messages[2]).toMatchObject({
      role: 'user',
      content: [{ type: 'tool_result', tool_use_id: 'call_1', content: 'old file' }],
    });
    expect(events.some((event) => event.type === 'thinking_delta' && event.text === 'plan ')).toBe(
      true,
    );
    expect(events.some((event) => event.type === 'text_delta' && event.text === 'reading')).toBe(
      true,
    );
    expect(events.some((event) => event.type === 'tool_use_delta' && event.name === 'Read')).toBe(
      true,
    );
    expect(
      events
        .filter((event) => event.type === 'tool_use_delta')
        .map((event) => event.inputDelta)
        .filter(Boolean)
        .join(''),
    ).toBe('{"file_path":"a.txt"}');
    expect(events.at(-1)).toMatchObject({
      type: 'message_stop',
      stopReason: 'tool_use',
      usage: { input_tokens: 10, output_tokens: 8 },
    });

    vi.unstubAllGlobals();
  });

  it('maps Anthropic native web search to WebSearch stream events', async () => {
    const body = new ReadableStream<Uint8Array>({
      start(controller) {
        const encoder = new TextEncoder();
        const frames = [
          { type: 'message_start', message: { id: 'msg_1' } },
          {
            type: 'content_block_start',
            index: 0,
            content_block: {
              type: 'server_tool_use',
              id: 'srv_1',
              name: 'web_search',
              input: { query: 'today nba scores' },
            },
          },
          {
            type: 'content_block_start',
            index: 1,
            content_block: {
              type: 'web_search_tool_result',
              tool_use_id: 'srv_1',
              content: [
                { type: 'web_search_result', title: 'NBA scores', url: 'https://example.test/nba' },
              ],
            },
          },
          {
            type: 'content_block_delta',
            index: 2,
            delta: { type: 'text_delta', text: 'latest scores' },
          },
          { type: 'message_delta', delta: { stop_reason: 'end_turn' } },
          { type: 'message_stop' },
        ];
        for (const frame of frames)
          controller.enqueue(encoder.encode(`data: ${JSON.stringify(frame)}\n\n`));
        controller.close();
      },
    });
    const fetchMock = vi.fn(async () => new Response(body, { status: 200 }));
    vi.stubGlobal('fetch', fetchMock);

    const adapter = createModelAdapter({
      apiFormat: 'anthropic',
      provider: 'anthropic',
      model: 'claude-sonnet-4-20250514',
      webSearch: {
        enabled: true,
        mode: 'auto',
        searchOptions: { max_uses: 3, allowed_domains: ['nba.com'] },
      },
    });
    const events = [];
    for await (const event of adapter.stream({ system: 'system', messages: [], tools: [] })) {
      events.push(event);
    }

    const requestBody = JSON.parse(String(fetchMock.mock.calls[0]?.[1]?.body));
    expect(requestBody.tools).toEqual([
      {
        type: 'web_search_20250305',
        name: 'web_search',
        max_uses: 3,
        allowed_domains: ['nba.com'],
      },
    ]);
    expect(requestBody.system).toContain('Web Search rules:');
    expect(
      events.some(
        (event) => event.type === 'web_search_start' && event.query === 'today nba scores',
      ),
    ).toBe(true);
    expect(
      events.some((event) => event.type === 'web_search_progress' && event.resultCount === 1),
    ).toBe(true);
    expect(
      events.some(
        (event) =>
          event.type === 'web_search_end' && event.sources?.[0]?.url === 'https://example.test/nba',
      ),
    ).toBe(true);

    vi.unstubAllGlobals();
  });

  it.each(['zhipu', 'zai'])(
    'preserves GLM-5.3 Coding effort for %s without changing output limits',
    (provider) => {
      for (const effort of ['low', 'medium', 'high', 'max'] as const) {
        const body = buildAnthropicRequestBody(
          { provider, model: 'glm-5.3' },
          {
            system: 'fixture',
            messages: [],
            tools: [],
            thinking: { mode: 'provider-blocks', enabled: true, effort },
          },
          'glm-5.3',
        );
        expect(body).toMatchObject({
          max_tokens: 8192,
          thinking: { type: 'enabled' },
          output_config: { effort },
        });
        expect(body.thinking).not.toHaveProperty('budget_tokens');
      }
    },
  );

  it.each([
    { mode: 'provider-blocks' as const, enabled: false, effort: 'medium' as const },
    { mode: 'none' as const, type: 'disabled' as const },
  ])(
    'preserves the GLM Coding thinking toggle and leaves its meaning to the provider',
    (thinking) => {
      const body = buildAnthropicRequestBody(
        { provider: 'zhipu', model: 'glm-5.3', maxTokens: 4096 },
        { system: 'fixture', messages: [], tools: [], thinking },
        'glm-5.3',
      );
      expect(body).toMatchObject({ max_tokens: 4096, thinking: { type: 'disabled' } });
      expect(body).not.toHaveProperty('output_config');
    },
  );

  it('does not send Claude adaptive or numeric thinking budgets to GLM-5.3 Coding', () => {
    const body = buildAnthropicRequestBody(
      { provider: 'zhipu', model: 'glm-5.3' },
      {
        system: 'fixture',
        messages: [],
        tools: [],
        thinking: { type: 'adaptive', budgetTokens: 4096, effort: 'medium' },
      },
      'glm-5.3',
    );
    expect(body.thinking).toEqual({ type: 'enabled' });
    expect(body.output_config).toEqual({ effort: 'medium' });
  });

  it.each([
    { provider: 'generic', model: 'glm-5.3' },
    { provider: 'zhipu', model: 'glm-5.2' },
  ])('does not assume GLM Coding controls for unsupported provider/model pairs', (options) => {
    const body = buildAnthropicRequestBody(
      options,
      {
        system: 'fixture',
        messages: [],
        tools: [],
        thinking: { enabled: true, effort: 'medium' },
      },
      options.model,
    );
    expect(body).not.toHaveProperty('thinking');
    expect(body).not.toHaveProperty('output_config');
  });

  it('does not add the Claude effort beta header to GLM-5.3 Coding', async () => {
    const fetchMock = vi.fn(
      async () =>
        new Response(
          'data: {"type":"message_start","message":{"id":"fixture"}}\n\n' +
            'data: {"type":"message_delta","delta":{"stop_reason":"end_turn"}}\n\n' +
            'data: {"type":"message_stop"}\n\n',
          { status: 200 },
        ),
    );
    vi.stubGlobal('fetch', fetchMock);
    try {
      const adapter = createAnthropicCompatibleModelAdapter({
        provider: 'zhipu',
        baseURL: 'https://provider.example.test/api/anthropic',
        model: 'glm-5.3',
      });
      for await (const event of adapter.stream({
        system: 'fixture',
        messages: [],
        tools: [],
        thinking: { enabled: true, effort: 'medium' },
      })) {
        void event;
      }
      const request = fetchMock.mock.calls[0]?.[1];
      expect(JSON.parse(String(request?.body)).output_config).toEqual({ effort: 'medium' });
      expect(request?.headers).not.toHaveProperty('anthropic-beta');
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('sends Anthropic effort as output_config with the effort beta header', async () => {
    const body = new ReadableStream<Uint8Array>({
      start(controller) {
        const encoder = new TextEncoder();
        for (const frame of [
          { type: 'message_start', message: { id: 'msg_1' } },
          { type: 'message_delta', delta: { stop_reason: 'end_turn' } },
          { type: 'message_stop' },
        ]) {
          controller.enqueue(encoder.encode(`data: ${JSON.stringify(frame)}\n\n`));
        }
        controller.close();
      },
    });
    const fetchMock = vi.fn(async () => new Response(body, { status: 200 }));
    vi.stubGlobal('fetch', fetchMock);

    const adapter = createAnthropicCompatibleModelAdapter({
      provider: 'anthropic',
      baseURL: 'https://api.anthropic.com',
      model: 'claude-sonnet-4-6',
      anthropicBeta: 'existing-beta',
    });
    for await (const event of adapter.stream({
      system: 'system',
      messages: [],
      tools: [],
      thinking: { mode: 'provider-blocks', effort: 'max' },
    })) {
      void event;
    }

    const request = fetchMock.mock.calls[0]?.[1];
    const requestBody = JSON.parse(String(request?.body));
    expect(requestBody.output_config).toEqual({ effort: 'high' });
    expect((request?.headers as Record<string, string>)['anthropic-beta']).toBe(
      'existing-beta,effort-2025-11-24',
    );

    vi.unstubAllGlobals();
  });

  it('sends explicit Anthropic thinking budget when configured', async () => {
    const body = new ReadableStream<Uint8Array>({
      start(controller) {
        const encoder = new TextEncoder();
        for (const frame of [
          { type: 'message_start', message: { id: 'msg_1' } },
          { type: 'message_delta', delta: { stop_reason: 'end_turn' } },
          { type: 'message_stop' },
        ]) {
          controller.enqueue(encoder.encode(`data: ${JSON.stringify(frame)}\n\n`));
        }
        controller.close();
      },
    });
    const fetchMock = vi.fn(async () => new Response(body, { status: 200 }));
    vi.stubGlobal('fetch', fetchMock);

    const adapter = createAnthropicCompatibleModelAdapter({
      provider: 'anthropic',
      baseURL: 'https://api.anthropic.com',
      model: 'claude-sonnet-4-20250514',
      maxTokens: 4096,
    });
    for await (const event of adapter.stream({
      system: 'system',
      messages: [],
      tools: [],
      thinking: {
        mode: 'provider-blocks',
        enabled: true,
        type: 'enabled',
        budgetTokens: 5000,
      },
    })) {
      void event;
    }

    const requestBody = JSON.parse(String(fetchMock.mock.calls[0]?.[1]?.body));
    expect(requestBody.thinking).toEqual({ type: 'enabled', budget_tokens: 4095 });

    vi.unstubAllGlobals();
  });

  it('reports EOF without message_stop and preserves partial text events', async () => {
    const body = modelStream([
      'data: {"type":"message_start","message":{"id":"msg_partial"}}\n\n',
      'data: {"type":"content_block_delta","index":0,"delta":{"type":"text_delta","text":"partial"}}\n\n',
    ]);
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => new Response(body, { status: 200 })),
    );
    const adapter = createAnthropicCompatibleModelAdapter({
      baseURL: 'https://api.anthropic.com',
      model: 'claude-sonnet-4-20250514',
    });
    const events = [];
    for await (const event of adapter.stream({ system: 'system', messages: [], tools: [] })) {
      events.push(event);
    }

    expect(events.some((event) => event.type === 'text_delta' && event.text === 'partial')).toBe(
      true,
    );
    expect(events.filter((event) => event.type === 'message_stop')).toHaveLength(0);
    expect(events.at(-1)).toMatchObject({
      type: 'error',
      error: { code: MODEL_STREAM_INCOMPLETE_CODE },
      diagnostics: { transportEnd: 'eof', protocolOutcome: 'missing_terminal' },
    });
    vi.unstubAllGlobals();
  });
});

describe('model admission integration', () => {
  it('parses compound provider reset headers for unmanaged retries', () => {
    expect(
      retryDelayFromHeaders(
        new Headers({ 'x-ratelimit-reset-tokens': '1m2s' }),
        Date.parse('2026-08-11T00:00:00.000Z'),
      ),
    ).toBe(62_000);
  });

  it('retries OpenAI 429 responses through admission and holds the lease until stream drain', async () => {
    const successBody = modelStream([
      'data: {"choices":[{"delta":{"content":"ok"},"finish_reason":"stop"}]}\n\n',
      'data: [DONE]\n\n',
    ]);
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(
        new Response('busy', {
          status: 429,
          headers: {
            'retry-after': '3',
            'x-ratelimit-remaining-requests': '0',
          },
        }),
      )
      .mockResolvedValueOnce(new Response(successBody, { status: 200 }));
    vi.stubGlobal('fetch', fetchMock);
    const admission = admissionHarness();
    const traces: AgentTraceEvent[] = [];
    const adapter = createOpenAICompatibleModelAdapter({
      baseURL: 'https://example.test/v1',
      apiKey: 'must-not-appear-in-trace',
      model: 'model-a',
      maxRetries: 2,
      admission: admission.controller,
      trace: { emit: (event) => traces.push(event) },
    });
    const iterator = adapter
      .stream({
        system: 'system',
        messages: [],
        tools: [],
        trace: modelTrace('model-admission-openai'),
      })
      [Symbol.asyncIterator]();

    expect((await iterator.next()).value).toMatchObject({ type: 'message_start' });
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(admission.acquire).toHaveBeenCalledTimes(2);
    expect(admission.waitForRetry).toHaveBeenCalledTimes(1);
    expect(admission.releases).toHaveLength(1);
    expect(admission.releases[0]).toMatchObject({ success: false, status: 429 });
    expect(admission.waitForRetry.mock.calls[0]?.[0]).toMatchObject({
      requestId: 'model-admission-openai',
      rootRunId: 'root-model-admission-openai',
      priority: 'foreground',
      attempt: 0,
      status: 429,
    });
    while (!(await iterator.next()).done) {
      // Drain the provider stream so the successful lease can be released.
    }
    expect(admission.releases).toHaveLength(2);
    expect(admission.releases[1]).toMatchObject({ success: true, status: 200 });
    expect(traces.some((event) => event.category === 'scheduler')).toBe(true);
    expect(JSON.stringify(traces)).not.toContain('must-not-appear-in-trace');
    vi.unstubAllGlobals();
  });

  it('preserves stable admission errors without contacting the provider', async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);
    const admission = admissionHarness({
      acquireError: Object.assign(new Error('queue full'), {
        name: 'ModelAdmissionError',
        code: 'AGENT_MODEL_QUEUE_FULL',
        source: 'scheduler',
        retryable: false,
      }),
    });
    const adapter = createOpenAICompatibleModelAdapter({
      baseURL: 'https://example.test/v1',
      model: 'model-a',
      admission: admission.controller,
    });
    const events = [];
    for await (const event of adapter.stream({
      system: 'system',
      messages: [],
      tools: [],
      trace: modelTrace('model-admission-error'),
    })) {
      events.push(event);
    }

    expect(fetchMock).not.toHaveBeenCalled();
    expect(events.at(-1)).toMatchObject({
      type: 'error',
      error: {
        code: 'AGENT_MODEL_QUEUE_FULL',
        source: 'scheduler',
        retryable: false,
      },
      diagnostics: {
        transportEnd: 'http_error',
        protocolOutcome: 'provider_failed',
      },
    });
    vi.unstubAllGlobals();
  });

  it('never transparently retries after an OpenAI stream has produced a frame', async () => {
    const encoder = new TextEncoder();
    let pull = 0;
    const body = new ReadableStream<Uint8Array>({
      pull(controller) {
        if (pull++ === 0) {
          controller.enqueue(
            encoder.encode('data: {"choices":[{"delta":{"content":"partial"}}]}\n\n'),
          );
          return;
        }
        controller.error(new Error('connection reset after first frame'));
      },
    });
    const fetchMock = vi.fn(async () => new Response(body, { status: 200 }));
    vi.stubGlobal('fetch', fetchMock);
    const admission = admissionHarness();
    const adapter = createOpenAICompatibleModelAdapter({
      baseURL: 'https://example.test/v1',
      model: 'model-a',
      maxRetries: 2,
      admission: admission.controller,
    });
    const events = [];
    for await (const event of adapter.stream({
      system: 'system',
      messages: [],
      tools: [],
      trace: modelTrace('model-admission-partial'),
    })) {
      events.push(event);
    }

    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(admission.acquire).toHaveBeenCalledTimes(1);
    expect(admission.waitForRetry).not.toHaveBeenCalled();
    expect(events.some((event) => event.type === 'text_delta' && event.text === 'partial')).toBe(
      true,
    );
    expect(events.at(-1)).toMatchObject({ type: 'error' });
    expect(admission.releases).toEqual([expect.objectContaining({ success: false, status: 200 })]);
    vi.unstubAllGlobals();
  });

  it('uses admission for the OpenAI Responses API and releases after terminal parsing', async () => {
    const body = modelStream([
      'data: {"type":"response.output_text.delta","delta":"ok"}\n\n',
      'data: {"type":"response.completed","response":{"status":"completed"}}\n\n',
      'data: [DONE]\n\n',
    ]);
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => new Response(body, { status: 200 })),
    );
    const admission = admissionHarness();
    const adapter = createOpenAICompatibleModelAdapter({
      provider: 'qwen',
      baseURL: 'https://dashscope.aliyuncs.com/compatible-mode/v1',
      model: 'qwen3.6-plus',
      webSearch: { enabled: true, mode: 'responses_web_search' },
      admission: admission.controller,
    });
    const events = [];
    for await (const event of adapter.stream({
      system: 'system',
      messages: [],
      tools: [],
      trace: modelTrace('model-admission-responses'),
    })) {
      events.push(event);
    }

    expect(admission.acquire).toHaveBeenCalledTimes(1);
    expect(admission.releases).toEqual([expect.objectContaining({ success: true, status: 200 })]);
    expect(events.at(-1)).toMatchObject({ type: 'message_stop' });
    vi.unstubAllGlobals();
  });

  it('uses the same admission controller for Anthropic streams', async () => {
    const body = modelStream([
      'data: {"type":"message_start","message":{"id":"msg_1"}}\n\n',
      'data: {"type":"message_delta","delta":{"stop_reason":"end_turn"}}\n\n',
      'data: {"type":"message_stop"}\n\n',
    ]);
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => new Response(body, { status: 200 })),
    );
    const admission = admissionHarness();
    const adapter = createAnthropicCompatibleModelAdapter({
      provider: 'anthropic',
      baseURL: 'https://api.anthropic.com',
      model: 'claude-sonnet-4-6',
      admission: admission.controller,
    });
    const events = [];
    for await (const event of adapter.stream({
      system: 'system',
      messages: [],
      tools: [],
      trace: {
        ...modelTrace('model-admission-anthropic'),
        parentRunId: 'run-parent',
      },
    })) {
      events.push(event);
    }

    expect(admission.acquire).toHaveBeenCalledWith(
      expect.objectContaining({
        requestId: 'model-admission-anthropic',
        rootRunId: 'root-model-admission-anthropic',
        priority: 'background',
      }),
    );
    expect(admission.releases).toEqual([expect.objectContaining({ success: true, status: 200 })]);
    expect(events.at(-1)).toMatchObject({ type: 'message_stop', stopReason: 'end_turn' });
    vi.unstubAllGlobals();
  });
});

function modelStream(chunks: string[]): ReadableStream<Uint8Array> {
  return new ReadableStream<Uint8Array>({
    start(controller) {
      const encoder = new TextEncoder();
      for (const chunk of chunks) controller.enqueue(encoder.encode(chunk));
      controller.close();
    },
  });
}

function modelTrace(modelRequestId: string) {
  return {
    traceId: `trace-${modelRequestId}`,
    runId: `run-${modelRequestId}`,
    rootRunId: `root-${modelRequestId}`,
    modelRequestId,
  };
}

function admissionHarness(options: { acquireError?: Error } = {}) {
  const releases: ModelAdmissionReleaseOutcome[] = [];
  const acquire = vi.fn<ModelAdmissionController['acquire']>(async (request) => {
    void request;
    if (options.acquireError) throw options.acquireError;
    return {
      poolId: 'model_pool_test',
      endpointKind: 'remote',
      queueWaitMs: 0,
      active: 1,
      limit: 2,
      release(outcome: ModelAdmissionReleaseOutcome) {
        releases.push(outcome);
      },
    };
  });
  const waitForRetry = vi.fn<ModelAdmissionController['waitForRetry']>(
    async (request: ModelRetryAdmissionRequest) => ({
      delayMs: Number(request.headers?.get('retry-after') ?? 0) * 1_000,
      retryAfterMs: Number(request.headers?.get('retry-after') ?? 0) * 1_000,
      dimension: 'requests',
      poolId: 'model_pool_test',
      limit: 1,
      retryBudgetRemaining: 5,
      retryWaitRemainingMs: 87_000,
    }),
  );
  return {
    controller: { acquire, waitForRetry } satisfies ModelAdmissionController,
    acquire,
    waitForRetry,
    releases,
  };
}
