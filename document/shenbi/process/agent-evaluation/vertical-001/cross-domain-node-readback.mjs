import assert from 'node:assert/strict';
import { writeFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { connect } from './backend.mjs';
import { connectActor } from './actor-client.mjs';

const output = process.argv[2];
assert.ok(output);
const { client } = await connect();
const actor = await connectActor('B');
const flowCode = 'c38161b2654f17c00a2e3b';
const flowInstId = '0359218dae664907b23094bd5ad8eb3c';
const nodeInstId = '3116d3abbe94450a9f074a49a6b1c8da';
const nodes = await actor.client.request('/flow/view/nodeStats', { query: {
  queryType: 'A', applicationId: 'TestOnt01', flowInstId, nodeInstId, pageNo: 1, pageSize: 10,
} });
assert.equal(nodes.objList.length, 1);
const node = nodes.objList[0];
assert.equal(node.nodeInstId, nodeInstId);
assert.equal(node.nodeCode, 'review');
const definition = await client.request(`/flow/define/json/${flowCode}/${node.flowVersion}`);
const failures = [];
for (const logId of ['jFxkFYsoRiCtSQsjjxN9tQ', 'D5iLBkv5T--nhgZ0aHY1PQ']) {
  const log = await client.request(`/dde/log/${logId}`);
  assert.equal(log.optApiId, '322857e86c216686fdae36');
  failures.push({ logId, runner: log.runner, nodeCount: log.nodeCount,
    nodeSuccessPieces: log.nodeSuccessPieces, otherMessage: log.otherMessage,
    runBeginTime: log.runBeginTime });
}
const report = { caseId: 'VERTICAL-001', observedAt: new Date().toISOString(),
  requirementDenominator: 12, targetDenominator: 15, globalComplete: false,
  query: { applicationId: 'TestOnt01', flowInstId, nodeInstId, total: nodes.pageDesc?.totalRows ?? null },
  node: Object.fromEntries(['nodeInstId', 'nodeId', 'nodeCode', 'nodeState', 'flowInstId',
    'flowCode', 'flowVersion', 'flowOptId', 'flowState'].map(key => [key, node[key] ?? null])),
  definitionSha256: createHash('sha256').update(JSON.stringify(definition)).digest('hex'), failures,
  conclusion: 'Joined node query includes review nodeCode. Raw node-instance views have a different shape; absence there is not a query-contract failure. Native expression regression reproduces bare indexed path truncation; ${path} resolves the same identity guard.',
  boundaries: ['GET only; no workflow/business writes or retries.', 'Readback does not establish successful approval.'] };
await writeFile(output, JSON.stringify(report, null, 2) + '\n');
console.log(JSON.stringify({ observedNode: node.nodeInstId, nodeCode: node.nodeCode, failureCount: failures.length }));
