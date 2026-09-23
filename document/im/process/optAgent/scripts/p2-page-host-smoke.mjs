// User-approved temporary React/mobile publication. No business data or menu/role changes.
// Run with tsx: node --import ./locode-www/vendor/claude-lib/packages/locode-mcp/node_modules/tsx/dist/loader.mjs <script> --apply
import assert from 'node:assert/strict';
import { readFile, writeFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { LocodeArtifactService } from '../../../../../locode-www/vendor/claude-lib/packages/locode-mcp/src/artifactService.ts';
const root = new URL('../../../../../', import.meta.url);
const spec = JSON.parse(await readFile(new URL('locode-platform-core/target/p2-page-parameter-fixtures.json', root), 'utf8'));
assert.ok(process.argv.includes('--apply'), 'Explicit temporary publication approval required');
const origin = 'http://127.0.0.1:8890';
const accounts = await readFile(new URL('document/model-design/process/test-ontplogy-case.md', root), 'utf8');
const account = accounts.match(/^\| D \| (UserD) \| ([^|]+) \|/m);
const login = await fetch(origin + '/apis/locode/sys/auth/testLogin', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ username: account[1], password: account[2].trim(), topUnit: 'Toftxj8v' }) });
const token = login.headers.get('x-auth-token');
assert.ok(token);
const headers = { 'content-type': 'application/json', 'x-auth-token': token };
const service = new LocodeArtifactService({ applicationId: spec.applicationId, baseUrl: origin, apiPrefix: '/apis/locode', authToken: token });
const report = { at: new Date().toISOString(), modelCalls: 0, businessWrites: 0, published: [], recycled: [], checks: [], errors: [] };
const created = [];
let browser, sessionId;
async function request(path, method = 'GET', body) {
  const response = await fetch(origin + path, { method, headers, signal: AbortSignal.timeout(60000), ...(body === undefined ? {} : { body: JSON.stringify(body) }) });
  const payload = await response.json();
  assert.equal(response.status, 200, path);
  if (path.startsWith('/apis/')) { assert.equal(payload.code, 0, `${path}: ${payload.message}`); return payload.data; }
  return payload;
}
try {
  // Place test files at root, so cleanup does not leave a new shared directory behind.
  const artifacts = spec.artifacts.map(item => ({ ...item, path: `${item.name}-${item.fileId.slice(0, 6)}${item.fileType === 'react-page' ? '.page.tsx' : '.page.json'}` }));
  const stage = await service.stageArtifacts(artifacts);
  assert.equal(stage.ok, true, JSON.stringify(stage.issues));
  await service.commitStage(stage.stageId);
  created.push(...artifacts.map(item => item.fileId));
  for (const artifact of artifacts) {
    let read = await service.readFile({ fileId: artifact.fileId, fileType: artifact.fileType });
    assert.deepEqual(read.content.params, artifact.content.params);
    assert.deepEqual(read.content.paramsSchema, artifact.content.paramsSchema);
    if (artifact.fileType === 'react-page') {
      const update = await service.stageArtifacts([{ fileType: artifact.fileType, fileId: artifact.fileId, name: artifact.name, source: artifact.source + '\n', codePageUseCase: artifact.codePageUseCase }]);
      assert.equal(update.ok, true);
      await service.commitStage(update.stageId);
      read = await service.readFile({ fileId: artifact.fileId, fileType: artifact.fileType });
      assert.deepEqual(read.content.params, artifact.content.params);
      assert.deepEqual(read.content.paramsSchema, artifact.content.paramsSchema);
    }
    await request(`/apis/locode/page/info/publish/${artifact.fileId}`, 'POST');
    report.published.push(artifact.fileId);
    const metadata = await request(`/apis/locode/page/meta/entries/${artifact.fileId}?applicationId=${spec.applicationId}`);
    assert.deepEqual(metadata.paramsSchema, artifact.content.paramsSchema);
    assert.deepEqual(metadata.params, artifact.content.params);
    report.checks.push(`${artifact.fileType}: MCP save/read and formal publication preserve native metadata`);
  }
  sessionId = (await request('/api/agent/runtime/sessions', 'POST', { applicationId: spec.applicationId, profileId: 'default', modelProvider: 'zhipu', model: 'glm-5.3' })).sessionId;
  const { chromium } = createRequire(new URL('locode-www/apps/preview/package.json', root))('@playwright/test');
  browser = await chromium.launch({ headless: true, channel: 'chrome' });
  const context = await browser.newContext({ viewport: { width: 1100, height: 900 } });
  await context.addInitScript(value => localStorage.setItem('locode2_store', JSON.stringify({ accessToken: value, user: { userCode: 'Uuxbgvbt' }, bootstrapAuth: { topUnit: 'Toftxj8v', applicationId: 'TestOnt01' } })), token);
  const page = await context.newPage();
  page.on('pageerror', error => report.errors.push(error.message));
  const values = { recordId: 'fixture-selected', count: 0, enabled: false, filter: { ids: ['A', 'B'] } };
  for (const artifact of artifacts) {
    const metadata = await request(`/apis/locode/page/meta/entries/${artifact.fileId}?applicationId=${spec.applicationId}`);
    const target = await request(`/api/agent/runtime/sessions/${sessionId}/navigation`, 'POST', { reference: { source: 'page', id: artifact.fileId }, definitionDigest: metadata.definitionDigest, params: values });
    assert.equal(target.params.filter, JSON.stringify(values.filter));
    const url = `${origin}/#/app/${spec.applicationId}/page/${target.pageId}?${new URLSearchParams(target.params)}`;
    await page.goto(url);
    const rendered = artifact.fileType === 'react-page' ? page.getByTestId('p2-params') : page.locator('.adm-list-item-content-main');
    await rendered.waitFor({ timeout: 45000 });
    await page.waitForFunction(() => document.body.innerText.includes('fixture-selected'));
    assert.deepEqual(JSON.parse(await rendered.innerText()), values);
    await page.reload();
    await rendered.waitFor({ timeout: 45000 });
    assert.deepEqual(JSON.parse(await rendered.innerText()), values);
    report.checks.push(`${artifact.fileType}: real Node navigation and published browser host restore typed nested values after reload`);
  }
  assert.deepEqual(report.errors, []);
} catch (error) {
  report.errors.push(error.message);
  process.exitCode = 1;
} finally {
  if (browser) await browser.close();
  if (sessionId) {
    try { await request(`/api/agent/runtime/sessions/${sessionId}`, 'DELETE'); }
    catch (error) { report.errors.push('session cleanup: ' + error.message); }
  }
  for (const id of created) {
    try { await request(`/apis/locode/page/info/recycle/${id}`, 'POST'); report.recycled.push(id); }
    catch (error) { report.errors.push('recycle: ' + error.message); process.exitCode = 1; }
  }
  await writeFile(new URL('locode-platform-core/target/p2-page-host-smoke.json', root), JSON.stringify(report, null, 2));
  console.log(JSON.stringify(report));
}
