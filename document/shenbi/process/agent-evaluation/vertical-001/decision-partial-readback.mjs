import assert from 'node:assert/strict';
import { readFile, writeFile, access } from 'node:fs/promises';
import { connect } from './backend.mjs';

const output = process.argv[2];
assert.ok(output);
try { await access(output); throw new Error('Read existing evidence rather than overwrite it'); }
catch (error) { if (error.code !== 'ENOENT') throw error; }
const runtime = JSON.parse(await readFile(new URL('./native-runtime-attempt-6.json', import.meta.url), 'utf8'));
const { client, service } = await connect();
const report = { caseId: 'VERTICAL-001', observedAt: new Date().toISOString(),
  targetDenominator: 15, requirementDenominator: 12, globalComplete: false, artifacts: [],
  nativeLogTimeZone: '+08:00',
  boundaries: ['Native GET/read only; no replay of confirmed workflow decisions or business recovery writes.',
    'Business remains pending while native workflow decisions are terminal; HTTP business failure does not prove no side effect.'] };
for (const fileId of [runtime.api.approve, runtime.api.reject]) {
  const artifact = await service.readFile({ fileId, fileType: 'api' });
  const entry = { fileId, nodes: artifact.content.nodes.map(node => ({
    id: node.id, kind: node.kind, config: ['sql-run', 'sql-write'].includes(node.kind) ? node.config : null,
  })), failures: [], logReadError: null };
  report.artifacts.push(entry);
  await writeFile(output, JSON.stringify(report, null, 2) + '\n');
  try {
    const logs = await client.request('/dde/log', { query: {
    topUnit: 'Toftxj8v', applicationId: 'TestOnt01', optApiId: fileId, pageNo: 1, pageSize: 100,
  } });
  assert.ok(Array.isArray(logs.objList));
  const recent = logs.objList.filter(log =>
    Date.parse(log.runBeginTime.replace(' ', 'T') + '+08:00') >= Date.parse(runtime.startedAt));
  assert.ok(recent.length, 'The actual runtime failure log must be present');
  for (const row of recent) {
    const log = await client.request(`/dde/log/${row.logId}`);
    assert.equal(log.optApiId, fileId);
    if (Date.parse(log.runBeginTime.replace(' ', 'T') + '+08:00') < Date.parse(runtime.startedAt)) continue;
    entry.failures.push(Object.fromEntries(['logId', 'runner', 'nodeCount', 'nodeSuccessPieces',
      'otherMessage', 'runBeginTime'].map(key => [key, log[key] ?? null])));
  }
  } catch (error) {
    entry.logReadError = { httpStatus: error.httpStatus ?? null,
      businessCode: error.businessCode ?? null, failureKind: error.failureKind ?? null };
  }
}
await writeFile(output, JSON.stringify(report, null, 2) + '\n');
console.log(JSON.stringify(report.artifacts.map(artifact => ({ fileId: artifact.fileId,
  nodes: artifact.nodes.filter(node => node.config), failures: artifact.failures,
  logReadError: artifact.logReadError })), null, 2));
