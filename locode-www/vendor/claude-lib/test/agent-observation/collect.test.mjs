import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

test('incremental evidence preserves attribution, privacy and independent usage accounting', () => {
  const tmpRoot = path.resolve(os.tmpdir());
  const dir = fs.mkdtempSync(path.join(tmpRoot, 'shenbi-evidence-test-'));
  try {
    const traceRoot = path.join(dir, 'traces');
    const outputRoot = path.join(dir, 'out');
    fs.mkdirSync(traceRoot);
    fs.mkdirSync(outputRoot);
    const configPath = path.join(dir, 'config.json');
    fs.writeFileSync(
      configPath,
      JSON.stringify({ sessionId: 'session-test', traceRoot, outputRoot }),
    );
    fs.writeFileSync(
      path.join(outputRoot, 'annotations.json'),
      JSON.stringify({
        interruptions: [{ traceId: 'trace-test', cause: 'user_manual_confirmed' }],
      }),
    );
    const event = (name, n, data, context = {}) => ({
      name,
      timestamp: `2026-09-24T03:00:${String(n).padStart(2, '0')}.000Z`,
      source: 'core.runtime',
      sourceSequence: n,
      context: {
        sessionId: 'session-test',
        traceId: 'trace-test',
        runId: 'run-test',
        toolUseId: 'call-test',
        ...context,
      },
      data,
    });
    const trace = path.join(traceRoot, 'trace_test.jsonl');
    const rows = [
      event('agent.run.started', 0, { model: 'model-test' }),
      event('tool.execution.started', 1, {
        toolName: 'Edit',
        secret: 'DO_NOT_EXPORT',
        arguments: { password: 'DO_NOT_EXPORT' },
      }),
      event('permission.requested', 2, { requestId: 'permission-test' }),
      event('permission.resolved', 4, { requestId: 'permission-test', behavior: 'allow' }),
      event('tool.execution.failed', 5, { toolName: 'Edit', isError: true }),
      event('model.turn.completed', 6, {
        usage: { input_tokens: 10, output_tokens: 2, cache_read_input_tokens: 3 },
      }),
      event('agent.turn.completed', 7, { usage: { input_tokens: 999, output_tokens: 999 } }),
      event('agent.run.failed', 8, {
        stopReason: 'error',
        usage: { input_tokens: 999, output_tokens: 999 },
      }),
      event('tool.execution.failed', 9, { toolName: 'OTHER_SESSION' }, { sessionId: 'unrelated' }),
    ];
    fs.writeFileSync(trace, rows.map((e) => JSON.stringify(e)).join('\n') + '\n');
    // A partial final line must survive the cursor without being counted as a corrupt record.
    const partial = JSON.stringify(event('context.analyzed', 10, { inputTokensEstimate: 100 }));
    fs.appendFileSync(trace, partial.slice(0, 20));
    const run = () =>
      JSON.parse(
        execFileSync(
          process.execPath,
          [fileURLToPath(new URL('./collect.mjs', import.meta.url)), configPath],
          { encoding: 'utf8' },
        ),
      );
    assert.equal(run().newEvents, 8);
    assert.equal(run().newEvents, 0);
    const summary = JSON.parse(fs.readFileSync(path.join(outputRoot, 'summary.json'), 'utf8'));
    assert.deepEqual(summary.runs[0].observedModelUsage, {
      input_tokens: 10,
      output_tokens: 2,
      cache_read_input_tokens: 3,
    });
    assert.equal(summary.runs[0].latestEngineCumulativeUsage.input_tokens, 999);
    assert.equal(summary.runs[0].tools.Edit.duration.medianMs, 4000);
    assert.equal(summary.runs[0].permissionResolutionLatency.medianMs, 2000);
    assert.equal(summary.runs[0].interruption.cause, 'user_manual_confirmed');
    const exported = fs.readFileSync(path.join(outputRoot, 'events.jsonl'), 'utf8');
    assert.ok(!exported.includes('DO_NOT_EXPORT') && !exported.includes('OTHER_SESSION'));
    fs.appendFileSync(trace, partial.slice(20) + '\n');
    assert.equal(run().newEvents, 1);
    // Simulate the journal being persisted before the cursor: rescanning must not duplicate it.
    fs.writeFileSync(path.join(outputRoot, 'cursors.json'), '{}');
    assert.equal(run().newEvents, 0);
    assert.equal(
      fs.readFileSync(path.join(outputRoot, 'events.jsonl'), 'utf8').trim().split('\n').length,
      9,
    );
  } finally {
    const absolute = path.resolve(dir);
    if (
      path.dirname(absolute) !== tmpRoot ||
      !path.basename(absolute).startsWith('shenbi-evidence-test-')
    )
      throw new Error('Unsafe cleanup target');
    fs.rmSync(absolute, { recursive: true, force: true });
  }
});
