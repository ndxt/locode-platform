import assert from 'node:assert/strict';
import { writeFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { connect } from './backend.mjs';

const outputPath = process.argv[2];
assert.ok(outputPath, 'Explicit output path required');
const fileId = '65ddb66874cc4e62a28f9018efb565b5';
const { service } = await connect();
const current = await service.readFile({ fileId, fileType: 'md' });
assert.equal(typeof current.source, 'string');
// An in-memory comparison only. Never save this hypothetical annotation to the plan.
const proposed = `${current.source}\n<!-- readonly comparison measurement -->\n`;
const [bounded] = await service.diffArtifacts({
  artifacts: [{ fileId, fileType: 'md', source: proposed }],
});
assert.equal(bounded.baseReadback, 'observed');
assert.equal(bounded.snapshot.baseDigest, createHash('sha256').update(JSON.stringify({ source: current.source })).digest('hex'), 'Baseline changed during measurement');
assert.equal(bounded.changePage.total, 1);
assert.equal(bounded.changes[0].path, '$.source');
const oldShape = {
  artifactIndex: 0, fileType: 'md', fileId, operation: 'update', changed: true,
  changes: [{ path: '$.source', type: 'changed', before: current.source, after: proposed }],
};
const boundedBytes = Buffer.byteLength(JSON.stringify(bounded));
const priorBytes = Buffer.byteLength(JSON.stringify(oldShape));
const report = {
  caseId: 'CONTEXT-16', observedAt: new Date().toISOString(), fileId,
  source: 'Current independently read native plan; hypothetical in-memory single-source change',
  comparison: bounded.snapshot, totalChanges: bounded.changePage.total,
  priorFullValueBytes: priorBytes, boundedBytes,
  reductionPercent: Number(((1 - boundedBytes / priorBytes) * 100).toFixed(2)),
  writesAttempted: 0,
  boundaries: [
    'The former JSON result shape is reconstructed for this identical comparison; no historical model request was replayed.',
    'Only tool response bytes are measured; no model-token, global cost, or quality improvement is inferred.',
    'Contents and credentials are excluded from this evidence; the proposed annotation is never saved.',
  ],
};
await writeFile(outputPath, JSON.stringify(report, null, 2) + '\n');
console.log(JSON.stringify(report, null, 2));
