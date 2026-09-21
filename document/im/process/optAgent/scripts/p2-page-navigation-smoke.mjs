// Read-only integration: no model, no DDE execution, no application publication or authorization edits.
// Serial login: another login for UserD invalidates this script's token.
import assert from 'node:assert/strict';
import { readFile, writeFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
const root = new URL('../../../../../', import.meta.url);
const require = createRequire(new URL('locode-www/apps/preview/package.json', root));
const { chromium } = require('@playwright/test');
const origin = 'http://127.0.0.1:8890';
const app = 'TestOnt01';
const report = { at: new Date().toISOString(), modelCalls: 0, businessWrites: 0, checks: [], errors: [] };
const accounts = await readFile(new URL('document/model-design/process/test-ontplogy-case.md', root), 'utf8');
const account = accounts.match(/^\| D \| (UserD) \| ([^|]+) \|/m);
const login = await fetch(`${origin}/apis/locode/sys/auth/testLogin`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ username: account[1], password: account[2].trim(), topUnit: 'Toftxj8v' }) });
const token = login.headers.get('x-auth-token');
assert.ok(token, 'login through frontend proxy');
const headers = { 'content-type': 'application/json', 'x-auth-token': token };
async function request(path, method = 'GET', body, prefix = '/apis/locode') {
  const response = await fetch(origin + prefix + path, { method, headers, signal: AbortSignal.timeout(30000), ...(body === undefined ? {} : { body: JSON.stringify(body) }) });
  const payload = await response.json();
  assert.equal(response.status, 200, `HTTP ${response.status} at ${path}`);
  if (prefix === '/apis/locode') { assert.equal(payload.code, 0, `${path}: code ${payload.code}`); return payload.data; }
  return payload;
}
let session;
let browser;
try {
  const anonymous = await (await fetch(`${origin}/apis/locode/page/meta/entries?applicationId=${app}`)).json();
  assert.notEqual(anonymous.code, 0);
  report.checks.push('anonymous discovery rejected');
  const entries = [];
  for (let pageNo = 1; pageNo <= 100; pageNo++) {
    const page = await request(`/page/meta/entries?applicationId=${app}&pageNo=${pageNo}&pageSize=2`);
    assert.equal(page.applicationId, app);
    entries.push(...page.entries);
    if (!page.hasMore) break;
    assert.equal(page.nextPage, pageNo + 1);
    assert.ok(pageNo < 100);
  }
  assert.ok(entries.length > 2);
  assert.equal(new Set(entries.map(p => p.pageId)).size, entries.length);
  assert.ok(entries.every(p => p.applicationId === app && !('pageDefinition' in p) && !('paramsSchema' in p)));
  report.publishedPages = entries.length;
  report.checks.push('scoped paginated summaries contain no page source');
  const entry = entries.find(p => p.pageId === 'mu4w7smip6i4mi');
  assert.ok(entry, 'published assistant fixture');
  const detail = await request(`/page/meta/entries/${entry.pageId}?applicationId=${app}`);
  assert.equal(detail.definitionDigest, entry.definitionDigest);
  const publicDefinition = await (await fetch(`${origin}/apis/locode/page/info/definition/${entry.pageId}`)).json();
  assert.equal(publicDefinition.code, 0);
  assert.ok(publicDefinition.data.page);
  report.checks.push('public definition remains anonymous; authenticated details include publication digest');
  session = await request('/sessions', 'POST', { applicationId: app, profileId: 'default', modelProvider: 'zhipu', model: 'glm-5.3' }, '/api/agent/runtime');
  const target = await request(`/sessions/${session.sessionId}/navigation`, 'POST', { reference: { source: 'page', id: entry.pageId }, definitionDigest: entry.definitionDigest, params: {} }, '/api/agent/runtime');
  assert.equal(target.pageId, entry.pageId);
  assert.equal(target.source, 'page');
  report.checks.push('real Node session revalidates the page against Java metadata');
  // Seed only this disposable conversation, then exercise the real Node/Java save path.
  const snapshot = await request(`/im/agent/conversations/${session.sessionId}`);
  const issued = { ...target, navigationId: '1'.repeat(32), parameterRevision: '2'.repeat(32) };
  snapshot.state.messages.push({ id: 'page-input-smoke', role: 'assistant', content: 'Disposable page-parameter check', createdAt: new Date().toISOString(), navigation: [issued] });
  await request(`/im/agent/conversations/${session.sessionId}`, 'PUT', { applicationId: app, revision: snapshot.revision, state: snapshot.state });
  const updated = await request(`/sessions/${session.sessionId}/navigation`, 'PUT', { reference: { source: 'page', id: entry.pageId }, definitionDigest: entry.definitionDigest,
    navigationId: issued.navigationId, parameterRevision: issued.parameterRevision, params: {} }, '/api/agent/runtime');
  assert.notEqual(updated.parameterRevision, issued.parameterRevision);
  const persisted = await request(`/im/agent/conversations/${session.sessionId}`);
  assert.equal(persisted.state.messages[0].navigation[0].parameterRevision, updated.parameterRevision);
  report.checks.push('real page parameter revision saved through Node and reread from Java conversation storage');
  browser = await chromium.launch({ headless: true, channel: 'chrome' });
  const context = await browser.newContext();
  await context.route('**/messages/stream', route => route.abort());
  await context.route('**/dde/run/**', route => { report.errors.push('unexpected business execution'); return route.abort(); });
  await context.addInitScript(value => localStorage.setItem('locode2_store', JSON.stringify({ accessToken: value, user: { userCode: 'Uuxbgvbt' }, bootstrapAuth: { topUnit: 'Toftxj8v', applicationId: 'TestOnt01' } })), token);
  const page = await context.newPage();
  page.on('pageerror', e => report.errors.push(e.message));
  await page.goto(`${origin}/#/app/${app}/page/${entry.pageId}`);
  await page.getByRole('menuitem', { name: '业务助手', exact: true }).waitFor({ timeout: 45000 });
  const candidates = await page.evaluate(async ({ token, title }) => {
    const { CapabilityStore } = await import('/src/runtime/agent/capability-store.ts');
    const store = new CapabilityStore({ userCode: 'Uuxbgvbt', topUnit: 'Toftxj8v', applicationId: 'TestOnt01', loginEpoch: 'smoke' }, (path, init) => fetch('/apis/locode' + path, { ...init, headers: { 'x-auth-token': token } }));
    return store.navigationCandidates(title);
  }, { token, title: entry.title });
  assert.ok(candidates.some(p => p.source === 'menu'));
  assert.ok(candidates.some(p => p.source === 'page' && p.id === entry.pageId));
  report.checks.push('published browser discovers menu navigation and page opening independently');
  // UI-only object fixture: no fabricated query is sent to a model or business API.
  const fixtureContext = await browser.newContext();
  await fixtureContext.addInitScript(value => localStorage.setItem('locode2_store', JSON.stringify({ accessToken: value, user: { userCode: 'Uuxbgvbt' }, bootstrapAuth: { topUnit: 'Toftxj8v', applicationId: 'TestOnt01' } })), token);
  let mockTarget = { ...issued, title: 'P2 对象选择浏览器夹具',
    inputSchema: { type: 'object', properties: { projectId: { type: 'string', enum: ['P1', 'P2'] }, view: { type: 'string' } }, required: ['projectId'], additionalProperties: false },
    params: { view: 'summary' }, parameterValues: { view: 'summary' },
    parameterOptions: { projectId: [{ value: 'P1', label: '同名项目 / 一部 [P1]' }, { value: 'P2', label: '同名项目 / 二部 [P2]' }] } };
  let savedCount = 0, openedCount = 0;
  await fixtureContext.route('**/api/agent/runtime/sessions**', async route => {
    const url = new URL(route.request().url());
    let payload;
    if (url.pathname.endsWith('/messages/stream')) { report.errors.push('unexpected model request'); return route.abort(); }
    if (url.pathname.endsWith('/navigation')) {
      const body = route.request().postDataJSON();
      assert.equal(body.parameterRevision, mockTarget.parameterRevision);
      assert.equal(body.params.projectId, 'P2');
      assert.equal(body.params.view, 'summary');
      if (route.request().method() === 'PUT') {
        savedCount++;
        mockTarget = { ...mockTarget, parameterValues: body.params, params: body.params, parameterRevision: String(savedCount).padStart(32, '0') };
      } else { openedCount++; assert.equal(openedCount, 1); }
      payload = mockTarget;
    } else if (url.pathname.endsWith('/sessions')) payload = { sessions: [{ sessionId: 'browser-selection-fixture' }] };
    else payload = { session: { sessionId: 'browser-selection-fixture', capabilityMode: 'dynamic' }, busy: false,
      messages: [{ id: 'fixture', role: 'assistant', content: '请选择具体项目', createdAt: new Date().toISOString(), navigation: [mockTarget] }] };
    await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(payload) });
  });
  await fixtureContext.route('**/dde/run/**', route => { report.errors.push('unexpected fixture business execution'); return route.abort(); });
  const fixturePage = await fixtureContext.newPage();
  fixturePage.setDefaultTimeout(30000);
  fixturePage.on('pageerror', e => report.errors.push(e.message));
  await fixturePage.goto(`${origin}/#/app/${app}/page/${entry.pageId}`);
  await fixturePage.getByLabel('projectId', { exact: true }).click({ timeout: 45000 });
  await fixturePage.getByText('同名项目 / 二部 [P2]', { exact: true }).click();
  await fixturePage.waitForFunction(() => !document.querySelector('[role="alert"]'));
  await new Promise(resolve => setTimeout(resolve, 800));
  assert.equal(savedCount, 1);
  await fixturePage.reload();
  await fixturePage.locator('dd').filter({ hasText: '同名项目 / 二部 [P2]' }).waitFor({ timeout: 45000 });
  await fixturePage.getByRole('button', { name: '打开页面：P2 对象选择浏览器夹具', exact: true }).click();
  await fixturePage.waitForURL(url => url.hash.includes('projectId=P2'));
  assert.equal(openedCount, 1);
  assert.equal(savedCount, 1);
  report.browserSelection = { mode: 'mock conversation/query choices; real published AgentBubble and host router', selectedId: 'P2', savedCount, openedCount, restoredAfterReload: true };
  report.checks.push('browser choice preserves stable ID and known values, autosaves, restores after reload and routes once');
  assert.deepEqual(report.errors, []);
} catch (error) {
  report.errors.push(error.message);
  throw error;
} finally {
  if (browser) await browser.close();
  if (session) {
    try { await request(`/sessions/${session.sessionId}`, 'DELETE', undefined, '/api/agent/runtime'); report.checks.push('temporary conversation deleted'); }
    catch (error) { report.errors.push(`cleanup: ${error.message}`); }
  }
  await writeFile(new URL('locode-platform-core/target/p2-page-navigation-smoke.json', root), JSON.stringify(report, null, 2));
  console.log(JSON.stringify(report));
}
