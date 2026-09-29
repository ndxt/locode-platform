import assert from 'node:assert/strict';
import { writeFile } from 'node:fs/promises';
import { connect } from './backend.mjs';

const outputPath = process.argv[2];
assert.ok(outputPath, 'Explicit output path required');
const { service } = await connect();
const report = {
  caseId: 'VERTICAL-001',
  observedAt: new Date().toISOString(),
  fileId: 'e5f877d1feff1d3a29ea15351255e281',
  collection: 'unverified',
  semanticAcceptance: null,
  boundaries: [
    'Fresh draft readback and backend diagnostics; no business implementation is authored.',
    'Version changes during collection invalidate this observation; never substitute an old snapshot.',
    'Diagnostics do not prove provenance semantics, publication, five-domain references or runtime acceptance.',
  ],
};
try {
  const result = await service.readOntologyVerification({ fileId: report.fileId });
  const { definition, revisions, mergedContentSha256, diagnostics } = result.actual;
  const elements = value => Array.isArray(value)
    ? value.map(item => ({
      id: item.id ?? null,
      propertyIds: Array.isArray(item.properties) ? item.properties.map(p => p.id ?? p.name ?? null) : null,
    }))
    : null;
  Object.assign(report, {
    collection: 'observed',
    identity: result.identity,
    ontologyId: definition.ontologyId ?? null,
    version: definition.version ?? null,
    revisions,
    mergedContentSha256,
    diagnosticValid: result.valid,
    diagnostics: diagnostics.map(d => ({ severity: d.severity, code: d.code, path: d.path ?? null, message: d.message })),
    elementInventory: Object.fromEntries(['objects', 'links', 'actions', 'lifecycles', 'policies'].map(key => [key, elements(definition[key])])),
  });
} catch (error) {
  report.collection = 'failed';
  report.errorType = error.name;
  // No raw responses/headers or credentials are persisted.
}
await writeFile(outputPath, JSON.stringify(report, null, 2) + '\n');
console.log(JSON.stringify(report, null, 2));
