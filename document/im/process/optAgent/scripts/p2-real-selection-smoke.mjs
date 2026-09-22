// Real query + parameter selection only, never submit. Model calls require --model.
import assert from 'node:assert/strict';
import { readFile, writeFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
const root = new URL('../../../../../', import.meta.url);
const origin = 'http://127.0.0.1:8890';
const reportPath = new URL('locode-platform-core/target/p2-real-selection-smoke.json', root);
const report = { at: new Date().toISOString(), modelCalls: 0, businessWrites: 0, checks: [], errors: [] };
const resume = process.argv.find(arg => arg.startsWith('--resume-session='))?.split('=')[1];
const accounts = await readFile(new URL('document/model-design/process/test-ontplogy-case.md', root), 'utf8');
const account = accounts.match(/^\| D \| (UserD) \| ([^|]+) \|/m);
const login = await fetch(origin + '/apis/locode/sys/auth/testLogin', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ username: account[1], password: account[2].trim(), topUnit: 'Toftxj8v' }) });
const token = login.headers.get('x-auth-token');
assert.ok(token);
const headers = { 'content-type': 'application/json', 'x-auth-token': token };
async function request(path, method = 'GET', body) {
  const response = await fetch(origin + path, { method, headers, signal: AbortSignal.timeout(180000), ...(body === undefined ? {} : { body: JSON.stringify(body) }) });
  assert.equal(response.status, 200, path);
  return response.json();
}
const queryId = 'b1a109e628c7';
const formId = 'f047ddfb0e9b';
const contract = async id => (await request(`/apis/locode/dde/meta/mcp-tools/${id}?applicationId=TestOnt01&topUnit=Toftxj8v`)).data;
const query = await contract(queryId);
const form = await contract(formId);
assert.equal(query._meta.execution.effect, 'read');
const dates = { fromDate: '2026-08-01', toDate: '2026-08-08' };
const rows = await request(`/apis/locode/dde/run/${queryId}?${new URLSearchParams(dates)}`);
assert.equal(rows.code, 0);
assert.ok(Array.isArray(rows.data) && rows.data.length > 1 && rows.data.length <= 20);
report.queryRows = rows.data.length;
report.checks.push('authorized real query returns multiple distinguishable business records');
if (!process.argv.includes('--model') && !resume) {
  console.log(JSON.stringify(report));
  process.exit(0);
}
let sessionId, browser;
try {
  const session = resume ? { sessionId: resume } : await request('/api/agent/runtime/sessions', 'POST', { applicationId: 'TestOnt01', profileId: 'default', modelProvider: 'zhipu', model: 'glm-5.3' });
  sessionId = session.sessionId;
  const base = `/api/agent/runtime/sessions/${sessionId}`;
  report.sessionId = sessionId;
  if (!resume) {
  report.modelCalls = 1;
  await writeFile(reportPath, JSON.stringify(report, null, 2));
  const stream = await fetch(origin + base + '/messages/stream', { method: 'POST', headers, signal: AbortSignal.timeout(180000), body: JSON.stringify({
    message: '只做对象选择和补参验收，绝对不要提交审核或执行任何业务写入。请查询我在 2026-08-01 至 2026-08-08（不含）期间的真实申请，用查询结果的 selectionResultId 为“出库申请提交审核”的 requestId 生成对象选择卡片，让我自己选。values 保持空对象；selections 绑定真实结果的 requestId，标签展示 requestNo、department、reviewState。不要替我选单据，不要手工编造选项，也不要只在文字中列出选项。',
    candidates: [{ optApiId: queryId, definitionDigest: query._meta.definitionDigest }],
    formCandidates: [{ optApiId: formId, definitionDigest: form._meta.definitionDigest }], navigationCandidates: [],
  }) });
  assert.equal(stream.status, 200);
  const text = await stream.text();
  await writeFile(new URL('locode-platform-core/target/p2-real-selection-stream.txt', root), text);
  assert.ok(!text.includes('event: error'), 'model stream failed; inspect local transcript');
  assert.ok(text.includes('event: form_ready'), 'model did not prepare a form');
  }
  const prepared = (await request(base + '/form')).form;
  const options = prepared.parameterOptions?.requestId;
  assert.ok(options?.length > 1);
  assert.ok(options.every(option => rows.data.some(row => row.requestId === option.value && option.label.includes(row.requestNo))));
  assert.equal(prepared.execution, undefined);
  assert.equal(prepared.values.requestId, undefined);
  report.checks.push('glm-5.3 derives card choices from real authorized query results, without selecting or submitting');
  const { chromium } = createRequire(new URL('locode-www/apps/preview/package.json', root))('@playwright/test');
  browser = await chromium.launch({ headless: true, channel: 'chrome' });
  const context = await browser.newContext();
  await context.addInitScript(value => localStorage.setItem('locode2_store', JSON.stringify({ accessToken: value, user: { userCode: 'Uuxbgvbt' }, bootstrapAuth: { topUnit: 'Toftxj8v', applicationId: 'TestOnt01' } })), token);
  await context.route('**/form/submit', route => { report.errors.push('unexpected submit'); return route.abort(); });
  await context.route('**/messages/stream', route => { report.errors.push('unexpected extra model turn'); return route.abort(); });
  const page = await context.newPage();
  page.on('pageerror', error => report.errors.push(error.message));
  await page.goto(origin + '/#/app/TestOnt01/page/mu4w7smip6i4mi');
  await page.locator('section[aria-label="接口参数补充"]').getByRole('combobox').click({ timeout: 45000 });
  const chosen = options[1];
  await Promise.all([
    page.waitForResponse(response => response.request().method() === 'PUT' && response.url().endsWith(base + '/form') && response.status() === 200),
    page.getByText(chosen.label, { exact: true }).click(),
  ]);
  const saved = (await request(base + '/form')).form;
  assert.equal(saved.values.requestId, chosen.value);
  assert.equal(saved.execution, undefined);
  await page.reload();
  await page.locator('dd').filter({ hasText: chosen.label }).waitFor({ timeout: 45000 });
  report.selectedId = chosen.value;
  report.checks.push('published AgentBubble selects a real stable ID, persists through Java and restores after reload without mock data');
  if (process.argv.includes('--cross-turn')) {
    report.modelCalls++;
    await writeFile(reportPath, JSON.stringify(report, null, 2));
    const response = await fetch(origin + base + '/messages/stream', { method: 'POST', headers, signal: AbortSignal.timeout(180000), body: JSON.stringify({
      message: '改成刚才卡片中第三张，其他信息不变，不要重新查询排序，不要提交审核，只更新当前卡片的选择。',
      candidates: [], formCandidates: [{ optApiId: formId, definitionDigest: form._meta.definitionDigest }], navigationCandidates: [],
    }) });
    const followup = await response.text();
    assert.equal(response.status, 200);
    await writeFile(new URL('locode-platform-core/target/p2-real-selection-followup.txt', root), followup);
    assert.ok(!followup.includes('event: error') && followup.includes('event: form_ready'));
    const changed = (await request(base + '/form')).form;
    assert.equal(changed.formId, prepared.formId);
    assert.equal(changed.values.requestId, options[2].value);
    assert.equal(changed.execution, undefined);
    await page.reload();
    await page.locator('dd').filter({ hasText: options[2].label }).waitFor({ timeout: 45000 });
    report.crossTurnSelectedId = options[2].value;
    report.checks.push('a second glm-5.3 turn resolves third in persisted card order, updates the same form and restores without querying again or submitting');
  }
  assert.deepEqual(report.errors, []);
} catch (error) {
  report.errors.push(error.message);
  process.exitCode = 1;
} finally {
  if (browser) await browser.close();
  if (sessionId) {
    try {
      const base = `/api/agent/runtime/sessions/${sessionId}`;
      const pending = (await request(base + '/form')).form;
      if (pending) await request(base + '/form', 'DELETE', { revision: pending.revision });
      await request(base, 'DELETE');
      report.checks.push('temporary conversation and pending form deleted');
    } catch(error) { report.errors.push('cleanup: ' + error.message); process.exitCode = 1; }
  }
  await writeFile(reportPath, JSON.stringify(report, null, 2));
  console.log(JSON.stringify(report));
}
