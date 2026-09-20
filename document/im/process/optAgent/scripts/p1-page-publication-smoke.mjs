// Official page/menu lifecycle. No business operations, model calls, or role edits.
// Run from web-api with node --import tsx. --resume follows a user-managed menu grant.
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { readFile, writeFile } from 'node:fs/promises';
const root = new URL('../../../../../', import.meta.url);
const { resolveRuntimeNavigation } = await import(new URL('locode-www/vendor/claude-lib/apps/web-api/src/runtimeNavigation.ts', root));
const inventory = JSON.parse(await readFile(new URL('../p0-testont01-resources.json', import.meta.url), 'utf8'));
const accounts = await readFile(new URL(inventory.sourceDocuments[0], root), 'utf8');
const checkpointUrl = new URL('locode-platform-core/target/p1-page-publication-result.json', root);
const resume = process.argv.includes('--resume');
const previous = resume ? JSON.parse(await readFile(checkpointUrl, 'utf8')) : undefined;
if (resume) assert.equal(previous.awaitingGrant, true);
const pageId = previous?.pageId ?? randomUUID().replaceAll('-', '');
const moduleId = previous?.moduleId ?? randomUUID().replaceAll('-', '').slice(0, 22);
const title = previous?.title ?? `P1页面导航验收（临时 ${moduleId}）`;
const report = { at: new Date().toISOString(), pageId, moduleId, title, modelCalls: 0, businessWrites: false, roleChanges: false, checks: [] };
if (previous) report.previousChecks = previous.checks;
const base = process.env.OPT_AGENT_HTTP_BASE ?? 'http://127.0.0.1:8080/apis';
const tokens = new Map();
const check = (name, passed) => { report.checks.push({ name, passed: !!passed }); assert.ok(passed, name); };
async function call(role, path, method = 'GET', body) {
  const response = await fetch(base + path, { method, headers: { 'content-type': 'application/json', ...(tokens.has(role) ? { 'x-auth-token': tokens.get(role) } : {}) }, ...(body === undefined ? {} : { body: JSON.stringify(body) }), signal: AbortSignal.timeout(20000) });
  if (path === '/sys/auth/testLogin') tokens.set(role, response.headers.get('x-auth-token'));
  const value = await response.json();
  assert.ok(response.ok && value.code === 0, `${method} ${path}: ${response.status}/${value.code}`);
  return value.data;
}
let pageCreated = !!resume, menuCreated = !!resume;
try {
  for (const role of ['D', 'A']) {
    const match = accounts.match(new RegExp(`^\\| ${role} \\| (User${role}) \\| ([^|]+) \\|`, 'm'));
    await call(role, '/sys/auth/testLogin', 'POST', { username: match[1], password: match[2].trim(), topUnit: inventory.scope.topUnit, loginSource: 'p1-page-smoke' });
  }
  const configBefore = await call('D', `/app/info/detail/${inventory.scope.applicationId}`);
  if (!resume) {
    await writeFile(checkpointUrl, JSON.stringify(report, null, 2));
    await call('D', '/page/info/draft?fileType=page', 'POST', { pageId, pageName: title, applicationId: inventory.scope.applicationId, topUnit: inventory.scope.topUnit, moduleId: inventory.scope.moduleId, pageDefinition: JSON.stringify({ viewport: { width: 1200, height: 800 }, body: [] }) });
    pageCreated = true;
    await call('D', `/page/info/publish/${pageId}`, 'POST');
    const definition = await call('anonymous', `/page/info/definition/${pageId}`);
    check('New published empty page remains anonymously readable', !!definition.page);
    const menu = await call('D', '/app/module', 'POST', { moduleId, applicationId: inventory.scope.applicationId, moduleName: title, moduleType: 'O', pageCode: pageId, isInToolbar: 'T', orderInd: 99999 });
    assert.equal(menu.moduleId, moduleId);
    menuCreated = true;
  }
  const user = await call('A', '/sys/auth/currentUser');
  const input = { reference: { source: 'menu', id: moduleId }, scope: inventory.scope, userId: user.userCode, headers: new Headers({ 'x-auth-token': tokens.get('A') }) };
  let target;
  try { target = await resolveRuntimeNavigation(input, { baseUrl: base, fetch }); }
  catch (error) {
    if (error.status !== 403) throw error;
    check('Public page is not an assistant candidate without menu authorization', true);
    report.awaitingGrant = true;
    report.pending = 'UserA needs temporary access to the newly created menu';
  }
  if (target) {
    check('Newly authorized menu resolves new page without assistant configuration', target.pageId === pageId);
    const draft = await call('D', `/page/info/draft/${pageId}`);
    const schema = JSON.parse(draft.pageDefinition);
    schema.viewport.width = 1100;
    draft.pageDefinition = JSON.stringify(schema);
    await call('D', '/page/info/draft', 'PUT', draft);
    await call('D', `/page/info/publish/${pageId}`, 'POST');
    await assert.rejects(resolveRuntimeNavigation({ ...input, expectedDigest: target.definitionDigest }, { baseUrl: base, fetch }), { status: 409 });
    check('Previously issued navigation rejects republished page digest', true);
    const updated = await resolveRuntimeNavigation(input, { baseUrl: base, fetch });
    check('Fresh navigation resolves updated page', updated.pageId === pageId && updated.definitionDigest !== target.definitionDigest);
    const menu = await call('D', `/app/module/${moduleId}`);
    await call('D', '/app/module', 'PUT', { ...menu, isInToolbar: 'F' });
    await assert.rejects(resolveRuntimeNavigation(input, { baseUrl: base, fetch }), { status: 403 });
    check('Hidden menu invalidates assistant navigation', true);
    const configAfter = await call('D', `/app/info/detail/${inventory.scope.applicationId}`);
    check('Assistant configuration unchanged throughout page lifecycle', JSON.stringify(configBefore.appSetUp) === JSON.stringify(configAfter.appSetUp));
  }
} catch (error) { report.failure = error.message; process.exitCode = 1; }
finally {
  if (!report.awaitingGrant) {
    if (menuCreated) try { await call('D', `/app/module/${moduleId}`, 'DELETE'); check('Temporary menu and its permission associations removed', true); } catch (e) { report.menuCleanupFailure = e.message; process.exitCode = 1; }
    if (pageCreated) try { await call('D', `/page/info/recycle/${pageId}`, 'POST'); check('Only temporary page recycled', true); } catch (e) { report.pageCleanupFailure = e.message; process.exitCode = 1; }
  }
  await writeFile(checkpointUrl, JSON.stringify(report, null, 2));
  console.log(JSON.stringify(report, null, 2));
}
