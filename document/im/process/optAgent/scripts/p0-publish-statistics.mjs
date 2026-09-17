import assert from 'node:assert/strict';
import { readFile, writeFile } from 'node:fs/promises';
import { createRequire } from 'node:module';

if (process.argv[2] !== '--apply') throw new Error('Explicit --apply required.');
const root = new URL('../../../../../', import.meta.url);
const bundleUrl = new URL('../p0-statistics-apis.json', import.meta.url);
const bundle = JSON.parse(await readFile(bundleUrl, 'utf8'));
assert.equal(bundle.status, 'prepared-not-published');
const source = await readFile(new URL('document/model-design/process/test-ontplogy-case.md', root), 'utf8');
const account = source.match(/^\| D \| (UserD) \| ([^|]+) \|/m);
assert.ok(account);
const require = createRequire(new URL('locode-www/vendor/claude-lib/packages/locode-mcp/package.json', root));
const Ajv = require('ajv');
const ajv = new Ajv({ strict: true, allErrors: true });
const base = 'http://127.0.0.1:8080/apis';
let token;
const report = { at: new Date().toISOString(), actor: 'UserD', businessWrites: false, roleChanges: false, state: 'PREPARED', artifacts: [] };
const reportUrl = new URL('locode-platform-core/target/p0-statistics-publication.json', root);
const checkpoint = () => writeFile(reportUrl, JSON.stringify(report, null, 2) + '\n');
async function call(path, method = 'GET', body) {
  const response = await fetch(base + path, {
    method, headers: { 'content-type': 'application/json', ...(token ? { 'x-auth-token': token } : {}) },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }), redirect: 'error', signal: AbortSignal.timeout(30000),
  });
  if (path === '/sys/auth/testLogin') token = response.headers.get('x-auth-token');
  const result = await response.json();
  assert.ok(response.ok && result.code === 0, `${method} ${path}: HTTP ${response.status}, code ${result.code}, ${result.message ?? ''}`);
  return result;
}
try {
  await call('/sys/auth/testLogin', 'POST', { username: account[1], password: account[2].trim(), topUnit: 'Toftxj8v', loginSource: 'web-opt-agent-statistics' });
  assert.ok(token);
  const existing = (await call('/dde/info/draft/module/Mq37gdbdS4-vEr7jxWFGBw')).data;
  assert.ok(Array.isArray(existing));
  for (const artifact of bundle.artifacts) assert.ok(!existing.some(item => item.optApiId === artifact.optApiId || item.routeUrl === artifact.routeUrl), 'Statistics draft already exists; inspect checkpoint rather than retrying writes');
  for (const artifact of bundle.artifacts) {
    const { key, ...draft } = artifact;
    const entry = { key, optApiId: draft.optApiId, name: draft.optName, state: 'CREATE_STARTED' };
    report.artifacts.push(entry);
    await checkpoint();
    await call('/dde/info/draft?parentId=2c1c610319c64a588e76cd54ad4d911a', 'POST', draft);
    entry.state = 'CREATED';
    await checkpoint();
    const saved = (await call('/dde/info/draft/' + draft.optApiId)).data;
    assert.deepEqual(saved.dataOptDescJson, draft.dataOptDescJson);
    assert.deepEqual(saved.extProps, draft.extProps);
    entry.state = 'PUBLISH_STARTED';
    await checkpoint();
    const published = (await call('/dde/info/publish/' + draft.optApiId, 'POST')).data;
    assert.deepEqual(published.dataOptDescJson, draft.dataOptDescJson);
    assert.deepEqual(published.extProps, draft.extProps);
    entry.publishTime = published.publishTime;
    entry.state = 'PUBLISHED';
    await checkpoint();
    // With no business roles yet, the official executor permits the existing application developer.
    // The SQL still binds UserD, so this verifies only UserD's empty period, not applicant access.
    const params = new URLSearchParams({ fromDate: '2099-01-01', toDate: '2099-01-02', reviewState: 'all', ...(key === 'dimension' ? { dimension: 'product' } : {}) });
    const result = await call(`/dde/run/${draft.optApiId}?${params}`);
    const valid = ajv.compile(draft.extProps.responses[0].schema);
    assert.ok(valid(result), JSON.stringify(valid.errors));
    assert.deepEqual(result.data.rows, []);
    assert.equal(result.data.totalGroups, 0);
    entry.emptyDeveloperResponse = result.data;
    entry.state = 'PUBLISHED_AND_DEVELOPER_READ_VERIFIED';
    await checkpoint();
  }
  report.state = 'PUBLISHED_AWAITING_BUSINESS_ROLE_GRANTS';
  bundle.status = 'published-awaiting-business-role-grants';
  await writeFile(bundleUrl, JSON.stringify(bundle, null, 2) + '\n');
} catch (error) {
  report.error = error.message;
  process.exitCode = 1;
} finally {
  await checkpoint();
  console.log(JSON.stringify(report));
}
