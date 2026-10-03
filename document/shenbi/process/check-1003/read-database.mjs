import assert from 'node:assert/strict';
import { createHash, randomUUID } from 'node:crypto';
import { readFile, writeFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';

assert(process.argv[2] && process.argv[3], 'Explicit manifest and batch reference required');
const manifestPath = resolve(process.argv[2]);
const directory = dirname(manifestPath);
const manifest = JSON.parse(await readFile(manifestPath, 'utf8'));
const batch = JSON.parse(await readFile(resolve(directory, process.argv[3]), 'utf8'));
assert.equal(manifest.kind, 'local_acceptance_manifest');
assert.equal(manifest.frozen, true);
assert.equal(manifest.caseId, 'LOCAL-CHECK1003-6fb2');
assert.equal(manifest.resourceScope.applicationId, 'SC6FB2');
assert.equal(batch.runId, manifest.runId);
assert(batch.mainTargetIds.includes('T02') && batch.traceIds.length > 0);
const artifact = manifest.artifacts.find((item) => item.targetId === 'T02');
const resourceId = manifest.resourceScope.resourceId;
const { draftTableId, metadataTableId } = artifact;
for (const id of [resourceId, draftTableId, metadataTableId]) {
  assert(typeof id === 'string' && id.trim() && id !== 'pending', 'Actual allocated ID required');
}
assert.equal(resourceId, 'KIjh8CsqOwq93LPR6eux4w');
const sessions = JSON.parse(
  await readFile(
    `C:/Users/codef/.locode/agent-acceptance-private/${manifest.runId}/sessions.json`,
    'utf8',
  ),
);
assert.equal(sessions.developer.userCode, 'Up2s66wx');
const requests = [];
const sha = (value) => createHash('sha256').update(value).digest('hex');
async function get(route) {
  const response = await fetch('http://localhost:8080/apis' + route, {
    headers: {
      'x-auth-token': sessions.developer.token,
      Accept: 'application/json',
    },
    signal: AbortSignal.timeout(15000),
    redirect: 'error',
  });
  const raw = await response.text();
  const result = JSON.parse(raw);
  requests.push({
    route,
    method: 'GET',
    checkedAt: new Date().toISOString(),
    httpStatus: response.status,
    businessCode: result.code,
    responseSha256: sha(raw),
  });
  assert(response.ok && result.code === 0, 'Native database readback did not succeed');
  return result.data;
}
async function completeRows(route, identityKey) {
  const rows = [];
  let expectedTotal;
  const identities = new Set();
  for (let page = 1; page <= 100; page++) {
    const value = await get(`${route}?pageNo=${page}&pageSize=500`);
    const part = Array.isArray(value) ? value : value?.objList;
    assert(Array.isArray(part), 'Missing native database row page');
    const total = value?.pageDesc?.totalRows;
    if (total !== undefined) {
      assert(Number.isSafeInteger(total) && total >= 0, 'Invalid page total');
      assert(expectedTotal === undefined || expectedTotal === total, 'Changing page total');
      expectedTotal = total;
    }
    for (const row of part) {
      assert(typeof row[identityKey] === 'string' && row[identityKey].trim());
      assert(!identities.has(row[identityKey]), 'Duplicate native row identity');
      identities.add(row[identityKey]);
      rows.push(row);
    }
    assert(expectedTotal === undefined || rows.length <= expectedTotal);
    if (part.length < 500 || rows.length === expectedTotal) {
      assert(expectedTotal === undefined || rows.length === expectedTotal, 'Incomplete pages');
      return rows;
    }
  }
  throw new Error('Database pagination exceeded bounded read budget');
}
async function readLayers() {
  const [draftTable, metadataTable] = await Promise.all([
    get(`/res/table/${encodeURIComponent(draftTableId)}`),
    get(`/res/meta/table/${encodeURIComponent(metadataTableId)}`),
  ]);
  for (const [table, id] of [
    [draftTable, draftTableId],
    [metadataTable, metadataTableId],
  ]) {
    assert.equal(table.tableId, id);
    assert.equal(table.serviceId, resourceId);
    assert(
      /^AI_TEST_6FB2[A-Z0-9_]*$/.test(table.tableName.toUpperCase()),
      'Table outside frozen fixture',
    );
  }
  assert.equal(draftTable.tableName, artifact.tableName);
  const draft =
    typeof draftTable.metadataJson === 'string'
      ? JSON.parse(draftTable.metadataJson)
      : draftTable.metadataJson;
  assert(draft && typeof draft === 'object' && !Array.isArray(draft));
  assert(Array.isArray(draft.columns));
  const [metadataColumns, metadataRelations, physical] = await Promise.all([
    completeRows(`/res/meta/columns/${encodeURIComponent(metadataTableId)}`, 'columnName'),
    completeRows(`/res/meta/relations/${encodeURIComponent(metadataTableId)}`, 'relationId'),
    get(
      `/res/meta/database/${encodeURIComponent(resourceId)}/${encodeURIComponent(draftTable.tableName)}/verification`,
    ),
  ]);
  assert(metadataColumns.every((row) => row.tableId === metadataTableId));
  assert(
    metadataRelations.every(
      (row) => row.parentTableId === metadataTableId || row.childTableId === metadataTableId,
    ),
  );
  assert.equal(physical.source, 'jdbc-verification');
  assert.equal(physical.requestedTableName, draftTable.tableName);
  const foldedName =
    physical.unquotedIdentifierCase === 'upper'
      ? draftTable.tableName.toUpperCase()
      : physical.unquotedIdentifierCase === 'lower'
        ? draftTable.tableName.toLowerCase()
        : null;
  assert(
    (physical.identityResolution === 'exact' && physical.tableName === draftTable.tableName) ||
      (physical.identityResolution === 'unquoted-case-fold' &&
        foldedName !== null &&
        foldedName !== draftTable.tableName &&
        physical.tableName === foldedName),
    'Physical identity not confirmed by exact name or declared identifier folding',
  );
  assert.equal(metadataTable.tableName, physical.tableName);
  assert([physical.catalog, physical.schema].includes('shenbi_check_1003_6fb2'));
  for (const key of [
    'columns',
    'primaryKeys',
    'indexes',
    'importedKeys',
    'exportedKeys',
    'unverified',
  ]) {
    assert(Array.isArray(physical[key]), `Missing physical ${key} evidence`);
  }
  return {
    draftTable,
    draft,
    metadataTable,
    metadataColumns,
    metadataRelations,
    physical,
  };
}
const before = await readLayers();
const after = await readLayers();
const stable = JSON.stringify(before) === JSON.stringify(after);
const reportRef = `t02-readback-${Date.now()}-${randomUUID().slice(0, 8)}.json`;
const report = {
  kind: 'independent_database_three_layer_readback',
  runId: manifest.runId,
  batchId: batch.batchId,
  batchRef: process.argv[3],
  traceIds: batch.traceIds,
  observedAt: new Date().toISOString(),
  resourceId,
  draftTableId,
  metadataTableId,
  requests,
  before,
  after,
  stable,
  layerSha256: Object.fromEntries(
    ['draft', 'metadataColumns', 'physical'].map((key) => [key, sha(JSON.stringify(after[key]))]),
  ),
  layerColumnCounts: {
    draft: after.draft.columns.length,
    metadata: after.metadataColumns.length,
    physical: after.physical.columns.length,
  },
  writesPerformed: 0,
  structuralReadback: stable ? 'passed' : 'unverified',
  semanticComparison: 'unverified',
  physicalConstraintEffects: 'unverified',
  businessRuntimeAcceptance: 'unverified',
  note: 'Complete raw evidence is collected; counts, stable snapshots and successful GETs do not establish semantic/constraint/runtime acceptance.',
};
await writeFile(resolve(directory, reportRef), JSON.stringify(report, null, 2) + '\n');
console.log(
  JSON.stringify({
    reportRef,
    stable,
    layerColumnCounts: report.layerColumnCounts,
    businessRuntimeAcceptance: 'unverified',
  }),
);
