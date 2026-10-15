import 'fake-indexeddb/auto';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createLocodeRuntimeHost } from '../packages/locode-bridge/src/runtimeHost.js';
import { createMemoryWorkspaceAdapter } from './browserHarness.js';

// Use the isolated proxy source without rebuilding the shared active workspace's dist.
vi.mock('@local/claude-code-agent-web', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@local/claude-code-agent-web')>()),
  createProxyModelAdapter: (await import('../packages/web/src/proxyModel.js'))
    .createProxyModelAdapter,
}));

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('Locode IDE network waiting stays in the original engine run', () => {
  it.each(['claude', 'pi'] as const)(
    '%s enables the shared policy and forwards retry/resume without another user send',
    async (engineId) => {
      const fixture = modelStreamFixture();
      const host = await createHost(engineId);
      const events = [];
      try {
        for await (const event of host.session.send('Answer once after the network recovers.')) {
          events.push(event);
          if (event.type === 'scheduler_status' && event.phase === 'retrying') fixture.resume();
        }
        expect(fixture.requests).toHaveLength(1);
        expect(fixture.requests[0]?.request.networkRetryPolicy).toBe('continuous-5-10-20');
        expect(events.filter((event) => event.type === 'scheduler_status')).toEqual(
          expect.arrayContaining([
            expect.objectContaining({
              phase: 'retrying',
              retryReason: 'network',
              requestId: 'same-model-request',
              attempt: 1,
            }),
            expect.objectContaining({ phase: 'resumed', requestId: 'same-model-request' }),
          ]),
        );
        const messages = await host.session.getMessages();
        expect(messages.filter((message) => message.role === 'user')).toHaveLength(1);
        expect(messages.filter((message) => message.role === 'assistant').at(-1)?.content).toBe(
          'Recovered once.',
        );
        expect(events.at(-1)).toMatchObject({ type: 'result', isError: false });
      } finally {
        await host.dispose();
        await host.db.delete();
      }
    },
  );

  it.each(['claude', 'pi'] as const)(
    '%s Stop aborts the original proxy signal while waiting and sends no continuation',
    async (engineId) => {
      const fixture = modelStreamFixture();
      const host = await createHost(engineId);
      const events = [];
      try {
        for await (const event of host.session.send('Wait for a model response.')) {
          events.push(event);
          if (event.type === 'scheduler_status' && event.phase === 'retrying') {
            host.session.interrupt('Stopped by user.');
          }
        }
        expect(fixture.requests).toHaveLength(1);
        expect(fixture.signal()?.aborted).toBe(true);
        // Max's existing no-output cancellation terminates with `error`; Mini uses `aborted`.
        // The shared contract here is cancellation of the original signal with no resend.
        expect(events.at(-1)).toMatchObject({ type: 'result', isError: true });
        expect(events.some((event) => event.type === 'tool_use_start')).toBe(false);
        expect(events.some((event) => event.type === 'tool_result')).toBe(false);
        const messages = await host.session.getMessages();
        expect(
          messages.filter((message) => message.role === 'user').map((message) => message.content),
        ).toEqual(['Wait for a model response.']);
        expect(events.some((event) => event.type === 'permission_resolved')).toBe(false);
      } finally {
        await host.dispose();
        await host.db.delete();
      }
    },
  );
});

function createHost(engineId: 'claude' | 'pi') {
  const projectId = `network-host-${crypto.randomUUID()}`;
  return createLocodeRuntimeHost({
    projectId,
    engineId,
    provider: 'openai',
    model: 'fixture-model',
    traceLevel: 'off',
    workspace: createMemoryWorkspaceAdapter() as never,
    locodeContext: { applicationId: projectId, topUnit: 'tenant', userCode: 'developer' },
  });
}

function modelStreamFixture() {
  const encoder = new TextEncoder();
  const requests: Array<{ request: { networkRetryPolicy?: string } }> = [];
  let stream: ReadableStreamDefaultController<Uint8Array> | undefined;
  let signal: AbortSignal | undefined;
  const enqueue = (event: unknown) => stream!.enqueue(encoder.encode(`${JSON.stringify(event)}\n`));
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: RequestInfo | URL, init?: RequestInit) => {
      if (!String(url).includes('/model/stream')) {
        return Response.json({ level: 'off', maxLevel: 'off' });
      }
      requests.push(JSON.parse(String(init?.body)));
      signal = init?.signal ?? undefined;
      const body = new ReadableStream<Uint8Array>({
        start(controller) {
          stream = controller;
          signal?.addEventListener(
            'abort',
            () => controller.error(new DOMException('Stopped by user.', 'AbortError')),
            { once: true },
          );
          enqueue({
            type: 'scheduler_status',
            phase: 'retrying',
            state: 'queued',
            retryReason: 'network',
            requestId: 'same-model-request',
            attempt: 1,
            retryAt: new Date(Date.now() + 5_000).toISOString(),
            errorCode: 'MODEL_NETWORK_ERROR',
          });
        },
      });
      return new Response(body, { headers: { 'content-type': 'application/x-ndjson' } });
    }),
  );
  return {
    requests,
    signal: () => signal,
    resume() {
      enqueue({
        type: 'scheduler_status',
        phase: 'resumed',
        state: 'running',
        retryReason: 'network',
        requestId: 'same-model-request',
        attempt: 1,
      });
      enqueue({ type: 'message_start', messageId: 'recovered-assistant' });
      enqueue({ type: 'text_delta', text: 'Recovered once.' });
      enqueue({ type: 'message_stop', stopReason: 'end_turn' });
      stream!.close();
    },
  };
}
