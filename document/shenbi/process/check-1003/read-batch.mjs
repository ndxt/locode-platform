import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFile, writeFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';

// Independent GET-only observation. No artifact, row, publication or ledger writes.
const manifestPath = resolve(process.argv[2] ?? '');
assert(process.argv[2], 'Explicit actual manifest required');
const manifest = JSON.parse(await readFile(manifestPath, 'utf8'));
assert.equal(manifest.kind, 'local_acceptance_manifest');
assert.equal(manifest.frozen, true);
assert.equal(manifest.environment.backendOrigin, 'http://localhost:8080');
assert.equal(manifest.environment.backendApiPrefix, '/apis');
const app = manifest.resourceScope.applicationId;
const moduleId = manifest.resourceScope.moduleId;
assert.equal(app, 'SC6FB2');
assert.equal(moduleId, 'TUU-VzJYL-_uUWQzXXau7A');
const sessions = JSON.parse(await readFile(
  `C:/Users/codef/.locode/agent-acceptance-private/${manifest.runId}/sessions.json`, 'utf8'));
const developer = manifest.actors.find((actor) => actor.role === 'developer');
assert.equal(sessions.developer.userCode, developer.userCode);
assert.equal(sessions.developer.topUnit, manifest.environment.actualTopUnit);
const observed = [];
async function get(route) {
  const response = await fetch(manifest.environment.backendOrigin + '/apis' + route, {
    method: 'GET', headers: { 'x-auth-token': sessions.developer.token, Accept: 'application/json' },
    redirect: 'error', signal: AbortSignal.timeout(15000),
  });
  const payload = await response.json();
  observed.push({ route, httpStatus: response.status, businessCode: payload?.code,
    observedAt: new Date().toISOString() });
  assert.equal(response.ok, true, 'GET transport unsuccessful');
  assert.equal(payload.code, 0, 'GET native business response unsuccessful');
  return payload.data;
}
const before = await get(`/app/workspace/${encodeURIComponent(app)}/snapshot`);
assert.equal(before.applicationId, app);
const lists = {};
for (const type of ['plan', 'ontology', 'tableDesign']) {
  const list = await get(`/app/document/list/${encodeURIComponent(app)}?docType=${type}`);
  assert(Array.isArray(list), 'Native document array required');
  assert(list.every((row) => row.applicationId === app), 'Cross-application document');
  lists[type] = list;
}
const commonModuleId = manifest.resourceScope.preparation.readback.application.defaultModuleId;
assert(commonModuleId, 'Actual stored common module identity required');
const ontology = await get(`/app/ontology/draft/${encodeURIComponent(app)}/${encodeURIComponent(commonModuleId)}`);
const revisions = await get(`/app/ontology/draft/revisions/${encodeURIComponent(app)}/${encodeURIComponent(commonModuleId)}`);
const after = await get(`/app/workspace/${encodeURIComponent(app)}/snapshot`);
assert.equal(after.applicationId, app);
const evidence = {
  runId: manifest.runId, batchId: 'B01', observedAt: new Date().toISOString(),
  method: 'GET-only', currentUserCode: developer.userCode,
  applicationId: app, evaluationModuleId: moduleId, actualCommonModuleId: commonModuleId,
  before, lists, ontology, revisions, after, requests: observed,
  stableSnapshot: before.revision === after.revision && before.generation === after.generation,
  listScopeNote: 'Controller moduleId filter is ignored; preserve and inspect actual row moduleId.',
  businessAcceptance: 'unverified',
};
const body = JSON.stringify(evidence, null, 2) + '\n';
const output = resolve(dirname(manifestPath), 'batch-01-independent-readback.json');
await writeFile(output, body);
console.log(JSON.stringify({ output, sha256: createHash('sha256').update(body).digest('hex'),
  stableSnapshot: evidence.stableSnapshot, workspaceRevision: after.revision,
  generation: after.generation, fileTree: after.fileTree,
  documentCounts: Object.fromEntries(Object.entries(lists).map(([key, list]) => [key, list.length])),
  ontologyPresent: ontology !== null, revisions }));
