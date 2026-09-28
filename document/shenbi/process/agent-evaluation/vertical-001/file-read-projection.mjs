import assert from 'node:assert/strict';
import { writeFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { connect } from './backend.mjs';
import { executeLocodeArtifactTool, LOCODE_FILE_READ_TOOL_NAME } from '../../../../../locode-www/vendor/claude-lib/packages/locode-mcp/dist/index.js';

assert.ok(process.argv[2], 'Explicit evidence output path required');
const { service } = await connect();
const input = { fileId: '65ddb66874cc4e62a28f9018efb565b5' };
const internal = await service.readFile(input);
const projected = await executeLocodeArtifactTool(service, LOCODE_FILE_READ_TOOL_NAME, input);
assert.equal(internal.source, projected.source, 'Separate reads must observe identical content');
assert.equal(internal.ref.raw.lastUpdateTime, projected.ref.raw.lastUpdateTime);
const { docContent, ...metadata } = internal.ref.raw;
assert.equal(docContent, internal.source);
assert.deepEqual(projected.ref.raw, metadata);
assert.equal(Object.hasOwn(projected.ref.raw, 'docContent'), false);
const internalChars = JSON.stringify(internal, null, 2).length;
const publicChars = JSON.stringify(projected, null, 2).length;
const evidence = {
  caseId: 'VERTICAL-CONTEXT-002', capturedAt: new Date().toISOString(), fileId: input.fileId,
  contentSha256: createHash('sha256').update(internal.source).digest('hex'),
  lastUpdateTime: projected.ref.raw.lastUpdateTime, internalChars, publicChars,
  reductionPercent: Number((100 * (1 - publicChars / internalChars)).toFixed(2)),
  contentIdentical: true, remainingMetadataIdentical: true, internalReadUnmodified: internal.ref.raw.docContent === internal.source,
  boundaries: ['Two independent backend reads of the same stable version; public production tool projection.', 'Character measurement is not model token/cost savings or semantic acceptance.', 'Does not establish the browser has loaded this build.'],
};
await writeFile(process.argv[2], JSON.stringify(evidence, null, 2) + '\n');
console.log(JSON.stringify(evidence, null, 2));
