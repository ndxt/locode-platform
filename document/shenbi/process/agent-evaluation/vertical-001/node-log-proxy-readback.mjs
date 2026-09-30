import assert from 'node:assert/strict';
import { access, writeFile } from 'node:fs/promises';
import { connect } from './backend.mjs';

const [output] = process.argv.slice(2);
assert.ok(output);
try { await access(output); throw new Error('Preserve the existing readback'); }
catch (error) { if (error.code !== 'ENOENT') throw error; }
const report = { capturedAt: new Date().toISOString(), transport: '5173 frontend proxy to 8080',
  writes: 0, globalComplete: false, targetDenominator: 15, requirementDenominator: 12, nodes: [] };
try {
  const { client } = await connect('admin', true);
  const app = await client.request('/app/info/TestOnt01');
  const api = await client.request('/dde/meta/322857e86c216686fdae36');
  report.loginAndProxy = { applicationId: app.applicationId, apiId: api.optApiId,
    canonicalSchemaPresent: !!api.requestBody?.schema, responseCount: api.responses?.length ?? null };
  assert.equal(app.applicationId, 'TestOnt01');
  assert.equal(api.optApiId, '322857e86c216686fdae36');
  for (const [flowInstId, nodeInstId, tag] of [
    ['0359218dae664907b23094bd5ad8eb3c', '3116d3abbe94450a9f074a49a6b1c8da', 'agree'],
    ['65b8c403bb3647f883aebb16e69c74f5', '98b05ef91c8546109d6376856bcd7dcd', 'reject'],
  ]) {
    const logs = await client.request(`/flow/manager/nodeLogs/${flowInstId}/${nodeInstId}`);
    const entry = { flowInstId, nodeInstId, expectedTag: tag, logCount: logs.length,
      receipts: logs.map(log => ({ logId: log.logId, optTag: log.optTag, oldValue: log.oldValue,
        optMethod: log.optMethod, userCode: log.userCode })) };
    report.nodes.push(entry);
    assert.equal(logs.length, 1, 'Only the original decision receipt belongs to this node');
    assert.equal(logs[0].optTag, flowInstId);
    assert.equal(logs[0].oldValue, nodeInstId);
    assert.equal(logs[0].userCode, 'Uscubjwi');
    assert.equal(logs[0].optMethod, 'submitNode');
  }
  report.passed = true;
} catch (error) {
  report.passed = false;
  report.failure = { businessCode: error.businessCode ?? null, httpStatus: error.httpStatus ?? null,
    reason: error instanceof assert.AssertionError ? error.message : 'Login or native proxy readback failed' };
} finally {
  await writeFile(output, JSON.stringify(report, null, 2) + '\n');
  console.log(JSON.stringify({ output, passed: report.passed, nodeCounts: report.nodes.map(n => n.logCount),
    failure: report.failure ?? null }));
}
