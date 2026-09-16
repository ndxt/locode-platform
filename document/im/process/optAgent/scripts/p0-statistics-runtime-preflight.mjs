import assert from 'node:assert/strict';
import { readFile, writeFile } from 'node:fs/promises';
import { executeLocodeGatewayTool, resolveAuthorizedRuntimeTools } from '../../../../../locode-www/vendor/claude-lib/apps/web-api/dist/server.mjs';
import { parseRuntimePolicy } from '../../../../../locode-www/vendor/claude-lib/apps/web-api/src/runtimePolicy.ts';

const root = new URL('../../../../../', import.meta.url);
const base = 'http://127.0.0.1:8080/apis';
const source = await readFile(new URL('document/model-design/process/test-ontplogy-case.md', root), 'utf8');
const policy = parseRuntimePolicy(JSON.parse(await readFile(new URL('../p0-assistant-config.json', import.meta.url), 'utf8')));
const bundle = JSON.parse(await readFile(new URL('../p0-statistics-apis.json', import.meta.url), 'utf8'));
const candidates = policy.allowedApiIds.map(id => ({ id, gatewayFileId: id, label: 'candidate', description: 'candidate' }));
const options = { locodeApiBaseUrl: base };
const report = { at: new Date().toISOString(), mode: 'compiled production discovery/executor and live Java', businessWrites: false, modelCalls: 0, checks: [] };
const check = (name, passed) => { report.checks.push({ name, passed }); assert.ok(passed, name); };
for (const role of ['A', 'B', 'U', 'O']) {
  const account = source.match(new RegExp(`^\\| ${role} \\| (User${role}) \\| ([^|]+) \\|`, 'm'));
  assert.ok(account);
  const login = await fetch(base + '/sys/auth/testLogin', { method: 'POST', headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ username: account[1], password: account[2].trim(), topUnit: role === 'O' ? 'Txuy9xgj' : 'Toftxj8v', loginSource: 'web-opt-agent-statistics-runtime' }), signal: AbortSignal.timeout(15000) });
  const token = login.headers.get('x-auth-token');
  assert.ok(token && (await login.json()).code === 0);
  const headers = new Headers({ 'x-auth-token': token });
  const scope = { applicationId: 'TestOnt01', topUnit: 'Toftxj8v' };
  const tools = await resolveAuthorizedRuntimeTools({ policy, session: scope, tools: candidates, requestHeaders: headers }, options);
  let expected = [];
  if (['A', 'B'].includes(role)) {
    const response = await fetch(base + '/dde/meta/mcp-tools?applicationId=TestOnt01&topUnit=Toftxj8v&detail=full&limit=200', { headers, signal: AbortSignal.timeout(15000) });
    const catalog = await response.json();
    assert.equal(catalog.code, 0);
    assert.ok(!catalog.data.nextCursor, 'Pilot catalog must fit one bounded page');
    const authorized = new Set(catalog.data.tools.map(tool => tool._meta.optApiId));
    expected = policy.allowedApiIds.filter(id => authorized.has(id));
    for (const artifact of bundle.artifacts) assert.ok(authorized.has(artifact.optApiId), 'New statistics authorization missing');
  }
  assert.deepEqual(tools.map(tool => tool.gatewayFileId).sort(), [...expected].sort());
  check(`${role}: model-visible tool scope`, true);
  if (!['A', 'B'].includes(role)) continue;
  for (const artifact of bundle.artifacts) {
    const tool = tools.find(tool => tool.gatewayFileId === artifact.optApiId);
    check(`${role}: ${artifact.key} uses published read contract`, tool?.readOnly === true && tool.method === 'GET' && !!tool.inputSchema?.properties?.reviewState);
    const input = { fromDate: '2026-09-01', toDate: '2026-10-01', reviewState: 'all', ...(artifact.key === 'dimension' ? { dimension: 'department' } : {}) };
    const result = await executeLocodeGatewayTool({ scope, policyDigest: policy.digest, tool, input, requestHeaders: headers }, options);
    check(`${role}: ${artifact.key} execution succeeds`, Array.isArray(result.rows) && result.scope === 'current-user' && result.metric === artifact.extProps['x-agent'].analytics.metric);
    await assert.rejects(executeLocodeGatewayTool({ scope, policyDigest: '0'.repeat(64), tool, input, requestHeaders: headers }, options), /configuration changed/);
    check(`${role}: ${artifact.key} stale session config rejected`, true);
  }
}
report.passed = true;
await writeFile(new URL('locode-platform-core/target/p0-statistics-runtime-preflight.json', root), JSON.stringify(report, null, 2) + '\n');
console.log(JSON.stringify({ passed: true, checks: report.checks.length }));
