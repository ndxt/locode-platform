import { afterEach, describe, expect, it, vi } from 'vitest';
import { createProxyModelAdapter } from '../packages/web/src/proxyModel.js';
import { createOpenAICompatibleModelAdapter } from '../packages/core/src/adapters/model.js';
import { createAnthropicCompatibleModelAdapter } from '../packages/core/src/adapters/anthropicModel.js';
import type { ModelRequest, ModelStreamEvent } from '../packages/core/src/adapters/types.js';
import { SubagentCoordinator } from '../packages/core/src/runtime/SubagentCoordinator.js';
import { summarizeSubagentRuns } from '../packages/core/src/protocol/subagents.js';

const policy = 'continuous-5-10-20' as const;
const request = (signal?: AbortSignal): ModelRequest => ({
  system: '',
  messages: [{ id: 'user-1', role: 'user', content: 'Continue the reviewed task.' }],
  tools: [],
  signal,
  trace: {
    traceId: 'trace-network',
    runId: 'run-network',
    rootRunId: 'run-network',
    sessionId: 'session-network',
    modelRequestId: 'model-network',
  },
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe('IDE model connection retries', () => {
  it('waits 5s, 10s and repeated 20s in one request without exposing failed handshakes', async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-10-15T00:00:00Z'));
    const fetch = vi
      .fn()
      .mockRejectedValueOnce(new TypeError('fetch failed'))
      .mockResolvedValueOnce(frames([{ type: 'message_start', messageId: 'empty' }]))
      .mockRejectedValueOnce(new TypeError('fetch failed'))
      .mockRejectedValueOnce(new TypeError('fetch failed'))
      .mockResolvedValueOnce(success());
    vi.stubGlobal('fetch', fetch);
    const events: ModelStreamEvent[] = [];
    const done = collect(
      createProxyModelAdapter({ networkRetryPolicy: policy }).stream(request()),
      events,
    );
    await vi.advanceTimersByTimeAsync(0);
    for (const [index, delay] of [5000, 10000, 20000, 20000].entries()) {
      const waiting = events.filter(
        (event) => event.type === 'scheduler_status' && event.phase === 'retrying',
      );
      expect(waiting.at(-1)).toMatchObject({
        retryReason: 'network',
        requestId: 'model-network',
        attempt: index + 1,
        retryAt: new Date(Date.now() + delay).toISOString(),
      });
      expect(fetch).toHaveBeenCalledTimes(index + 1);
      await vi.advanceTimersByTimeAsync(delay - 1);
      expect(fetch).toHaveBeenCalledTimes(index + 1);
      await vi.advanceTimersByTimeAsync(1);
    }
    await done;
    expect(fetch).toHaveBeenCalledTimes(5);
    expect(events.filter((event) => event.type === 'message_start')).toEqual([
      { type: 'message_start', messageId: 'completed' },
    ]);
    expect(events.filter((event) => event.type === 'error')).toEqual([]);
    expect(events.filter((event) => event.type === 'text_delta')).toEqual([
      { type: 'text_delta', text: 'Done' },
    ]);
    for (const [, options] of fetch.mock.calls) {
      const body = JSON.parse(options.body);
      expect(body.request.networkRetryPolicy).toBe(policy);
      expect(body.request.trace.runId).toBe('run-network');
      expect(body.request.trace.modelRequestId).toBe('model-network');
      expect(body.request.messages).toEqual(request().messages);
    }
    expect(
      events.filter((event) => event.type === 'scheduler_status' && event.phase === 'resumed'),
    ).toHaveLength(4);
    expect(
      events.filter((event) => event.type === 'scheduler_status' && event.phase === 'resumed'),
    ).toEqual(Array(4).fill(expect.objectContaining({ state: 'running' })));
  });

  it('cancels the wait immediately with the original signal and never dispatches another request', async () => {
    vi.useFakeTimers();
    const controller = new AbortController();
    const fetch = vi.fn().mockRejectedValue(new TypeError('fetch failed'));
    vi.stubGlobal('fetch', fetch);
    const events: ModelStreamEvent[] = [];
    const done = collect(
      createProxyModelAdapter({ networkRetryPolicy: policy }).stream(request(controller.signal)),
      events,
    );
    await vi.advanceTimersByTimeAsync(0);
    expect(events.at(-1)).toMatchObject({ phase: 'retrying', requestId: 'model-network' });
    controller.abort('Stopped by user');
    await done;
    expect(events.at(-2)).toMatchObject({
      phase: 'failed',
      retryReason: 'network',
      requestId: 'model-network',
    });
    expect(events.at(-1)).toMatchObject({
      type: 'error',
      error: { code: 'CLIENT_ABORTED', retryable: false },
    });
    await vi.advanceTimersByTimeAsync(60000);
    expect(fetch).toHaveBeenCalledOnce();
    expect(vi.getTimerCount()).toBe(0);
  });

  it('starts the five-second schedule again for the next logical model request', async () => {
    vi.useFakeTimers();
    const fetch = vi
      .fn()
      .mockRejectedValueOnce(new TypeError('fetch failed'))
      .mockResolvedValueOnce(success())
      .mockRejectedValueOnce(new TypeError('fetch failed'))
      .mockResolvedValueOnce(success());
    vi.stubGlobal('fetch', fetch);
    const adapter = createProxyModelAdapter({ networkRetryPolicy: policy });
    for (const requestId of ['request-one', 'request-two']) {
      const input = request();
      input.trace!.modelRequestId = requestId;
      const events: ModelStreamEvent[] = [];
      const done = collect(adapter.stream(input), events);
      await vi.advanceTimersByTimeAsync(0);
      expect(events.at(-1)).toMatchObject({
        type: 'scheduler_status',
        phase: 'retrying',
        requestId,
        attempt: 1,
        retryAt: new Date(Date.now() + 5000).toISOString(),
      });
      await vi.advanceTimersByTimeAsync(5000);
      await done;
      expect(events.at(-1)).toMatchObject({ type: 'message_stop' });
    }
    expect(fetch).toHaveBeenCalledTimes(4);
  });

  it.each([401, 403, 400, 429, 503])(
    'does not turn HTTP %s into an endless network retry',
    async (status) => {
      const fetch = vi
        .fn()
        .mockResolvedValue(new Response('Rejected', { status, headers: { 'retry-after': '1' } }));
      vi.stubGlobal('fetch', fetch);
      const events = await collect(
        createProxyModelAdapter({ networkRetryPolicy: policy }).stream(request()),
      );
      expect(fetch).toHaveBeenCalledOnce();
      expect(events.at(-1)).toMatchObject({
        type: 'error',
        error: { code: `MODEL_PROXY_HTTP_${status}` },
      });
      expect(
        events.some(
          (event) => event.type === 'scheduler_status' && event.retryReason === 'network',
        ),
      ).toBe(false);
    },
  );

  it.each<ModelStreamEvent>([
    { type: 'text_delta', text: 'Partial output' },
    { type: 'thinking_delta', text: 'Partial thought' },
    {
      type: 'tool_use_delta',
      index: 0,
      toolUseId: 'write-1',
      name: 'Write',
      inputDelta: '{"path":',
    },
    { type: 'web_search_start', webSearchId: 'search-1', query: 'verify' },
  ])('preserves the incomplete terminal after semantic $type without replay', async (semantic) => {
    const fetch = vi
      .fn()
      .mockResolvedValue(frames([{ type: 'message_start', messageId: 'partial' }, semantic]));
    vi.stubGlobal('fetch', fetch);
    const events = await collect(
      createProxyModelAdapter({ networkRetryPolicy: policy }).stream(request()),
    );
    expect(fetch).toHaveBeenCalledOnce();
    expect(events).toContainEqual(semantic);
    expect(events.at(-1)).toMatchObject({
      type: 'error',
      error: { code: 'MODEL_STREAM_INCOMPLETE' },
    });
    expect(
      events.some((event) => event.type === 'scheduler_status' && event.retryReason === 'network'),
    ).toBe(false);
  });

  it('does not retry provider/schema failures even when an error claims it is retryable', async () => {
    const fetch = vi.fn().mockResolvedValue(
      frames([
        {
          type: 'error',
          error: {
            code: 'MODEL_MALFORMED_TOOL_CALL',
            source: 'protocol',
            retryable: true,
            diagnostics: {
              requestId: 'model-network',
              transportEnd: 'parse_error',
              protocolOutcome: 'malformed_tool_json',
              sawProtocolTerminal: false,
              bytesReceived: 0,
              transportChunkCount: 0,
              frameCount: 0,
              malformedFrameCount: 1,
            },
          },
        },
      ] as ModelStreamEvent[]),
    );
    vi.stubGlobal('fetch', fetch);
    const events = await collect(
      createProxyModelAdapter({ networkRetryPolicy: policy }).stream(request()),
    );
    expect(fetch).toHaveBeenCalledOnce();
    expect(events.at(-1)).toMatchObject({
      type: 'error',
      error: { code: 'MODEL_MALFORMED_TOOL_CALL' },
    });
  });

  it('keeps ordinary adapters on the original nonpersistent policy', async () => {
    const fetch = vi.fn().mockRejectedValue(new TypeError('fetch failed'));
    vi.stubGlobal('fetch', fetch);
    const events = await collect(createProxyModelAdapter().stream(request()));
    expect(fetch).toHaveBeenCalledOnce();
    expect(events.at(-1)).toMatchObject({ type: 'error' });
  });
});

describe('subagent network retry status', () => {
  it.each(['resumed', 'failed', 'released'] as const)(
    'preserves the wait identity and clears it on %s without calling it capacity wait',
    async (phase) => {
      const coordinator = new SubagentCoordinator();
      const handle = coordinator.start(
        {
          traceId: 'trace-network',
          rootRunId: 'root-network',
          agentType: 'verify',
          description: 'Review changes',
          prompt: 'Review changes',
          cwd: '/workspace',
        },
        async ({ emit, run }) => {
          emit({
            type: 'scheduler_status',
            phase: 'retrying',
            state: 'queued',
            retryReason: 'network',
            requestId: 'child-request',
            attempt: 1,
            retryAt: '2026-10-15T00:00:05Z',
          });
          expect(coordinator.list()[0]).toMatchObject({
            state: 'queued',
            retryReason: 'network',
            schedulerRequestId: 'child-request',
            retryAt: '2026-10-15T00:00:05Z',
            currentActivity: 'Network retry waiting until 2026-10-15T00:00:05Z',
          });
          expect(summarizeSubagentRuns(coordinator.list())[0]).toMatchObject({
            retryReason: 'network',
            schedulerRequestId: 'child-request',
          });
          emit({
            type: 'scheduler_status',
            phase,
            state: 'running',
            retryReason: 'network',
            requestId: 'child-request',
          });
          const resumed = coordinator.list().find((item) => item.runId === run.runId)!;
          expect(resumed.state).toBe('running');
          expect(resumed.retryAt).toBeUndefined();
          expect(resumed.retryReason).toBeUndefined();
          expect(resumed.schedulerRequestId).toBeUndefined();
          return { status: 'completed', summary: 'Reviewed' };
        },
      );
      expect(await handle.completion).toMatchObject({ status: 'completed' });
    },
  );

  it('clears waiting metadata if the child finishes without another scheduler event', async () => {
    const coordinator = new SubagentCoordinator();
    const handle = coordinator.start(
      {
        traceId: 'trace-network',
        rootRunId: 'root-network',
        agentType: 'verify',
        description: 'Review changes',
        prompt: 'Review changes',
        cwd: '/workspace',
      },
      async ({ emit }) => {
        emit({
          type: 'scheduler_status',
          phase: 'retrying',
          state: 'queued',
          retryReason: 'network',
          requestId: 'child-request',
          retryAt: '2026-10-15T00:00:05Z',
        });
        return { status: 'failed', summary: 'Stopped' };
      },
    );
    await handle.completion;
    const completed = coordinator.list()[0]!;
    expect(completed.state).toBe('failed');
    expect(completed.retryAt).toBeUndefined();
    expect(completed.retryReason).toBeUndefined();
    expect(completed.schedulerRequestId).toBeUndefined();
  });
});

for (const [name, create] of [
  ['OpenAI', createOpenAICompatibleModelAdapter],
  ['Anthropic', createAnthropicCompatibleModelAdapter],
] as const) {
  describe(`${name} upstream retry ownership`, () => {
    it('preserves provider 429 Retry-After admission for an opted-in IDE request', async () => {
      const release = vi.fn();
      const admission = {
        acquire: vi.fn(async () => ({
          poolId: 'pool',
          endpointKind: 'remote' as const,
          queueWaitMs: 0,
          active: 1,
          limit: 2,
          release,
        })),
        waitForRetry: vi.fn(async () => ({
          delayMs: 3000,
          retryAfterMs: 3000,
          poolId: 'pool',
          limit: 2,
        })),
      };
      const body =
        name === 'OpenAI'
          ? 'data: {"choices":[{"delta":{"content":"ok"},"finish_reason":"stop"}]}\n\ndata: [DONE]\n\n'
          : 'event: message_start\ndata: {"type":"message_start","message":{"id":"done","model":"test","role":"assistant","type":"message","content":[],"usage":{"input_tokens":1,"output_tokens":0}}}\n\nevent: message_delta\ndata: {"type":"message_delta","delta":{"stop_reason":"end_turn"},"usage":{"output_tokens":0}}\n\nevent: message_stop\ndata: {"type":"message_stop"}\n\n';
      const fetch = vi
        .fn()
        .mockResolvedValueOnce(
          new Response('busy', { status: 429, headers: { 'retry-after': '3' } }),
        )
        .mockResolvedValueOnce(
          new Response(body, { headers: { 'content-type': 'text/event-stream' } }),
        );
      vi.stubGlobal('fetch', fetch);
      const events = await collect(
        create({
          baseURL: 'https://model.invalid/v1',
          model: 'test',
          maxRetries: 2,
          admission,
        }).stream({ ...request(), networkRetryPolicy: policy }),
      );
      expect(fetch).toHaveBeenCalledTimes(2);
      expect(admission.waitForRetry).toHaveBeenCalledOnce();
      expect(admission.waitForRetry.mock.calls[0]?.[0]).toMatchObject({ status: 429 });
      expect(admission.waitForRetry.mock.calls[0]?.[0].headers?.get('retry-after')).toBe('3');
      expect(events.at(-1)).toMatchObject({ type: 'message_stop' });
    });

    it('lets the opted-in IDE proxy own network retries without hidden repeats or model fallback', async () => {
      const fetch = vi.fn().mockRejectedValue(new TypeError('fetch failed'));
      vi.stubGlobal('fetch', fetch);
      const adapter = create({
        baseURL: 'https://model.invalid/v1',
        model: 'test',
        maxRetries: 2,
        fallbackModel: 'other',
        retryBaseDelayMs: 0,
        retryMaxDelayMs: 0,
      });
      const events = await collect(adapter.stream({ ...request(), networkRetryPolicy: policy }));
      expect(fetch).toHaveBeenCalledOnce();
      expect(events.at(-1)).toMatchObject({
        type: 'error',
        error: { code: 'MODEL_NETWORK_ERROR' },
      });
    });

    it('preserves the existing finite network retry policy for other callers', async () => {
      const fetch = vi.fn().mockRejectedValue(new TypeError('fetch failed'));
      vi.stubGlobal('fetch', fetch);
      const events = await collect(
        create({
          baseURL: 'https://model.invalid/v1',
          model: 'test',
          maxRetries: 2,
          retryBaseDelayMs: 0,
          retryMaxDelayMs: 0,
        }).stream(request()),
      );
      expect(fetch).toHaveBeenCalledTimes(3);
      expect(events.at(-1)).toMatchObject({ type: 'error' });
    });
  });
}

function frames(events: ModelStreamEvent[]): Response {
  return new Response(events.map((event) => JSON.stringify(event)).join('\n') + '\n', {
    headers: { 'content-type': 'application/x-ndjson' },
  });
}
function success(): Response {
  return frames([
    { type: 'message_start', messageId: 'completed' },
    { type: 'text_delta', text: 'Done' },
    { type: 'message_stop', stopReason: 'end_turn' },
  ]);
}
async function collect(stream: AsyncIterable<ModelStreamEvent>, events: ModelStreamEvent[] = []) {
  for await (const event of stream) events.push(event);
  return events;
}
