import assert from 'node:assert/strict';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { createServer, type Server } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, test } from 'node:test';
import type { ModelStreamEvent } from '@local/claude-code-agent-runtime/core';
import {
  AgentTraceStore,
  resolveAgentTraceConfig,
  type AgentTraceContext,
} from '../src/agentTrace.ts';

const routeTraceRoot = await mkdtemp(join(tmpdir(), 'agent-trace-routes-'));
process.env.AGENT_TRACE_LEVEL = 'metadata';
process.env.AGENT_TRACE_MAX_LEVEL = 'detailed';
process.env.AGENT_TRACE_API_ENABLED = '1';
process.env.AGENT_TRACE_DIR = routeTraceRoot;
const { agentTraceStore, app, enforceSingleModelTerminal } = await import('../src/server.ts');

after(async () => {
  await rm(routeTraceRoot, { recursive: true, force: true });
});

test('trace API ingests, exports, and deletes redacted browser events', async () => {
  const traceId = uniqueId('trace_route');
  const runId = uniqueId('run_route');
  const event = {
    schemaVersion: 1,
    timestamp: new Date().toISOString(),
    source: 'browser.test',
    sourceSequence: 1,
    level: 'info',
    category: 'run',
    name: 'run.started',
    context: { traceId, runId, rootRunId: runId, level: 'metadata' },
    data: { authorization: 'Bearer browser-secret', model: 'test-model' },
  };
  const detailEvent = {
    ...event,
    sourceSequence: 2,
    name: 'run.detail',
    data: {
      prompt: 'browser detail prompt',
      stack: 'Error: failure\n  at C:\\Users\\secret\\trace.ts:1:1',
      path: 'C:\\Users\\secret\\account.page.json',
      filePath: 'C:\\Users\\secret\\account-form.page.json',
      sourcePath: '/workspace/private/source.page.json',
      destinationPath: '/workspace/private/destination.page.json',
      targetPath: '/workspace/private/target.page.json',
    },
  };

  const configResponse = await app.request('/api/agent-traces/config');
  assert.equal(configResponse.status, 200);
  assert.equal(((await configResponse.json()) as { level?: string }).level, 'metadata');

  const forbidden = await app.request('/api/agent-traces/events', {
    method: 'POST',
    headers: { 'content-type': 'application/json', origin: 'https://evil.example' },
    body: JSON.stringify({ events: [event] }),
  });
  assert.equal(forbidden.status, 403);

  const oversized = await app.request('/api/agent-traces/events', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ events: [], padding: 'x'.repeat(1024 * 1024) }),
  });
  assert.equal(oversized.status, 413);

  const ingest = await app.request('/api/agent-traces/events', {
    method: 'POST',
    headers: { 'content-type': 'application/json', origin: 'http://localhost:5173' },
    body: JSON.stringify({ events: [event], detailEvents: [detailEvent] }),
  });
  assert.equal(ingest.status, 200);
  assert.deepEqual(await ingest.json(), { accepted: 1, acceptedDetail: 1 });

  const exported = await app.request(`/api/agent-traces/${traceId}/export`);
  assert.equal(exported.status, 200);
  const payload = (await exported.json()) as {
    traceId: string;
    serverEvents: Array<{ name: string; data?: Record<string, unknown> }>;
    serverDetailEvents: Array<{ name: string; data?: Record<string, unknown> }>;
    ndjson: string;
    detailNdjson: string;
  };
  assert.equal(payload.traceId, traceId);
  assert.equal(payload.serverEvents[0]?.name, 'run.started');
  assert.doesNotMatch(payload.ndjson, /browser-secret/);
  assert.match(payload.ndjson, /<redacted>/);
  assert.doesNotMatch(payload.ndjson, /browser detail prompt/);
  assert.equal(payload.serverDetailEvents[0]?.name, 'run.detail');
  assert.doesNotMatch(payload.detailNdjson, /browser detail prompt/);
  assert.doesNotMatch(payload.detailNdjson, /Users|workspace|account\.page|trace\.ts/);
  assert.doesNotMatch(payload.detailNdjson, /source\.page|destination\.page|target\.page/);
  assert.match(payload.detailNdjson, /<redacted>/);

  const deleted = await app.request(`/api/agent-traces/${traceId}`, { method: 'DELETE' });
  assert.equal(deleted.status, 200);
  assert.deepEqual(await deleted.json(), { traceId, matched: 2, deleted: 2 });

  const cleanupTraceIds = [uniqueId('trace_cleanup_a'), uniqueId('trace_cleanup_b')];
  const cleanupEvents = cleanupTraceIds.map((cleanupTraceId, index) => ({
    ...event,
    sourceSequence: index + 3,
    context: {
      ...event.context,
      traceId: cleanupTraceId,
      runId: `run_cleanup_${index}`,
      rootRunId: `run_cleanup_${index}`,
    },
  }));
  const cleanupIngest = await app.request('/api/agent-traces/events', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ events: cleanupEvents }),
  });
  assert.equal(cleanupIngest.status, 200);

  const dateDir = join(routeTraceRoot, new Date().toISOString().slice(0, 10));
  await mkdir(dateDir, { recursive: true });
  const unrelatedFile = join(dateDir, 'keep-notes.txt');
  const unrecognizedJsonl = join(dateDir, 'not.a.trace.jsonl');
  await writeFile(unrelatedFile, 'keep me', 'utf8');
  await writeFile(unrecognizedJsonl, '{"unrelated":true}\n', 'utf8');

  const forbiddenCleanup = await app.request('/api/agent-traces', {
    method: 'DELETE',
    headers: { origin: 'https://evil.example' },
  });
  assert.equal(forbiddenCleanup.status, 403);

  const cleanup = await app.request('/api/agent-traces', { method: 'DELETE' });
  assert.equal(cleanup.status, 200);
  assert.deepEqual(await cleanup.json(), { matched: 2, deleted: 2 });
  assert.equal(await readFile(unrelatedFile, 'utf8'), 'keep me');
  assert.match(await readFile(unrecognizedJsonl, 'utf8'), /unrelated/);
  for (const cleanupTraceId of cleanupTraceIds) {
    assert.equal((await app.request(`/api/agent-traces/${cleanupTraceId}/export`)).status, 404);
  }
});

test('trace API accepts scheduler/workspace categories and rejects invalid batches atomically', async () => {
  const traceId = uniqueId('trace_categories');
  const runId = uniqueId('run_categories');
  const base = {
    schemaVersion: 1,
    timestamp: new Date().toISOString(),
    source: 'browser.test',
    level: 'debug',
    context: { traceId, runId, rootRunId: runId, level: 'metadata' },
  };
  const accepted = await app.request('/api/agent-traces/events', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({
      events: [
        { ...base, sourceSequence: 1, category: 'scheduler', name: 'subagent.queued' },
        { ...base, sourceSequence: 2, category: 'workspace', name: 'writer.acquired' },
      ],
    }),
  });
  assert.equal(accepted.status, 200);
  assert.deepEqual(await accepted.json(), { accepted: 2 });

  const invalidTraceId = uniqueId('trace_atomic_invalid');
  const invalidRunId = uniqueId('run_atomic_invalid');
  const invalid = await app.request('/api/agent-traces/events', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({
      events: [
        {
          ...base,
          sourceSequence: 3,
          category: 'run',
          name: 'would.have.been.valid',
          context: {
            traceId: invalidTraceId,
            runId: invalidRunId,
            rootRunId: invalidRunId,
            level: 'metadata',
          },
        },
        { ...base, sourceSequence: 4, category: 'unknown', name: 'invalid.category' },
      ],
    }),
  });
  assert.equal(invalid.status, 400);
  assert.equal(
    ((await invalid.json()) as { code?: string; invalidEventIndex?: number }).code,
    'AGENT_TRACE_EVENT_INVALID',
  );
  assert.equal((await app.request(`/api/agent-traces/${invalidTraceId}/export`)).status, 404);
});

test('trace API acknowledges mirror batches idempotently', async () => {
  const traceId = uniqueId('trace_mirror_batch');
  const runId = uniqueId('run_mirror_batch');
  const mirrorBatchId = `mirror_${uniqueId('batch').replace(/[^a-z0-9_-]/gi, '')}`;
  const event = {
    schemaVersion: 1,
    timestamp: new Date().toISOString(),
    source: 'browser.mirror.test',
    sourceSequence: 1,
    level: 'info',
    category: 'run',
    name: 'run.started',
    context: { traceId, runId, rootRunId: runId, level: 'metadata' },
  };
  const body = JSON.stringify({ mirrorBatchId, events: [event], detailEvents: [] });
  const first = await app.request('/api/agent-traces/events', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body,
  });
  assert.equal(first.status, 200);
  assert.deepEqual(await first.json(), {
    mirrorBatchId,
    accepted: 1,
    acceptedDetail: 0,
    rejected: 0,
  });
  const repeated = await app.request('/api/agent-traces/events', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body,
  });
  assert.equal(repeated.status, 200);
  assert.deepEqual(await repeated.json(), {
    mirrorBatchId,
    accepted: 1,
    acceptedDetail: 0,
    rejected: 0,
  });
  const conflicting = await app.request('/api/agent-traces/events', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({
      mirrorBatchId,
      events: [{ ...event, name: 'run.different' }],
      detailEvents: [],
    }),
  });
  assert.equal(conflicting.status, 409);
  assert.equal(
    ((await conflicting.json()) as { code?: string }).code,
    'AGENT_TRACE_BATCH_ID_CONFLICT',
  );

  const exported = await app.request(`/api/agent-traces/${traceId}/export`);
  const payload = (await exported.json()) as { serverEvents: unknown[] };
  assert.equal(payload.serverEvents.length, 1);
  await app.request(`/api/agent-traces/${traceId}`, { method: 'DELETE' });
});

test('trace API retries only unacknowledged events after a partial batch', async () => {
  const traceId = uniqueId('trace_partial_batch');
  const runId = uniqueId('run_partial_batch');
  const mirrorBatchId = `mirror_${uniqueId('partial').replace(/[^a-z0-9_-]/gi, '')}`;
  const events = ['first', 'second'].map((name, index) => ({
    schemaVersion: 1,
    timestamp: new Date().toISOString(),
    source: 'browser.partial.test',
    sourceSequence: index + 1,
    level: 'info',
    category: 'run',
    name: `run.${name}`,
    context: { traceId, runId, rootRunId: runId, level: 'metadata' },
  }));
  const mutableStore = agentTraceStore as AgentTraceStore & {
    appendMany: AgentTraceStore['appendMany'];
  };
  const originalAppendMany = mutableStore.appendMany;
  let appendCalls = 0;
  mutableStore.appendMany = function (batch) {
    appendCalls += 1;
    if (appendCalls === 2) return 0;
    return originalAppendMany.call(this, batch);
  };
  try {
    const partial = await app.request('/api/agent-traces/events', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ mirrorBatchId, events, detailEvents: [] }),
    });
    assert.equal(partial.status, 503);
    assert.deepEqual(await partial.json(), {
      mirrorBatchId,
      accepted: 1,
      acceptedDetail: 0,
      rejected: 1,
      code: 'AGENT_TRACE_PARTIAL_ACK',
    });
  } finally {
    mutableStore.appendMany = originalAppendMany;
  }

  const retried = await app.request('/api/agent-traces/events', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ mirrorBatchId, events, detailEvents: [] }),
  });
  assert.equal(retried.status, 200);
  assert.deepEqual(await retried.json(), {
    mirrorBatchId,
    accepted: 2,
    acceptedDetail: 0,
    rejected: 0,
  });
  const exported = await app.request(`/api/agent-traces/${traceId}/export`);
  const payload = (await exported.json()) as { serverEvents: unknown[] };
  assert.equal(payload.serverEvents.length, 2);
  await app.request(`/api/agent-traces/${traceId}`, { method: 'DELETE' });
});

test('single trace delete reports a stable error when the disk unlink fails', async () => {
  const root = await mkdtemp(join(tmpdir(), 'agent-trace-delete-failure-'));
  let unlinkAttempts = 0;
  const failingStore = new AgentTraceStore(
    resolveAgentTraceConfig(
      { AGENT_TRACE_LEVEL: 'metadata', AGENT_TRACE_DIR: root },
      join(root, 'project'),
    ),
    {
      unlinkFile: async () => {
        unlinkAttempts += 1;
        throw new Error('simulated disk delete failure');
      },
    },
  );
  const traceId = uniqueId('trace_delete_failure');
  const runId = uniqueId('run_delete_failure');
  const context: AgentTraceContext = {
    traceId,
    runId,
    rootRunId: runId,
    level: 'metadata',
  };
  failingStore.append(
    failingStore.createEvent({ context, category: 'run', name: 'run.delete.failure' }),
  );
  await failingStore.flush();

  const mutableStore = agentTraceStore as AgentTraceStore & {
    deleteTrace: AgentTraceStore['deleteTrace'];
  };
  const originalDeleteTrace = mutableStore.deleteTrace;
  mutableStore.deleteTrace = failingStore.deleteTrace.bind(failingStore);
  try {
    const response = await app.request(`/api/agent-traces/${traceId}`, { method: 'DELETE' });
    assert.equal(response.status, 500);
    assert.deepEqual(await response.json(), {
      error: 'One or more agent trace files could not be deleted.',
      code: 'AGENT_TRACE_DELETE_INCOMPLETE',
      traceId,
      matched: 1,
      deleted: 0,
    });
    assert.equal(unlinkAttempts, 1);
    assert.ok(await failingStore.exportTrace(traceId));
  } finally {
    mutableStore.deleteTrace = originalDeleteTrace;
    await rm(root, { recursive: true, force: true });
  }
});

test('both model proxy routes correlate headers and flag streams without a terminal frame', async () => {
  const provider = await startProvider('incomplete');
  const previousBaseUrl = process.env.OPENAI_BASE_URL;
  const previousApiKey = process.env.OPENAI_API_KEY;
  process.env.OPENAI_BASE_URL = provider.baseUrl;
  process.env.OPENAI_API_KEY = 'test-key';
  try {
    for (const route of ['/api/model/stream', '/api/agent/model/stream']) {
      const traceId = uniqueId('trace_stream');
      const runId = uniqueId('run_stream');
      const modelRequestId = uniqueId('model_stream');
      const response = await app.request(route, {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          'x-locode-agent-trace-id': traceId,
          'x-locode-agent-run-id': runId,
          'x-locode-model-request-id': modelRequestId,
          'x-locode-agent-trace-level': 'detailed',
        },
        body: JSON.stringify({
          provider: 'openai',
          model: 'local-small-model',
          request: {
            model: 'local-small-model',
            system: 'test',
            messages: [{ id: 'user_1', role: 'user', content: 'hello' }],
            tools: [],
          },
        }),
      });
      assert.equal(response.status, 200);
      assert.equal(response.headers.get('x-locode-agent-trace-id'), traceId);
      assert.equal(response.headers.get('x-locode-agent-run-id'), runId);
      assert.equal(response.headers.get('x-locode-model-request-id'), modelRequestId);
      assert.equal(response.headers.get('x-locode-agent-trace-level'), 'detailed');
      const output = await response.text();
      assert.match(output, /partial answer/);
      assert.match(output, /MODEL_STREAM_INCOMPLETE/);
      assert.doesNotMatch(output, /"stack"/);

      const exported = await app.request(`/api/agent-traces/${traceId}/export`);
      assert.equal(exported.status, 200);
      const payload = (await exported.json()) as {
        serverEvents: Array<{ name: string; data?: Record<string, unknown> }>;
        serverDetailEvents: Array<{ name: string }>;
      };
      const terminal = payload.serverEvents.find(
        (event) => event.name === 'model.proxy.incomplete',
      );
      assert.equal(terminal?.data?.transportEnd, 'eof');
      assert.equal(terminal?.data?.protocolOutcome, 'missing_terminal');
      assert.ok(payload.serverDetailEvents.length > 0);
      await app.request(`/api/agent-traces/${traceId}`, { method: 'DELETE' });
    }
  } finally {
    restoreEnv('OPENAI_BASE_URL', previousBaseUrl);
    restoreEnv('OPENAI_API_KEY', previousApiKey);
    await closeServer(provider.server);
  }
});

test('model proxy records a normal provider terminal event without detail in metadata mode', async () => {
  const provider = await startProvider('complete');
  const previousBaseUrl = process.env.OPENAI_BASE_URL;
  const previousApiKey = process.env.OPENAI_API_KEY;
  process.env.OPENAI_BASE_URL = provider.baseUrl;
  process.env.OPENAI_API_KEY = 'test-key';
  const traceId = uniqueId('trace_complete');
  try {
    const response = await app.request('/api/agent/model/stream', {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        'x-locode-agent-trace-id': traceId,
        'x-locode-agent-run-id': 'run_complete',
        'x-locode-model-request-id': 'model_complete',
      },
      body: JSON.stringify({
        provider: 'openai',
        request: {
          model: 'local-small-model',
          system: 'test',
          messages: [{ id: 'user_1', role: 'user', content: 'hello' }],
          tools: [],
        },
      }),
    });
    const output = await response.text();
    assert.match(output, /"type":"message_stop"/);
    assert.doesNotMatch(output, /MODEL_STREAM_INCOMPLETE/);

    const exported = await app.request(`/api/agent-traces/${traceId}/export`);
    const payload = (await exported.json()) as {
      serverEvents: Array<{ name: string; data?: Record<string, unknown> }>;
      serverDetailEvents: unknown[];
    };
    const terminal = payload.serverEvents.find((event) => event.name === 'model.proxy.completed');
    assert.equal(terminal?.data?.transportEnd, 'terminal');
    assert.equal(terminal?.data?.protocolOutcome, 'completed');
    assert.ok(Number(terminal?.data?.providerChunkCount) > 0);
    assert.ok(Number(terminal?.data?.providerChunkBytes) > 0);
    assert.equal(terminal?.data?.stopReason, 'stop');
    assert.ok(Number(terminal?.data?.firstTokenLatencyMs) >= 0);
    assert.equal(
      payload.serverEvents.filter((event) => event.name === 'model.provider.chunk').length,
      0,
    );
    assert.equal(payload.serverDetailEvents.length, 0);
    await app.request(`/api/agent-traces/${traceId}`, { method: 'DELETE' });
  } finally {
    restoreEnv('OPENAI_BASE_URL', previousBaseUrl);
    restoreEnv('OPENAI_API_KEY', previousApiKey);
    await closeServer(provider.server);
  }
});

test('model proxy preserves a safe tool name for malformed tool-input recovery', async () => {
  const provider = await startProvider('malformed-tool');
  const previousBaseUrl = process.env.OPENAI_BASE_URL;
  const previousApiKey = process.env.OPENAI_API_KEY;
  process.env.OPENAI_BASE_URL = provider.baseUrl;
  process.env.OPENAI_API_KEY = 'test-key';
  const traceId = uniqueId('trace_malformed_tool');
  try {
    const response = await requestModelStream(traceId);
    assert.equal(response.status, 200);
    const events = parseModelEvents(await response.text()) as Array<{
      type?: string;
      error?: { code?: string; details?: { toolName?: string } };
    }>;
    const error = events.find((event) => event.type === 'error')?.error;
    assert.equal(error?.code, 'MODEL_MALFORMED_TOOL_CALL');
    assert.equal(error?.details?.toolName, 'mcp__locode_artifact__stage');
  } finally {
    await app.request(`/api/agent-traces/${traceId}`, { method: 'DELETE' });
    restoreEnv('OPENAI_BASE_URL', previousBaseUrl);
    restoreEnv('OPENAI_API_KEY', previousApiKey);
    await closeServer(provider.server);
  }
});

test('metadata trace summarizes a high-volume provider stream without per-chunk events', async () => {
  const provider = await startProvider('chunk-burst');
  const previousBaseUrl = process.env.OPENAI_BASE_URL;
  const previousApiKey = process.env.OPENAI_API_KEY;
  process.env.OPENAI_BASE_URL = provider.baseUrl;
  process.env.OPENAI_API_KEY = 'test-key';
  const traceId = uniqueId('trace_chunk_burst');
  try {
    const response = await requestModelStream(traceId);
    assert.equal(response.status, 200);
    await response.text();

    const exported = await app.request(`/api/agent-traces/${traceId}/export`);
    const payload = (await exported.json()) as {
      serverEvents: Array<{ name: string; data?: Record<string, unknown> }>;
      serverDetailEvents: unknown[];
      ndjson: string;
    };
    const terminal = payload.serverEvents.find((event) => event.name === 'model.proxy.completed');
    assert.ok(Number(terminal?.data?.providerChunkCount) >= 8_000);
    assert.equal(
      payload.serverEvents.filter((event) => event.name === 'model.provider.chunk').length,
      0,
    );
    assert.ok(payload.serverEvents.length < 50);
    assert.ok(Buffer.byteLength(payload.ndjson, 'utf8') < 1024 * 1024);
    assert.equal(payload.serverDetailEvents.length, 0);
  } finally {
    await app.request(`/api/agent-traces/${traceId}`, { method: 'DELETE' });
    restoreEnv('OPENAI_BASE_URL', previousBaseUrl);
    restoreEnv('OPENAI_API_KEY', previousApiKey);
    await closeServer(provider.server);
  }
});

test('model proxy streams non-terminal scheduler status while recovering from 429', async () => {
  const provider = await startProvider('rate-limit-once');
  const previousBaseUrl = process.env.OPENAI_BASE_URL;
  const previousApiKey = process.env.OPENAI_API_KEY;
  process.env.OPENAI_BASE_URL = provider.baseUrl;
  process.env.OPENAI_API_KEY = 'test-key';
  const traceId = uniqueId('trace_scheduler_status');
  try {
    const response = await app.request('/api/model/stream', {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        'x-locode-agent-trace-id': traceId,
        'x-locode-agent-run-id': 'run_scheduler_status',
        'x-locode-model-request-id': 'model_scheduler_status',
      },
      body: JSON.stringify({
        provider: 'openai',
        request: {
          model: 'local-small-model',
          system: 'test',
          messages: [{ id: 'user_1', role: 'user', content: 'hello' }],
          tools: [],
        },
      }),
    });
    const events = parseModelEvents(await response.text()) as Array<{
      type?: string;
      phase?: string;
      state?: string;
      retryAt?: string;
      limitingDimension?: string;
      queueWaitMs?: number;
      poolId?: string;
    }>;
    const schedulerEvents = events.filter((event) => event.type === 'scheduler_status');
    assert.ok(schedulerEvents.some((event) => event.phase === 'queued'));
    assert.ok(schedulerEvents.some((event) => event.phase === 'admitted'));
    assert.ok(
      schedulerEvents.some(
        (event) =>
          event.phase === 'waiting_rate_limit' &&
          event.state === 'waiting_rate_limit' &&
          event.limitingDimension === 'requests' &&
          typeof event.retryAt === 'string',
      ),
    );
    assert.ok(schedulerEvents.some((event) => event.phase === 'resumed'));
    assert.ok(
      schedulerEvents.every((event) => /^model_pool_[a-f0-9]{24}$/.test(event.poolId ?? '')),
    );
    assert.equal(events.at(-1)?.type, 'message_stop');

    const exported = await app.request(`/api/agent-traces/${traceId}/export`);
    const payload = (await exported.json()) as {
      serverEvents: Array<{ name: string; data?: Record<string, unknown> }>;
    };
    const terminal = payload.serverEvents.find((event) => event.name === 'model.proxy.completed');
    const modelEvents = events.filter((event) => event.type !== 'scheduler_status');
    assert.equal(terminal?.data?.streamEvents, modelEvents.length);
    assert.equal(terminal?.data?.schedulerStatusEvents, schedulerEvents.length);
    const queueWaitMs = Number(
      schedulerEvents.find((event) => event.phase === 'admitted')?.queueWaitMs ?? 0,
    );
    const firstEventLatencyMs = Number(terminal?.data?.firstEventLatencyMs);
    assert.ok(firstEventLatencyMs >= 50);
    assert.notEqual(firstEventLatencyMs, queueWaitMs);
  } finally {
    await app.request(`/api/agent-traces/${traceId}`, { method: 'DELETE' });
    restoreEnv('OPENAI_BASE_URL', previousBaseUrl);
    restoreEnv('OPENAI_API_KEY', previousApiKey);
    await closeServer(provider.server);
  }
});

test('model proxy forwards only the first terminal when a provider duplicates finish frames', async () => {
  const provider = await startProvider('duplicate-terminal');
  const previousBaseUrl = process.env.OPENAI_BASE_URL;
  const previousApiKey = process.env.OPENAI_API_KEY;
  process.env.OPENAI_BASE_URL = provider.baseUrl;
  process.env.OPENAI_API_KEY = 'test-key';
  const traceId = uniqueId('trace_duplicate_terminal');
  try {
    const response = await requestModelStream(traceId);
    const events = parseModelEvents(await response.text());
    assert.deepEqual(
      events
        .filter((event) => event.type === 'message_stop' || event.type === 'error')
        .map((event) => event.type),
      ['message_stop'],
    );
  } finally {
    await app.request(`/api/agent-traces/${traceId}`, { method: 'DELETE' });
    restoreEnv('OPENAI_BASE_URL', previousBaseUrl);
    restoreEnv('OPENAI_API_KEY', previousApiKey);
    await closeServer(provider.server);
  }
});

test('model proxy terminal boundary ignores a duplicate terminal event', async () => {
  async function* duplicateTerminalStream(): AsyncGenerator<ModelStreamEvent> {
    yield { type: 'message_stop', stopReason: 'end_turn' };
    yield { type: 'error', error: new Error('duplicate terminal') };
  }
  const forwarded: ModelStreamEvent[] = [];
  const ignored: ModelStreamEvent[] = [];
  for await (const event of enforceSingleModelTerminal(duplicateTerminalStream(), {
    onIgnoredEvent: (event) => ignored.push(event),
  })) {
    forwarded.push(event);
  }

  assert.deepEqual(
    forwarded.map((event) => event.type),
    ['message_stop'],
  );
  assert.deepEqual(
    ignored.map((event) => event.type),
    ['error'],
  );
});

test('model proxy terminal boundary keeps a throw after message_stop internal', async () => {
  const postTerminalErrors: unknown[] = [];
  async function* stopThenThrowStream(): AsyncGenerator<ModelStreamEvent> {
    yield { type: 'message_stop', stopReason: 'end_turn' };
    throw new Error('provider iterator failed after stop');
  }
  const forwarded: ModelStreamEvent[] = [];
  await assert.doesNotReject(async () => {
    for await (const event of enforceSingleModelTerminal(stopThenThrowStream(), {
      onPostTerminalException: (error) => postTerminalErrors.push(error),
    })) {
      forwarded.push(event);
    }
  });

  assert.deepEqual(
    forwarded.map((event) => event.type),
    ['message_stop'],
  );
  assert.equal(postTerminalErrors.length, 1);
  assert.match(String(postTerminalErrors[0]), /provider iterator failed after stop/);
});

async function requestModelStream(traceId: string): Promise<Response> {
  return app.request('/api/model/stream', {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      'x-locode-agent-trace-id': traceId,
      'x-locode-agent-run-id': 'run_terminal_boundary',
      'x-locode-model-request-id': 'model_terminal_boundary',
    },
    body: JSON.stringify({
      provider: 'openai',
      request: {
        model: 'local-small-model',
        system: 'test',
        messages: [{ id: 'user_1', role: 'user', content: 'hello' }],
        tools: [],
      },
    }),
  });
}

function parseModelEvents(output: string): Array<{ type?: string }> {
  return output
    .trim()
    .split(/\r?\n/)
    .filter(Boolean)
    .map((line) => JSON.parse(line) as { type?: string });
}

async function startProvider(
  mode:
    | 'incomplete'
    | 'complete'
    | 'duplicate-terminal'
    | 'rate-limit-once'
    | 'chunk-burst'
    | 'malformed-tool',
): Promise<{ server: Server; baseUrl: string }> {
  let requests = 0;
  const server = createServer((_request, response) => {
    requests += 1;
    if (mode === 'rate-limit-once' && requests === 1) {
      response.writeHead(429, {
        'content-type': 'application/json; charset=utf-8',
        'retry-after': '0.05',
        'x-ratelimit-remaining-requests': '0',
      });
      response.end('{"error":"rate limited"}');
      return;
    }
    response.writeHead(200, {
      'content-type': 'text/event-stream; charset=utf-8',
      'x-request-id': 'provider-request-1',
    });
    response.flushHeaders();
    if (mode === 'malformed-tool') {
      response.write(
        `data: ${JSON.stringify({
          choices: [
            {
              delta: {
                tool_calls: [
                  {
                    index: 0,
                    id: 'call_malformed_stage',
                    function: {
                      name: 'mcp__locode_artifact__stage',
                      arguments: '{"artifacts":[',
                    },
                  },
                ],
              },
              finish_reason: null,
            },
          ],
        })}\n\n`,
      );
      response.write(
        `data: ${JSON.stringify({
          choices: [{ delta: {}, finish_reason: 'tool_calls' }],
        })}\n\n`,
      );
      response.write('data: [DONE]\n\n');
      response.end();
      return;
    }
    const chunkCount = mode === 'chunk-burst' ? 8_000 : 1;
    for (let index = 0; index < chunkCount; index += 1) {
      response.write(
        `data: ${JSON.stringify({
          choices: [
            {
              delta: { content: mode === 'chunk-burst' ? 'x' : 'partial answer' },
              finish_reason: null,
            },
          ],
        })}\n\n`,
      );
    }
    if (mode !== 'incomplete') {
      response.write(
        `data: ${JSON.stringify({
          choices: [{ delta: {}, finish_reason: 'stop' }],
          usage: { prompt_tokens: 1, completion_tokens: 2 },
        })}\n\n`,
      );
      if (mode === 'duplicate-terminal') {
        response.write(
          `data: ${JSON.stringify({
            choices: [{ delta: {}, finish_reason: 'stop' }],
          })}\n\n`,
        );
      }
      response.write('data: [DONE]\n\n');
    }
    response.end();
  });
  await new Promise<void>((resolve, reject) => {
    server.once('error', reject);
    server.listen(0, '127.0.0.1', () => resolve());
  });
  const address = server.address();
  if (!address || typeof address === 'string') throw new Error('Provider did not bind a port.');
  return { server, baseUrl: `http://127.0.0.1:${address.port}/v1` };
}

async function closeServer(server: Server): Promise<void> {
  await new Promise<void>((resolve, reject) => {
    server.close((error) => (error ? reject(error) : resolve()));
  });
}

function uniqueId(prefix: string): string {
  return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 10)}`;
}

function restoreEnv(name: string, value: string | undefined): void {
  if (value === undefined) delete process.env[name];
  else process.env[name] = value;
}
