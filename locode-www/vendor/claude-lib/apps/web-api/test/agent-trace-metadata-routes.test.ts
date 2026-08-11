import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';

const traceRoot = await mkdtemp(join(tmpdir(), 'agent-trace-metadata-route-'));
process.env.NODE_ENV = 'production';
process.env.AGENT_TRACE_LEVEL = 'metadata';
process.env.AGENT_TRACE_MAX_LEVEL = 'metadata';
process.env.AGENT_TRACE_API_ENABLED = '1';
process.env.AGENT_TRACE_DIR = traceRoot;

const { app } = await import('../src/server.ts');

test('metadata trace API re-summarizes events and rejects detail ingestion', async () => {
  const traceId = 'trace_metadata_route';
  const runId = 'run_metadata_route';
  const event = {
    schemaVersion: 1,
    timestamp: new Date().toISOString(),
    source: 'browser.test',
    sourceSequence: 1,
    level: 'info',
    category: 'model',
    name: 'model.browser.request',
    context: { traceId, runId, rootRunId: runId, level: 'detailed' },
    data: { model: 'local-model', prompt: 'private browser prompt' },
  };

  try {
    const configResponse = await app.request('/api/agent-traces/config');
    assert.equal(configResponse.status, 200);
    const config = (await configResponse.json()) as Record<string, unknown>;
    assert.equal(config.enabled, true);
    assert.equal(config.apiEnabled, true);
    assert.equal(config.level, 'metadata');
    assert.equal(config.maxLevel, 'metadata');
    assert.equal(config.enforceMaxLevel, true);

    const detailResponse = await app.request('/api/agent-traces/events', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ events: [], detailEvents: [event] }),
    });
    assert.equal(detailResponse.status, 403);
    assert.equal(
      ((await detailResponse.json()) as { code?: string }).code,
      'AGENT_TRACE_DETAIL_DISABLED',
    );

    const ingestResponse = await app.request('/api/agent-traces/events', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ events: [event] }),
    });
    assert.equal(ingestResponse.status, 200);

    const exportResponse = await app.request(`/api/agent-traces/${traceId}/export`);
    assert.equal(exportResponse.status, 200);
    const exported = (await exportResponse.json()) as {
      ndjson: string;
      events: Array<{ context?: { level?: string }; data?: Record<string, unknown> }>;
      detailEvents: unknown[];
    };
    assert.equal(exported.events[0]?.context?.level, 'metadata');
    assert.equal(exported.events[0]?.data?.model, 'local-model');
    assert.doesNotMatch(exported.ndjson, /private browser prompt/);
    assert.equal(exported.detailEvents.length, 0);
  } finally {
    await app.request(`/api/agent-traces/${traceId}`, { method: 'DELETE' });
    await rm(traceRoot, { recursive: true, force: true });
  }
});
