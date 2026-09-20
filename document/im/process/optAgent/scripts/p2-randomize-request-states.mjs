// Explicitly authorized synthetic statuses for the P2SEED20260920 fixture only.
// Default is read-only; --apply updates states through an unpublished developer draft.
// These states do not create tasks, approval history, stock movements or business receipts.
import assert from 'node:assert/strict';
import { createHash, randomUUID } from 'node:crypto';
import { readFile, writeFile } from 'node:fs/promises';

const root = new URL('../../../../../', import.meta.url);
const dir = new URL('locode-platform-core/target/p2-seed-20260920/', root);
const manifest = JSON.parse(await readFile(new URL('manifest.json', dir), 'utf8'));
const batch = 'P2SEED20260920';
assert.equal(manifest.batch, batch);
assert.equal(manifest.database, 'TestOnt01:H2');
const source = await readFile(new URL('document/model-design/process/test-ontplogy-case.md', root), 'utf8');
const states = ['draft', 'pending', 'approved', 'rejected'];
const desired = new Map(manifest.heads.map(h => [h.requestId,
  states[Number.parseInt(createHash('sha256').update(`${batch}:status-v1:${h.requestId}`).digest('hex').slice(0, 8), 16) % 4]]));
const report = { batch, at: new Date().toISOString(), mode: process.argv.includes('--apply') ? 'apply' : 'plan',
  syntheticStates: true, workflowInstancesCreated: 0, complete: false, updated: 0 };
const base = 'http://127.0.0.1:8080/apis';
let token;
async function call(path, method = 'GET', body) {
  const response = await fetch(base + path, { method, headers: { 'content-type': 'application/json',
    ...(token ? { 'x-auth-token': token } : {}) }, ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    redirect: 'manual', signal: AbortSignal.timeout(30000) });
  if (path === '/sys/auth/testLogin') token = response.headers.get('x-auth-token');
  const json = await response.json();
  assert.ok(response.status === 200 && json.code === 0, `${method} ${path}: ${response.status}/${json.code}`);
  return json.data;
}
async function login(role) {
  const m = source.match(new RegExp(`^\\| ${role} \\| (User${role}) \\| ([^|]+) \\|`, 'm'));
  assert.ok(m);
  await call('/sys/auth/testLogin', 'POST', { username: m[1], password: m[2].trim(), topUnit: 'Toftxj8v', loginSource: 'p2-synthetic-status-fixture' });
  assert.ok(token);
}
async function list(table) {
  const rows = [];
  for (let p = 1; p <= 100; p++) {
    const page = await call(`/res/data/${table}/list?pageSize=500&pageNo=${p}`);
    assert.ok(Array.isArray(page.objList));
    rows.push(...page.objList);
    if (rows.length === page.pageDesc.totalRows) return rows;
    assert.ok(page.objList.length > 0 && rows.length < page.pageDesc.totalRows);
  }
  throw Error('Incomplete table');
}
const canonical = row => JSON.stringify(Object.fromEntries(Object.entries(row).sort(([a], [b]) => a.localeCompare(b))));
try {
  await login('D');
  const tablePage = await call('/res/meta/tables/TestOnt01%3AH2?pageSize=100');
  assert.equal(tablePage.objList.length, tablePage.pageDesc.totalRows);
  const findTable = name => {
    const matches = tablePage.objList.filter(t => t.serviceId === manifest.database && t.tableName.toLowerCase() === name);
    assert.equal(matches.length, 1); return matches[0].tableId;
  };
  const headerId = findTable('p2_purpose_request'), detailId = findTable('p2_purpose_line');
  const before = { heads: await list(headerId), lines: await list(detailId) };
  const byId = new Map(before.heads.map(h => [h.requestId, h]));
  const changes = [];
  for (const h of manifest.heads) {
    const actual = byId.get(h.requestId); assert.ok(actual);
    for (const [key, value] of Object.entries(h)) {
      if (key === 'reviewState') continue;
      assert.equal(key === 'requestedAt' ? String(actual[key]).replace(/\.0+$/, '') : actual[key], value, `Fixture changed: ${h.requestId}/${key}`);
    }
    const nextState = desired.get(h.requestId);
    assert.ok(actual.reviewState === 'draft' || actual.reviewState === nextState, 'Unexpected changed status; do not overwrite');
    if (actual.reviewState !== nextState) changes.push({ requestId: h.requestId, requestNo: h.requestNo,
      applicantId: h.applicantId, purpose: h.purpose, previousState: actual.reviewState, nextState });
  }
  report.plannedUpdates = changes.length;
  report.distribution = Object.fromEntries(states.map(s => [s, [...desired.values()].filter(v => v === s).length]));
  await writeFile(new URL(`before-status-${Date.now()}.json`, dir), JSON.stringify(before, null, 2));
  if (report.mode === 'apply') {
    if (changes.length) {
      const apiId = randomUUID().replaceAll('-', '').slice(0, 22);
      report.loader = { apiId, published: false, recycled: false };
      await writeFile(new URL('status-result.json', dir), JSON.stringify(report, null, 2));
      const { key, ...template } = JSON.parse(await readFile(new URL('../p0-statistics-apis.json', import.meta.url), 'utf8')).artifacts[0];
      let created = false;
      try {
        for (let start = 0; start < changes.length; start += 100) {
          const rows = changes.slice(start, start + 100);
          const nodes = [
            { id: 'start', type: 'start', name: 'start', callParams: {} },
            { id: 'change', type: 'sqlRun', name: 'change', callParams: { databaseId: manifest.database, isBatch: true,
              runSql: 'update p2_purpose_request set review_state = :nextState where request_id = :requestId and request_no = :requestNo and applicant_id = :applicantId and purpose = :purpose and review_state = :previousState', runParams: rows } },
            { id: 'end', type: 'results', name: 'end', callParams: { resultType: 'data', returnData: { __type__: 'template', value: { updated: '=change.affectedRows' } } } },
          ];
          const edges = nodes.slice(1).map((n, i) => ({ id: `e${i}`, sourceNodeId: nodes[i].id, targetNodeId: n.id, stepOrder: '1', edgeType: 'T' }));
          const name = `${batch} 临时模拟状态分布`;
          const draft = { ...template, optApiId: apiId, optName: name, optDesc: '仅调整已确认的合成测试批次；不创建流程、不影响库存', taskType: 'P', logLevel: 0, routeUrl: `/test-fixture/${apiId}`,
            extProps: { type: 'api-gateway', name, transactionErrorPolicy: 'rollbackOnError' }, dataOptDescJson: { description: name, nodes, edges } };
          await call('/dde/info/draft', created ? 'PUT' : 'POST', draft); created = true;
          // No blind retries on uncertain execution; rerun starts with full read-back checks.
          const result = await call(`/dde/runDraft/${apiId}`, 'POST', {});
          assert.equal(result.updated, rows.length);
          report.updated += result.updated;
        }
      } finally {
        if (created) { await call(`/dde/info/recycle/${apiId}`, 'POST'); report.loader.recycled = true; }
      }
    }
    const afterHeads = await list(headerId), afterLines = await list(detailId);
    assert.equal(afterHeads.length, before.heads.length); assert.equal(afterLines.length, before.lines.length);
    const after = new Map(afterHeads.map(h => [h.requestId, h]));
    for (const h of before.heads) assert.equal(canonical(after.get(h.requestId)), canonical(desired.has(h.requestId) ? { ...h, reviewState: desired.get(h.requestId) } : h));
    const afterDetail = new Map(afterLines.map(l => [l.lineId, l]));
    for (const l of before.lines) assert.equal(canonical(afterDetail.get(l.lineId)), canonical(l));
    report.unchanged = { allDetails: afterLines.length, nonFixtureRequests: before.heads.length - manifest.heads.length, otherHeaderFields: true };
    report.userBLastMonth = {};
    await login('B');
    const data = await call('/dde/run/fb9a0c137bda9408f5cc0a?fromDate=2026-08-01&toDate=2026-09-01&reviewState=all');
    assert.equal(data.scope, 'current-user');
    const userB = manifest.users.find(u => u.name === 'UserB').id;
    for (const s of states) {
      const expected = manifest.heads.filter(h => h.applicantId === userB && h.requestedAt.startsWith('2026-08') && desired.get(h.requestId) === s).length;
      const actual = Number(data.rows.find(r => r.dimensionValue === s)?.value ?? 0);
      assert.equal(actual, expected); report.userBLastMonth[s] = actual;
    }
    report.complete = true;
  }
} catch (error) { report.error = error.message; process.exitCode = 1; }
finally { await writeFile(new URL('status-result.json', dir), JSON.stringify(report, null, 2) + '\n'); console.log(JSON.stringify(report)); }
