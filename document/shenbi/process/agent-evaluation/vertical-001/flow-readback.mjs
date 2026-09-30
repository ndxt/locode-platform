import { createHash } from 'node:crypto';
import { writeFile } from 'node:fs/promises';
import { connect } from './backend.mjs';

const { client } = await connect();
const flowCode = 'c38161b2654f17c00a2e3b';
const report = { observedAt: new Date().toISOString(), flowCode, reads: [] };
for (const suffix of ['draft', 'last', 'versions']) {
  const path = `/flow/define/${suffix}/${flowCode}`;
  try {
    const result = await client.request(path);
    const rows = Array.isArray(result) ? result : result.objList ?? [result];
    report.reads.push({ path, result: rows.map((row) => ({
      flowCode: row.flowCode, flowVersion: row.flowVersion ?? null,
      flowState: row.flowState, moduleId: row.moduleId,
      firstNodeId: row.firstNodeId ?? null,
      nodeCount: Array.isArray(row.nodeList) ? row.nodeList.length : null,
      nodes: (row.nodeList ?? []).map((node) => ({
        nodeId: node.nodeId, nodeType: node.nodeType,
        stageCode: node.stageCode ?? null,
      })),
      sha256: createHash('sha256').update(JSON.stringify(row)).digest('hex'),
    })), total: result.total ?? null });
  } catch {
    report.reads.push({ path, outcome: 'read-failed' });
  }
}
await writeFile(process.argv[2], `${JSON.stringify(report, null, 2)}\n`);
console.log(JSON.stringify(report));
