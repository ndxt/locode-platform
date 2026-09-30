import assert from 'node:assert/strict';
import { access, writeFile } from 'node:fs/promises';
import { connect } from './backend.mjs';
import { projectFileRead } from '../../../../../locode-www/vendor/claude-lib/packages/locode-mcp/dist/contextProjection.js';

const [output] = process.argv.slice(2);
assert.ok(output);
try { await access(output); throw new Error('Preserve existing measurement'); }
catch (error) { if (error.code !== 'ENOENT') throw error; }
const { client, service } = await connect();
const ids = ['322857e86c216686fdae36', 'a611b540138b4fd0e3676e'];
const before = await client.request('/dde/info/publication-status', { query: { applicationId: 'TestOnt01' } });
const measurements = [];
for (const fileId of ids) {
  const source = projectFileRead(await service.readFile({ fileId, fileType: 'api' }));
  const receipt = await service.publishArtifact({ fileId, fileType: 'api', confirmPublish: false });
  assert.ok(receipt.ok && !receipt.writeAttempted && receipt.readback === 'observed');
  assert.equal(receipt.status.status, 'published');
  assert.equal(receipt.status.draftDigest, receipt.status.publishedDigest);
  assert.equal(receipt.nextAction.kind, 'none');
  assert.equal(receipt.status.draftDigest, before.find(row => row.optApiId === fileId)?.draftDigest);
  measurements.push({ fileId, publishedDigest: receipt.status.publishedDigest,
    contentRevision: receipt.status.contentRevision,
    fullFileReadJsonBytes: Buffer.byteLength(JSON.stringify(source)),
    existingPublicationReceiptJsonBytes: Buffer.byteLength(JSON.stringify(receipt)),
    redundantReadOmittedAfterReceipt: true, writeAttempted: receipt.writeAttempted });
}
const after = await client.request('/dde/info/publication-status', { query: { applicationId: 'TestOnt01' } });
for (const fileId of ids) assert.deepEqual(after.find(row => row.optApiId === fileId), before.find(row => row.optApiId === fileId));
const report = { measuredAt: new Date().toISOString(), measurements, unchangedVersions: true,
  providerUsage: null, overallTokenBenefit: null,
  boundary: 'Compare only JSON payload bytes. The native digest-matched receipt already exists after publication; full source remains required for editing and version drift. No execution cache or business writes.' };
await writeFile(output, JSON.stringify(report, null, 2) + '\n');
console.log(JSON.stringify(report));
