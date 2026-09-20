// Real Chrome tabs running the production hook/store against real authorized MCP reads.
// A test-only HTML harness is intercepted locally; no app files or model calls are involved.
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { readFile, writeFile } from 'node:fs/promises';
const root = new URL('../../../../../', import.meta.url);
const require = createRequire(new URL('locode-www/apps/preview/package.json', root));
const { chromium } = require('@playwright/test');
const inventory = JSON.parse(await readFile(new URL('../p0-testont01-resources.json', import.meta.url), 'utf8'));
const accounts = await readFile(new URL(inventory.sourceDocuments[0], root), 'utf8');
const account = accounts.match(/^\| D \| (UserD) \| ([^|]+) \|/m);
const base = 'http://127.0.0.1:8080/apis';
const login = await fetch(`${base}/sys/auth/testLogin`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ username: account[1], password: account[2].trim(), topUnit: inventory.scope.topUnit, loginSource: 'p1-cache-browser-smoke' }) });
const token = login.headers.get('x-auth-token');
assert.ok(token);
const user = (await (await fetch(`${base}/sys/auth/currentUser`, { headers: { 'x-auth-token': token } })).json()).data;
const browser = await chromium.launch({ headless: true, channel: 'chrome' });
const report = { at: new Date().toISOString(), modelCalls: 0, businessWrites: false, roleChanges: false, checks: [], pageErrors: [] };
const check = (name, passed) => { report.checks.push({ name, passed: !!passed }); assert.ok(passed, name); };
try {
  const context = await browser.newContext();
  await context.route('**/p1-cache-harness', route => route.fulfill({ contentType: 'text/html', body: '<!doctype html><div id="root"></div>' }));
  const tabs = [await context.newPage(), await context.newPage()];
  for (const page of tabs) {
    page.on('pageerror', error => report.pageErrors.push(error.message));
    await page.goto('http://127.0.0.1:8890/p1-cache-harness');
    await page.evaluate(async ({ token, userCode, scope }) => {
      const React = (await import('/node_modules/.vite/deps/react.js')).default;
      const { createRoot } = (await import('/node_modules/.vite/deps/react-dom_client.js')).default;
      const { useCapabilityStore } = await import('/src/runtime/agent/use-capability-store.ts');
      const identity = { userCode };
      const probe = window.probe = { requests: 0, broadcasts: [], fail: false };
      const observer = new BroadcastChannel('locode-capability-invalidation');
      observer.onmessage = event => probe.broadcasts.push(event.data);
      const fetcher = (path, init) => {
        probe.requests++;
        if (probe.fail) return Promise.resolve(new Response('{}', { status: 503 }));
        return fetch('/apis/locode' + path, { ...init, headers: { 'x-auth-token': token } });
      };
      function Harness() {
        const store = useCapabilityStore(identity, scope.topUnit, scope.applicationId, fetcher);
        React.useLayoutEffect(() => { probe.store = store; }, [store]);
        return null;
      }
      createRoot(document.getElementById('root')).render(React.createElement(Harness));
    }, { token, userCode: user.userCode, scope: inventory.scope });
    await page.waitForFunction(() => !!window.probe.store);
    check('Tab reads real authorized capabilities', await page.evaluate(async () => (await window.probe.store.load()).length > 0));
  }
  const second = tabs[1];
  const before = await second.evaluate(() => window.probe.requests);
  await second.evaluate(() => window.probe.store.load());
  check('Second tab reuses its own fresh memory cache', await second.evaluate(() => window.probe.requests) === before);
  await tabs[0].evaluate(() => window.dispatchEvent(new StorageEvent('storage')));
  await second.waitForFunction(() => window.probe.broadcasts.includes('invalidate'));
  await second.evaluate(() => window.probe.store.load());
  check('Cross-tab invalidation triggers fresh authorized read', await second.evaluate(() => window.probe.requests) > before);
  check('Broadcast contains no catalog or credentials', await second.evaluate(() => window.probe.broadcasts.every(value => value === 'invalidate')));
  const unavailable = await second.evaluate(async () => {
    window.probe.fail = true;
    window.dispatchEvent(new Event('focus'));
    try { await window.probe.store.load(); return false; }
    catch (error) { return error.message.includes('503'); }
  });
  check('Unavailable backend refuses cached capabilities after invalidation', unavailable);
  await second.evaluate(() => { window.probe.fail = false; });
  check('Backend recovery rebuilds capabilities', await second.evaluate(async () => (await window.probe.store.load()).length > 0));
  check('No catalog persisted in browser storage', await second.evaluate(() => localStorage.length === 0 && sessionStorage.length === 0));
  check('No browser errors', report.pageErrors.length === 0);
} catch (error) { report.failure = error.message; process.exitCode = 1; }
finally {
  await browser.close();
  await writeFile(new URL('locode-platform-core/target/p1-browser-cache-result.json', root), JSON.stringify(report, null, 2));
  console.log(JSON.stringify(report, null, 2));
}
