import assert from 'node:assert/strict';
import { readFile, writeFile } from 'node:fs/promises';

if (process.argv[2] !== '--run-model') throw new Error('Explicit --run-model required.');
const root = new URL('../../../../../', import.meta.url);
const java = 'http://127.0.0.1:8080/apis';
// Exercise the same Vite proxy used by the application frontend.
const runtime = 'http://127.0.0.1:8890/api/agent/runtime';
const source = await readFile(new URL('document/model-design/process/test-ontplogy-case.md', root), 'utf8');
const tokens = {};
const report = { at: new Date().toISOString(), runtime, applicationId: 'TestOnt01', businessWrites: false,
  state: 'STARTED', modelStreamRequests: 0, toolSetId: 'opt-agent-p0-TestOnt01', checks: [] };
let sessionId;
const check = (name, passed) => { report.checks.push({ name, passed }); assert.ok(passed, name); };
async function request(role, path, method = 'GET', body) {
  return fetch(runtime + path, {
    method, headers: { 'x-auth-token': tokens[role], 'content-type': 'application/json' },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }), redirect: 'error', signal: AbortSignal.timeout(60000),
  });
}
try {
  for (const role of ['A', 'D']) {
    const account = source.match(new RegExp(`^\\| ${role} \\| (User${role}) \\| ([^|]+) \\|`, 'm'));
    assert.ok(account);
    const response = await fetch(java + '/sys/auth/testLogin', {
      method: 'POST', headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ username: account[1], password: account[2].trim(), topUnit: 'Toftxj8v', loginSource: 'web-opt-agent-p0-model' }),
      signal: AbortSignal.timeout(15000),
    });
    tokens[role] = response.headers.get('x-auth-token');
    assert.ok((await response.json()).code === 0 && tokens[role]);
  }
  const tools = [
    { id: 'query_own_requests', gatewayFileId: 'b1a109e628c7', label: '查询我的申请', description: '按申请日期查询本人申请，最多50条。', readOnly: true },
    { id: 'review_detail', gatewayFileId: '77d4ab11d98e', label: '审核详情', description: '查看当前分配给本人的待办详情。', readOnly: true },
  ];
  const path = `/tool-sets/${report.toolSetId}?applicationId=TestOnt01`;
  const existing = await request('D', path);
  if (existing.status === 404) {
    const created = await request('D', path, 'PUT', { applicationId: 'TestOnt01', name: 'P0 只读业务助手', tools });
    check('Developer created application-owned read-only tool set', created.ok);
  } else {
    check('Existing tool set can be read', existing.ok);
    const stored = await existing.json();
    assert.deepEqual(stored.tools.map(tool => tool.gatewayFileId).sort(), tools.map(tool => tool.gatewayFileId).sort());
  }
  const created = await request('A', '/sessions', 'POST', { applicationId: 'TestOnt01', toolSetId: report.toolSetId });
  check('Applicant creates scoped session through frontend proxy', created.ok);
  sessionId = (await created.json()).sessionId;
  assert.ok(sessionId);
  report.modelStreamRequests++;
  const response = await request('A', `/sessions/${sessionId}/messages/stream`, 'POST', {
    message: '这是只读验收。请实际调用 query_own_requests，fromDate=2099-01-01、toDate=2099-01-02，查询我在该区间的申请。不要调用其他工具。调用后只报告返回记录条数；不要把最多50条的列表当作总数统计。',
  });
  check('Model stream accepted', response.ok);
  const content = await response.text();
  const events = content.split(/\n\n/).filter(Boolean).map(block => {
    const event = block.match(/^event: (.+)$/m)?.[1];
    const raw = block.match(/^data: (.+)$/m)?.[1];
    return { event, data: raw ? JSON.parse(raw) : null };
  });
  report.eventTypes = [...new Set(events.map(item => item.event))];
  const results = events.filter(item => item.event === 'tool_result');
  check('Exactly one actual query result returned', results.length === 1);
  const result = results[0].data;
  check('Result came from approved own-query API', result.toolId === 'query_own_requests' && result.success === true && result.readOnly === true);
  check('Requested date bounds preserved', result.input.fromDate === '2099-01-01' && result.input.toDate === '2099-01-02');
  check('Empty period returned actual empty dataset', Array.isArray(result.result) && result.result.length === 0);
  check('No stream error or write success', !events.some(item => ['error', 'tool_success'].includes(item.event)));
  report.queryResult = result;
  report.state = 'PASSED';
} catch (error) {
  report.state = 'FAILED';
  report.error = error.message;
  process.exitCode = 1;
} finally {
  if (sessionId) {
    const removed = await request('A', `/sessions/${sessionId}`, 'DELETE');
    report.sessionRemoved = removed.ok;
  }
  await writeFile(new URL('locode-platform-core/target/p0-resident-model-smoke.json', root), JSON.stringify(report, null, 2) + '\n');
  console.log(JSON.stringify(report));
}
