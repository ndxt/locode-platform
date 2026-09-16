import assert from 'node:assert/strict';
import { readFile, writeFile } from 'node:fs/promises';

if (process.argv[2] !== '--apply') throw new Error('Explicit --apply required.');
const root = new URL('../../../../../', import.meta.url);
const base = process.env.OPT_AGENT_HTTP_BASE ?? 'http://127.0.0.1:8080/apis';
const configUrl = new URL('../p0-assistant-config.json', import.meta.url);
const previous = JSON.parse(await readFile(configUrl, 'utf8'));
const accounts = await readFile(new URL('document/model-design/process/test-ontplogy-case.md', root), 'utf8');
let token;
async function call(path, method = 'GET', body) {
  const response = await fetch(base + path, {
    method, headers: { 'content-type': 'application/json', ...(token ? { 'x-auth-token': token } : {}) },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    redirect: 'error', signal: AbortSignal.timeout(30000),
  });
  if (path === '/sys/auth/testLogin') token = response.headers.get('x-auth-token');
  const result = await response.json();
  assert.ok(response.ok && result.code === 0, `${method} ${path}: ${response.status}/${result.code}`);
  return result.data;
}
async function login(role) {
  const account = accounts.match(new RegExp(`^\\| ${role} \\| (User${role}) \\| ([^|]+) \\|`, 'm'));
  assert.ok(account);
  token = undefined;
  await call('/sys/auth/testLogin', 'POST', {
    username: account[1], password: account[2].trim(), topUnit: 'Toftxj8v', loginSource: 'web-opt-agent-p0-definition',
  });
  assert.ok(token);
}
await login('B');
const apiDefinitionDigests = {};
for (const id of previous.allowedApiIds) {
  const tool = await call(`/dde/meta/mcp-tools/${encodeURIComponent(id)}?applicationId=TestOnt01&topUnit=Toftxj8v`);
  assert.equal(tool._meta.applicationId, 'TestOnt01');
  assert.equal(tool._meta.execution.effect, 'read');
  assert.match(tool._meta.definitionDigest, /^[a-f0-9]{64}$/);
  apiDefinitionDigests[id] = tool._meta.definitionDigest;
}
const next = { ...previous, apiDefinitionDigests };
await login('D');
const app = await call('/app/info/detail/TestOnt01');
assert.equal(app.topUnit, 'Toftxj8v');
assert.deepEqual(app.appSetUp?.optAgent, previous, 'Live configuration changed; review before replacing');
assert.notDeepEqual(next, previous, 'Definitions already pinned');
const at = new Date().toISOString();
await writeFile(new URL(`../rollback/p0-app-setup-before-definition-${at.replaceAll(/[:.]/g, '-')}.json`, import.meta.url),
  JSON.stringify({ at, applicationId: 'TestOnt01', appSetUp: app.appSetUp }, null, 2) + '\n', { flag: 'wx' });
const fresh = await call('/app/info/detail/TestOnt01');
assert.deepEqual(fresh.appSetUp, app.appSetUp, 'Concurrent configuration change');
await call('/app/info/config/TestOnt01', 'PUT', { ...app.appSetUp, optAgent: next });
assert.deepEqual((await call('/app/info/detail/TestOnt01')).appSetUp.optAgent, next);
await writeFile(configUrl, JSON.stringify(next, null, 2) + '\n');
await writeFile(new URL('locode-platform-core/target/p0-definition-policy.json', root),
  JSON.stringify({ at, state: 'SAVED_AND_VERIFIED', applicationId: 'TestOnt01', optAgent: next }, null, 2) + '\n');
console.log(JSON.stringify({ state: 'SAVED_AND_VERIFIED', apiDefinitionDigests }));
