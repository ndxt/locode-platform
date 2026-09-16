import assert from 'node:assert/strict';
import { readFile, writeFile } from 'node:fs/promises';

if (process.argv[2] !== '--apply') throw new Error('Explicit --apply required.');
const root = new URL('../../../../../', import.meta.url);
const base = 'http://127.0.0.1:8080/apis';
const runtime = 'http://127.0.0.1:8890/api/agent/runtime';
const bundle = JSON.parse(await readFile(new URL('../p0-statistics-apis.json', import.meta.url), 'utf8'));
const acceptance = JSON.parse(await readFile(new URL('locode-platform-core/target/p0-statistics-preflight.json', root), 'utf8'));
assert.equal(acceptance.state, 'PASSED', 'Business-role statistics acceptance required before assistant admission');
const configUrl = new URL('../p0-assistant-config.json', import.meta.url);
const previous = JSON.parse(await readFile(configUrl, 'utf8'));
const source = await readFile(new URL('document/model-design/process/test-ontplogy-case.md', root), 'utf8');
let token;
async function request(origin, path, method = 'GET', body) {
  const response = await fetch(origin + path, {
    method, headers: { 'content-type': 'application/json', ...(token ? { 'x-auth-token': token } : {}) },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }), redirect: 'error', signal: AbortSignal.timeout(30000),
  });
  if (path === '/sys/auth/testLogin') token = response.headers.get('x-auth-token');
  const data = await response.json();
  assert.ok(response.ok && (origin !== base || data.code === 0), `${method} ${path}: ${response.status}/${data.code}`);
  return origin === base ? data.data : data;
}
async function login(role) {
  const match = source.match(new RegExp(`^\\| ${role} \\| (User${role}) \\| ([^|]+) \\|`, 'm'));
  assert.ok(match);
  token = undefined;
  await request(base, '/sys/auth/testLogin', 'POST', { username: match[1], password: match[2].trim(), topUnit: 'Toftxj8v', loginSource: 'web-opt-agent-statistics-config' });
  assert.ok(token);
}
await login('B');
const digests = {};
for (const artifact of bundle.artifacts) {
  const tool = await request(base, `/dde/meta/mcp-tools/${artifact.optApiId}?applicationId=TestOnt01&topUnit=Toftxj8v`);
  assert.equal(tool._meta.definitionDigest, acceptance.definitions[artifact.optApiId], 'Definition changed since business acceptance');
  assert.equal(tool._meta.execution.effect, 'read');
  digests[artifact.optApiId] = tool._meta.definitionDigest;
}
await login('D');
const app = await request(base, '/app/info/detail/TestOnt01');
assert.deepEqual(app.appSetUp.optAgent, previous, 'Assistant config changed');
const path = '/tool-sets/opt-agent-p0-TestOnt01?applicationId=TestOnt01';
const toolSet = await request(runtime, path);
assert.ok(Array.isArray(toolSet.tools));
for (const artifact of bundle.artifacts) assert.ok(!toolSet.tools.some(tool => tool.gatewayFileId === artifact.optApiId), 'Tool already present; inspect previous run');
const next = { ...previous, allowedApiIds: [...new Set([...previous.allowedApiIds, ...Object.keys(digests)])].sort(),
  apiDefinitionDigests: { ...previous.apiDefinitionDigests, ...digests } };
const nextTools = [...toolSet.tools, ...bundle.artifacts.map(artifact => ({
  id: `p0_statistics_${artifact.key}`, gatewayFileId: artifact.optApiId, label: artifact.optName,
  description: artifact.optDesc, method: 'GET', readOnly: true, confirmationRequired: false,
}))];
const at = new Date().toISOString();
await writeFile(new URL(`../rollback/p0-statistics-config-before-${at.replaceAll(/[:.]/g, '-')}.json`, import.meta.url),
  JSON.stringify({ at, appSetUp: app.appSetUp, toolSet }, null, 2) + '\n', { flag: 'wx' });
assert.deepEqual((await request(base, '/app/info/detail/TestOnt01')).appSetUp, app.appSetUp);
assert.deepEqual(await request(runtime, path), toolSet);
const reportUrl = new URL('locode-platform-core/target/p0-statistics-config.json', root);
const report = { at, businessWrites: false, roleChanges: false, state: 'APP_CONFIG_SAVE_STARTED' };
const checkpoint = () => writeFile(reportUrl, JSON.stringify(report, null, 2) + '\n');
await checkpoint();
await request(base, '/app/info/config/TestOnt01', 'PUT', { ...app.appSetUp, optAgent: next });
assert.deepEqual((await request(base, '/app/info/detail/TestOnt01')).appSetUp.optAgent, next);
await writeFile(configUrl, JSON.stringify(next, null, 2) + '\n');
report.state = 'TOOL_SET_SAVE_STARTED';
await checkpoint();
await request(runtime, path, 'PUT', { applicationId: 'TestOnt01', name: toolSet.name, tools: nextTools });
const verified = await request(runtime, path);
assert.deepEqual(verified.tools.map(tool => tool.gatewayFileId).sort(), nextTools.map(tool => tool.gatewayFileId).sort());
report.state = 'SAVED_AND_VERIFIED';
report.allowedApiIds = next.allowedApiIds;
report.apiDefinitionDigests = next.apiDefinitionDigests;
await checkpoint();
console.log(JSON.stringify(report));
