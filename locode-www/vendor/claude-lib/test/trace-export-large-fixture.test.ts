import 'fake-indexeddb/auto';
import { expect, it, vi } from 'vitest';
import { ClaudeWebDatabase, exportAgentTraceBundle } from '../packages/web/src/index.js';

it('exports all 5000 retained fixture records rather than a drawer page', async () => {
  const db = new ClaudeWebDatabase(`pilot-ui-trace-export-${crypto.randomUUID()}`);
  const traceId = 'fixture-trace';
  const rows = Array.from({ length: 5000 }, (_, i) => ({
    id: `event-${i}`,
    traceId,
    runId: 'root',
    rootRunId: 'root',
    sessionId: 'fixture-session',
    timestamp: new Date(1700000000000 + i).toISOString(),
    source: 'fixture',
    sourceSequence: i,
    level: 'info' as const,
    event: `event-${i}`,
    sizeBytes: 120,
    data: { data: { value: i } },
  }));
  const serverNdjson = rows.map((row) => JSON.stringify(row)).join('\n') + '\n';
  const fetchImpl = vi.fn(async () =>
    Response.json({
      traceId,
      eventCount: rows.length,
      detailEventCount: 0,
      ndjson: serverNdjson,
      detailNdjson: '',
    }),
  );
  try {
    await db.open();
    await db.agentTraceEvents.bulkPut(rows);
    await db.agentTraceRuns.put({
      id: 'fixture-root',
      traceId,
      runId: 'root',
      rootRunId: 'root',
      level: 'detailed',
      status: 'completed',
      eventCount: 5000,
      startedAt: rows[0]!.timestamp,
      endedAt: rows[4999]!.timestamp,
      updatedAt: rows[4999]!.timestamp,
    });
    const start = performance.now();
    const result = await exportAgentTraceBundle({
      db,
      traceId,
      fetchImpl,
      includeDetail: true,
      session: [{ role: 'user', content: 'Fixture only' }],
    });
    const JSZip = (await import('../packages/web/node_modules/jszip/lib/index.js')).default;
    const zip = await JSZip.loadAsync(await result.blob.arrayBuffer());
    const manifest = JSON.parse(await zip.file('manifest.json')!.async('string'));
    expect(manifest.clientEventCount).toBe(5000);
    expect(manifest.serverEventCount).toBe(5000);
    const exported = await zip.file('client-events.ndjson')!.async('string');
    expect(exported.trim().split('\n')).toHaveLength(5000);
    expect(exported).toContain('event-4999');
    expect(await zip.file('server-events.ndjson')!.async('string')).toBe(serverNdjson);
    expect(result.warnings).toEqual([]);
    expect(JSON.parse(await zip.file('session.json')!.async('string'))).toEqual([
      { role: 'user', content: expect.objectContaining({ redacted: true, chars: 12 }) },
    ]);
    expect(fetchImpl).toHaveBeenCalledTimes(1);
    console.info('Complete Trace fixture export', {
      clientRecords: 5000,
      serverRecords: 5000,
      bytes: result.blob.size,
      ms: Math.round(performance.now() - start),
    });
  } finally {
    db.close();
    await db.delete();
  }
}, 30000);
