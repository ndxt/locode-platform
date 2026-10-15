import 'fake-indexeddb/auto';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { toolCallDiagnosticHash, type AgentTraceEvent } from '../packages/core/src/browser.js';
import {
  BoundedTraceDetailBuffer,
  ClaudeWebDatabase,
  createBrowserAgentTraceRecorder,
  createClaudeWebDatabaseV4MigrationFixture,
  createProxyModelAdapter,
  enforceAgentTraceRetention,
  exportAgentTraceBundle,
  listAgentTraceEvents,
} from '../packages/web/src/index.js';

const databases: ClaudeWebDatabase[] = [];

beforeEach(() => {
  // Retention fixtures must not expire as the machine's calendar advances.
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date('2026-08-11T12:00:00.000Z'));
});

afterEach(async () => {
  vi.useRealTimers();
  vi.restoreAllMocks();
  for (const db of databases.splice(0)) {
    db.close();
    await db.delete();
  }
});

describe('browser agent trace recorder', () => {
  it('reads a bounded trace window without materializing the event table', async () => {
    const db = createDb();
    const rows = Array.from({ length: 80 }, (_, index) => ({
      ...traceRecord(
        `event-${index}`,
        `2026-08-11T00:00:${String(index % 20).padStart(2, '0')}.000Z`,
        128,
      ),
      traceId: index % 3 === 0 ? 'other-trace' : 'trace-1',
      detail: index % 5 === 0,
    }));
    await db.agentTraceEvents.bulkPut(rows);
    const eagerRead = vi
      .spyOn(db.agentTraceEvents, 'toArray')
      .mockRejectedValue(new Error('Full-table hydration is forbidden for a bounded trace query'));
    const expected = rows
      .filter((row) => row.traceId === 'trace-1' && !row.detail)
      .sort(
        (left, right) =>
          Date.parse(right.timestamp) - Date.parse(left.timestamp) ||
          right.sourceSequence - left.sourceSequence,
      );
    const result = await listAgentTraceEvents(db, {
      traceId: 'trace-1',
      newestFirst: true,
      limit: 7,
    });
    expect(result.map((row) => row.id)).toEqual(expected.slice(0, 7).map((row) => row.id));
    expect(eagerRead).not.toHaveBeenCalled();
    const oldest = await listAgentTraceEvents(db, { traceId: 'trace-1', limit: 4 });
    expect(oldest.map((row) => row.id)).toEqual(
      expected
        .slice()
        .reverse()
        .slice(0, 4)
        .map((row) => row.id),
    );
    const detailed = await listAgentTraceEvents(db, {
      traceId: 'other-trace',
      includeDetail: true,
    });
    expect(detailed).toHaveLength(rows.filter((row) => row.traceId === 'other-trace').length);
  });

  it('clamps to the sidecar maximum and reports the effective level', async () => {
    const db = createDb();
    const effectiveLevels: string[] = [];
    const fetchMock = vi.fn(async (input: string | URL | Request, init?: RequestInit) => {
      if (String(input).endsWith('/config')) {
        return new Response(
          JSON.stringify({ enabled: true, maxLevel: 'metadata', enforceMaxLevel: true }),
          { status: 200, headers: { 'content-type': 'application/json' } },
        );
      }
      return mirrorAck(JSON.parse(String(init?.body)));
    });
    const recorder = createBrowserAgentTraceRecorder({
      db,
      level: 'detailed',
      fetchImpl: fetchMock,
      onLevelChange(level) {
        effectiveLevels.push(level);
      },
    });

    await expect(recorder.whenReady()).resolves.toBe('metadata');
    expect(effectiveLevels).toEqual(['metadata']);
    recorder.setLevel('detailed');
    expect(effectiveLevels).toEqual(['metadata', 'metadata']);
    await recorder.emit(traceEvent('agent.run.completed'));
    await expect(db.agentTraceEvents.count()).resolves.toBe(1);
    expect(fetchMock).toHaveBeenCalledTimes(2);
    await recorder.close();
  });

  it('enforces an authoritative off policy while preserving unavailable-sidecar capture', async () => {
    const enforcedDb = createDb();
    const effectiveLevels: string[] = [];
    const enforcedFetch = vi.fn().mockResolvedValue(
      new Response(
        JSON.stringify({
          enabled: false,
          apiEnabled: false,
          level: 'off',
          maxLevel: 'off',
          enforceMaxLevel: true,
        }),
        { status: 200, headers: { 'content-type': 'application/json' } },
      ),
    );
    const enforced = createBrowserAgentTraceRecorder({
      db: enforcedDb,
      level: 'detailed',
      fetchImpl: enforcedFetch,
      onLevelChange(level) {
        effectiveLevels.push(level);
      },
    });

    await expect(enforced.whenReady()).resolves.toBe('off');
    enforced.setLevel('detailed');
    expect(enforced.getLevel()).toBe('off');
    expect(effectiveLevels).toEqual(['off', 'off']);
    await enforced.emit(traceEvent('run_started'));
    await enforced.close();
    await expect(enforcedDb.agentTraceEvents.count()).resolves.toBe(0);
    expect(enforcedFetch).toHaveBeenCalledTimes(1);

    const localDb = createDb();
    const unavailableFetch = vi.fn().mockResolvedValue(new Response(null, { status: 404 }));
    const local = createBrowserAgentTraceRecorder({
      db: localDb,
      level: 'detailed',
      fetchImpl: unavailableFetch,
    });
    await expect(local.whenReady()).resolves.toBe('detailed');
    await local.emit(traceEvent('agent.run.completed', { text: 'local evidence' }));
    await local.close();
    await expect(localDb.agentTraceEvents.count()).resolves.toBe(2);
    expect(unavailableFetch).toHaveBeenCalledTimes(1);
  });

  it('creates v5 trace tables, batches metadata, and resolves a dynamic session', async () => {
    const db = createDb();
    await db.open();
    expect(db.tables.map((table) => table.name)).toEqual(
      expect.arrayContaining([
        'agentTraceRuns',
        'agentTraceEvents',
        'aiRequestLogs',
        'subagentRuns',
      ]),
    );
    let sessionId = 'session-a';
    const recorder = createBrowserAgentTraceRecorder({
      db,
      projectId: 'project-a',
      sessionId: () => sessionId,
      level: 'metadata',
      fetchImpl: sidecarDisabledFetch(),
    });
    await recorder.emit(
      traceEvent('run_started', {
        prompt: 'do not persist this prompt',
        apiKey: 'sk-test-secret-value',
        'x-api-key': 'x-api-secret',
        authToken: 'auth-secret',
        access_token: 'access-secret',
        clientSecret: 'client-secret',
        serviceCredential: 'credential-secret',
        proxyAuthorization: 'Bearer proxy-secret',
        requestCookie: 'session=secret',
      }),
    );
    sessionId = 'session-b';
    await recorder.emit(traceEvent('agent.run.completed'));
    await recorder.flush();

    const events = await listAgentTraceEvents(db, { traceId: 'trace-1' });
    expect(events).toHaveLength(2);
    expect(events[0]).toMatchObject({
      projectId: 'project-a',
      sessionId: 'session-a',
      event: 'run.run_started',
    });
    expect((events[0]?.data?.data as Record<string, unknown>).prompt).toMatchObject({
      redacted: true,
      chars: 26,
      sha256: expect.any(String),
    });
    expect((events[0]?.data?.data as Record<string, unknown>).apiKey).toBe('[REDACTED]');
    for (const key of [
      'x-api-key',
      'authToken',
      'access_token',
      'clientSecret',
      'serviceCredential',
      'proxyAuthorization',
      'requestCookie',
    ]) {
      expect((events[0]?.data?.data as Record<string, unknown>)[key]).toBe('[REDACTED]');
    }
    await expect(recorder.listRuns({ traceId: 'trace-1' })).resolves.toEqual([
      expect.objectContaining({
        runId: 'run-1',
        sessionId: 'session-b',
        status: 'completed',
        eventCount: 2,
      }),
    ]);
    await recorder.close();
  });

  it('upgrades an existing v4 database without losing sessions or request logs', async () => {
    const name = `agent-trace-v4-${crypto.randomUUID()}`;
    const legacy = createClaudeWebDatabaseV4MigrationFixture(name);
    await legacy.open();
    await legacy.table('sessions').put({
      sessionId: 'legacy-session',
      engineId: 'claude',
      visibility: 'visible',
      cwd: '/workspace',
      createdAt: '2026-08-10T00:00:00.000Z',
      updatedAt: '2026-08-10T00:00:00.000Z',
      messageCount: 1,
      messages: [],
    });
    await legacy.table('aiRequestLogs').put({
      id: 'legacy-request',
      engineId: 'claude',
      startedAt: '2026-08-10T00:00:00.000Z',
      endedAt: '2026-08-10T00:00:01.000Z',
      durationMs: 1_000,
      streamed: true,
      status: 'success',
      inputTokens: 1,
      outputTokens: 1,
      inputCacheTokens: 0,
      totalTokens: 2,
      creditMultiplier: 1,
      credits: 0,
    });
    legacy.close();

    const db = new ClaudeWebDatabase(name);
    databases.push(db);
    await db.open();

    await expect(db.sessions.get('legacy-session')).resolves.toMatchObject({
      sessionId: 'legacy-session',
    });
    await expect(db.aiRequestLogs.get('legacy-request')).resolves.toMatchObject({
      id: 'legacy-request',
      status: 'success',
    });
    expect(db.tables.map((table) => table.name)).toEqual(
      expect.arrayContaining(['agentTraceRuns', 'agentTraceEvents', 'subagentRuns']),
    );
  });

  it('flush and close wait for every already-emitted asynchronous record', async () => {
    const db = createDb();
    const recorder = createBrowserAgentTraceRecorder({
      db,
      level: 'metadata',
      batchSize: 100,
      fetchImpl: sidecarDisabledFetch(),
    });
    for (let index = 0; index < 20; index += 1) {
      void recorder.emit(traceEvent(`progress_${index}`, { text: `chunk-${index}` }, 'model'));
    }
    await recorder.flush();
    await expect(recorder.listEvents({ traceId: 'trace-1' })).resolves.toHaveLength(20);
    void recorder.emit(traceEvent('agent.run.completed'));
    await recorder.close();
    await expect(db.agentTraceEvents.count()).resolves.toBe(21);
  });

  it('shares the pending close completion so concurrent teardown cannot close storage early', async () => {
    const db = createDb();
    let release!: () => void;
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    let mirrorEntered = false,
      mirrorSettled = false;
    const fetchMock = vi.fn(async (input: string | URL | Request, init?: RequestInit) => {
      if (String(input).endsWith('/config')) {
        return new Response(JSON.stringify({ enabled: true, apiEnabled: true }));
      }
      const body = JSON.parse(String(init?.body));
      mirrorEntered = true;
      await gate;
      mirrorSettled = true;
      return mirrorAck(body);
    });
    const recorder = createBrowserAgentTraceRecorder({
      db,
      level: 'metadata',
      fetchImpl: fetchMock as typeof fetch,
      flushIntervalMs: 60_000,
    });
    await recorder.emit(traceEvent('run.progress'));
    const first = recorder.close();
    const second = recorder.close();
    expect(second).toBe(first);
    const teardownObservations: boolean[] = [];
    const teardown = Promise.all([
      first.then(() => {
        teardownObservations.push(mirrorSettled);
      }),
      second.then(() => {
        teardownObservations.push(mirrorSettled);
      }),
    ]);
    await vi.waitFor(() => expect(mirrorEntered).toBe(true));
    expect(teardownObservations).toEqual([]);
    expect(db.isOpen()).toBe(true);
    release();
    await teardown;
    expect(teardownObservations).toEqual([true, true]);
    expect(recorder.close()).toBe(first);
    await expect(db.agentTraceEvents.count()).resolves.toBe(1);
    expect(recorder.getMirrorStatus().pendingEvents).toBe(0);
  });

  it('degrades without rejecting or hanging when IndexedDB quota writes fail', async () => {
    const db = createDb();
    const quotaError = new DOMException('Injected trace quota exhaustion', 'QuotaExceededError');
    const bulkPut = vi.spyOn(db.agentTraceEvents, 'bulkPut').mockRejectedValue(quotaError);
    const errors: unknown[] = [];
    vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    const recorder = createBrowserAgentTraceRecorder({
      db,
      level: 'metadata',
      fetchImpl: sidecarDisabledFetch(),
      onError(error) {
        errors.push(error);
      },
    });

    await expect(recorder.emit(traceEvent('agent.run.completed'))).resolves.toBeUndefined();
    expect(errors).toHaveLength(1);
    expect(errors[0]).toMatchObject({
      name: 'QuotaExceededError',
      message: expect.stringContaining('Injected trace quota exhaustion'),
    });
    expect(bulkPut).toHaveBeenCalledTimes(2);
    await expect(recorder.emit(traceEvent('after_quota_degraded'))).resolves.toBeUndefined();
    await expect(recorder.flush()).resolves.toBeUndefined();
    expect(bulkPut).toHaveBeenCalledTimes(2);
    await expect(recorder.close()).resolves.toBeUndefined();
    await expect(db.agentTraceEvents.count()).resolves.toBe(0);
  });

  it('stores only stable redacted Error fields in metadata mode', async () => {
    const db = createDb();
    const recorder = createBrowserAgentTraceRecorder({
      db,
      level: 'metadata',
      fetchImpl: sidecarDisabledFetch(),
    });
    const failure = Object.assign(new Error('apiKey=super-secret stack input'), {
      code: 'LOCAL_MODEL_FAILED',
      source: 'provider',
      retryable: true,
      details: { accessToken: 'must-not-leak' },
    });
    await recorder.emit(traceEvent('agent.run.completed', { failure }));

    const [record] = await recorder.listEvents({ traceId: 'trace-1' });
    const stored = (record?.data?.data as Record<string, unknown>).failure as Record<
      string,
      unknown
    >;
    expect(stored).toEqual({
      name: 'Error',
      message: 'apiKey=[REDACTED] stack input',
      code: 'LOCAL_MODEL_FAILED',
      source: 'provider',
      retryable: true,
    });
    expect(stored).not.toHaveProperty('stack');
    expect(stored).not.toHaveProperty('details');
    await recorder.close();
  });

  it('automatically persists bounded detailed evidence for abnormal termination', async () => {
    const db = createDb();
    const fetchMock = vi.fn(async (input: string | URL | Request, init?: RequestInit) => {
      const url = String(input);
      if (url.endsWith('/config')) {
        return new Response(JSON.stringify({ enabled: true, maxLevel: 'detailed' }), {
          headers: { 'content-type': 'application/json' },
        });
      }
      return mirrorAck(JSON.parse(String(init?.body)));
    });
    const recorder = createBrowserAgentTraceRecorder({
      db,
      level: 'metadata',
      detailMaxBytes: 2_048,
      detailHeadBytes: 512,
      fetchImpl: fetchMock as typeof fetch,
    });
    await recorder.emit(
      traceEvent(
        'request_started',
        { raw: 'x'.repeat(1_500), authorization: 'Bearer secret' },
        'model',
      ),
    );
    await recorder.emit(
      traceEvent(
        'stream_incomplete',
        { transportEnd: 'eof', protocolOutcome: 'missing_terminal' },
        'model',
        'error',
      ),
    );
    await recorder.flush();

    const records = await recorder.listEvents({ traceId: 'trace-1', includeDetail: true });
    expect(records.some((record) => record.detail)).toBe(true);
    expect(records).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ event: 'model.stream_incomplete', terminal: true }),
      ]),
    );
    const detailedStart = records.find(
      (record) => record.detail && record.event === 'model.request_started',
    );
    if (detailedStart) {
      expect((detailedStart.data?.data as Record<string, unknown>).authorization).toBe(
        '[REDACTED]',
      );
    }
    const ingestCall = fetchMock.mock.calls.find(([input]) => String(input).endsWith('/events'));
    const mirrored = JSON.parse(String(ingestCall?.[1]?.body)) as {
      events: unknown[];
      detailEvents: unknown[];
    };
    expect(mirrored.events.length).toBeGreaterThan(0);
    expect(mirrored.detailEvents.length).toBeGreaterThan(0);
    await recorder.close();
  });

  it('keeps detailed success content out of the metadata stream', async () => {
    const db = createDb();
    const fetchMock = vi.fn(async (input: string | URL | Request, init?: RequestInit) => {
      if (String(input).endsWith('/config')) {
        return new Response(JSON.stringify({ enabled: true, maxLevel: 'detailed' }));
      }
      return mirrorAck(JSON.parse(String(init?.body)));
    });
    const recorder = createBrowserAgentTraceRecorder({
      db,
      level: 'detailed',
      fetchImpl: fetchMock as typeof fetch,
    });
    await recorder.emit(traceEvent('agent.run.completed', { text: 'successful full output' }));

    const ingestCall = fetchMock.mock.calls.find(([input]) => String(input).endsWith('/events'));
    const mirrored = JSON.parse(String(ingestCall?.[1]?.body)) as {
      events: Array<{ data?: Record<string, unknown> }>;
      detailEvents: Array<{ data?: Record<string, unknown> }>;
    };
    expect(mirrored.events).toHaveLength(1);
    expect(mirrored.detailEvents).toHaveLength(1);
    expect(mirrored.events[0]?.data?.text).toMatchObject({ redacted: true });
    expect(mirrored.detailEvents[0]?.data?.text).toMatchObject({
      redacted: true,
      chars: 'successful full output'.length,
      sha256: expect.any(String),
    });
    expect(JSON.stringify(mirrored.detailEvents)).not.toContain('successful full output');
    await expect(recorder.listEvents({ traceId: 'trace-1' })).resolves.toHaveLength(1);
    await expect(
      recorder.listEvents({ traceId: 'trace-1', includeDetail: true }),
    ).resolves.toHaveLength(2);
    await recorder.close();
  });

  it('keeps client aborts metadata-only even when emitted as failed errors', async () => {
    const db = createDb();
    const fetchMock = vi.fn(async (input: string | URL | Request, init?: RequestInit) => {
      if (String(input).endsWith('/config')) {
        return new Response(JSON.stringify({ enabled: true, maxLevel: 'detailed' }));
      }
      return mirrorAck(JSON.parse(String(init?.body)));
    });
    const recorder = createBrowserAgentTraceRecorder({
      db,
      level: 'metadata',
      fetchImpl: fetchMock as typeof fetch,
    });
    await recorder.emit(traceEvent('model.request.started', { raw: 'request detail' }, 'model'));
    await recorder.emit({
      ...traceEvent(
        'model.request.failed',
        {
          diagnostics: {
            transportEnd: 'client_abort',
            protocolOutcome: 'aborted',
          },
        },
        'model',
        'error',
      ),
      error: {
        name: 'AbortError',
        message: 'Stopped by user',
        code: 'MODEL_REQUEST_ABORTED',
        source: 'transport',
        retryable: false,
      },
    });

    const records = await recorder.listEvents({ traceId: 'trace-1', includeDetail: true });
    expect(records).toHaveLength(2);
    expect(records.every((record) => !record.detail)).toBe(true);
    await expect(recorder.listRuns({ traceId: 'trace-1' })).resolves.toEqual([
      expect.objectContaining({ status: 'aborted' }),
    ]);
    const ingestCalls = fetchMock.mock.calls.filter(([input]) => String(input).endsWith('/events'));
    const mirrored = ingestCalls.flatMap((call) => {
      const body = JSON.parse(String(call[1]?.body)) as { detailEvents: unknown[] };
      return body.detailEvents;
    });
    expect(mirrored).toEqual([]);
    await recorder.close();
  });

  it('promotes request, raw frame, and partial output detail after an incomplete stream', async () => {
    const db = createDb();
    const recorder = createBrowserAgentTraceRecorder({
      db,
      level: 'metadata',
      fetchImpl: sidecarDisabledFetch(),
    });
    const fetchMock = vi.spyOn(globalThis, 'fetch').mockResolvedValue(
      traceModelResponse([
        { type: 'message_start', messageId: 'message-1' },
        { type: 'text_delta', text: 'partial local answer' },
      ]),
    );
    try {
      const adapter = createProxyModelAdapter({
        provider: 'openai',
        model: 'local-small-model',
        traceRecorder: recorder,
        usageLog: { db, projectId: 'project-a' },
      });
      const events = [];
      for await (const event of adapter.stream({
        model: 'local-small-model',
        system: 'local system prompt',
        messages: [{ id: 'user-1', role: 'user', content: 'diagnose the local model' }],
        tools: [],
        trace: {
          traceId: 'trace-1',
          runId: 'run-1',
          rootRunId: 'run-1',
          modelRequestId: 'model-1',
          clientBuildId: 'abc123-2026-08-20T00:00:00.000Z',
          hostInstanceId: 'host_runtime_1',
          pageWorkflowProtocolVersion: 'v2',
          toolRegistryFingerprint: 'fnv1a-12345678',
          level: 'metadata',
        },
      })) {
        events.push(event);
      }
      expect(events.at(-1)?.type).toBe('error');
      const requestHeaders = new Headers(fetchMock.mock.calls[0]?.[1]?.headers);
      expect(requestHeaders.get('x-locode-client-build-id')).toBe(
        'abc123-2026-08-20T00:00:00.000Z',
      );
      expect(requestHeaders.get('x-locode-host-instance-id')).toBe('host_runtime_1');
      expect(requestHeaders.get('x-locode-page-workflow-protocol-version')).toBe('v2');
      expect(requestHeaders.get('x-locode-tool-registry-fingerprint')).toBe('fnv1a-12345678');
      await recorder.flush();

      const records = await recorder.listEvents({ traceId: 'trace-1', includeDetail: true });
      const detailNames = records.filter((record) => record.detail).map((record) => record.event);
      expect(detailNames).toEqual(
        expect.arrayContaining([
          'model.proxy.request.detail',
          'model.proxy.frames.detail',
          'model.proxy.output.detail',
          'model.stream_incomplete',
        ]),
      );
      const metadataRequest = records.find(
        (record) => !record.detail && record.event === 'model.proxy.request.detail',
      );
      expect((metadataRequest?.data?.data as Record<string, unknown>).request).toMatchObject({
        redacted: true,
        sha256: expect.any(String),
      });
      const detailedRequest = records.find(
        (record) => record.detail && record.event === 'model.proxy.request.detail',
      );
      expect(JSON.stringify(detailedRequest?.data)).not.toContain('local system prompt');
      expect(JSON.stringify(detailedRequest?.data)).not.toContain('diagnose the local model');
      const detailedOutput = records.find(
        (record) => record.detail && record.event === 'model.proxy.output.detail',
      );
      expect(JSON.stringify(detailedOutput?.data)).not.toContain('partial local answer');
      expect((detailedOutput?.data?.data as Record<string, unknown>)?.output).toMatchObject({
        redacted: true,
        sha256: expect.any(String),
      });
    } finally {
      fetchMock.mockRestore();
      await recorder.close();
    }
  });

  it('preserves the assembled tool argument hash across the Web API browser boundary', async () => {
    const db = createDb();
    const recorder = createBrowserAgentTraceRecorder({
      db,
      level: 'metadata',
      fetchImpl: sidecarDisabledFetch(),
    });
    const completeInput = '{"paths":["/workspace/pages/account.page.json"]}';
    const fetchMock = vi.spyOn(globalThis, 'fetch').mockResolvedValue(
      traceModelResponse([
        { type: 'message_start', messageId: 'message-tool-hash' },
        {
          type: 'tool_use_delta',
          index: 0,
          toolUseId: 'tool-hash-call',
          name: 'mcp__locode_artifact__stage',
          inputDelta: '{"paths":',
          source: 'delta',
          inputMode: 'append',
        },
        {
          type: 'tool_use_delta',
          index: 0,
          toolUseId: 'tool-hash-call',
          name: 'mcp__locode_artifact__stage',
          inputDelta: completeInput,
          source: 'message',
          inputMode: 'snapshot',
        },
        { type: 'message_stop', stopReason: 'tool_calls' },
      ]),
    );
    try {
      const adapter = createProxyModelAdapter({
        provider: 'openai',
        model: 'local-small-model',
        traceRecorder: recorder,
        usageLog: { db, projectId: 'project-a' },
      });
      for await (const event of adapter.stream({
        model: 'local-small-model',
        system: 'safe system',
        messages: [{ id: 'user-1', role: 'user', content: 'stage the file' }],
        tools: [],
        trace: {
          traceId: 'trace-1',
          runId: 'run-1',
          rootRunId: 'run-1',
          modelRequestId: 'model-tool-hash',
          level: 'metadata',
        },
      })) {
        // Consume the complete browser-side stream.
        void event;
      }
      await recorder.flush();

      const records = await recorder.listEvents({ traceId: 'trace-1' });
      const summary = records.find(
        (record) => record.event === 'model.proxy.tool_assembly.summary',
      );
      const data = summary?.data?.data as
        | { candidateCount?: number; candidates?: Array<Record<string, unknown>> }
        | undefined;
      expect(data?.candidateCount).toBe(1);
      expect(data?.candidates?.[0]).toMatchObject({
        toolName: 'mcp__locode_artifact__stage',
        argumentChars: completeInput.length,
        argumentHash: toolCallDiagnosticHash(completeInput),
        sourceCounts: { delta: 1, message: 1 },
      });
      expect(JSON.stringify(summary)).not.toContain('/workspace/pages/account.page.json');
    } finally {
      fetchMock.mockRestore();
      await recorder.close();
    }
  });

  it('passes scheduler admission events through before model output', async () => {
    const db = createDb();
    const recorder = createBrowserAgentTraceRecorder({
      db,
      level: 'metadata',
      fetchImpl: sidecarDisabledFetch(),
    });
    const fetchMock = vi.spyOn(globalThis, 'fetch').mockResolvedValue(
      traceModelResponse([
        {
          type: 'scheduler_status',
          phase: 'waiting_rate_limit',
          state: 'waiting_rate_limit',
          attempt: 2,
          retryAt: '2026-08-11T12:00:05.000Z',
          limitingDimension: 'requests_per_minute',
          queueWaitMs: 750,
          limit: 2,
          poolId: 'provider:model-family',
        },
        { type: 'message_start', messageId: 'message-1' },
        { type: 'text_delta', text: 'resumed answer' },
        { type: 'message_stop', stopReason: 'stop' },
      ]),
    );
    try {
      const adapter = createProxyModelAdapter({
        provider: 'openai',
        model: 'local-small-model',
        traceRecorder: recorder,
      });
      const events = [];
      for await (const event of adapter.stream({
        model: 'local-small-model',
        system: 'local system prompt',
        messages: [{ id: 'user-1', role: 'user', content: 'continue after rate limiting' }],
        tools: [],
      })) {
        events.push(event);
      }

      expect(events[0]).toMatchObject({
        type: 'scheduler_status',
        phase: 'waiting_rate_limit',
        state: 'waiting_rate_limit',
        attempt: 2,
        retryAt: '2026-08-11T12:00:05.000Z',
        limitingDimension: 'requests_per_minute',
        queueWaitMs: 750,
        limit: 2,
        poolId: 'provider:model-family',
      });
      expect(events.map((event) => event.type)).toEqual([
        'scheduler_status',
        'message_start',
        'text_delta',
        'message_stop',
      ]);
      await recorder.flush();
      const firstEvent = (await recorder.listEvents({ includeDetail: false })).find((event) =>
        event.event.endsWith('first_event'),
      );
      expect(firstEvent?.data?.data).toMatchObject({ eventType: 'message_start' });
    } finally {
      fetchMock.mockRestore();
      await recorder.close();
    }
  });

  it('keeps the first and last evidence within the configured detail bound', () => {
    const buffer = new BoundedTraceDetailBuffer(900, 300);
    for (let index = 0; index < 12; index += 1) {
      buffer.push(traceEvent(`chunk_${index}`, { text: `${index}:${'x'.repeat(180)}` }, 'model'));
    }
    const names = buffer.drain().map((event) => event.name);
    expect(buffer.truncated).toBe(true);
    expect(buffer.retainedBytes).toBeLessThanOrEqual(900);
    expect(names.at(-1)).toBe('chunk_11');
    expect(buffer.droppedBytes).toBeGreaterThan(0);
  });

  it('retains bounded head and tail diagnostics without raw tool result content', () => {
    const maxBytes = 4 * 1024 * 1024;
    const headBytes = 1024 * 1024;
    const buffer = new BoundedTraceDetailBuffer(maxBytes, headBytes);
    const diagnostic = `BEGIN_DIAGNOSTIC:${'x'.repeat(maxBytes + 512 * 1024)}:END_DIAGNOSTIC`;
    buffer.push(traceEvent('tool.result.detail', { diagnostic }, 'tool'));
    buffer.push(
      traceEvent(
        'model.stream_incomplete',
        { transportEnd: 'eof', protocolOutcome: 'missing_terminal' },
        'model',
        'error',
      ),
    );

    const fragments = buffer
      .drain()
      .filter((event) =>
        Boolean((event.data as Record<string, unknown> | undefined)?.detailFragment),
      );
    const head = fragments.find((event) => event.name.endsWith('.detail_head'));
    const tail = fragments.find((event) => event.name.endsWith('.detail_tail'));
    const headText = String(
      (head?.data as Record<string, unknown> | undefined)?.retainedSerialized ?? '',
    );
    const tailText = String(
      (tail?.data as Record<string, unknown> | undefined)?.retainedSerialized ?? '',
    );
    expect(headText).toContain('BEGIN_DIAGNOSTIC');
    expect(tailText).toContain('END_DIAGNOSTIC');
    expect(headText).not.toContain('toolResult');
    expect(tailText).not.toContain('toolResult');
    expect(headText.length).toBeGreaterThan(900 * 1024);
    expect(tailText.length).toBeGreaterThan(2_800 * 1024);
    expect(buffer.retainedBytes).toBeLessThanOrEqual(maxBytes);
    expect(buffer.truncated).toBe(true);
    expect(buffer.droppedBytes).toBeGreaterThan(0);
  });

  it('enforces age, byte, and event-count retention per project', async () => {
    const db = createDb();
    const now = Date.parse('2026-08-11T12:00:00.000Z');
    await db.agentTraceEvents.bulkPut([
      traceRecord('old', '2026-07-01T00:00:00.000Z', 10),
      traceRecord('one', '2026-08-11T10:00:00.000Z', 60),
      traceRecord('two', '2026-08-11T11:00:00.000Z', 60),
    ]);
    await expect(
      enforceAgentTraceRetention(db, {
        projectId: 'project-a',
        days: 14,
        maxBytes: 100,
        maxEvents: 2,
        now,
      }),
    ).resolves.toMatchObject({ deletedEvents: 2 });
    await expect(db.agentTraceEvents.toArray()).resolves.toEqual([
      expect.objectContaining({ id: 'two' }),
    ]);
  });

  it('reports invalid export contracts instead of silently falling back to event arrays', async () => {
    const valid = {
      traceId: 'trace-1',
      eventCount: 0,
      detailEventCount: 0,
      ndjson: '',
      detailNdjson: '',
    };
    for (const payload of [
      { events: [], serverEvents: [], detailEvents: [] },
      { ...valid, traceId: 'another-trace' },
      { ...valid, eventCount: -1 },
      { ...valid, detailEventCount: 0.5 },
      { ...valid, ndjson: [] },
    ]) {
      const result = await exportAgentTraceBundle({
        db: createDb(),
        traceId: 'trace-1',
        fetchImpl: vi.fn(async () => Response.json(payload)),
      });
      expect(result.warnings).toEqual([
        'Sidecar trace unavailable: Invalid trace export response.',
      ]);
    }
  });

  it('exports a redacted ZIP and degrades when sidecar evidence is unavailable', async () => {
    const db = createDb();
    await db.agentTraceRuns.put({
      id: 'trace-1:run-1',
      traceId: 'trace-1',
      runId: 'run-1',
      rootRunId: 'run-1',
      level: 'metadata',
      status: 'completed',
      startedAt: '2026-08-11T00:00:00.000Z',
      endedAt: '2026-08-11T00:00:01.000Z',
      updatedAt: '2026-08-11T00:00:01.000Z',
      eventCount: 1,
    });
    await db.agentTraceEvents.put(traceRecord('event-1', '2026-08-11T00:00:01.000Z', 20));
    const result = await exportAgentTraceBundle({
      db,
      traceId: 'trace-1',
      fetchImpl: vi.fn().mockRejectedValue(new Error('offline')),
      session: { authorization: 'Bearer hidden', messages: [{ content: 'local only' }] },
    });
    expect(result.fileName).toBe('agent-trace-trace-1.zip');
    expect(result.warnings).toEqual([expect.stringContaining('offline')]);

    const JSZip = (await import('../packages/web/node_modules/jszip/lib/index.js')).default;
    const zip = await JSZip.loadAsync(await result.blob.arrayBuffer());
    expect(Object.keys(zip.files)).toEqual(
      expect.arrayContaining([
        'manifest.json',
        'runs.json',
        'client-events.ndjson',
        'server-events.ndjson',
        'ai-requests.json',
        'session.json',
      ]),
    );
    const session = await zip.file('session.json')!.async('string');
    expect(session).toContain('[REDACTED]');
    expect(session).not.toContain('Bearer hidden');
    expect(session).not.toContain('local only');
    expect(session).toContain('sha256');

    await db.agentTraceRuns.update('trace-1:run-1', { level: 'detailed' });
    const detailedResult = await exportAgentTraceBundle({
      db,
      traceId: 'trace-1',
      fetchImpl: vi.fn().mockRejectedValue(new Error('offline')),
      session: { messages: [{ content: 'local only' }] },
    });
    const detailedZip = await JSZip.loadAsync(await detailedResult.blob.arrayBuffer());
    const detailedSession = await detailedZip.file('session.json')!.async('string');
    expect(detailedSession).not.toContain('local only');
    expect(detailedSession).toContain('sha256');
  });
});

describe('agent trace confirmed mirror', () => {
  it('does not let an overlapping flush acknowledgement remove newer events', async () => {
    const db = createDb();
    let releaseFirst!: () => void;
    const firstResponseGate = new Promise<void>((resolve) => {
      releaseFirst = resolve;
    });
    const eventBodies: Array<{
      mirrorBatchId: string;
      events: AgentTraceEvent[];
      detailEvents: AgentTraceEvent[];
    }> = [];
    const fetchMock = vi.fn(async (input: string | URL | Request, init?: RequestInit) => {
      if (String(input).endsWith('/config')) {
        return new Response(JSON.stringify({ enabled: true, apiEnabled: true }));
      }
      const body = JSON.parse(String(init?.body)) as (typeof eventBodies)[number];
      eventBodies.push(body);
      if (eventBodies.length === 1) await firstResponseGate;
      return mirrorAck(body);
    });
    const recorder = createBrowserAgentTraceRecorder({
      db,
      level: 'metadata',
      fetchImpl: fetchMock as typeof fetch,
      flushIntervalMs: 60_000,
    });

    await recorder.emit(traceEvent('run.first'));
    const firstFlush = recorder.flush();
    await vi.waitFor(() => expect(eventBodies).toHaveLength(1));
    await recorder.emit(traceEvent('run.second'));
    const secondFlush = recorder.flush();
    releaseFirst();
    await Promise.all([firstFlush, secondFlush]);

    expect(eventBodies).toHaveLength(2);
    expect(eventBodies[0]?.events[0]?.name).toBe('run.first');
    expect(eventBodies[1]?.events[0]?.name).toBe('run.second');
    expect(recorder.getMirrorStatus()).toMatchObject({
      pendingEvents: 0,
      serverAcceptedEvents: 2,
    });
    await recorder.close();
  });

  it('retains a failed batch and retries it with the same id until fully acknowledged', async () => {
    const db = createDb();
    let nowMs = Date.parse('2026-08-20T00:00:00.000Z');
    let eventAttempts = 0;
    const batchIds: string[] = [];
    const fetchMock = vi.fn(async (input: string | URL | Request, init?: RequestInit) => {
      if (String(input).endsWith('/config')) {
        return new Response(
          JSON.stringify({ enabled: true, apiEnabled: true, maxLevel: 'detailed' }),
        );
      }
      const body = JSON.parse(String(init?.body)) as {
        mirrorBatchId: string;
        events: unknown[];
        detailEvents: unknown[];
      };
      batchIds.push(body.mirrorBatchId);
      eventAttempts += 1;
      if (eventAttempts === 1) return new Response('temporary', { status: 500 });
      if (eventAttempts === 2) {
        return new Response(
          JSON.stringify({
            mirrorBatchId: body.mirrorBatchId,
            accepted: 0,
            acceptedDetail: 0,
            rejected: body.events.length + body.detailEvents.length,
            code: 'AGENT_TRACE_PARTIAL_ACK',
          }),
        );
      }
      return new Response(
        JSON.stringify({
          mirrorBatchId: body.mirrorBatchId,
          accepted: body.events.length,
          acceptedDetail: body.detailEvents.length,
          rejected: 0,
        }),
      );
    });
    const recorder = createBrowserAgentTraceRecorder({
      db,
      level: 'metadata',
      fetchImpl: fetchMock as typeof fetch,
      now: () => new Date(nowMs),
    });

    await recorder.emit(traceEvent('run.started'));
    await recorder.flush();
    expect(recorder.getMirrorStatus().pendingEvents).toBe(1);
    nowMs += 1_000;
    await recorder.flush();
    expect(recorder.getMirrorStatus().pendingEvents).toBe(1);
    nowMs += 2_000;
    await recorder.flush();

    expect(batchIds).toHaveLength(3);
    expect(new Set(batchIds).size).toBe(1);
    expect(recorder.getMirrorStatus()).toMatchObject({
      pendingEvents: 0,
      serverAcceptedEvents: 1,
      droppedEvents: 0,
    });
    await recorder.close();
  });

  it('retains and retries a batch when the acknowledgement omits its batch id', async () => {
    const db = createDb();
    let nowMs = Date.parse('2026-08-20T00:00:00.000Z');
    let eventAttempts = 0;
    const batchIds: string[] = [];
    const fetchMock = vi.fn(async (input: string | URL | Request, init?: RequestInit) => {
      if (String(input).endsWith('/config')) {
        return new Response(JSON.stringify({ enabled: true, apiEnabled: true }));
      }
      const body = JSON.parse(String(init?.body)) as {
        mirrorBatchId: string;
        events: unknown[];
        detailEvents: unknown[];
      };
      batchIds.push(body.mirrorBatchId);
      eventAttempts += 1;
      if (eventAttempts === 1) {
        return new Response(
          JSON.stringify({
            accepted: body.events.length,
            acceptedDetail: body.detailEvents.length,
            rejected: 0,
          }),
        );
      }
      return mirrorAck(body);
    });
    const recorder = createBrowserAgentTraceRecorder({
      db,
      level: 'metadata',
      fetchImpl: fetchMock as typeof fetch,
      now: () => new Date(nowMs),
    });

    await recorder.emit(traceEvent('run.terminal'));
    await recorder.flush();
    expect(recorder.getMirrorStatus()).toMatchObject({
      pendingEvents: 1,
      serverAcceptedEvents: 0,
      lastErrorCode: 'AGENT_TRACE_PARTIAL_ACK',
    });

    nowMs += 1_000;
    await recorder.flush();
    expect(batchIds).toHaveLength(2);
    expect(new Set(batchIds).size).toBe(1);
    expect(recorder.getMirrorStatus()).toMatchObject({
      pendingEvents: 0,
      serverAcceptedEvents: 1,
    });
    await recorder.close();
  });

  it('does not persist per-frame model details in metadata mode', async () => {
    const db = createDb();
    const recorder = createBrowserAgentTraceRecorder({
      db,
      level: 'metadata',
      fetchImpl: sidecarDisabledFetch(),
    });
    for (let index = 0; index < 100; index += 1) {
      await recorder.emit(traceEvent('model.proxy.frames.detail', { index }, 'model'));
    }
    await recorder.emit(traceEvent('model.request.completed', { chunkCount: 100 }, 'model'));
    await recorder.flush();

    const records = await recorder.listEvents({ traceId: 'trace-1' });
    expect(records.filter((record) => record.event === 'model.model.proxy.frames.detail')).toEqual(
      [],
    );
    expect(records.some((record) => record.event.endsWith('model.request.completed'))).toBe(true);
    await recorder.close();
  });

  it('uses the authoritative sub-agent terminal status', async () => {
    const db = createDb();
    const recorder = createBrowserAgentTraceRecorder({
      db,
      level: 'metadata',
      fetchImpl: sidecarDisabledFetch(),
    });
    await recorder.emit(
      traceEvent('subagent.run.terminal', { status: 'incomplete' }, 'subagent', 'warn'),
    );
    await recorder.flush();
    await expect(recorder.listRuns({ traceId: 'trace-1' })).resolves.toEqual([
      expect.objectContaining({ status: 'incomplete' }),
    ]);
    await recorder.close();
  });

  it('redacts workspace paths and scope lists in metadata and detailed records', async () => {
    const db = createDb();
    const recorder = createBrowserAgentTraceRecorder({
      db,
      level: 'detailed',
      fetchImpl: sidecarDisabledFetch(),
    });
    await recorder.emit(
      traceEvent(
        'workspace.writer.acquired',
        {
          path: 'C:\\Users\\secret\\账号列表.page.json',
          writeScopes: ['C:\\Users\\secret\\账号列表.page.json'],
        },
        'workspace',
      ),
    );
    await recorder.flush();
    const records = await recorder.listEvents({ traceId: 'trace-1', includeDetail: true });
    const serialized = JSON.stringify(records);
    expect(serialized).not.toContain('Users');
    expect(serialized).not.toContain('secret');
    expect(serialized).toContain('.page.json');
    expect(serialized).toContain('sha256');
    await recorder.close();
  });

  it('summarizes all model and tool payload fields in detailed records', async () => {
    const db = createDb();
    const recorder = createBrowserAgentTraceRecorder({
      db,
      level: 'detailed',
      fetchImpl: sidecarDisabledFetch(),
    });
    const secretPage = { id: 'page-secret', body: { text: 'private page body' } };
    await recorder.emit(
      traceEvent(
        'model.payload.detail',
        {
          text: 'private text',
          output: 'private output',
          response: 'private response',
          toolResult: 'private tool result',
          thinking: 'private thinking',
          reasoning: 'private reasoning',
          page: secretPage,
        },
        'model',
      ),
    );
    await recorder.flush();

    const records = await recorder.listEvents({ traceId: 'trace-1', includeDetail: true });
    const detailed = records.find((record) => record.detail);
    const serialized = JSON.stringify(detailed);
    for (const secret of [
      'private text',
      'private output',
      'private response',
      'private tool result',
      'private thinking',
      'private reasoning',
      'private page body',
      'page-secret',
    ]) {
      expect(serialized).not.toContain(secret);
    }
    for (const key of [
      'text',
      'output',
      'response',
      'toolResult',
      'thinking',
      'reasoning',
      'page',
    ]) {
      expect((detailed?.data?.data as Record<string, unknown>)?.[key]).toMatchObject({
        redacted: true,
        sha256: expect.any(String),
      });
    }
    await recorder.close();
  });
});

function createDb(): ClaudeWebDatabase {
  const db = new ClaudeWebDatabase(`agent-trace-test-${crypto.randomUUID()}`);
  databases.push(db);
  return db;
}

function sidecarDisabledFetch(): typeof fetch {
  return vi.fn().mockResolvedValue(
    new Response(JSON.stringify({ enabled: false, maxLevel: 'detailed' }), {
      status: 200,
      headers: { 'content-type': 'application/json' },
    }),
  );
}

function mirrorAck(body: {
  mirrorBatchId: string;
  events: unknown[];
  detailEvents: unknown[];
}): Response {
  return new Response(
    JSON.stringify({
      mirrorBatchId: body.mirrorBatchId,
      accepted: body.events.length,
      acceptedDetail: body.detailEvents.length,
      rejected: 0,
    }),
    { headers: { 'content-type': 'application/json' } },
  );
}

function traceEvent(
  name: string,
  data?: Record<string, unknown>,
  category: AgentTraceEvent['category'] = 'run',
  level: AgentTraceEvent['level'] = 'info',
): AgentTraceEvent {
  return {
    schemaVersion: 1,
    timestamp: '2026-08-11T00:00:00.000Z',
    source: 'test.browser',
    sourceSequence: 1,
    level,
    category,
    name,
    context: {
      traceId: 'trace-1',
      runId: 'run-1',
      rootRunId: 'run-1',
      modelRequestId: category === 'model' ? 'model-1' : undefined,
      level: 'metadata',
    },
    data,
    ...(level === 'error'
      ? { error: { message: 'stream incomplete', code: 'MODEL_STREAM_INCOMPLETE' } }
      : {}),
  };
}

function traceRecord(id: string, timestamp: string, sizeBytes: number) {
  return {
    id,
    traceId: 'trace-1',
    runId: 'run-1',
    projectId: 'project-a',
    timestamp,
    source: 'test',
    sourceSequence: Number.parseInt(id.replace(/\D/g, ''), 10) || 1,
    level: 'info' as const,
    event: 'run.completed',
    sizeBytes,
  };
}

function traceModelResponse(events: unknown[]): Response {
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
