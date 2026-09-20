// Existing creator rules, current Java deployment. One marked empty fixture is retained:
// the public one-time-page API has no delete endpoint. Never delete directly from the DB.
import assert from 'node:assert/strict';
import { readFile, writeFile } from 'node:fs/promises';
import { randomUUID } from 'node:crypto';
const root = new URL('../../../../../', import.meta.url);
const accounts = await readFile(new URL('document/model-design/process/test-ontplogy-case.md', root), 'utf8');
const reportUrl = new URL('locode-platform-core/target/p1-onetime-page-result.json', root);
const previous = await readFile(reportUrl, 'utf8').then(JSON.parse).catch(() => null);
const id = previous?.pageId ?? randomUUID().replaceAll('-', '').slice(0, 22);
const base = 'http://127.0.0.1:8080/apis';
const tokens = new Map();
const users = new Map();
const report = { at: new Date().toISOString(), pageId: id, modelCalls: 0, businessWrites: false, roleChanges: false, retainedFixture: 'One empty acceptance page; no public delete API', checks: [] };
if (previous?.sessionId) report.sessionId = previous.sessionId;
const check = (name, passed) => { report.checks.push({ name, passed: !!passed }); assert.ok(passed, name); };
async function request(role, path, method = 'GET', body) {
  const response = await fetch((path.startsWith('/api/agent/') ? 'http://127.0.0.1:8890' : base) + path, { method, headers: { 'content-type': 'application/json', ...(tokens.has(role) ? { 'x-auth-token': tokens.get(role) } : {}) }, ...(body === undefined ? {} : { body: JSON.stringify(body) }), redirect: 'manual', signal: AbortSignal.timeout(15000) });
  if (path === '/sys/auth/testLogin') tokens.set(role, response.headers.get('x-auth-token'));
  return { http: response.status, payload: await response.json().catch(() => ({})) };
}
const ok = value => value.http === 200 && value.payload.code === 0;
const denied = value => [401, 403].includes(value.http) || [401, 403].includes(value.payload.code);
try {
  for (const role of ['A', 'B']) {
    const match = accounts.match(new RegExp(`^\\| ${role} \\| (User${role}) \\| ([^|]+) \\|`, 'm'));
    check(`${role}: login`, ok(await request(role, '/sys/auth/testLogin', 'POST', { username: match[1], password: match[2].trim(), topUnit: 'Toftxj8v', loginSource: 'p1-onetime-smoke' })));
    users.set(role, (await request(role, '/sys/auth/currentUser')).payload.data.userCode);
  }
  check('Anonymous list requires login', denied(await request('anonymous', '/page/onetime/list')));
  check('Anonymous creation requires login', denied(await request('anonymous', '/page/onetime', 'POST', {})));
  const probe = await request('A', `/page/onetime/${id}`);
  report.probeStatus = { http: probe.http, code: probe.payload.code, message: probe.payload.message };
  if (!ok(probe)) {
    assert.equal(probe.payload.code, 404, 'Only create when absence is confirmed');
    if (!report.sessionId) {
      const session = await request('A', '/api/agent/runtime/sessions', 'POST', { applicationId: 'TestOnt01' });
      assert.ok(session.http === 200 && session.payload.sessionId);
      report.sessionId = session.payload.sessionId;
    }
    await writeFile(reportUrl, JSON.stringify(report, null, 2));
    const created = await request('A', '/page/onetime', 'POST', { pageId: id, relMsgId: report.sessionId, topUnit: 'Toftxj8v', pageName: 'P1一次性页面权限验收（空白保留样本）', pageDesc: 'P1 authorization fixture; no business actions', pageContent: JSON.stringify({ body: [] }), creator: users.get('B') });
    report.createStatus = { http: created.http, code: created.payload.code, message: created.payload.message };
    check('Creator is the authenticated user despite client override', ok(created) && created.payload.data.creator === users.get('A'));
  }
  const owned = await request('A', `/page/onetime/${id}`);
  check('Creator can read its own page', ok(owned) && owned.payload.data.creator === users.get('A'));
  check('Anonymous page read denied', denied(await request('anonymous', `/page/onetime/${id}`)));
  check('Other user cannot read fixture', denied(await request('B', `/page/onetime/${id}`)));
  check('Other user cannot accept fixture', denied(await request('B', `/page/onetime/${id}/accept`, 'POST')));
  const foreignList = await request('B', `/page/onetime/list?creator=${users.get('A')}&pageId=${id}`);
  check('List ignores forged creator filter', ok(foreignList) && !foreignList.payload.data.objList.some(page => page.pageId === id));
  check('Owner can accept its empty fixture', ok(await request('A', `/page/onetime/${id}/accept`, 'POST')));
} catch (error) { report.failure = error.message; process.exitCode = 1; }
await writeFile(reportUrl, JSON.stringify(report, null, 2));
console.log(JSON.stringify(report, null, 2));
