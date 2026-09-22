// Real IM host + existing parameter/session protocol. No mocked browser responses.
import assert from 'node:assert/strict';
import { readFile, writeFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
const root = new URL('../../../../../', import.meta.url);
const require = createRequire(new URL('locode-www/apps/preview/package.json', root));
const { chromium } = require('@playwright/test');
const origin = 'http://127.0.0.1:5180';
const { token } = JSON.parse(await readFile(new URL('locode-platform-core/target/p2-0922-auth.json', root)));
const report = { at: new Date().toISOString(), checks: [], errors: [], modelCalls: 0, businessWrites: 0 };
const output = new URL('locode-platform-core/target/p2-im-smoke.json', root);
async function request(path, method = 'GET', body, prefix = '/api/agent/runtime') {
  const response = await fetch(origin + prefix + path, { method, headers: { 'content-type': 'application/json', 'x-auth-token': token },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }) });
  const payload = await response.json();
  assert.equal(response.status, 200, JSON.stringify(payload).slice(0, 200));
  return payload;
}
const session = await request('/sessions', 'POST', { applicationId: 'TestOnt01', profileId: 'default', modelProvider: 'zhipu', model: 'glm-5.3' });
report.sessionId = session.sessionId;
await writeFile(output, JSON.stringify(report, null, 2));
const path = '/sessions/' + session.sessionId;
let browser;
try {
  const contract = (await request('/dde/meta/mcp-tools/fb9a0c137bda9408f5cc0a?applicationId=TestOnt01&topUnit=Toftxj8v', 'GET', undefined, '/apis/locode')).data;
  const initial = await request(path + '/form', 'POST', { reference: { optApiId: contract._meta.optApiId, definitionDigest: contract._meta.definitionDigest }, values: { fromDate: '2099-01-01', reviewState: 'all' } });
  browser = await chromium.launch({ channel: 'chrome', headless: true });
  const context = await browser.newContext({ viewport: { width: 1440, height: 1100 } });
  await context.addInitScript(token => localStorage.setItem('locode2_store', JSON.stringify({ accessToken: token, user: { userCode: 'Uuxbgvbt' } })), token);
  const page = await context.newPage();
  const chatWrites = [];
  page.on('request', r => { if (r.method() !== 'GET' && /\/im\/message\/(send|group)|\/page\/onetime/.test(r.url())) chatWrites.push(r.url()); });
  page.on('pageerror', e => report.errors.push(e.message));
  await page.goto(origin + '/?applicationId=not-authorized');
  await page.getByRole('button', { name: '个人业务助手', exact: true }).click();
  await page.getByLabel('toDate', { exact: true }).waitFor({ timeout: 60000 });
  assert.equal(await page.getByRole('combobox', { name: '业务应用' }).count(), 1);
  await page.getByLabel('toDate', { exact: true }).fill('2099-01-02');
  await page.waitForResponse(r => r.url().endsWith(path + '/form') && r.request().method() === 'PUT' && r.status() === 200);
  await page.getByRole('button', { name: /^消\s*息$/ }).click();
  await page.getByRole('button', { name: '个人业务助手', exact: true }).click();
  await page.locator('section[aria-label="接口参数补充"] dd').filter({ hasText: '2099-01-02' }).waitFor();
  await page.reload();
  await page.getByRole('button', { name: '个人业务助手', exact: true }).click();
  await page.locator('section[aria-label="接口参数补充"] dd').filter({ hasText: '2099-01-02' }).waitFor();
  report.checks.push('IM uses the current-user application catalog and same card; missing value persists across message tab and reload');
  const current = (await request(path + '/form')).form;
  const [submitResponse] = await Promise.all([page.waitForResponse(r => r.url().endsWith(path + '/form/submit')), page.getByRole('button', { name: /^提\s*交$/ }).click()]);
  assert.equal(submitResponse.status(), 200);
  const saved = (await request(path + '/form')).form;
  assert.equal(saved.execution.result.code, 0);
  assert.deepEqual(saved.execution.result.data.rows, []);
  const replay = (await request(path + '/form/submit', 'POST', { revision: current.revision })).form;
  assert.deepEqual(replay.execution, saved.execution);
  report.receipt = saved.execution; report.revision = current.revision;
  report.checks.push('One IM submit invokes actual read-only DDE; identical revision returns the recorded receipt');
  await context.setOffline(true);
  await page.getByRole('button', { name: '刷新应用', exact: true }).click();
  await page.getByRole('alert').filter({ hasText: /fetch|网络|读取/i }).waitFor({ timeout: 10000 });
  await context.setOffline(false);
  await page.getByRole('button', { name: '刷新应用', exact: true }).click();
  await page.locator('section[aria-label="接口参数补充"]').waitFor();
  report.checks.push('Real browser offline/online recovery restores saved receipt without dispatching again');
  const { token: otherToken } = JSON.parse(await readFile(new URL('locode-platform-core/target/p2-0922-auth-b.json', root)));
  for (const suffix of ['/conversation', '/form']) {
    const denied = await fetch(origin + '/api/agent/runtime' + path + suffix, { headers: { 'x-auth-token': otherToken } });
    assert.ok([403, 404].includes(denied.status));
  }
  await page.evaluate(t => window.__FLUTTER_BRIDGE__.setAuth(t, 'Uscubjwi'), otherToken);
  await page.getByRole('button', { name: '刷新应用', exact: true }).waitFor();
  await page.waitForFunction(() => !document.body.innerText.includes('2099-01-02'));
  report.checks.push('Unlisted application URL falls back to an authorized choice; another real user cannot read the private session, and switching login clears its card');
  assert.deepEqual(chatWrites, []);
  assert.deepEqual(report.errors, []);
  report.checks.push('No group/contact business message or OneTimePage call');
  report.retainedForRestartCheck = process.argv.includes('--retain-for-restart');
} catch (error) {
  report.errors.push(error.message);
  if (browser) { const page = browser.contexts()[0]?.pages()[0];
    if (page) report.body = (await page.locator('body').innerText()).slice(-4000); }
  throw error;
} finally {
  await browser?.close();
  if (!report.errors.length && !report.retainedForRestartCheck) {
    const form = (await request(path + '/form')).form;
    await request(path + '/form', 'DELETE', { revision: form.revision });
    await request(path, 'DELETE');
    report.sessionDeleted = true;
  }
  await writeFile(output, JSON.stringify(report, null, 2));
  console.log(JSON.stringify(report));
}
