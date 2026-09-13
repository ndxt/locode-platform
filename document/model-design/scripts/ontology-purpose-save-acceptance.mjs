import assert from 'node:assert/strict';
import { readFile, writeFile, mkdir } from 'node:fs/promises';

// Writes one isolated test request; preserves it and any failure evidence for later review.
// This checks an Agent-generated draft, not generation or published runtime permissions.
const root = new URL('../../../', import.meta.url);
const base = process.env.ONTOLOGY_HTTP_BASE ?? 'http://127.0.0.1:8080/apis';
const apiId = '56efbc810574';
const tableIds = ['_B7-adZPSvm9Nx5CBgx0Zw', 'yOVQt4cRSQuvM3beooBGqQ'];
const report = { at: new Date().toISOString(), apiId, mode: 'draft', checks: [], passed: false };
let token;
async function request(path, method = 'GET', body) {
  const response = await fetch(base + path, {
    method, headers: { 'Content-Type': 'application/json', Origin: new URL(base).origin,
      ...(token ? { 'x-auth-token': token } : {}) },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    signal: AbortSignal.timeout(45000),
  });
  if (path === '/sys/auth/testLogin') token = response.headers.get('x-auth-token');
  return { ...await response.json(), http: response.status };
}
async function readData(path) {
  const result = await request(path);
  assert.equal(result.http, 200, `HTTP read failed: ${path}`);
  assert.equal(result.code, 0, `Read denied or failed: ${path}`);
  return result.data;
}
async function counts() {
  return Promise.all(tableIds.map(async id => {
    const data = await readData(`/res/data/${id}/list?pageNo=1&pageSize=1`);
    assert.ok(Number.isFinite(data.pageDesc?.totalRows), 'Missing real database count');
    return data.pageDesc.totalRows;
  }));
}
try {
  const source = await readFile(new URL('document/model-design/test-ontplogy-case.md', root), 'utf8');
  const account = source.match(/username：([^\s]+) password：([^\s。]+)/);
  assert.ok(account, 'Missing documented admin account');
  const login = await request('/sys/auth/testLogin', 'POST', {
    username: account[1], password: account[2].trim(), topUnit: 'Toftxj8v',
    loginSource: 'web-ontology-purpose-save',
  });
  assert.equal(login.code, 0, 'Login failed');
  assert.ok(token, 'Missing session');
  const user = await readData('/sys/auth/currentUser');
  const draft = await readData(`/dde/info/draft/${apiId}`);
  assert.equal(draft.applicationId, 'TestOnt01');
  assert.equal(draft.moduleId, 'Mq37gdbdS4-vEr7jxWFGBw');
  const payload = { collector: 'P2保存验收', department: '隔离验收', purpose: '应急供油验收',
    applicantId: 'forged-applicant', reviewState: 'approved',
    lines: [{ productName: '柴油', specification: '手填0号', quantity: 10.5, unit: '吨' },
      { productName: '汽油', specification: '手填92号', quantity: 25.75, unit: '千克' }] };
  const { purpose, ...missingPurpose } = payload;
  const cases = [['missing-purpose', missingPurpose], ['empty-purpose', { ...payload, purpose: '' }],
    ['whitespace-purpose', { ...payload, purpose: ' \t\n ' }], ['empty-lines', { ...payload, lines: [] }],
    ...[0, 1.001].map(quantity => [`quantity-${quantity}`, { ...payload, lines: [{ ...payload.lines[0], quantity }] }])];
  report.before = await counts();
  for (const [name, body] of cases) {
    const result = await request(`/dde/runDraft/${apiId}`, 'POST', body);
    report.checks.push({ name, http: result.http, code: result.code });
    assert.equal(result.code, 701, `${name}: expected actual business validation error`);
  }
  report.afterInvalid = await counts();
  assert.deepEqual(report.afterInvalid, report.before, 'Invalid requests wrote data');
  const started = Date.now();
  const saved = await request(`/dde/runDraft/${apiId}`, 'POST', payload);
  assert.equal(saved.code, 0, 'Valid save failed');
  const requestId = saved.data?.requestId;
  assert.ok(requestId, 'Save returned no request id');
  report.requestId = requestId;
  const [head, children] = await Promise.all([
    readData(`/res/data/${tableIds[0]}?requestId=${encodeURIComponent(requestId)}`),
    readData(`/res/data/${tableIds[1]}/list?pageNo=1&pageSize=10&requestId_eq=${encodeURIComponent(requestId)}`),
  ]);
  report.persisted = { head, children };
  assert.equal(head.purpose, purpose);
  assert.equal(head.applicantId, user.userCode);
  assert.equal(head.reviewState, 'draft');
  assert.equal(head.requestNo, saved.data.requestNo);
  assert.ok(Math.abs(new Date(head.requestedAt.replace(' ', 'T')).getTime() - started) < 120000,
    'Requested time is not the actual save time (run with backend local timezone)');
  assert.equal(children.pageDesc?.totalRows, 2);
  assert.equal(children.objList?.length, 2);
  assert.deepEqual(children.objList.map(row => row.quantity).sort((a,b)=>a-b), [10.5,25.75]);
  assert.ok(children.objList.every(row => row.requestId === requestId && row.unit === '升'));
  assert.equal(new Set(children.objList.map(row => row.lineId)).size, 2);
  report.passed = true;
} catch (error) {
  report.error = error instanceof Error ? error.message : 'Acceptance failed';
  process.exitCode = 1;
} finally {
  const directory = new URL('locode-platform-core/target/', root);
  await mkdir(directory, { recursive: true });
  await writeFile(new URL('ontology-purpose-save-acceptance.json', directory), JSON.stringify(report, null, 2) + '\n');
  console.log(JSON.stringify({ passed: report.passed, requestId: report.requestId, checks: report.checks, error: report.error }));
}
