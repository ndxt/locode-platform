import assert from 'node:assert/strict';
import { writeFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { connect } from './backend.mjs';
import { executeLocodeArtifactTool, LOCODE_DB_READ_CONTEXT_TOOL_NAME } from '../../../../../locode-www/vendor/claude-lib/packages/locode-mcp/dist/index.js';

assert.ok(process.argv[2], 'Explicit evidence output path required');
const { service } = await connect();
const input = { resourceId: 'TestOnt01:H2', tableId: '4_yRNFbJQGeJWUrkck-lrw' };
const internal = await service.readDatabaseContext(input);
const projected = await executeLocodeArtifactTool(service, LOCODE_DB_READ_CONTEXT_TOOL_NAME, input);
assert.ok(internal.tableContext);
assert.equal(projected.scope, 'target');
assert.equal(projected.catalogTableCount, internal.context.tables.length);
assert.equal(projected.context.tables.length, 1);
assert.equal(projected.context.tables[0].tableId, internal.tableContext.tableId);
const { metadataColumns, ...expectedTable } = internal.tableContext;
if (expectedTable.columnsSource === 'draft') delete expectedTable.draftColumns;
assert.deepEqual(projected.tableContext, expectedTable, 'Separate reads must observe identical target data');
assert.deepEqual(metadataColumns, internal.tableContext.columns);
const related = internal.context.relations?.filter((r) =>
  r.parentTableId === internal.tableContext.metadataTableId || r.childTableId === internal.tableContext.metadataTableId);
assert.deepEqual(projected.context.relations ?? [], related ?? []);
assert.ok(projected.context.tables.every((t) => !Object.hasOwn(t, 'raw')));
assert.equal(Object.hasOwn(projected.resource, 'raw'), false);
assert.equal(Object.hasOwn(projected.tableContext, 'metadataColumns'), false);
const measure = (space) => {
  const before = JSON.stringify(internal, null, space).length;
  const after = JSON.stringify(projected, null, space).length;
  return { before, after, reductionPercent: Number((100 * (1 - after / before)).toFixed(2)) };
};
const evidence = {
  caseId: 'VERTICAL-CONTEXT-003', capturedAt: new Date().toISOString(), input,
  tableId: internal.tableContext.tableId,
  targetContextSha256: createHash('sha256').update(JSON.stringify(expectedTable)).digest('hex'),
  catalogTableCount: internal.context.tables.length,
  relationCountBefore: internal.context.relations?.length ?? 0,
  relationCountAfter: projected.context.relations?.length ?? 0,
  columns: internal.tableContext.columns.length,
  draftColumns: internal.tableContext.draftColumns?.length ?? null,
  characterMeasurement: { compactJson: measure(undefined), prettyJson: measure(2) },
  targetDataIdentical: true, internalReadUnmodified: Object.hasOwn(internal.tableContext, 'metadataColumns'),
  boundaries: [
    'Two independent read-only backend reads; complete target context including rawTable, native identities and distinct draft columns compared.',
    'Public production tool projection; no sample business write or publication.',
    'Character counts are not model token/cost savings or semantic acceptance.',
    'Does not establish browser loading or fewer backend requests.',
  ],
};
await writeFile(process.argv[2], JSON.stringify(evidence, null, 2) + '\n');
console.log(JSON.stringify(evidence, null, 2));
