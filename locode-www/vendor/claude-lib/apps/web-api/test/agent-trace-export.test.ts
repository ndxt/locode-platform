import 'fake-indexeddb/auto';
import assert from 'node:assert/strict';
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, test } from 'node:test';
import { ClaudeWebDatabase } from '../../../packages/web/src/database.ts';
import { exportAgentTraceBundle } from '../../../packages/web/src/agentTrace.ts';

const traceId = 'trace_export_bounded';
const traceRoot = await mkdtemp(join(tmpdir(), 'agent-trace-export-'));
const context = { traceId, runId: 'run_export', rootRunId: 'run_export', level: 'detailed' };
const events = Array.from({ length: 3 }, (_, index) => ({
  schemaVersion: 1,
  timestamp: '2026-10-15T00:00:00.000Z',
  source: 'export.fixture',
  sourceSequence: index,
  level: 'debug',
  category: 'model',
  name: `model.fixture.${index}`,
  context,
  data: { observation: '"\\\n'.repeat(180) },
}));
const detailEvents = events.slice(0, 2);
const ndjson = events.map((event) => JSON.stringify(event)).join('\n') + '\n';
const detailNdjson = detailEvents.map((event) => JSON.stringify(event)).join('\n') + '\n';
const rawBytes = Buffer.byteLength(ndjson) + Buffer.byteLength(detailNdjson);
const maxBytes = rawBytes + 8;
process.env.AGENT_TRACE_LEVEL = 'detailed';
process.env.AGENT_TRACE_MAX_LEVEL = 'detailed';
process.env.AGENT_TRACE_API_ENABLED = '1';
process.env.AGENT_TRACE_EXPORT_MAX_BYTES = String(maxBytes);
process.env.AGENT_TRACE_DIR = traceRoot;
const { app } = await import('../src/server.ts');
const dateDir = join(traceRoot, '2026-10-15');
await mkdir(dateDir, { recursive: true });
await writeFile(join(dateDir, `${traceId}.jsonl`), ndjson, 'utf8');
await writeFile(join(dateDir, `${traceId}.detail.jsonl`), detailNdjson, 'utf8');

after(async () => {
  await rm(traceRoot, { recursive: true, force: true });
});

test('raw-bounded export has one canonical wire copy and preserves every ZIP record', async () => {
  const oldDuplicatedPayload = JSON.stringify({
    traceId,
    events,
    serverEvents: events,
    detailEvents,
    serverDetailEvents: detailEvents,
    ndjson,
    detailNdjson,
  });
  assert.ok(rawBytes < maxBytes);
  assert.ok(Buffer.byteLength(oldDuplicatedPayload) > maxBytes);
  const response = await app.request(`/api/agent-traces/${traceId}/export`);
  assert.equal(response.status, 200);
  const body = await response.text();
  // JSON escaping may exceed the raw limit even after deduplication.
  assert.ok(Buffer.byteLength(body) > maxBytes);
  const payload = JSON.parse(body);
  assert.deepEqual(Object.keys(payload).sort(), [
    'detailEventCount',
    'detailNdjson',
    'eventCount',
    'ndjson',
    'traceId',
  ]);
  assert.equal(payload.eventCount, events.length);
  assert.equal(payload.detailEventCount, detailEvents.length);
  assert.equal(payload.ndjson, ndjson);
  assert.equal(payload.detailNdjson, detailNdjson);

  const db = new ClaudeWebDatabase(`trace-export-boundary-${crypto.randomUUID()}`);
  try {
    const result = await exportAgentTraceBundle({
      db,
      traceId,
      fetchImpl: async (input) => app.request(String(input)),
    });
    assert.deepEqual(result.warnings, []);
    const JSZip = (await import('../../../packages/web/node_modules/jszip/lib/index.js')).default;
    const zip = await JSZip.loadAsync(await result.blob.arrayBuffer());
    const metadata = await zip.file('server-events.ndjson')!.async('string');
    const detail = await zip.file('server-detail-events.ndjson')!.async('string');
    assert.equal(metadata, ndjson);
    assert.equal(detail, detailNdjson);
    assert.deepEqual(
      metadata
        .trim()
        .split('\n')
        .map((line) => JSON.parse(line)),
      events,
    );
    assert.deepEqual(
      detail
        .trim()
        .split('\n')
        .map((line) => JSON.parse(line)),
      detailEvents,
    );
    const manifest = JSON.parse(await zip.file('manifest.json')!.async('string'));
    assert.equal(manifest.serverEventCount, events.length);
    assert.equal(manifest.serverDetailEventCount, detailEvents.length);
    assert.deepEqual(manifest.warnings, []);
  } finally {
    db.close();
    await db.delete();
  }
});

test('truly oversized raw export remains 413 and the bundle reports missing server evidence', async () => {
  const oversizedId = 'trace_export_oversized';
  const oversized = ndjson.replaceAll(traceId, oversizedId).repeat(3);
  assert.ok(Buffer.byteLength(oversized) > maxBytes);
  await writeFile(join(dateDir, `${oversizedId}.jsonl`), oversized, 'utf8');
  const response = await app.request(`/api/agent-traces/${oversizedId}/export`);
  assert.equal(response.status, 413);
  assert.deepEqual(await response.json(), {
    error: `Agent trace export exceeds ${maxBytes} bytes.`,
    code: 'AGENT_TRACE_EXPORT_TOO_LARGE',
    maxBytes,
  });
  const db = new ClaudeWebDatabase(`trace-export-oversized-${crypto.randomUUID()}`);
  try {
    const result = await exportAgentTraceBundle({
      db,
      traceId: oversizedId,
      fetchImpl: async (input) => app.request(String(input)),
    });
    assert.deepEqual(result.warnings, ['Sidecar trace unavailable: Trace export failed: 413']);
    const JSZip = (await import('../../../packages/web/node_modules/jszip/lib/index.js')).default;
    const zip = await JSZip.loadAsync(await result.blob.arrayBuffer());
    const manifest = JSON.parse(await zip.file('manifest.json')!.async('string'));
    assert.equal(manifest.serverEventCount, 0);
    assert.equal(manifest.serverDetailEventCount, 0);
    assert.deepEqual(manifest.warnings, result.warnings);
    assert.equal(await zip.file('server-events.ndjson')!.async('string'), '');
  } finally {
    db.close();
    await db.delete();
  }
});
