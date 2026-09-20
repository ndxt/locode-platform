// Controlled model output; actual authorized menu resolution, browser choice and Node click revalidation.
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { readFile, writeFile } from 'node:fs/promises';
const root = new URL('../../../../../', import.meta.url);
const require = createRequire(new URL('locode-www/apps/preview/package.json', root));
const { chromium } = require('@playwright/test');
const { resolveRuntimeNavigation } = await import(new URL('locode-www/vendor/claude-lib/apps/web-api/src/runtimeNavigation.ts', root));
const inventory = JSON.parse(await readFile(new URL('../p0-testont01-resources.json', import.meta.url), 'utf8'));
const accounts = await readFile(new URL(inventory.sourceDocuments[0], root), 'utf8');
const account = accounts.match(/^\| A \| (UserA) \| ([^|]+) \|/m);
const base = 'http://127.0.0.1:8080/apis';
const login = await fetch(`${base}/sys/auth/testLogin`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ username: account[1], password: account[2].trim(), topUnit: inventory.scope.topUnit, loginSource: 'p1-same-title' }) });
const token = login.headers.get('x-auth-token');
assert.ok(token);
const headers = { 'x-auth-token': token };
const user = (await (await fetch(`${base}/sys/auth/currentUser`, { headers })).json()).data;
const tree = (await (await fetch(`${base}/sys/auth/modules/${inventory.scope.applicationId}`, { headers })).json()).data;
const menus = [];
const visit = value => {
  if (!value || typeof value !== 'object') return;
  if (value.moduleType === 'O' && ['T', true].includes(value.isInToolbar) && value.pageCode && value.pageCode !== inventory.assistantEntry.pageId) menus.push(value);
  Object.values(value).forEach(visit);
};
visit(tree);
assert.ok(menus.length >= 2);
const targets = [];
for (const menu of menus.slice(0, 2)) targets.push(await resolveRuntimeNavigation({ reference: { source: 'menu', id: menu.moduleId }, scope: inventory.scope, userId: user.userCode, headers: new Headers(headers) }, { baseUrl: base, fetch }));
const browser = await chromium.launch({ headless: true, channel: 'chrome' });
const report = { at: new Date().toISOString(), modelCalls: 0, metadataWrites: false, businessWrites: false, checks: [], pageErrors: [] };
const check = (name, passed) => { report.checks.push({ name, passed: !!passed }); assert.ok(passed, name); };
const sessions = new Set();
try {
  const context = await browser.newContext({ viewport: { width: 1440, height: 1000 } });
  await context.addInitScript(({ token, userCode, scope }) => localStorage.setItem('locode2_store', JSON.stringify({ accessToken: token, user: { userCode }, bootstrapAuth: scope })), { token, userCode: user.userCode, scope: inventory.scope });
  let streamRequests = 0;
  await context.route('**/messages/stream', async route => {
    streamRequests++;
    const event = (type, data) => `event: ${type}\ndata: ${JSON.stringify(data)}\n\n`;
    let body = event('message_delta', { text: '两个入口名称相同，请按用途选择。' });
    for (const target of targets) body += event('tool_result', { success: true, readOnly: true, toolId: `navigation_${target.id}`, result: { navigation: { ...target, title: '申请入口', description: `用于${target.title}` } } });
    body += event('message_done', {});
    await route.fulfill({ status: 200, contentType: 'text/event-stream', body });
  });
  const page = await context.newPage();
  page.on('pageerror', error => report.pageErrors.push(error.message));
  page.on('response', async response => {
    if (response.url().endsWith('/sessions') && response.request().method() === 'POST' && response.ok()) {
      const data = await response.json(); if (data.sessionId) sessions.add(data.sessionId);
    }
  });
  await page.goto(`http://127.0.0.1:8890/#/app/${inventory.scope.applicationId}/page/${inventory.assistantEntry.pageId}`);
  const input = page.locator('textarea:visible').first();
  await input.waitFor({ timeout: 45000 });
  await page.getByRole('button', { name: '新会话', exact: true }).click({ timeout: 1000 }).catch(() => {});
  await input.fill('请选择申请入口'); await input.press('Enter');
  const second = page.getByRole('button', { name: /打开：申请入口（选项 2）/ });
  await second.waitFor({ timeout: 30000 });
  check('Same-title choices show separate numbers and purposes', (await second.innerText()).includes(targets[1].title) && (await page.getByRole('button', { name: /打开：申请入口（选项 1）/ }).innerText()).includes(targets[0].title));
  check('No navigation before user choice', page.url().includes(inventory.assistantEntry.pageId));
  const checked = page.waitForResponse(response => response.url().endsWith('/navigation') && response.request().method() === 'POST');
  await second.click();
  const response = await checked;
  check('Clicked identity is revalidated by actual Node', response.ok() && response.request().postDataJSON().reference.id === targets[1].id);
  await page.waitForURL(url => url.hash.includes(`/page/${targets[1].pageId}`), { timeout: 30000 });
  check('Correct selected page opened', !page.url().includes(`/page/${targets[0].pageId}`));
  check('All model requests intercepted', streamRequests === 1);
  check('No browser errors', report.pageErrors.length === 0);
} catch (error) { report.failure = error.message; process.exitCode = 1; }
finally {
  for (const id of sessions) {
    const response = await fetch(`http://127.0.0.1:8890/api/agent/runtime/sessions/${id}`, { method: 'DELETE', headers });
    report.checks.push({ name: 'Temporary conversation removed', passed: response.ok });
    if (!response.ok) process.exitCode = 1;
  }
  await browser.close();
  await writeFile(new URL('locode-platform-core/target/p1-same-title-browser-result.json', root), JSON.stringify(report, null, 2));
  console.log(JSON.stringify(report, null, 2));
}
