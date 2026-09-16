import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFile, writeFile, mkdir } from 'node:fs/promises';

// Official draft + publish APIs only. No business execution, grants or direct database access.
if (process.argv.length !== 3 || process.argv[2] !== '--apply') {
  console.log('Usage: node p0-apply-pilot-contracts.mjs --apply\nChecks all six snapshots, backs up drafts, then saves and publishes metadata. Stops on any error; never automatically retries mutations.');
  process.exit(0);
}
const root = new URL('../../../../../', import.meta.url);
const bundleUrl = new URL('../p0-pilot-contracts.json', import.meta.url);
const bundle = JSON.parse(await readFile(bundleUrl, 'utf8'));
assert.equal(bundle.status, 'live-response-validated-not-applied');
const evidence = JSON.parse(await readFile(new URL('../acceptance/p0-contracts-2026-09-16.json', import.meta.url), 'utf8'));
assert.equal(evidence.business.passed, true);
assert.equal(evidence.readBoundaries.passed, true);
assert.equal(new Set(evidence.business.calls.filter(c => c.schemaValid).map(c => c.apiId)).size, 6);
const source = await readFile(new URL('document/model-design/process/test-ontplogy-case.md', root), 'utf8');
const account = source.match(/^\| D \| (UserD) \| ([^|]+) \|/m);
assert.ok(account);
const base = process.env.OPT_AGENT_HTTP_BASE ?? 'http://127.0.0.1:8080/apis';
let token;
async function request(path, method = 'GET', body) {
  const response = await fetch(base + path, {
    method, headers: { 'Content-Type': 'application/json', Origin: new URL(base).origin,
      ...(token ? { 'x-auth-token': token } : {}) },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    signal: AbortSignal.timeout(30000), redirect: 'error',
  });
  if (path === '/sys/auth/testLogin') token = response.headers.get('x-auth-token');
  const json = await response.json();
  assert.equal(response.status, 200, path);
  assert.equal(json.code, 0, `${path}: ${json.message}`);
  return json.data;
}
const hash = value => createHash('sha256').update(JSON.stringify(value)).digest('hex');
const same = (actual, expected, message) => assert.deepEqual(actual, expected, message);
const output = new URL('locode-platform-core/target/', root);
const runId = new Date().toISOString().replace(/[^0-9]/g, '');
const report = { at: new Date().toISOString(), runId, target: base, passed: false,
  actor: 'UserD', businessWrites: false, roleChanges: false, metadataWrites: true, calls: [] };
await mkdir(output, { recursive: true });
async function checkpoint() {
  await writeFile(new URL(`opt-agent-p0-publish-${runId}.json`, output), JSON.stringify(report, null, 2));
  await writeFile(new URL('opt-agent-p0-publish-latest.json', output), JSON.stringify(report, null, 2));
}
try {
  await request('/sys/auth/testLogin', 'POST', { username: account[1], password: account[2].trim(),
    topUnit: bundle.scope.topUnit, loginSource: 'web-opt-agent-contract-publish' });
  assert.ok(token);
  const drafts = [];
  for (const artifact of bundle.artifacts) {
    const draft = await request('/dde/info/draft/' + artifact.optApiId);
    assert.equal(draft.applicationId, bundle.scope.applicationId);
    assert.equal(draft.topUnit, bundle.scope.topUnit);
    assert.equal(hash(draft.dataOptDescJson), artifact.sourceExecutionSha256, 'Execution changed');
    assert.equal(hash(draft.extProps), artifact.sourceExtPropsSha256, 'Metadata changed');
    assert.ok(draft.publishTime, 'Expected an already published pilot API');
    assert.notEqual(draft.deleted, true);
    drafts.push(draft);
  }
  // Preserve complete draft state (including fakeData and schemaProps), not just extProps.
  await writeFile(new URL(`opt-agent-p0-contract-backup-${runId}.json`, output), JSON.stringify(drafts, null, 2));
  for (let index = 0; index < drafts.length; index++) {
    const before = drafts[index], artifact = bundle.artifacts[index], id = before.optApiId;
    const fresh = await request('/dde/info/draft/' + id);
    same(fresh, before, 'Draft changed since preflight; stop before saving');
    const next = structuredClone(before);
    next.extProps = artifact.extProps;
    if (next.schemaProps?.gatewayEditorDocument) next.schemaProps.gatewayEditorDocument.extProps = artifact.extProps;
    const call = { optApiId: id, status: 'SAVE_STARTED', sourceExecutionSha256: artifact.sourceExecutionSha256 };
    report.calls.push(call);
    await checkpoint();
    await request('/dde/info/draft', 'PUT', next);
    call.status = 'SAVED';
    await checkpoint();
    const saved = await request('/dde/info/draft/' + id);
    same(saved.extProps, artifact.extProps, 'Saved contract differs');
    same(saved.dataOptDescJson, before.dataOptDescJson, 'Execution graph changed');
    for (const key of ['taskType', 'routeUrl', 'moduleId', 'applicationId', 'topUnit', 'fakeData', 'requestBodyType', 'exitWhenError']) {
      same(saved[key], before[key], `Unrelated field changed: ${key}`);
    }
    call.status = 'PUBLISH_STARTED';
    await checkpoint();
    const published = await request('/dde/info/publish/' + id, 'POST');
    same(published.extProps, artifact.extProps, 'Published contract differs');
    same(published.dataOptDescJson, before.dataOptDescJson, 'Published execution differs');
    call.status = 'PUBLISHED';
    call.publishTime = published.publishTime;
    call.extPropsSha256 = hash(published.extProps);
    await checkpoint();
  }
  report.passed = true;
  bundle.status = 'applied-published-tool-verification-pending';
  bundle.publicationEvidence = './acceptance/p0-publication-2026-09-16.json';
  await writeFile(bundleUrl, JSON.stringify(bundle, null, 2) + '\n');
} catch (error) {
  report.error = error.message;
  process.exitCode = 1;
} finally {
  await checkpoint();
  console.log(JSON.stringify(report));
}
