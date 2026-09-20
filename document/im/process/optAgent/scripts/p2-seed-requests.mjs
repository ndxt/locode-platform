// TestOnt01 fixture only. Default: plan; --apply: insert missing rows and verify.
// Reads via table maintenance; inserts via a temporary unpublished DDE batch draft.
// Never changes grants/schema/flows. Recycles its own draft after execution.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFile, writeFile, mkdir } from 'node:fs/promises';

const root = new URL('../../../../../', import.meta.url);
const output = new URL('locode-platform-core/target/p2-seed-20260920/', root);
const base = 'http://127.0.0.1:8080/apis';
const batch = 'P2SEED20260920';
const database = 'TestOnt01:H2';
const tenant = 'Toftxj8v';
const apply = process.argv.includes('--apply');
const accounts = await readFile(new URL('document/model-design/process/test-ontplogy-case.md', root), 'utf8');
const report = { batch, at: new Date().toISOString(), database, mode: apply ? 'apply' : 'plan',
  period: { from: '2025-09-01', toExclusive: '2026-09-01', timezone: 'Asia/Shanghai' },
  status: 'draft', complete: false, insertedHeads: 0, insertedLines: 0, checks: [] };
await mkdir(output, { recursive: true });
let token;
async function call(path, method = 'GET', body) {
  const r = await fetch(base + path, { method, headers: { 'content-type': 'application/json',
    ...(token ? { 'x-auth-token': token } : {}) },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    redirect: 'manual', signal: AbortSignal.timeout(30000) });
  if (path === '/sys/auth/testLogin') token = r.headers.get('x-auth-token');
  const j = await r.json();
  if (r.status !== 200 || j.code !== 0) throw Error(`${method} ${path}: HTTP ${r.status}, code ${j.code}`);
  return j.data;
}
async function login(role) {
  const match = accounts.match(new RegExp(`^\\| ${role} \\| (User${role}) \\| ([^|]+) \\|`, 'm'));
  assert.ok(match, `Documented User${role}`);
  await call('/sys/auth/testLogin', 'POST', { username: match[1], password: match[2].trim(), topUnit: tenant, loginSource: 'p2-test-data-seed' });
  assert.ok(token, 'Authenticated session');
  const user = await call('/sys/auth/currentUser');
  assert.ok(user.userCode, 'Current user code');
  return { name: match[1], id: user.userCode };
}
async function list(tableId) {
  const rows = [];
  for (let pageNo = 1; pageNo <= 1000; pageNo++) {
    const d = await call(`/res/data/${tableId}/list?pageSize=500&pageNo=${pageNo}`);
    assert.ok(Array.isArray(d.objList) && Number.isInteger(d.pageDesc?.totalRows), 'Complete page envelope');
    rows.push(...d.objList);
    if (rows.length === d.pageDesc.totalRows) return rows;
    assert.ok(d.objList.length > 0 && rows.length < d.pageDesc.totalRows, 'Pagination progresses');
  }
  throw Error('Table pagination exceeds fixture bound');
}
const hash = s => createHash('sha256').update(s).digest('hex');
const id = s => hash(`${batch}:${s}`).slice(0, 32);
let state = 20260920;
const random = (min, max) => { state = (Math.imul(state, 1664525) + 1013904223) >>> 0; return min + state % (max - min + 1); };
const pad = n => String(n).padStart(2, '0');
function same(actual, expected) {
  for (const [key, value] of Object.entries(expected)) {
    if (key === 'requestedAt') assert.equal(String(actual[key]).replace(/\.0+$/, ''), value, key);
    else if (key === 'quantity') assert.equal(Math.round(Number(actual[key]) * 100), Math.round(value * 100), key);
    else assert.equal(actual[key], value, key);
  }
}
const canonical = value => JSON.stringify(Object.fromEntries(Object.entries(value).sort(([a], [b]) => a.localeCompare(b))));
try {
  // Last login is developer, whose existing database maintenance permission is used for inserts.
  const users = [];
  for (const role of ['A', 'B', 'D']) users.push(await login(role));
  assert.equal(new Set(users.map(u => u.id)).size, 3);
  report.users = users;
  const tablePage = await call('/res/meta/tables/TestOnt01%3AH2?pageSize=100');
  assert.equal(tablePage.objList.length, tablePage.pageDesc.totalRows);
  const tables = ['p2_purpose_request', 'p2_purpose_line'].map(name => {
    const matches = tablePage.objList.filter(t => t.tableName.toLowerCase() === name && t.serviceId === database);
    assert.equal(matches.length, 1, name); return matches[0];
  });
  const [headTable, lineTable] = tables.map(t => t.tableId);
  report.tables = tables.map(t => ({ tableId: t.tableId, tableName: t.tableName }));
  for (const t of tables) {
    const meta = await call(`/res/meta/table/${t.tableId}`);
    assert.equal(meta.serviceId, database);
    for (const col of meta.columns ?? []) assert.notEqual(col.autoCreateCondition, 'A', `Always-generated column ${col.propertyName} needs review`);
  }
  const products = [['柴油', '0号'], ['柴油', '-10号'], ['汽油', '92号'], ['汽油', '95号'], ['液压油', 'L-HM 46'], ['齿轮油', 'GL-5 85W-90'], ['润滑油', '15W-40'], ['液压油', 'L-HM 68']];
  const departments = ['运输部', '生产一部', '生产二部', '设备维护部', '仓储部', '后勤保障部'];
  const purposes = ['车辆日常运行', '生产设备补充用油', '设备计划保养', '装卸设备作业', '应急设备维护', '运输任务备油'];
  const heads = [], lines = [], months = [];
  for (let monthIndex = 0; monthIndex < 12; monthIndex++) {
    const year = monthIndex < 4 ? 2025 : 2026;
    const month = (8 + monthIndex) % 12 + 1;
    const ym = `${year}-${pad(month)}`;
    const days = new Date(Date.UTC(year, month, 0)).getUTCDate();
    const count = random(100, 200);
    for (let index = 0; index < count; index++) {
      const owner = users[random(0, users.length - 1)];
      const requestId = id(`head:${ym}:${index}`);
      const head = { requestId, requestNo: `${batch}-${ym.replace('-', '')}-${String(index + 1).padStart(3, '0')}`,
        applicantId: owner.id, collector: owner.name, department: departments[random(0, departments.length - 1)],
        requestedAt: `${ym}-${pad(random(1, days))} ${pad(random(8, 18))}:${pad(random(0, 59))}:${pad(random(0, 59))}`,
        reviewState: 'draft', purpose: `[${batch}] ${purposes[random(0, purposes.length - 1)]}（合成测试数据）` };
      heads.push(head);
      const n = random(1, 10);
      for (let k = 0; k < n; k++) {
        const [productName, specification] = products[random(0, products.length - 1)];
        lines.push({ lineId: id(`line:${requestId}:${k}`), requestId, productName, specification, quantity: random(1, 50000) / 100, unit: '升' });
      }
    }
    months.push({ month: ym, requests: count });
  }
  report.planned = { heads: heads.length, lines: lines.length, months,
    byUser: users.map(u => ({ ...u, requests: heads.filter(h => h.applicantId === u.id).length })) };
  const manifest = { batch, database, users, heads, lines };
  report.manifestHash = hash(JSON.stringify(manifest));
  await writeFile(new URL('manifest.json', output), JSON.stringify(manifest, null, 2));
  const beforeHeads = await list(headTable), beforeLines = await list(lineTable);
  const headIds = new Set(heads.map(h => h.requestId)), lineIds = new Set(lines.map(l => l.lineId));
  const headMap = new Map(beforeHeads.map(h => [h.requestId, h]));
  const lineMap = new Map(beforeLines.map(l => [l.lineId, l]));
  assert.equal(headMap.size, beforeHeads.length); assert.equal(lineMap.size, beforeLines.length);
  for (const h of heads) if (headMap.has(h.requestId)) same(headMap.get(h.requestId), h);
  for (const l of lines) if (lineMap.has(l.lineId)) same(lineMap.get(l.lineId), l);
  const before = { heads: beforeHeads.filter(h => !headIds.has(h.requestId)), lines: beforeLines.filter(l => !lineIds.has(l.lineId)) };
  await writeFile(new URL(`before-${Date.now()}.json`, output), JSON.stringify(before, null, 2));
  console.log(JSON.stringify({ batch, mode: report.mode, planned: report.planned, existing: { heads: beforeHeads.length, lines: beforeLines.length } }));
  if (apply) {
    const missingHeads = heads.filter(h => !headMap.has(h.requestId));
    const missingLines = lines.filter(l => !lineMap.has(l.lineId));
    if (missingHeads.length || missingLines.length) {
      const apiId = id(`loader:${Date.now()}`).slice(0, 22);
      report.loader = { apiId, published: false, recycled: false };
      await writeFile(new URL('result.json', output), JSON.stringify(report, null, 2));
      const template = JSON.parse(await readFile(new URL('../p0-statistics-apis.json', import.meta.url), 'utf8')).artifacts[0];
      const expr = value => ({ __type__: 'template', value });
      const node = (id, type, callParams = {}) => ({ id, type, name: id, callParams });
      let created = false;
      try {
        // At most 50 headers / 500 lines per transaction; values are fixed manifest rows,
        // never caller-supplied SQL or arbitrary table names. No DDL/update/delete.
        const batches = Math.ceil(heads.length / 50);
        for (let b = 0; b < batches; b++) {
          const ids = new Set(heads.slice(b * 50, (b + 1) * 50).map(h => h.requestId));
          const hs = missingHeads.filter(h => ids.has(h.requestId));
          const ls = missingLines.filter(l => ids.has(l.requestId));
          if (!hs.length && !ls.length) continue;
          const nodes = [node('start', 'start')];
          if (hs.length) nodes.push(node('headers', 'sqlRun', { databaseId: database, isBatch: true,
            runSql: 'insert into p2_purpose_request (request_id, request_no, applicant_id, collector, department, requested_at, review_state, purpose) values (:requestId, :requestNo, :applicantId, :collector, :department, cast(:requestedAt as timestamp), :reviewState, :purpose)', runParams: hs }));
          if (ls.length) nodes.push(node('details', 'sqlRun', { databaseId: database, isBatch: true,
            runSql: 'insert into p2_purpose_line (line_id, request_id, product_name, specification, quantity, unit) values (:lineId, :requestId, :productName, :specification, :quantity, :unit)', runParams: ls }));
          nodes.push(node('end', 'results', { resultType: 'data', returnData: expr({
            headers: hs.length ? '=headers.affectedRows' : 0, details: ls.length ? '=details.affectedRows' : 0 }) }));
          const edges = nodes.slice(1).map((n, i) => ({ id: `e${i}`, sourceNodeId: nodes[i].id, targetNodeId: n.id, stepOrder: '1', edgeType: 'T' }));
          const { key, ...draft } = structuredClone(template);
          Object.assign(draft, { optApiId: apiId, optName: `${batch} 临时数据导入`, optDesc: '仅导入本批次固定测试数据；未发布；完成后回收', taskType: 'P', routeUrl: `/test-fixture/${apiId}`, logLevel: 0,
            extProps: { type: 'api-gateway', name: `${batch} 临时数据导入`, transactionErrorPolicy: 'rollbackOnError' },
            dataOptDescJson: { description: batch, nodes, edges } });
          await call('/dde/info/draft', created ? 'PUT' : 'POST', draft);
          created = true;
          // On uncertain outcome, stop. A fresh run re-reads all IDs and resumes missing rows.
          const result = await call(`/dde/runDraft/${apiId}`, 'POST', {});
          assert.equal(result.headers, hs.length); assert.equal(result.details, ls.length);
          report.insertedHeads += hs.length; report.insertedLines += ls.length;
          console.log(JSON.stringify({ batch: b + 1, totalBatches: batches, insertedHeads: report.insertedHeads, insertedLines: report.insertedLines }));
        }
      } finally {
        if (created) { await call(`/dde/info/recycle/${apiId}`, 'POST'); report.loader.recycled = true; }
      }
    }
    const afterHeads = await list(headTable), afterLines = await list(lineTable);
    const actualHeads = new Map(afterHeads.map(h => [h.requestId, h]));
    const actualLines = new Map(afterLines.map(l => [l.lineId, l]));
    for (const h of heads) same(actualHeads.get(h.requestId), h);
    for (const l of lines) same(actualLines.get(l.lineId), l);
    for (const h of before.heads) assert.equal(canonical(actualHeads.get(h.requestId)), canonical(h), 'Existing header unchanged');
    for (const l of before.lines) assert.equal(canonical(actualLines.get(l.lineId)), canonical(l), 'Existing line unchanged');
    assert.equal(afterHeads.length, before.heads.length + heads.length);
    assert.equal(afterLines.length, before.lines.length + lines.length);
    const lineCounts = Object.fromEntries(heads.map(h => [h.requestId, 0]));
    for (const l of afterLines.filter(l => lineIds.has(l.lineId))) { assert.ok(headIds.has(l.requestId)); lineCounts[l.requestId]++; }
    assert.ok(Object.values(lineCounts).every(n => n >= 1 && n <= 10));
    report.checks = ['All generated fields read back exactly', 'All existing rows unchanged', 'Exact totals, no extra rows', 'Every request has 1-10 linked lines', '12 full months; 100-200 requests each', 'Only A/B/D owners, draft state, positive two-decimal quantities'];
    report.actual = { heads: afterHeads.length, lines: afterLines.length, originalHeads: before.heads.length, originalLines: before.lines.length,
      detailCountDistribution: Object.fromEntries(Array.from({ length: 10 }, (_, i) => [i + 1, Object.values(lineCounts).filter(n => n === i + 1).length])) };
    report.complete = true;
  }
} catch (error) { report.error = error.message; process.exitCode = 1; }
finally { await writeFile(new URL('result.json', output), JSON.stringify(report, null, 2)); console.log(JSON.stringify(report)); }
