import assert from 'node:assert/strict';
import { createHash, randomUUID } from 'node:crypto';
import { readFile, writeFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
const manifestPath = resolve(process.argv[2]);
assert(
  process.argv[2] && process.argv[3] && process.argv[4],
  'Explicit manifest, batchRef and actual fileId required',
);
const fileId = process.argv[4];
assert(/^[a-f0-9]{32}$/.test(fileId), 'Explicit actual document ID required');
const manifest = JSON.parse(await readFile(manifestPath, 'utf8'));
const directory = dirname(manifestPath);
const batch = JSON.parse(await readFile(resolve(directory, process.argv[3]), 'utf8'));
assert.equal(batch.runId, manifest.runId);
assert(batch.mainTargetIds.includes('T01'));
assert(batch.traceIds.length > 0, 'Actual native trace required');
const target = manifest.artifacts.find((item) => item.targetId === 'T01');
assert.equal(target.fileId, fileId);
assert.equal(manifest.resourceScope.applicationId, 'SC6FB2');
assert.equal(manifest.resourceScope.moduleId, 'TUU-VzJYL-_uUWQzXXau7A');
const app = manifest.resourceScope.applicationId;
const moduleId = manifest.resourceScope.moduleId;
const privatePath = resolve(
  'C:/Users/codef/.locode/agent-acceptance-private',
  manifest.runId,
  'sessions.json',
);
const { developer } = JSON.parse(await readFile(privatePath, 'utf8'));
assert.equal(developer.userCode, 'Up2s66wx');
assert.equal(developer.topUnit, manifest.environment.actualTopUnit);
const routes = {
  snapshot: `/app/workspace/${app}/snapshot`,
  document: `/app/document/${fileId}`,
  list: `/app/document/list/${app}?docType=ontology`,
  schema: '/app/ontology/meta/schema',
  draft: `/app/ontology/draft/${app}/${moduleId}`,
  revisions: `/app/ontology/draft/revisions/${app}/${moduleId}`,
  validate: `/app/ontology/draft/validate/${app}/${moduleId}`,
  drift: `/app/ontology/draft/drift/${app}/${moduleId}`,
};
const requests = [];
const sha = (bytes) => createHash('sha256').update(bytes).digest('hex');
async function request(key) {
  const method = ['validate', 'drift'].includes(key) ? 'POST' : 'GET';
  const observation = {
    route: routes[key],
    method,
    purpose: method === 'POST' ? 'Non-mutating diagnostic' : 'Independent readback',
    checkedAt: new Date().toISOString(),
  };
  requests.push(observation);
  const response = await fetch('http://localhost:8080/apis' + routes[key], {
    method,
    headers: { 'x-auth-token': developer.token, Accept: 'application/json' },
    redirect: 'error',
    signal: AbortSignal.timeout(15000),
  });
  const raw = await response.text();
  observation.httpStatus = response.status;
  observation.responseSha256 = sha(raw);
  const result = JSON.parse(raw);
  observation.businessCode = result.code;
  assert(response.ok && result.code === 0, 'Native read/diagnostic did not succeed');
  return result.data;
}
const before = await request('snapshot');
const values = await Promise.all(
  ['document', 'list', 'schema', 'draft', 'revisions', 'validate', 'drift'].map(request),
);
const [definition, allRows, schema, draft, revisions, diagnostics, drift] = values;
assert(Array.isArray(allRows) && Array.isArray(diagnostics) && Array.isArray(drift));
const reread = await request('document');
const after = await request('snapshot');
const stem = `t01-readback-${Date.now()}-${randomUUID().slice(0, 8)}`;
const sourceRef = `${stem}.source.json`,
  schemaRef = `${stem}.schema.json`;
const body = JSON.stringify(definition, null, 2) + '\n';
const schemaBody = JSON.stringify(schema, null, 2) + '\n';
const savedRows = allRows.filter(
  (row) => row.docId === fileId && row.applicationId === app && row.moduleId === moduleId,
);
const nodes = (snapshot) =>
  (snapshot.fileTree?.nodes ?? []).filter((row) => row.remoteId === fileId || row.id === fileId);
const beforeNodes = nodes(before),
  afterNodes = nodes(after);
assert.equal(beforeNodes.length, 1, 'Unique native file identity required');
assert.equal(afterNodes.length, 1, 'Unique native file identity required after readback');
assert.equal(beforeNodes[0].remoteId, fileId);
assert.equal(beforeNodes[0].type, 'file');
const stable =
  JSON.stringify(before) === JSON.stringify(after) &&
  JSON.stringify(definition) === JSON.stringify(reread);
assert.equal(definition.scope.applicationId, app);
assert.equal(definition.scope.moduleId, moduleId);
const report = {
  kind: 'independent_ontology_readback',
  runId: manifest.runId,
  targetId: 'T01',
  batchId: batch.batchId,
  traceIds: batch.traceIds,
  batchRef: process.argv[3],
  observedAt: new Date().toISOString(),
  fileId,
  ontologyId: definition.ontologyId,
  scope: definition.scope,
  version: definition.version,
  sourceRef,
  sourceSha256: sha(body),
  schemaRef,
  schemaSha256: sha(schemaBody),
  requests,
  savedRows,
  before,
  after,
  beforeNodes,
  afterNodes,
  stable,
  definitionMatchesReread: JSON.stringify(definition) === JSON.stringify(reread),
  revisions,
  draftOntologyId: draft?.ontologyId,
  draftSha256: sha(JSON.stringify(draft)),
  diagnostics,
  drift,
  provenanceCounts: Object.fromEntries(
    Object.entries(definition.provenance ?? {}).map(([key, value]) => [
      key,
      Object.keys(value ?? {}).length,
    ]),
  ),
  elements: {
    objects: (definition.objects ?? []).map((object) => ({
      id: object.id,
      propertyIds: (object.properties ?? []).map((p) => p.id),
    })),
    actions: (definition.actions ?? []).map((x) => x.id),
    lifecycles: (definition.lifecycles ?? []).map((x) => x.id),
    policies: (definition.policies ?? []).map((x) => x.id),
  },
  contentResult: 'unverified',
  runtimeResult: 'unverified',
  freshness: stable ? 'current' : 'unknown',
  note: 'Saved draft and diagnostics only. No approval, publication, downstream adoption or business execution claimed.',
};
await writeFile(resolve(directory, sourceRef), body, { flag: 'wx' });
await writeFile(resolve(directory, schemaRef), schemaBody, { flag: 'wx' });
await writeFile(resolve(directory, `${stem}.json`), JSON.stringify(report, null, 2) + '\n', {
  flag: 'wx',
});
console.log(
  JSON.stringify({
    reportRef: `${stem}.json`,
    sourceRef,
    sourceSha256: report.sourceSha256,
    schemaRef,
    stable,
    fileId,
    ontologyId: definition.ontologyId,
    version: definition.version,
    elements: report.elements,
    diagnosticCounts: { validate: diagnostics.length, drift: drift.length },
    diagnosticCodes: [...new Set([...diagnostics, ...drift].map((x) => x.code))],
    businessAcceptance: 'unverified',
  }),
);
