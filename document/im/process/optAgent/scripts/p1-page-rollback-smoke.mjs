// Existing test application, isolated empty page. Official publish/rollback via saved draft;
// actual browser rendering after each publication. No grants or business actions.
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { randomUUID } from 'node:crypto';
import { readFile, writeFile } from 'node:fs/promises';
const root = new URL('../../../../../', import.meta.url);
const require = createRequire(new URL('locode-www/apps/preview/package.json', root));
const { chromium } = require('@playwright/test');
const inventory = JSON.parse(await readFile(new URL('../p0-testont01-resources.json', import.meta.url), 'utf8'));
const accounts = await readFile(new URL(inventory.sourceDocuments[0], root), 'utf8');
const account = accounts.match(/^\| D \| (UserD) \| ([^|]+) \|/m);
const pageId = randomUUID().replaceAll('-', '');
const base = 'http://127.0.0.1:8080/apis';
const report = { at: new Date().toISOString(), pageId, modelCalls: 0, businessWrites: false, roleChanges: false, checks: [], pageErrors: [] };
const check = (name, passed) => { report.checks.push({ name, passed: !!passed }); assert.ok(passed, name); };
let token, browser, created = false;
async function call(path, method = 'GET', body) {
  const response = await fetch(base + path, { method, headers: { 'content-type': 'application/json', ...(token ? { 'x-auth-token': token } : {}) }, ...(body === undefined ? {} : { body: JSON.stringify(body) }), signal: AbortSignal.timeout(20000) });
  if (path === '/sys/auth/testLogin') token = response.headers.get('x-auth-token');
  const value = await response.json(); assert.ok(response.ok && value.code === 0, `${path}: ${response.status}/${value.code}`); return value.data;
}
try {
  await call('/sys/auth/testLogin', 'POST', { username: account[1], password: account[2].trim(), topUnit: inventory.scope.topUnit, loginSource: 'p1-page-rollback' });
  const user = await call('/sys/auth/currentUser');
  const appBefore = await call(`/app/info/detail/${inventory.scope.applicationId}`);
  const versionA = { viewport: { width: 1200, height: 800 }, body: [] };
  await call('/page/info/draft?fileType=page', 'POST', { pageId, pageName: `P1发布回滚空白验收 ${pageId.slice(0, 8)}`, applicationId: inventory.scope.applicationId, topUnit: inventory.scope.topUnit, moduleId: inventory.scope.moduleId, pageDefinition: JSON.stringify(versionA) });
  created = true;
  const savedA = await call(`/page/info/draft/${pageId}`);
  browser = await chromium.launch({ headless: true, channel: 'chrome' });
  const context = await browser.newContext();
  await context.addInitScript(({ token, userCode, scope }) => localStorage.setItem('locode2_store', JSON.stringify({ accessToken: token, user: { userCode }, bootstrapAuth: scope })), { token, userCode: user.userCode, scope: inventory.scope });
  const page = await context.newPage();
  page.on('pageerror', error => report.pageErrors.push(error.message));
  let firstDefinition;
  for (const [stage, width] of [['A', 1200], ['B', 1100], ['rollback-A', 1200]]) {
    if (stage === 'B') {
      const current = await call(`/page/info/draft/${pageId}`);
      await call('/page/info/draft', 'PUT', { ...current, pageDefinition: JSON.stringify({ ...versionA, viewport: { ...versionA.viewport, width } }) });
    } else if (stage === 'rollback-A') {
      const current = await call(`/page/info/draft/${pageId}`);
      // Restore content only on our isolated fixture, preserving current metadata.
      await call('/page/info/draft', 'PUT', { ...current, pageDefinition: savedA.pageDefinition });
    }
    await call(`/page/info/publish/${pageId}`, 'POST');
    const published = await call(`/page/info/definition/${pageId}`);
    check(`${stage}: published expected content`, published.page.viewport.width === width);
    if (stage === 'A') firstDefinition = JSON.stringify(published.page);
    if (stage === 'rollback-A') check('Rollback restores complete original page schema', JSON.stringify(published.page) === firstDefinition);
    const loaded = page.waitForResponse(response => response.url().includes(`/definition/${pageId}`), { timeout: 30000 });
    if (stage === 'A') await page.goto(`http://127.0.0.1:8890/#/app/${inventory.scope.applicationId}/page/${pageId}`);
    else await page.reload();
    const response = await loaded;
    const data = await response.json();
    check(`${stage}: running application loads current publication`, response.ok() && data.code === 0 && data.data.page.viewport.width === width);
    await page.waitForLoadState('networkidle');
  }
  check('Browser has no rendering errors', report.pageErrors.length === 0);
  check('Existing application configuration unchanged', JSON.stringify((await call(`/app/info/detail/${inventory.scope.applicationId}`)).appSetUp) === JSON.stringify(appBefore.appSetUp));
} catch (error) { report.failure = error.message; process.exitCode = 1; }
finally {
  if (browser) await browser.close();
  if (created) try { await call(`/page/info/recycle/${pageId}`, 'POST'); check('Only isolated test page recycled', true); } catch (error) { report.cleanupFailure = error.message; process.exitCode = 1; }
  await writeFile(new URL('locode-platform-core/target/p1-page-rollback-result.json', root), JSON.stringify(report, null, 2));
  console.log(JSON.stringify(report, null, 2));
}
