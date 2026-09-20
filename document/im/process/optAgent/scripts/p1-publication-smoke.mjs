// Isolated API metadata fixture: create/publish/revise/recycle through official APIs.
// Never executes the copied API, changes grants, or calls a model.
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { readFile, writeFile } from 'node:fs/promises';
const root = new URL('../../../../../', import.meta.url);
const { CapabilityStore } = await import(new URL('locode-www/apps/applications/src/runtime/agent/capability-store.ts', root));
const bundle = JSON.parse(await readFile(new URL('../p0-statistics-apis.json', import.meta.url), 'utf8'));
const source = await readFile(new URL('document/model-design/process/test-ontplogy-case.md', root), 'utf8');
const account = source.match(/^\| D \| (UserD) \| ([^|]+) \|/m);
const base = process.env.OPT_AGENT_HTTP_BASE ?? 'http://127.0.0.1:8080/apis';
const resume = process.argv.includes('--resume');
const reportUrl = new URL('locode-platform-core/target/p1-publication-result.json', root);
const previous = resume ? JSON.parse(await readFile(reportUrl, 'utf8')) : undefined;
if (resume) assert.equal(previous?.awaitingGrant, true, 'No pending grant checkpoint');
const id = previous?.apiId ?? randomUUID().replaceAll('-', '').slice(0, 22);
const report = { at: new Date().toISOString(), apiId: id, modelCalls: 0, businessWrites: false, roleChanges: false, metadataWrites: true, checks: [] };
if (previous) report.previousChecks = previous.checks;
let token;
const checkpoint = () => writeFile(reportUrl, JSON.stringify(report, null, 2));
const check = (name, passed) => { report.checks.push({ name, passed: !!passed }); assert.ok(passed, name); };
async function call(path, method = 'GET', body) {
  const response = await fetch(base + path, { method, headers: { 'content-type': 'application/json', ...(token ? { 'x-auth-token': token } : {}) }, ...(body === undefined ? {} : { body: JSON.stringify(body) }), signal: AbortSignal.timeout(20000) });
  if (path === '/sys/auth/testLogin') token = response.headers.get('x-auth-token');
  const value = await response.json();
  assert.ok(response.ok && value.code === 0, `${method} ${path}: ${response.status}/${value.code}`);
  return value.data;
}
let attemptedCreate = false;
try {
  await call('/sys/auth/testLogin', 'POST', { username: account[1], password: account[2].trim(), topUnit: bundle.scope.topUnit, loginSource: 'p1-publication-smoke' });
  const user = await call('/sys/auth/currentUser');
  const appBefore = await call(`/app/info/detail/${bundle.scope.applicationId}`);
  const { key, ...draft } = structuredClone(bundle.artifacts[0]);
  Object.assign(draft, { optApiId: id, optName: `P1动态发布验收（临时 ${id}）`, optDesc: 'P1 metadata-only disposable publication fixture', routeUrl: `/opt-agent/p1/probe/${id}` });
  draft.extProps.name = draft.optName;
  const fetcher = (path, init = {}) => fetch(base + path, { ...init, headers: { ...init.headers, 'x-auth-token': token } });
  const store = new CapabilityStore({ ...bundle.scope, userCode: user.userCode, loginEpoch: id }, fetcher);
  if (!resume) {
    attemptedCreate = true;
    await checkpoint();
    await call('/dde/info/draft', 'POST', draft);
    check('Unpublished new API absent from dynamic catalog', !(await store.load()).some(item => item.optApiId === id));
    await call(`/dde/info/publish/${id}`, 'POST');
  } else attemptedCreate = true;
  store.invalidate();
  const published = (await store.load()).find(item => item.optApiId === id);
  if (!published) {
    check('Published API without explicit role grant remains excluded', true);
    report.awaitingGrant = true;
    report.resourceName = draft.optName;
    // Developer permission does not imply business-tool permission. User manages grants.
    throw new Error('Awaiting explicit UserD business API grant; resume after user authorization');
  }
  check('New published API discovered after refresh without assistant configuration', published?.effect === 'read');
  const current = await call(`/dde/info/draft/${id}`);
  current.optDesc = 'P1 revised metadata-only disposable publication fixture';
  await call('/dde/info/draft', 'PUT', current);
  await call(`/dde/info/publish/${id}`, 'POST');
  store.invalidate();
  const revised = (await store.load()).find(item => item.optApiId === id);
  check('Republished definition refreshes capability digest', revised && revised.definitionDigest !== published.definitionDigest);
  const appAfter = await call(`/app/info/detail/${bundle.scope.applicationId}`);
  check('Assistant application configuration unchanged', JSON.stringify(appBefore.appSetUp) === JSON.stringify(appAfter.appSetUp));
} catch (error) {
  if (report.awaitingGrant) report.pending = error.message;
  else { report.failure = error.message; process.exitCode = 1; }
} finally {
  if (attemptedCreate && !report.awaitingGrant) {
    try {
      await call(`/dde/info/recycle/${id}`, 'POST');
      check('Only newly created fixture recycled', true);
      const result = await call(`/dde/meta/mcp-tools?${new URLSearchParams({ ...bundle.scope, keyword: id, limit: '50' })}`);
      check('Recycled fixture absent from dynamic catalog', !result.tools.some(tool => tool._meta?.optApiId === id));
    } catch (error) { report.cleanupFailure = error.message; process.exitCode = 1; }
  }
  await checkpoint();
  console.log(JSON.stringify(report, null, 2));
}
