// Real Java/Node and published AgentBubble. No business writes; model calls require --model.
// Run alone: another login of UserD invalidates this test's credentials.
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { readFile, writeFile } from 'node:fs/promises';
const root = new URL('../../../../../', import.meta.url);
const require = createRequire(new URL('locode-www/apps/preview/package.json', root));
const { chromium } = require('@playwright/test');
const origin = 'http://127.0.0.1:8890';
const accounts = await readFile(new URL('document/model-design/process/test-ontplogy-case.md', root), 'utf8');
const account = accounts.match(/^\| D \| (UserD) \| ([^|]+) \|/m);
const login = await fetch(`${origin}/apis/locode/sys/auth/testLogin`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ username: account[1], password: account[2].trim(), topUnit: 'Toftxj8v' }) });
const token = login.headers.get('x-auth-token');
assert.ok(token, 'login through frontend proxy');
const headers = { 'content-type': 'application/json', 'x-auth-token': token };
const report = { at: new Date().toISOString(), model: 'zhipu/glm-5.3', modelCalls: 0, businessWrites: 0, checks: [], errors: [] };
const output = new URL('locode-platform-core/target/p2-parameter-smoke.json', root);
const check = name => report.checks.push(name);
async function request(path, method = 'GET', body, prefix = '/api/agent/runtime') {
  const response = await fetch(origin + prefix + path, { method, headers, signal: AbortSignal.timeout(160000), ...(body === undefined ? {} : { body: JSON.stringify(body) }) });
  const payload = await response.json();
  assert.equal(response.status, 200, `${path}: ${JSON.stringify(payload).slice(0, 200)}`);
  return payload;
}
const contract = await request('/dde/meta/mcp-tools/56efbc810574?applicationId=TestOnt01&topUnit=Toftxj8v', 'GET', undefined, '/apis/locode');
assert.equal(contract.code, 0);
const reference = { optApiId: '56efbc810574', definitionDigest: contract.data._meta.definitionDigest };
const session = await request('/sessions', 'POST', { applicationId: 'TestOnt01', profileId: 'default', modelProvider: 'zhipu', model: 'glm-5.3' });
const path = `/sessions/${session.sessionId}`;
let browser;
try {
  const values = { collector: '验收领用人', purpose: 'P2补参验收（不提交）', lines: [{ productName: '柴油', specification: '0号', quantity: 20 }] };
  if (process.argv.includes('--model')) {
    // Exactly two model turns for this invocation. Never retry implicitly.
    for (const message of [
      '帮我准备出库申请：领用人是验收领用人，用途是P2补参验收（不提交），明细是柴油、规格0号、20升。部门还没填写，请让我补充，不要提交业务。',
      '部门填写研发测试部，领用人改为验收领用人乙，其他信息保留。仍然只准备参数，不提交。',
    ]) {
      report.modelCalls++;
      await writeFile(output, JSON.stringify(report, null, 2));
      const response = await fetch(origin + '/api/agent/runtime' + path + '/messages/stream', { method: 'POST', headers, signal: AbortSignal.timeout(160000), body: JSON.stringify({ message, candidates: [], navigationCandidates: [], formCandidates: [reference] }) });
      const stream = await response.text();
      assert.equal(response.status, 200);
      assert.ok(!stream.includes('event: error'), stream.slice(-800));
      assert.ok(stream.includes('event: form_ready'), 'model prepared/updated the parameter card');
      check(`model turn ${report.modelCalls}: form_ready without business execution`);
    }
    const { form } = await request(path + '/form');
    assert.equal(form.values.collector, '验收领用人乙');
    assert.equal(form.values.department, '研发测试部');
    assert.equal(form.values.lines[0].quantity, 20);
    assert.equal(form.execution, undefined);
    check('conversation correction preserves unrelated parameters');
    await request(path + '/form', 'DELETE', { revision: form.revision });
  }
  await request(path + '/form', 'POST', { reference, values });
  browser = await chromium.launch({ headless: true, channel: 'chrome' });
  const context = await browser.newContext({ viewport: { width: 1440, height: 1000 } });
  const forbidden = [];
  await context.route('**/messages/stream', route => route.abort());
  await context.route('**/form/submit', route => { forbidden.push('submit'); return route.abort(); });
  context.on('request', req => { if (/\/page\/onetime|\/dde\/agent\/actions/.test(req.url())) forbidden.push(req.url()); });
  await context.addInitScript(value => localStorage.setItem('locode2_store', JSON.stringify({ accessToken: value, user: { userCode: 'Uuxbgvbt' }, bootstrapAuth: { topUnit: 'Toftxj8v', applicationId: 'TestOnt01' } })), token);
  const page = await context.newPage();
  page.on('pageerror', e => report.errors.push(e.message));
  await page.goto(`${origin}/#/app/TestOnt01/page/mu4w7smip6i4mi`);
  await page.getByLabel('department', { exact: true }).waitFor({ timeout: 45000 });
  assert.equal(await page.getByLabel('collector', { exact: true }).count(), 0);
  assert.equal(await page.locator('section[aria-label="接口参数补充"] dd').filter({ hasText: '验收领用人' }).count(), 1);
  assert.equal(await page.getByRole('button', { name: /保存办理草稿|准备提交|确认提交/ }).count(), 0);
  check('published AgentBubble asks only for the missing department');
  await page.getByLabel('department', { exact: true }).fill('浏览器测试部');
  await page.waitForResponse(response => response.request().method() === 'PUT' && response.url().endsWith(path + '/form') && response.status() === 200);
  await page.getByRole('menuitem', { name: '我的申请', exact: true }).click();
  await page.waitForURL('**/page/c5dc1dc94ea745eaa3cea0383e7184c0*');
  await page.getByText('查询条件', { exact: true }).waitFor();
  await page.getByRole('menuitem', { name: '业务助手', exact: true }).click();
  await page.locator('section[aria-label="接口参数补充"] dd').filter({ hasText: '浏览器测试部' }).waitFor({ timeout: 20000 });
  check('leaving for the business page and returning preserves parameters');
  await page.reload();
  await page.locator('section[aria-label="接口参数补充"] dd').filter({ hasText: '浏览器测试部' }).waitFor({ timeout: 20000 });
  assert.equal(await page.getByLabel('department', { exact: true }).count(), 0);
  check('automatic persistence and refresh restore known values without repeat entry');
  assert.deepEqual(forbidden, []);
  assert.deepEqual(report.errors, []);
  check('no OneTimePage, Action endpoint, extra confirmation or business submission');
  await page.screenshot({ path: new URL('locode-platform-core/target/p2-parameter-card.png', root).pathname.replace(/^\/([A-Z]:)/, '$1'), fullPage: true });
  await browser.close(); browser = undefined;
  const current = (await request(path + '/form')).form;
  await request(path + '/form', 'DELETE', { revision: current.revision });
  const statistics = await request('/dde/meta/mcp-tools/fb9a0c137bda9408f5cc0a?applicationId=TestOnt01&topUnit=Toftxj8v', 'GET', undefined, '/apis/locode');
  assert.equal(statistics.code, 0);
  assert.equal(statistics.data._meta.execution.effect, 'read');
  const query = (await request(path + '/form', 'POST', { reference: { optApiId: statistics.data._meta.optApiId, definitionDigest: statistics.data._meta.definitionDigest }, values: { fromDate: '2099-01-01', toDate: '2099-01-02', reviewState: 'all' } })).form;
  const result = (await request(path + '/form/submit', 'POST', { revision: query.revision })).form;
  assert.equal(result.execution.status, 'received');
  assert.equal(result.execution.result.code, 0);
  assert.deepEqual(result.execution.result.data.rows, []);
  const replay = (await request(path + '/form/submit', 'POST', { revision: query.revision })).form;
  assert.deepEqual(replay.execution, result.execution);
  check('one-step submission uses real DDE for an empty-period read; repeat returns recorded result');
} catch (error) {
  report.errors.push(error.message);
  if (browser) for (const context of browser.contexts()) for (const page of context.pages())
    await page.screenshot({ path: new URL('locode-platform-core/target/p2-parameter-failed.png', root).pathname.replace(/^\/([A-Z]:)/, '$1'), fullPage: true });
  throw error;
} finally {
  if (browser) await browser.close();
  try {
    const { form } = await request(path + '/form');
    if (form) await request(path + '/form', 'DELETE', { revision: form.revision });
    await request(path, 'DELETE');
    check('temporary conversation cleaned');
  } catch (error) { report.errors.push(`cleanup: ${error.message}`); }
  await writeFile(output, JSON.stringify(report, null, 2));
  console.log(JSON.stringify(report));
}
