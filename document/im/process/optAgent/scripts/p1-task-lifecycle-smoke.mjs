// Requires explicit authorization: creates/completes one isolated workflow instance.
// No business API, existing approval, role change or model call. Run via web-api's tsx loader.
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { readFile, writeFile } from 'node:fs/promises';
assert.ok(process.argv.includes('--approved-isolated-flow'), 'Explicit isolated workflow approval required');
const root = new URL('../../../../../', import.meta.url);
const { resolveRuntimeNavigation } = await import(new URL('locode-www/vendor/claude-lib/apps/web-api/src/runtimeNavigation.ts', root));
const plan = JSON.parse(await readFile(new URL('../p1-task-lifecycle-fixture.json', import.meta.url), 'utf8'));
const inventory = JSON.parse(await readFile(new URL('../p0-testont01-resources.json', import.meta.url), 'utf8'));
assert.equal(plan.applicationId, inventory.scope.applicationId);
const accounts = await readFile(new URL(inventory.sourceDocuments[0], root), 'utf8');
const account = accounts.match(/^\| D \| (UserD) \| ([^|]+) \|/m);
const runId = randomUUID().replaceAll('-', '').slice(0, 14);
const pageId = `p1page${runId}`, flowCode = `p1flow${runId}`, flowInstId = `p1inst${runId}`;
const base = process.env.OPT_AGENT_HTTP_BASE ?? 'http://127.0.0.1:8080/apis';
const report = { at: new Date().toISOString(), pageId, flowCode, flowInstId, modelCalls: 0, businessApiCalls: 0, roleChanges: false, isolatedWorkflowWrites: true, checks: [], operations: [] };
const reportUrl = new URL('locode-platform-core/target/p1-task-lifecycle-result.json', root);
const checkpoint = () => writeFile(reportUrl, JSON.stringify(report, null, 2));
const check = (name, passed) => { report.checks.push({ name, passed: !!passed }); assert.ok(passed, name); };
let token, pageCreated = false, flowCreated = false, instanceAttempted = false, completed = false;
async function call(path, method = 'GET', body) {
  if (method !== 'GET') { report.operations.push({ path, method, startedAt: new Date().toISOString() }); await checkpoint(); }
  const response = await fetch(base + path, { method, headers: { 'content-type': 'application/json', ...(token ? { 'x-auth-token': token } : {}) }, ...(body === undefined ? {} : { body: JSON.stringify(body) }), signal: AbortSignal.timeout(20000) });
  if (path === '/sys/auth/testLogin') token = response.headers.get('x-auth-token');
  const value = await response.json();
  assert.ok(response.ok && value.code === 0, `${method} ${path}: ${response.status}/${value.code}`);
  return value.data;
}
try {
  await call('/sys/auth/testLogin', 'POST', { username: account[1], password: account[2].trim(), topUnit: inventory.scope.topUnit, loginSource: 'p1-task-lifecycle' });
  const user = await call('/sys/auth/currentUser');
  const appBefore = await call(`/app/info/detail/${inventory.scope.applicationId}`);
  const tasksPath = `/flow/task/userTasks?${new URLSearchParams({ applicationId: inventory.scope.applicationId, userCode: user.userCode, flowInstId, pageSize: '50' })}`;
  await call('/page/info/draft?fileType=page', 'POST', { pageId, pageName: `P1待办测试空白页 ${runId}`, applicationId: inventory.scope.applicationId, topUnit: inventory.scope.topUnit, moduleId: inventory.scope.moduleId, pageDefinition: JSON.stringify({ viewport: { width: 1200, height: 800 }, body: [] }) });
  pageCreated = true;
  await call(`/page/info/publish/${pageId}`, 'POST');
  const flowJsonDesc = JSON.parse(JSON.stringify(plan.flowJsonDescTemplate).replaceAll('${newEmptyPageId}', pageId));
  assert.deepEqual(flowJsonDesc.nodeList.map(node => node.nodeType), ['A', 'C', 'F']);
  assert.equal(flowJsonDesc.nodeList[1].optCode, pageId);
  await call('/flow/define/draft', 'POST', { flowCode, applicationId: inventory.scope.applicationId, moduleId: inventory.scope.moduleId, flowName: `P1待办失效验收 ${runId}`, flowDesc: 'Isolated navigation acceptance; no business APIs', flowJsonDesc });
  flowCreated = true;
  const version = await call(`/flow/define/publish/${flowCode}`, 'POST', {});
  assert.ok(Number.isInteger(version));
  instanceAttempted = true;
  const unitCode = user.primaryUnit || user.unitCode || inventory.scope.topUnit;
  await call('/flow/engine/createInstance', 'POST', { flowCode, flowVersion: version, flowInstId, moduleId: inventory.scope.moduleId, flowOptId: runId, flowOptName: `P1 isolated task ${runId}`, userCode: user.userCode, workUserCode: user.userCode, unitCode, lockOptUser: true, variables: { testRunId: runId } });
  const rows = (await call(tasksPath)).objList;
  const task = rows.find(row => row.flowInstId === flowInstId && row.userCode === user.userCode && row.nodeType === 'C');
  check('New isolated task belongs to current user', !!task);
  report.nodeInstId = task.nodeInstId;
  const navigation = { reference: { source: 'task', id: task.nodeInstId }, scope: inventory.scope, userId: user.userCode, headers: new Headers({ 'x-auth-token': token }) };
  const target = await resolveRuntimeNavigation(navigation, { baseUrl: base, fetch });
  check('Own isolated task resolves to dedicated empty page', target.pageId === pageId && target.params.flowInstId === flowInstId);
  await call('/flow/engine/submitOpt', 'POST', { nodeInstId: task.nodeInstId, userCode: user.userCode, workUserCode: user.userCode, unitCode, lockOptUser: true, nodeOptDesc: 'P1 isolated task lifecycle acceptance' });
  const detail = await call(`/flow/manager/instance/${flowInstId}`);
  completed = detail.flowInst.instState === 'C';
  check('Dedicated test instance completed', completed);
  check('Completed test task is absent from current own tasks', !(await call(tasksPath)).objList.some(row => row.nodeInstId === task.nodeInstId));
  await assert.rejects(resolveRuntimeNavigation({ ...navigation, expectedDigest: target.definitionDigest }, { baseUrl: base, fetch }), { status: 403 });
  check('Previously issued navigation rejected after actual completion', true);
  check('Assistant configuration unchanged', JSON.stringify((await call(`/app/info/detail/${inventory.scope.applicationId}`)).appSetUp) === JSON.stringify(appBefore.appSetUp));
} catch (error) { report.failure = error.message; process.exitCode = 1; }
finally {
  // Never destroy a potentially active instance or its page after an ambiguous write.
  if (!instanceAttempted || completed) {
    if (flowCreated) try { await call(`/flow/define/disable/${flowCode}`, 'PUT', {}); await call(`/flow/define/recycle/${flowCode}`, 'PUT', {}); check('Dedicated flow definition disabled and recycled', true); } catch (e) { report.flowCleanupFailure = e.message; process.exitCode = 1; }
    if (pageCreated) try { await call(`/page/info/recycle/${pageId}`, 'POST'); check('Dedicated empty page recycled', true); } catch (e) { report.pageCleanupFailure = e.message; process.exitCode = 1; }
  } else report.retainedForInspection = true;
  await checkpoint();
  console.log(JSON.stringify(report, null, 2));
}
