// Authorized TestOnt01 fixture: publish a pure echo API in native async mode,
// verify a real assistant receipt and browser restoration, then revoke/recycle it.
// Requires a native applicationTaskExecutor (e.g. temporary spring.task.execution.mode=force).
// A synchronous fallback fails this acceptance check; this script never changes server settings.
import assert from 'node:assert/strict';
import { readFile, writeFile } from 'node:fs/promises';
import { randomUUID } from 'node:crypto';
import { createRequire } from 'node:module';
assert.ok(process.argv.includes('--apply'), 'Use --apply for temporary publication and execution');
const root = new URL('../../../../../', import.meta.url);
const origin = 'http://127.0.0.1:8890';
const account = (
  await readFile(new URL('document/model-design/process/test-ontplogy-case.md', root), 'utf8')
).match(/^\| D \| (UserD) \| ([^|]+) \|/m);
const login = await fetch(origin + '/apis/locode/sys/auth/testLogin', {
  method: 'POST',
  headers: { 'content-type': 'application/json' },
  body: JSON.stringify({ username: account[1], password: account[2].trim(), topUnit: 'Toftxj8v' }),
});
const token = login.headers.get('x-auth-token');
assert.ok(token);
const headers = { 'content-type': 'application/json', 'x-auth-token': token };
async function req(path, method = 'GET', body) {
  const response = await fetch(origin + path, {
    method,
    headers,
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    signal: AbortSignal.timeout(45000),
  });
  const result = await response.json();
  assert.equal(response.status, 200, path + ': ' + JSON.stringify(result));
  return result;
}
async function api(path, method = 'GET', body) {
  const result = await req('/apis/locode' + path, method, body);
  assert.equal(result.code, 0, path + ': ' + result.message);
  return result.data;
}
const id = randomUUID().replaceAll('-', '');
const report = { at: new Date().toISOString(), id, checks: [], errors: [], modelTurns: 0 };
let created = false,
  roleCode,
  base,
  browser;
try {
  // Reuse the already inspected pure-echo test definition, never a business-writing API.
  const source = await api('/dde/info/draft/3bf871fbf4034056a51648ae47f4d167');
  assert.equal(source.applicationId, 'TestOnt01');
  const document = source.schemaProps.gatewayEditorDocument;
  assert.deepEqual(document.nodes.map((n) => n.kind).sort(), ['end', 'script', 'start']);
  assert.equal(
    document.nodes.find((n) => n.kind === 'script').config.scriptText,
    'function runOpt(bizModel) {\n  var params = bizModel.getDataSet("__request_params");\n  return { recordId: params == null ? null : params.get("recordId") };\n}',
  );
  const draft = {
    optApiId: id,
    optName: 'P2Async' + id.slice(0, 10),
    optDesc: 'P2 临时异步回执验收，仅回显参数',
    applicationId: 'TestOnt01',
    topUnit: 'Toftxj8v',
    moduleId: source.moduleId,
    taskType: 'G',
    asyncRun: true,
    requestBodyType: source.requestBodyType,
    dataOptDescJson: source.dataOptDescJson,
    extProps: source.extProps,
    routeUrl: '/p2-async-' + id,
  };
  await api('/dde/info/draft', 'POST', draft);
  created = true;
  const status = (await api('/dde/info/publication-status?applicationId=TestOnt01')).find(
    (s) => s.optApiId === id,
  );
  await api('/dde/info/publish/' + id, 'POST', { expectedDraftDigest: status.draftDigest });
  roleCode = (await api('/sys/power/userRole/Uuxbgvbt?topUnit=Toftxj8v'))[0].roleCode;
  await api('/sys/power/rolePower?topUnit=Toftxj8v', 'POST', {
    roleCode,
    optApiId: id,
    powerType: 'A',
  });
  const tool = await api(`/dde/meta/mcp-tools/${id}?applicationId=TestOnt01&topUnit=Toftxj8v`);
  assert.equal(tool._meta.asyncRun, true);
  report.checks.push('published native asyncRun appears in the authorized full contract');
  const session = await req('/api/agent/runtime/sessions', 'POST', {
    applicationId: 'TestOnt01',
    modelProvider: 'zhipu',
    model: 'glm-5.3',
  });
  base = '/api/agent/runtime/sessions/' + session.sessionId;
  const form = (
    await req(base + '/form', 'POST', {
      reference: { optApiId: id, definitionDigest: tool._meta.definitionDigest },
      values: { recordId: 'P2AsyncReceipt' },
    })
  ).form;
  const { chromium } = createRequire(new URL('locode-www/apps/preview/package.json', root))(
    '@playwright/test',
  );
  browser = await chromium.launch({ headless: true, channel: 'chrome' });
  const context = await browser.newContext({ viewport: { width: 1440, height: 1000 } });
  await context.addInitScript(
    ({ token }) =>
      localStorage.setItem(
        'locode2_store',
        JSON.stringify({
          accessToken: token,
          user: { userCode: 'Uuxbgvbt' },
          bootstrapAuth: { topUnit: 'Toftxj8v', applicationId: 'TestOnt01' },
        }),
      ),
    { token },
  );
  const page = await context.newPage();
  await page.goto(origin + '/#/app/TestOnt01/page/mu4w7smip6i4mi');
  const submit = page.getByRole('button', { name: /^提\s*交$/ });
  await submit.waitFor({ timeout: 45000 });
  const [response] = await Promise.all([
    page.waitForResponse(
      (r) => r.request().method() === 'POST' && r.url().endsWith(base + '/form/submit'),
    ),
    submit.click(),
  ]);
  const completed = (await response.json()).form;
  report.receipt = completed.execution;
  assert.equal(completed.execution.asyncRun, true);
  assert.equal(completed.execution.status, 'received');
  assert.equal(completed.execution.result.code, 0);
  assert.equal(completed.execution.result.message, '任务已提交，后台执行中');
  await page.getByText('异步请求已受理，业务结果待核实', { exact: true }).waitFor();
  await page.reload();
  await page
    .getByText('异步请求已受理，业务结果待核实', { exact: true })
    .waitFor({ timeout: 45000 });
  const restored = (await req(base + '/form')).form;
  assert.deepEqual(restored.execution, completed.execution);
  const replay = (await req(base + '/form/submit', 'POST', { revision: form.revision })).form;
  assert.deepEqual(replay.execution, completed.execution);
  report.receipt = completed.execution;
  report.checks.push(
    'one real browser submission receives native async acceptance; Java persistence, browser reload and replay preserve async receipt',
  );
  const conversation = await req(base);
  assert.ok(
    conversation.messages.some((m) => m.content.includes('异步请求已受理，业务结果待核实')),
  );
  report.checks.push('conversation explicitly describes acceptance rather than completed business');
  report.limit =
    'No unified task ID is returned by native DDE; no terminal state or business-status-query integration is claimed. Echo fixture does not write business data.';
} catch (error) {
  report.errors.push(error.message);
  process.exitCode = 1;
} finally {
  if (browser) await browser.close();
  if (base) {
    try {
      const form = (await req(base + '/form')).form;
      if (form) await req(base + '/form', 'DELETE', { revision: form.revision });
      await req(base, 'DELETE');
      report.sessionDeleted = true;
    } catch (e) {
      report.errors.push('session cleanup: ' + e.message);
      process.exitCode = 1;
    }
  }
  if (roleCode) {
    try {
      await api(`/sys/power/rolePower/${roleCode}/A/${id}`, 'DELETE');
      report.grantRevoked = true;
    } catch (e) {
      report.errors.push('grant cleanup: ' + e.message);
      process.exitCode = 1;
    }
  }
  if (created) {
    try {
      await api('/dde/info/recycle/' + id, 'POST');
      report.recycled = true;
    } catch (e) {
      report.errors.push('recycle: ' + e.message);
      process.exitCode = 1;
    }
  }
  await writeFile(
    new URL('locode-platform-core/target/p2-async-receipt-smoke.json', root),
    JSON.stringify(report, null, 2),
  );
  console.log(JSON.stringify(report));
}
