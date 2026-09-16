import assert from 'node:assert/strict';
import { readFile, writeFile, mkdir } from 'node:fs/promises';

if (process.argv.length !== 3 || process.argv[2] !== '--apply') throw new Error('Explicit --apply required.');
const root = new URL('../../../../../', import.meta.url);
const base = process.env.OPT_AGENT_HTTP_BASE ?? 'http://127.0.0.1:8080/apis';
const candidate = JSON.parse(await readFile(new URL('../p0-assistant-config.json', import.meta.url), 'utf8'));
const accountSource = await readFile(new URL('document/model-design/process/test-ontplogy-case.md', root), 'utf8');
const account = accountSource.match(/^\| D \| (UserD) \| ([^|]+) \|/m);
assert.ok(account, 'Missing documented UserD account');
let token;
async function request(path, method = 'GET', body) {
  const response = await fetch(base + path, {
    method, headers: { 'content-type': 'application/json', ...(token ? { 'x-auth-token': token } : {}) },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }), redirect: 'error', signal: AbortSignal.timeout(30000),
  }).catch(error => { throw new Error(`${method} ${path}: ${error.name}`); });
  if (path === '/sys/auth/testLogin') token = response.headers.get('x-auth-token');
  const data = await response.json();
  assert.ok(response.ok && data.code === 0, `${method} ${path} failed: HTTP ${response.status}, code ${data.code}`);
  return data.data;
}
await request('/sys/auth/testLogin', 'POST', { username: account[1], password: account[2].trim(), topUnit: 'Toftxj8v', loginSource: 'web-opt-agent-p0-policy' });
assert.ok(token, 'Missing login token');
const app = await request('/app/info/detail/TestOnt01');
assert.equal(app.applicationId, 'TestOnt01');
assert.equal(app.topUnit, 'Toftxj8v');
const previous = app.appSetUp ?? null;
assert.ok(previous === null || (typeof previous === 'object' && !Array.isArray(previous)), 'Unexpected appSetUp shape');
assert.ok(!previous?.optAgent, 'Assistant config already exists; review current version before updating');
const next = { ...previous, optAgent: candidate };
const backup = { at: new Date().toISOString(), applicationId: app.applicationId, topUnit: app.topUnit, appSetUp: previous };
const report = { at: backup.at, applicationId: app.applicationId, topUnit: app.topUnit, actor: 'UserD', businessWrites: false, state: 'PREPARED' };
const reportUrl = new URL('locode-platform-core/target/p0-app-policy-apply.json', root);
await mkdir(new URL('../rollback/', import.meta.url), { recursive: true });
await writeFile(new URL('../rollback/p0-app-setup-before-2026-09-16.json', import.meta.url), JSON.stringify(backup, null, 2) + '\n', { flag: 'wx' });
const fresh = await request('/app/info/detail/TestOnt01');
assert.equal(fresh.topUnit, app.topUnit);
assert.deepEqual(fresh.appSetUp ?? null, previous, 'Concurrent application configuration change');
report.state = 'SAVE_STARTED';
await writeFile(reportUrl, JSON.stringify(report, null, 2) + '\n');
// This official endpoint replaces appSetUp, so preserve every unrelated key.
await request('/app/info/config/TestOnt01', 'PUT', next);
const verified = await request('/app/info/detail/TestOnt01');
assert.deepEqual(verified.appSetUp, next, 'Saved config differs from candidate');
report.state = 'SAVED_AND_VERIFIED';
report.optAgent = candidate;
await writeFile(reportUrl, JSON.stringify(report, null, 2) + '\n');
console.log(JSON.stringify({ state: report.state, applicationId: app.applicationId, allowedApiIds: candidate.allowedApiIds }));
