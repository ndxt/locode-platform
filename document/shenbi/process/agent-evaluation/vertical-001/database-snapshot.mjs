import { writeFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { connect } from './backend.mjs';

const outputPath = process.argv[2];
if (!outputPath) throw new Error('Explicit output path required');
const resourceId = 'TestOnt01:H2';
const tableName = 'VE_20260928_REQUEST';
const { service } = await connect();
const { tableContext: table } = await service.readDatabaseContext({ resourceId, tableName });
if (!table || table.tableName !== tableName) throw new Error('Evaluation table is missing');
const targets = [
  ...(table.draftTableId ? [{ layer: 'draft', tableId: table.draftTableId }] : []),
  ...(table.metadataTableId ? ['metadata', 'physical'].map(layer => ({ layer, tableId: table.metadataTableId })) : []),
];
const layers = await Promise.all(targets.map(async target => {
  try {
    const snapshot = await service.readDatabaseVerification({ ...target, resourceId });
    return { readAt: new Date().toISOString(), snapshot, sha256: createHash('sha256').update(JSON.stringify(snapshot)).digest('hex') };
  } catch (error) {
    return { ...target, resourceId, readAt: new Date().toISOString(), readback: 'failed', errorType: error.name, accepted: false };
  }
}));
const comparison = table.metadataTableId && table.draftTableId
  ? await service.compareDatabaseLayers({ resourceId, tableId: table.metadataTableId, draftTableId: table.draftTableId })
  : null;
const report = {
  caseId: 'VERTICAL-001', observedAt: new Date().toISOString(), resourceId, tableName,
  draftTableId: table.draftTableId ?? null, metadataTableId: table.metadataTableId ?? null,
  layers, comparison, runtimeAcceptance: null,
  boundaries: ['Read-only independent backend snapshots; concurrent reads are not an atomic DDL transaction.', 'Layer agreement is not requirements or runtime acceptance; missing layers are not passed.', 'Snapshot SHA256 identifies serialized evidence bytes, not a backend revision or loaded runtime.'],
};
await writeFile(outputPath, JSON.stringify(report, null, 2) + '\n');
console.log(JSON.stringify({ tableName, draftTableId: report.draftTableId, metadataTableId: report.metadataTableId, layers: layers.map(l => ({ layer: l.snapshot?.layer ?? l.layer, columns: l.snapshot?.columns.length ?? null, readback: l.snapshot ? 'observed' : l.readback })), comparisonStatus: comparison?.status ?? null }));
