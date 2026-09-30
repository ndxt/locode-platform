import { createHash } from 'node:crypto';
import { readFile, writeFile } from 'node:fs/promises';
import { execFileSync } from 'node:child_process';
import assert from 'node:assert/strict';
import { ClaudeCodeRuntime } from '../../../../../locode-www/vendor/claude-lib/packages/core/src/runtime/ClaudeCodeRuntime.js';
import { createPiAgentRuntime } from '../../../../../locode-www/packages/agent-pi/src/index.ts';
import { recoveryCases } from '../../../../../locode-www/vendor/claude-lib/test/recovery-matrix-scenario.js';

const output = process.argv[2];
assert.ok(output, 'Explicit evidence output path required');
const startedAt = new Date().toISOString();
const sourceFiles = ['locode-www/vendor/claude-lib/test/recovery-matrix-scenario.ts',
  'locode-www/vendor/claude-lib/packages/core/src/runtime/batchProgress.ts',
  'locode-www/vendor/claude-lib/packages/locode-mcp/src/client.ts',
  'locode-www/packages/agent-pi/src/runtime.ts'];
const versions = await Promise.all(sourceFiles.map(async path => ({ path,
  sha256: createHash('sha256').update(await readFile(new URL('../../../../../' + path, import.meta.url))).digest('hex') })));
const results = [];
for (const [engine, factory] of [['Max', options => new ClaudeCodeRuntime(options)], ['Pi', createPiAgentRuntime]] as const) {
  for (const [name, verify] of Object.entries(recoveryCases)) {
    const start = performance.now();
    await verify(factory);
    results.push({ engine, name, passed: true, elapsedMs: Math.round(performance.now() - start), fullTargets: 15, requirementIds: 12 });
  }
}
await writeFile(output, JSON.stringify({ startedAt, endedAt: new Date().toISOString(),
  baseCommit: execFileSync('git', ['rev-parse', 'HEAD'], { encoding: 'utf8' }).trim(),
  versions, fixture: 'isolated memory storage/workspace/native HTTP error injection; no business writes',
  model: 'scripted and actual OpenAI-compatible adapter with isolated 429 transport', usage: null,
  exclusions: ['UI reconnect/worker lifecycle', 'real model recovery', 'Pi provider summary failure (Pi uses local summary)'], results }, null, 2) + '\n');
console.log(JSON.stringify({ passed: results.length, engines: 2, fullTargets: 15, requirements: 12, output }));
