import assert from 'node:assert/strict';
import { access, readFile, writeFile } from 'node:fs/promises';

const [beforePath, afterPath, output] = process.argv.slice(2);
assert.ok(beforePath && afterPath && output);
try { await access(output); throw new Error('Preserve existing comparison'); }
catch (error) { if (error.code !== 'ENOENT') throw error; }
const [before, after] = await Promise.all([beforePath, afterPath].map(async path =>
  JSON.parse(await readFile(path, 'utf8'))));
assert.equal(before.targetDenominator, 15); assert.equal(after.targetDenominator, 15);
assert.equal(before.requirementDenominator, 12); assert.equal(after.requirementDenominator, 12);
assert.deepEqual(after.artifacts.map(a => a.fileId), before.artifacts.map(a => a.fileId));
const artifacts = after.artifacts.map(current => {
  const original = before.artifacts.find(a => a.fileId === current.fileId);
  assert.equal(current.nativeGraphSha256, original.nativeGraphSha256, 'Query graph changed');
  assert.equal(current.unreviewedContractFieldsSha256, original.unreviewedContractFieldsSha256,
    'Unreviewed contract fields changed');
  assert.equal(current.responseDescriptionsMissing.length, 0, 'Response descriptions remain incomplete');
  assert.notEqual(current.responseSchemaSha256, original.responseSchemaSha256);
  assert.equal(current.publication.draftDigest, current.publication.publishedDigest);
  assert.notEqual(current.publication.publishedDigest, original.publication.publishedDigest);
  return { fileId: current.fileId, missingBefore: original.responseDescriptionsMissing.length,
    missingAfter: 0, queryGraphPreserved: true, unreviewedContractFieldsPreserved: true,
    publishedDigest: current.publication.publishedDigest, publication: current.publication,
    nativeGraphSha256: current.nativeGraphSha256 };
});
const report = { caseId: 'VERTICAL-001', observedAt: new Date().toISOString(),
  beforePath, afterPath, targetDenominator: 15, requirementDenominator: 12,
  globalComplete: false, writes: 0, artifacts,
  boundary: 'Native metadata and publication proof only; not runtime or full R08 semantic acceptance.' };
await writeFile(output, JSON.stringify(report, null, 2) + '\n');
console.log(JSON.stringify({ output, passed: artifacts.length, denominator: before.artifacts.length,
  missingBefore: artifacts.map(a => a.missingBefore), missingAfter: artifacts.map(a => a.missingAfter) }));
