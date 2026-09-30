import assert from 'node:assert/strict';
import { writeFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { connect } from './backend.mjs';

const output = process.argv[2];
assert.ok(output, 'Explicit evidence output required');
const ids = [
  '6f947b7dd41af055cd4fd39061a87283',
  '5cbf395fd649f6a735b064c721fda2ff',
  '89cf8e132eedeacdc8d7c5c6f178d33d',
  '5cc6abd2fcd4cb53a98579457cfe3bae',
];
const { service } = await connect();
const artifacts = [];
for (const fileId of ids) {
  try {
    const saved = await service.readFile({ fileId, fileType: 'page' });
    const context = await service.readPageTestContext({ fileId });
    const validation = await service.validatePageStatic({ fileId });
    assert.equal(saved.ref.fileId, fileId);
    assert.equal(context.ref.fileId, fileId);
    assert.equal(validation.ref.fileId, fileId);
    artifacts.push({
      fileId,
      readAt: new Date().toISOString(),
      contentSha256: createHash('sha256').update(JSON.stringify(saved.content)).digest('hex'),
      readback: 'observed',
      context,
      validation,
      semanticAcceptance: null,
      runtimeAcceptance: null,
    });
  } catch (error) {
    artifacts.push({ fileId, readback: 'failed', errorType: error.name, semanticAcceptance: null, runtimeAcceptance: null });
  }
}
await writeFile(output, JSON.stringify({
  caseId: 'VERTICAL-001', observedAt: new Date().toISOString(), pageDenominator: ids,
  artifacts, boundaries: ['All four original IDs retained, including unreadable/missing pages.', 'Fresh native read and static checks do not establish rendered interaction or backend business semantics.'],
}, null, 2) + '\n');
console.log(JSON.stringify({ output, read: artifacts.filter(a => a.readback === 'observed').length, denominator: ids.length }));
