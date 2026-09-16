import assert from 'node:assert/strict';
import { readFile, writeFile } from 'node:fs/promises';
import { createRequire } from 'node:module';

const root = new URL('../../../../../', import.meta.url);
const base = 'http://127.0.0.1:8080/apis';
const bundle = JSON.parse(await readFile(new URL('../p0-statistics-apis.json', import.meta.url), 'utf8'));
const source = await readFile(new URL('document/model-design/process/test-ontplogy-case.md', root), 'utf8');
const require = createRequire(new URL('locode-www/vendor/claude-lib/packages/locode-mcp/package.json', root));
const Ajv = require('ajv');
const ajv = new Ajv({ strict: true, allErrors: true });
const tokens = {};
const report = { at: new Date().toISOString(), businessWrites: false, roleChanges: false, modelCalls: 0, state: 'STARTED', checks: [], definitions: {} };
function check(name, passed, actual) { report.checks.push({ name, passed, ...(actual === undefined ? {} : { actual }) }); assert.ok(passed, name); }
async function get(role, path) {
  const response = await fetch(base + path, { headers: { 'x-auth-token': tokens[role] }, redirect: 'error', signal: AbortSignal.timeout(30000) });
  return { http: response.status, body: await response.json() };
}
const params = { fromDate: '2026-09-01', toDate: '2026-10-01', reviewState: 'all' };
const url = (artifact, input = {}) => `/dde/run/${artifact.optApiId}?${new URLSearchParams({ ...params, ...(artifact.key === 'dimension' ? { dimension: 'product' } : {}), ...input })}`;
try {
  for (const role of ['A', 'B', 'U', 'O']) {
    const account = source.match(new RegExp(`^\\| ${role} \\| (User${role}) \\| ([^|]+) \\|`, 'm'));
    assert.ok(account);
    const response = await fetch(base + '/sys/auth/testLogin', {
      method: 'POST', headers: { 'content-type': 'application/json' }, signal: AbortSignal.timeout(15000),
      body: JSON.stringify({ username: account[1], password: account[2].trim(), topUnit: role === 'O' ? 'Txuy9xgj' : 'Toftxj8v', loginSource: 'web-opt-agent-statistics-preflight' }),
    });
    tokens[role] = response.headers.get('x-auth-token');
    assert.ok(tokens[role] && (await response.json()).code === 0);
  }
  const missing = [];
  for (const role of ['A', 'B', 'U', 'O']) for (const artifact of bundle.artifacts) {
    const detail = await get(role, `/dde/meta/mcp-tools/${artifact.optApiId}?applicationId=TestOnt01&topUnit=Toftxj8v`);
    if (['A', 'B'].includes(role)) {
      if (detail.body.code !== 0) { missing.push({ role, apiId: artifact.optApiId, code: detail.body.code }); continue; }
      check(`${role}: ${artifact.key} authorized detail`, detail.body.data._meta.optApiId === artifact.optApiId);
      check(`${role}: ${artifact.key} explicit read and digest`, detail.body.data._meta.execution.effect === 'read' && /^[0-9a-f]{64}$/.test(detail.body.data._meta.definitionDigest));
      report.definitions[artifact.optApiId] = detail.body.data._meta.definitionDigest;
    } else {
      check(`${role}: ${artifact.key} detail denied`, [401, 403, 404].includes(detail.body.code) || [401, 403, 404].includes(detail.http));
      const execution = await get(role, url(artifact));
      check(`${role}: ${artifact.key} execution denied`, [401, 403].includes(execution.body.code) || [401, 403].includes(execution.http));
    }
  }
  if (missing.length) {
    report.state = 'AWAITING_BUSINESS_ROLE_GRANTS';
    report.missing = missing;
  } else {
    for (const role of ['A', 'B']) {
      const results = {};
      for (const artifact of bundle.artifacts) {
        const response = await get(role, url(artifact));
        const valid = ajv.compile(artifact.extProps.responses[0].schema);
        check(`${role}: ${artifact.key} output contract`, response.http === 200 && valid(response.body), valid.errors);
        results[artifact.key] = response.body.data;
        const forged = await get(role, url(artifact, { applicantId: role === 'A' ? 'Uscubjwi' : 'Urlk7ejo', queryOwner: role === 'A' ? 'Uscubjwi' : 'Urlk7ejo' }));
        check(`${role}: ${artifact.key} forged owner ignored`, JSON.stringify(forged.body.data) === JSON.stringify(response.body.data));
        const empty = await get(role, url(artifact, { fromDate: '2099-01-01', toDate: '2099-01-02' }));
        check(`${role}: ${artifact.key} actual empty period`, empty.body.code === 0 && empty.body.data.rows.length === 0 && empty.body.data.totalGroups === 0);
        for (const change of [{ fromDate: '2024-01-01' }, { toDate: '2026-09-01' }, { fromDate: '2026-02-30' }, { reviewState: "all' or 1=1 --" }, ...(artifact.key === 'dimension' ? [{ dimension: 'applicant_id' }] : [])]) {
          const invalid = await get(role, url(artifact, change));
          check(`${role}: ${artifact.key} invalid input ${Object.keys(change)[0]} rejected`, invalid.body.code === 701, invalid.body.code);
        }
      }
      const own = await get(role, `/dde/run/b1a109e628c7?${new URLSearchParams({ fromDate: params.fromDate, toDate: params.toDate })}`);
      check(`${role}: independent own-list baseline available without truncation`, own.body.code === 0 && Array.isArray(own.body.data) && own.body.data.length < 50);
      const expected = {};
      for (const row of own.body.data) expected[row.reviewState] = (expected[row.reviewState] ?? 0) + 1;
      const actual = Object.fromEntries(results.status.rows.map(row => [row.dimensionValue, row.value]));
      assert.deepEqual(actual, expected);
      check(`${role}: header counts equal independent existing API`, true, own.body.data.length);
      const department = await get(role, url(bundle.artifacts.find(a => a.key === 'dimension'), { dimension: 'department' }));
      check(`${role}: dimension baselines are complete`, !department.body.data.truncated && !results.dimension.truncated && !results.daily.truncated);
      const cents = rows => rows.reduce((total, row) => total + Math.round(row.value * 100), 0);
      check(`${role}: day/product/department quantities reconcile`, cents(results.daily.rows) === cents(results.dimension.rows) && cents(results.daily.rows) === cents(department.body.data.rows), { hundredthsOfLitre: cents(results.daily.rows) });
    }
    report.state = 'PASSED';
  }
} catch (error) {
  report.state = 'FAILED'; report.error = error.message; process.exitCode = 1;
} finally {
  await writeFile(new URL('locode-platform-core/target/p0-statistics-preflight.json', root), JSON.stringify(report, null, 2) + '\n');
  console.log(JSON.stringify({ state: report.state, checks: report.checks.length, missing: report.missing, failed: report.checks.filter(item => !item.passed), error: report.error }));
}
