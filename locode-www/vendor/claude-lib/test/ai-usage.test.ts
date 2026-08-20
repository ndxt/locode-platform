import { describe, expect, it, vi } from 'vitest';
import type { ModelStreamEvent } from '../packages/core/src/adapters/types.js';
import {
  calculateAiRequestCost,
  createProxyModelAdapter,
  normalizeModelUsage,
  summarizeAiUsage,
  type ClaudeWebDatabase,
  type WebAiRequestLogRecord,
} from '../packages/web/src/index.js';

describe('AI usage logs', () => {
  it('writes successful streaming model request logs', async () => {
    const db = testDb('success');
    const fetchMock = vi.spyOn(globalThis, 'fetch').mockResolvedValue(
      modelResponse([
        { type: 'message_start', messageId: 'msg_1' },
        { type: 'text_delta', text: 'hello' },
        {
          type: 'message_stop',
          stopReason: 'stop',
          usage: {
            prompt_tokens: 10,
            completion_tokens: 4,
            total_tokens: 14,
            prompt_tokens_details: { cached_tokens: 3 },
          },
        },
      ]),
    );
    try {
      const adapter = createProxyModelAdapter({
        endpoint: '/api/model/stream',
        provider: 'openai',
        model: 'gpt-test',
        usageLog: {
          db,
          projectId: 'project_1',
          applicationId: 'app_1',
          applicationName: '库存管理',
          userCode: 'u001',
          userName: '张三',
          sessionId: 'session_1',
          cwd: '/workspace',
          creditMultiplier: 0.2,
          pricing: {
            currency: 'CNY',
            matchedModel: 'gpt-test',
            inputMissPerMillion: 2,
            inputHitPerMillion: 0.4,
            outputPerMillion: 12,
          },
        },
      });

      const events = await collectModelEvents(
        adapter.stream(
          modelRequest({
            metadata: {
              engineId: 'pi',
              compactionCount: 2,
              contextComponents: {
                systemChars: 40,
                toolSchemaChars: 80,
                historyChars: 120,
                toolResultChars: 16,
              },
            },
          }),
        ),
      );
      expect(events.map((event) => event.type)).toEqual([
        'message_start',
        'text_delta',
        'message_stop',
      ]);

      const record = await waitForLog(db);
      expect(record).toMatchObject({
        sessionId: 'session_1',
        projectId: 'project_1',
        applicationId: 'app_1',
        applicationName: '库存管理',
        userCode: 'u001',
        userName: '张三',
        cwd: '/workspace',
        provider: 'openai',
        model: 'gpt-test',
        engineId: 'pi',
        streamed: true,
        status: 'success',
        inputTokens: 10,
        outputTokens: 4,
        inputMissTokens: 7,
        inputCacheTokens: 3,
        totalTokens: 14,
        systemPromptTokensEstimate: 10,
        toolSchemaTokensEstimate: 20,
        historyTokensEstimate: 30,
        toolResultTokensEstimate: 4,
        compactionCount: 2,
        creditMultiplier: 0.2,
        credits: 1,
        inputMissCost: 0.000014,
        inputCacheCost: 0.000001,
        outputCost: 0.000048,
        totalCost: 0.000063,
        currency: 'CNY',
        pricingMatchedModel: 'gpt-test',
        stopReason: 'stop',
      });
      expect(record.firstTokenAt).toEqual(expect.any(String));
      expect(record.durationMs).toBeGreaterThanOrEqual(0);
      expect(record.firstTokenLatencyMs).toBeGreaterThanOrEqual(0);
    } finally {
      fetchMock.mockRestore();
      await db.delete();
    }
  });

  it('writes error model request logs', async () => {
    const db = testDb('error');
    const fetchMock = vi
      .spyOn(globalThis, 'fetch')
      .mockResolvedValue(modelResponse([{ type: 'error', error: { message: 'provider failed' } }]));
    try {
      const adapter = createProxyModelAdapter({
        endpoint: '/api/model/stream',
        provider: 'deepseek',
        model: 'deepseek-test',
        usageLog: { db },
      });

      const events = await collectModelEvents(
        adapter.stream(modelRequest({ model: 'deepseek-test' })),
      );
      expect(events).toHaveLength(1);
      expect(events[0]?.type).toBe('error');

      await expect(waitForLog(db)).resolves.toMatchObject({
        provider: 'deepseek',
        model: 'deepseek-test',
        status: 'error',
        errorMessage: 'provider failed',
        totalTokens: 0,
      });
    } finally {
      fetchMock.mockRestore();
      await db.delete();
    }
  });

  it('writes aborted model request logs', async () => {
    const db = testDb('aborted');
    const fetchMock = vi.spyOn(globalThis, 'fetch').mockImplementation(async (_url, init) => {
      if ((init as RequestInit).signal?.aborted) {
        throw new DOMException('Aborted', 'AbortError');
      }
      return modelResponse([]);
    });
    try {
      const controller = new AbortController();
      controller.abort();
      const adapter = createProxyModelAdapter({
        provider: 'openai',
        model: 'gpt-test',
        usageLog: { db },
      });

      await collectModelEvents(adapter.stream(modelRequest({ signal: controller.signal })));

      await expect(waitForLog(db)).resolves.toMatchObject({
        status: 'aborted',
        errorMessage: 'Aborted',
      });
    } finally {
      fetchMock.mockRestore();
      await db.delete();
    }
  });

  it('stores zero token counts when usage is missing', async () => {
    const db = testDb('missing-usage');
    const fetchMock = vi.spyOn(globalThis, 'fetch').mockResolvedValue(
      modelResponse([
        { type: 'message_start', messageId: 'msg_1' },
        { type: 'message_stop', stopReason: 'stop' },
      ]),
    );
    try {
      const adapter = createProxyModelAdapter({
        provider: 'openai',
        model: 'gpt-test',
        usageLog: { db },
      });

      await collectModelEvents(adapter.stream(modelRequest()));

      await expect(waitForLog(db)).resolves.toMatchObject({
        status: 'success',
        inputTokens: 0,
        outputTokens: 0,
        inputCacheTokens: 0,
        totalTokens: 0,
        credits: 0,
      });
    } finally {
      fetchMock.mockRestore();
      await db.delete();
    }
  });

  it('rejects a synthetic message_stop without a provider terminal frame', async () => {
    const db = testDb('invalid-terminal');
    const fetchMock = vi.spyOn(globalThis, 'fetch').mockResolvedValue(
      modelResponse([
        {
          type: 'message_stop',
          stopReason: 'stop',
          diagnostics: {
            requestId: 'model-invalid',
            streamFormat: 'ndjson',
            transportEnd: 'eof',
            protocolOutcome: 'missing_terminal',
            bytesReceived: 10,
            transportChunkCount: 1,
            frameCount: 1,
            malformedFrameCount: 0,
            sawProtocolTerminal: false,
          },
        },
      ]),
    );
    try {
      const adapter = createProxyModelAdapter({ usageLog: { db } });
      const events = await collectModelEvents(adapter.stream(modelRequest()));
      expect(events).toHaveLength(1);
      expect(events[0]?.type).toBe('error');
      expect(events[0]?.type === 'error' ? events[0].error : undefined).toMatchObject({
        code: 'MODEL_STREAM_INCOMPLETE',
      });
      await expect(waitForLog(db)).resolves.toMatchObject({
        status: 'incomplete',
        terminalObserved: false,
        protocolOutcome: 'missing_terminal',
      });
    } finally {
      fetchMock.mockRestore();
      await db.delete();
    }
  });

  it('distinguishes AbortSignal timeouts from user cancellation', async () => {
    const db = testDb('timeout');
    const fetchMock = vi.spyOn(globalThis, 'fetch').mockImplementation(async (_url, init) => {
      throw (init as RequestInit).signal?.reason ?? new Error('timed out');
    });
    try {
      const controller = new AbortController();
      controller.abort(new DOMException('Timed out', 'TimeoutError'));
      const adapter = createProxyModelAdapter({ usageLog: { db } });
      await collectModelEvents(adapter.stream(modelRequest({ signal: controller.signal })));
      await expect(waitForLog(db)).resolves.toMatchObject({
        status: 'timeout',
        errorCode: 'MODEL_TIMEOUT',
        transportEnd: 'client_abort',
      });
    } finally {
      fetchMock.mockRestore();
      await db.delete();
    }
  });

  it('marks an EOF without message_stop as incomplete and preserves trace correlation', async () => {
    const db = testDb('incomplete');
    const fetchMock = vi.spyOn(globalThis, 'fetch').mockResolvedValue(
      modelResponse([
        { type: 'message_start', messageId: 'msg_1' },
        { type: 'text_delta', text: 'partial answer' },
      ]),
    );
    try {
      const adapter = createProxyModelAdapter({
        provider: 'openai',
        model: 'local-small-model',
        usageLog: { db },
      });
      const events = await collectModelEvents(
        adapter.stream(
          modelRequest({
            trace: {
              traceId: 'trace_local',
              runId: 'run_local',
              rootRunId: 'run_local',
              turnId: 'turn_local',
              agentId: 'main',
              level: 'metadata',
            },
          }),
        ),
      );

      expect(events.map((event) => event.type)).toEqual(['message_start', 'text_delta', 'error']);
      const error = events.at(-1);
      expect(error?.type === 'error' ? error.error : undefined).toMatchObject({
        code: 'MODEL_STREAM_INCOMPLETE',
        source: 'protocol',
        retryable: true,
      });
      await expect(waitForLog(db)).resolves.toMatchObject({
        traceId: 'trace_local',
        runId: 'run_local',
        turnId: 'turn_local',
        agentId: 'main',
        status: 'incomplete',
        errorCode: 'MODEL_STREAM_INCOMPLETE',
        transportEnd: 'eof',
        protocolOutcome: 'missing_terminal',
        terminalObserved: false,
      });
      const headers = new Headers(fetchMock.mock.calls[0]?.[1]?.headers);
      expect(headers.get('x-locode-agent-trace-id')).toBe('trace_local');
      expect(headers.get('x-locode-agent-run-id')).toBe('run_local');
      expect(headers.get('x-locode-model-request-id')).toMatch(/^model_/);
      expect(headers.get('x-locode-agent-trace-level')).toBe('metadata');
    } finally {
      fetchMock.mockRestore();
      await db.delete();
    }
  });

  it('restores structured proxy errors and rejects unsupported stream content types', async () => {
    const db = testDb('unsupported-format');
    const fetchMock = vi
      .spyOn(globalThis, 'fetch')
      .mockResolvedValue(new Response('{}', { headers: { 'content-type': 'application/json' } }));
    try {
      const adapter = createProxyModelAdapter({ usageLog: { db } });
      const events = await collectModelEvents(adapter.stream(modelRequest()));
      expect(events).toHaveLength(1);
      expect(events[0]?.type === 'error' ? events[0].error : undefined).toMatchObject({
        code: 'UNSUPPORTED_STREAM_FORMAT',
      });
      await expect(waitForLog(db)).resolves.toMatchObject({
        status: 'error',
        errorCode: 'UNSUPPORTED_STREAM_FORMAT',
        transportEnd: 'parse_error',
      });
    } finally {
      fetchMock.mockRestore();
      await db.delete();
    }
  });

  it('does not guess a stream format when content-type is missing', async () => {
    const fetchMock = vi.spyOn(globalThis, 'fetch').mockResolvedValue(new Response('{}'));
    try {
      const adapter = createProxyModelAdapter();
      const events = await collectModelEvents(adapter.stream(modelRequest()));
      expect(events).toHaveLength(1);
      expect(events[0]?.type === 'error' ? events[0].error : undefined).toMatchObject({
        code: 'UNSUPPORTED_STREAM_FORMAT',
      });
    } finally {
      fetchMock.mockRestore();
    }
  });

  it('parses CRLF NDJSON and a final frame without a newline', async () => {
    const db = testDb('crlf-tail');
    const encoder = new TextEncoder();
    const body = [
      JSON.stringify({ type: 'text_delta', text: 'hello' }),
      JSON.stringify({ type: 'message_stop', stopReason: 'stop' }),
    ].join('\r\n');
    const fetchMock = vi.spyOn(globalThis, 'fetch').mockResolvedValue(
      new Response(
        new ReadableStream({
          start(controller) {
            controller.enqueue(encoder.encode(body));
            controller.close();
          },
        }),
        { headers: { 'content-type': 'application/x-ndjson; charset=utf-8' } },
      ),
    );
    try {
      const adapter = createProxyModelAdapter({ usageLog: { db } });
      const events = await collectModelEvents(adapter.stream(modelRequest()));
      expect(events.map((event) => event.type)).toEqual(['text_delta', 'message_stop']);
      await expect(waitForLog(db)).resolves.toMatchObject({
        status: 'success',
        terminalObserved: true,
        protocolOutcome: 'completed',
      });
    } finally {
      fetchMock.mockRestore();
      await db.delete();
    }
  });

  it('parses CRLF SSE but does not treat [DONE] as a protocol terminal', async () => {
    const encoder = new TextEncoder();
    const body = [
      `data: ${JSON.stringify({ type: 'text_delta', text: 'partial SSE answer' })}`,
      'data: [DONE]',
      '',
    ].join('\r\n\r\n');
    const fetchMock = vi.spyOn(globalThis, 'fetch').mockResolvedValue(
      new Response(
        new ReadableStream({
          start(controller) {
            controller.enqueue(encoder.encode(body));
            controller.close();
          },
        }),
        { headers: { 'content-type': 'text/event-stream; charset=utf-8' } },
      ),
    );
    try {
      const adapter = createProxyModelAdapter();
      const events = await collectModelEvents(adapter.stream(modelRequest()));
      expect(events.map((event) => event.type)).toEqual(['text_delta', 'error']);
      expect(events.at(-1)?.type === 'error' ? events.at(-1)?.error : undefined).toMatchObject({
        code: 'MODEL_STREAM_INCOMPLETE',
      });
    } finally {
      fetchMock.mockRestore();
    }
  });

  it('summarizes usage by time bucket and provider model', async () => {
    const db = testDb('summary');
    try {
      await db.aiRequestLogs.bulkPut([
        logRecord({
          id: 'r1',
          provider: 'openai',
          model: 'gpt-a',
          startedAt: '2026-05-01T08:00:00.000Z',
          status: 'success',
          inputTokens: 10,
          outputTokens: 5,
          inputCacheTokens: 2,
          totalTokens: 15,
          credits: 15,
          durationMs: 100,
          firstTokenLatencyMs: 20,
        }),
        logRecord({
          id: 'r2',
          provider: 'openai',
          model: 'gpt-a',
          startedAt: '2026-05-01T09:00:00.000Z',
          status: 'error',
          inputTokens: 7,
          outputTokens: 0,
          totalTokens: 7,
          credits: 7,
          durationMs: 40,
        }),
        logRecord({
          id: 'r3',
          provider: 'deepseek',
          model: 'deepseek-a',
          startedAt: '2026-06-02T08:00:00.000Z',
          status: 'aborted',
          inputTokens: 3,
          totalTokens: 3,
          credits: 3,
          durationMs: 10,
        }),
      ]);

      await expect(
        summarizeAiUsage(db, {
          range: {
            start: '2026-05-01T00:00:00.000Z',
            end: '2026-05-31T23:59:59.999Z',
          },
          bucket: 'day',
          groupBy: ['providerModel'],
        }),
      ).resolves.toEqual([
        expect.objectContaining({
          bucketKey: '2026-05-01',
          provider: 'openai',
          model: 'gpt-a',
          requestCount: 2,
          successCount: 1,
          errorCount: 1,
          abortedCount: 0,
          inputTokens: 17,
          outputTokens: 5,
          inputCacheTokens: 2,
          totalTokens: 22,
          credits: 2,
          durationMs: 140,
          avgDurationMs: 70,
          avgFirstTokenLatencyMs: 20,
        }),
      ]);

      await expect(
        summarizeAiUsage(db, {
          bucket: 'month',
          groupBy: ['providerModel'],
        }),
      ).resolves.toEqual([
        expect.objectContaining({ bucketKey: '2026-05', provider: 'openai', requestCount: 2 }),
        expect.objectContaining({ bucketKey: '2026-06', provider: 'deepseek', requestCount: 1 }),
      ]);

      await expect(
        summarizeAiUsage(db, {
          bucket: 'none',
          groupBy: ['model'],
        }),
      ).resolves.toEqual([
        expect.objectContaining({ model: 'deepseek-a', requestCount: 1, totalTokens: 3 }),
        expect.objectContaining({ model: 'gpt-a', requestCount: 2, totalTokens: 22 }),
      ]);
    } finally {
      await db.delete();
    }
  });

  it('normalizes common cache token usage shapes', () => {
    expect(
      normalizeModelUsage({
        input_tokens: 8,
        output_tokens: 3,
        input_token_details: { cache_read: 4 },
      }),
    ).toEqual({
      inputTokens: 8,
      outputTokens: 3,
      inputCacheTokens: 4,
      totalTokens: 11,
    });
  });

  it('calculates model costs from cache, non-cache, output, and pricing tiers', () => {
    expect(
      calculateAiRequestCost(
        {
          inputTokens: 300000,
          inputCacheTokens: 100000,
          outputTokens: 50000,
        },
        {
          currency: 'CNY',
          matchedModel: 'qwen3.6-plus',
          tiers: [
            {
              maxInputTokens: 256000,
              inputMissPerMillion: 2,
              inputHitPerMillion: 0.4,
              outputPerMillion: 12,
            },
            {
              maxInputTokens: 1000000,
              inputMissPerMillion: 8,
              inputHitPerMillion: 1.6,
              outputPerMillion: 48,
            },
          ],
        },
      ),
    ).toEqual({
      inputMissTokens: 200000,
      inputMissCost: 1.6,
      inputCacheCost: 0.16,
      outputCost: 2.4,
      totalCost: 4.16,
      currency: 'CNY',
      pricingMatchedModel: 'qwen3.6-plus',
    });

    expect(
      calculateAiRequestCost(
        {
          inputTokens: 10,
          inputCacheTokens: 0,
          outputTokens: 1,
        },
        undefined,
      ),
    ).toBeUndefined();
  });
});

function testDb(): ClaudeWebDatabase {
  const records: WebAiRequestLogRecord[] = [];
  return {
    aiRequestLogs: {
      async put(record: WebAiRequestLogRecord) {
        const existing = records.findIndex((item) => item.id === record.id);
        if (existing === -1) records.push(record);
        else records[existing] = record;
        return record.id;
      },
      async bulkPut(nextRecords: WebAiRequestLogRecord[]) {
        for (const record of nextRecords) {
          const existing = records.findIndex((item) => item.id === record.id);
          if (existing === -1) records.push(record);
          else records[existing] = record;
        }
        return nextRecords.at(-1)?.id;
      },
      async toArray() {
        return records.map((record) => ({ ...record }));
      },
    },
    async delete() {},
  } as unknown as ClaudeWebDatabase;
}

function modelRequest(patch: Record<string, unknown> = {}) {
  return {
    model: 'gpt-test',
    system: '',
    messages: [],
    tools: [],
    ...patch,
  } as Parameters<ReturnType<typeof createProxyModelAdapter>['stream']>[0];
}

async function collectModelEvents(
  iterable: AsyncIterable<ModelStreamEvent>,
): Promise<ModelStreamEvent[]> {
  const events: ModelStreamEvent[] = [];
  for await (const event of iterable) events.push(event);
  return events;
}

function modelResponse(events: unknown[]): Response {
  const encoder = new TextEncoder();
  return new Response(
    new ReadableStream({
      start(controller) {
        for (const event of events) {
          controller.enqueue(encoder.encode(`${JSON.stringify(event)}\n`));
        }
        controller.close();
      },
    }),
    { headers: { 'content-type': 'application/x-ndjson' } },
  );
}

async function waitForLog(db: ClaudeWebDatabase): Promise<WebAiRequestLogRecord> {
  const started = Date.now();
  while (Date.now() - started < 500) {
    const logs = await db.aiRequestLogs.toArray();
    if (logs[0]) return logs[0];
    await new Promise((resolve) => setTimeout(resolve, 5));
  }
  throw new Error('Timed out waiting for AI usage log');
}

function logRecord(patch: Partial<WebAiRequestLogRecord>): WebAiRequestLogRecord {
  return {
    id: 'record',
    startedAt: '2026-05-01T08:00:00.000Z',
    endedAt: '2026-05-01T08:00:01.000Z',
    durationMs: 0,
    streamed: false,
    status: 'success',
    inputTokens: 0,
    outputTokens: 0,
    inputCacheTokens: 0,
    totalTokens: 0,
    creditMultiplier: 1,
    credits: 0,
    ...patch,
  };
}
