import assert from 'node:assert/strict';
import { readFile, writeFile } from 'node:fs/promises';
import { executeLocodeGatewayTool } from '../../../../../locode-www/vendor/claude-lib/apps/web-api/dist/server.mjs';
import { parseRuntimePolicy } from '../../../../../locode-www/vendor/claude-lib/apps/web-api/src/runtimePolicy.ts';

const root = new URL('../../../../../', import.meta.url);
const base = 'http://127.0.0.1:8080/apis';
const source = await readFile(new URL('document/model-design/process/test-ontplogy-case.md', root), 'utf8');
const policy = parseRuntimePolicy(JSON.parse(await readFile(new URL('../p0-assistant-config.json', import.meta.url), 'utf8')));
const report = { at: new Date().toISOString(), mode: 'final compiled executor with live Java; no model calls', businessWrites: false, checks: [] };
const responses = [];
for (const role of ['A', 'B']) {
  const account = source.match(new RegExp(`^\\| ${role} \\| (User${role}) \\| ([^|]+) \\|`, 'm'));
  assert.ok(account);
  const response = await fetch(base + '/sys/auth/testLogin', {
    method: 'POST', headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ username: account[1], password: account[2].trim(), topUnit: 'Toftxj8v', loginSource: 'web-opt-agent-p0-result' }),
    signal: AbortSignal.timeout(15000),
  });
  const token = response.headers.get('x-auth-token');
  assert.ok(token && (await response.json()).code === 0);
  const execute = () => executeLocodeGatewayTool({
    scope: { applicationId: 'TestOnt01', topUnit: 'Toftxj8v' }, policyDigest: policy.digest,
    tool: { id: 'read', label: 'read', description: 'read', gatewayFileId: role === 'A' ? 'b1a109e628c7' : '77d4ab11d98e', method: role === 'A' ? 'GET' : 'POST' },
    input: role === 'A' ? { fromDate: '2099-01-01', toDate: '2099-01-02' } : { objectKey: 'P0_NO_SUCH_REQUEST', nodeInstId: 'P0_NO_SUCH_TASK' },
    requestHeaders: new Headers({ 'x-auth-token': token }),
  }, { locodeApiBaseUrl: base, fetcher: async (url, init) => {
    const result = await fetch(url, init);
    if (String(url).includes('/dde/run/')) {
      const payload = await result.clone().json();
      responses.push({ role, httpStatus: result.status, businessCode: payload.code });
    }
    return result;
  } });
  if (role === 'A') {
    assert.deepEqual(await execute(), []);
    report.checks.push({ name: 'Actual code=0 empty query succeeds', passed: true });
  } else {
    await assert.rejects(execute(), /business response/);
    assert.equal(responses.at(-1).httpStatus, 200);
    assert.notEqual(responses.at(-1).businessCode, 0);
    report.checks.push({ name: 'Actual HTTP 200 business failure is rejected', passed: true });
  }
}
report.responses = responses;
report.passed = true;
await writeFile(new URL('locode-platform-core/target/p0-readonly-result-preflight.json', root), JSON.stringify(report, null, 2) + '\n');
console.log(JSON.stringify(report));
