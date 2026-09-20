import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { randomUUID } from 'node:crypto';

// No model calls or business/role writes. --migrate-policy updates only optAgent;
// --seed and --verify-restart exercise an explicitly marked temporary own session.
const root = new URL('../../../../../', import.meta.url);
const output = new URL('locode-platform-core/target/', root);
const inventory = JSON.parse(await readFile(new URL('../p0-testont01-resources.json', import.meta.url), 'utf8'));
const accounts = await readFile(new URL(inventory.sourceDocuments[0], root), 'utf8');
const base = process.env.OPT_AGENT_HTTP_BASE ?? 'http://127.0.0.1:8080/apis';
const runtime = process.env.OPT_AGENT_RUNTIME_BASE ?? 'http://127.0.0.1:8890/api/agent/runtime';
const app = inventory.scope.applicationId;
const tokens = new Map();
const report = { at: new Date().toISOString(), modelCalls: 0, businessWrites: false, roleChanges: false, checks: [] };
const check = (name, passed, status) => {
  report.checks.push({ name, passed: Boolean(passed), ...(status ? { status } : {}) });
  if (!passed) throw new Error(name);
};
const ok = r => r.http === 200 && r.json.code === 0;
async function request(role, path, method = 'GET', body, origin = base, extraHeaders = {}) {
  const response = await fetch(origin + path, {
    method, redirect: 'manual', signal: AbortSignal.timeout(20000),
    headers: { 'Content-Type': 'application/json', Origin: new URL(origin).origin,
      ...(tokens.has(role) ? { 'x-auth-token': tokens.get(role) } : {}), ...extraHeaders },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
  if (path === '/sys/auth/testLogin' && response.headers.get('x-auth-token')) tokens.set(role, response.headers.get('x-auth-token'));
  return { http: response.status, json: await response.json().catch(() => ({})), cache: response.headers.get('cache-control') };
}
await mkdir(output, { recursive: true });
let created;
let retain = false;
try {
  for (const role of ['D', 'A', 'B', 'U', 'O']) {
    const match = accounts.match(new RegExp(`^\\| ${role} \\| (User${role}) \\| ([^|]+) \\|`, 'm'));
    if (!match) throw new Error('Documented account missing');
    const login = await request(role, '/sys/auth/testLogin', 'POST', { username: match[1], password: match[2].trim(),
      topUnit: role === 'O' ? inventory.negativeScopes[1].topUnit : inventory.scope.topUnit, loginSource: 'web-opt-agent-p1-smoke' });
    check(`${role}: login`, ok(login) && tokens.has(role));
  }
  const config = await request('D', `/app/info/detail/${app}`);
  check('Read application configuration', ok(config));
  if (process.argv.includes('--migrate-policy')) {
    const setup = config.json.data.appSetUp;
    const previous = setup.optAgent;
    check('Known policy version', previous?.schemaVersion === 1 || previous?.schemaVersion === 2);
    if (previous.schemaVersion === 1) {
      await writeFile(new URL('p1-policy-before.json', output), JSON.stringify({ applicationId: app, optAgent: previous }, null, 2));
      const latest = await request('D', `/app/info/detail/${app}`);
      check('Configuration unchanged before save', ok(latest) && JSON.stringify(latest.json.data.appSetUp) === JSON.stringify(setup));
      const next = { ...setup, optAgent: { schemaVersion: 2, enabled: previous.enabled, executionMode: 'read-only',
        attachments: previous.attachments ?? false, limits: previous.limits ?? {} } };
      const save = await request('D', `/app/info/config/${app}`, 'PUT', next);
      check('Save dynamic application policy', ok(save));
      const verify = await request('D', `/app/info/detail/${app}`);
      check('Policy and unrelated application settings preserved', ok(verify) && JSON.stringify(verify.json.data.appSetUp) === JSON.stringify(next));
    }
  } else {
    check('Dynamic policy deployed', config.json.data.appSetUp?.optAgent?.schemaVersion === 2);
  }
  const page = await request('anonymous', `/page/info/definition/${inventory.assistantEntry.pageId}`);
  check('Published page remains anonymously readable', ok(page) && Boolean(page.json.data?.page));
  for (const role of ['A', 'B']) {
    const catalog = await request(role, `/dde/meta/mcp-tools?applicationId=${app}&topUnit=${inventory.scope.topUnit}&detail=summary&limit=50`);
    check(`${role}: dynamic MCP summary`, ok(catalog) && catalog.json.data?.tools?.length > 0 && catalog.json.data.tools.every(tool => tool._meta?.optApiId && tool._meta?.definitionDigest));
    check(`${role}: MCP no-store`, catalog.cache?.includes('no-store'));
  }
  const statistics = JSON.parse(await readFile(new URL('../p0-statistics-apis.json', import.meta.url), 'utf8'));
  for (const api of statistics.artifacts) {
    const detail = await request('A', `/dde/meta/mcp-tools/${api.optApiId}?applicationId=${app}&topUnit=${inventory.scope.topUnit}`);
    check(`${api.key}: authoritative read contract`, ok(detail) && detail.json.data?._meta?.execution?.effect === 'read');
    const params = new URLSearchParams({ fromDate: '2099-01-01', toDate: '2099-01-02', reviewState: 'all', ...(api.key === 'dimension' ? { dimension: 'product' } : {}) });
    const run = await request('A', `/dde/run/${api.optApiId}?${params}`, 'GET', undefined, base,
      { 'X-Locode-Assistant-Definition': detail.json.data._meta.definitionDigest });
    check(`${api.key}: execute same read definition with empty period`, ok(run) && run.json.data?.rows?.length === 0);
    const stale = await request('A', `/dde/run/${api.optApiId}?${params}`, 'GET', undefined, base,
      { 'X-Locode-Assistant-Definition': '0'.repeat(64) });
    check(`${api.key}: reject stale definition before execution`, !ok(stale));
  }
  const old = await request('D', `/tool-sets?applicationId=${app}`, 'GET', undefined, runtime);
  check('Removed tool-set maintenance route', old.http === 404, old.http);
  for (const role of ['U', 'O']) {
    const deny = await request(role, '/sessions', 'POST', { applicationId: app }, runtime);
    check(`${role}: cannot enter pilot assistant`, [403, 404].includes(deny.http), deny.http);
  }
  if (process.argv.includes('--verify-restart')) {
    const saved = JSON.parse(await readFile(new URL('p1-smoke-session.json', output), 'utf8'));
    check('Known temporary acceptance session', saved.applicationId === app && saved.marker === 'P1 no-model restart probe');
    created = saved.sessionId;
  } else {
    const session = await request('A', '/sessions', 'POST', { applicationId: app }, runtime);
    check('Create persistent session without a model call', session.http === 200 && typeof session.json.sessionId === 'string', session.http);
    created = session.json.sessionId;
    const stored = await request('A', `/im/agent/conversations/${created}`);
    check('Java owns persisted session', ok(stored) && stored.json.data.state.session.applicationId === app);
    const { state, revision } = stored.json.data;
    state.messages.push({ id: randomUUID(), role: 'user', content: 'P1 no-model restart probe', createdAt: new Date().toISOString() });
    const save = await request('A', `/im/agent/conversations/${created}`, 'PUT', { applicationId: app, revision, state });
    check('Persist temporary message', ok(save));
    const stale = await request('A', `/im/agent/conversations/${created}`, 'PUT', { applicationId: app, revision, state });
    check('Reject stale revision', stale.http === 409 || stale.json.code === 409);
  }
  const restored = await request('A', `/sessions/${created}`, 'GET', undefined, runtime);
  check('Node restores Java message history', restored.http === 200 && restored.json.messages?.some(m => m.content === 'P1 no-model restart probe'), restored.http);
  const other = await request('B', `/sessions/${created}`, 'GET', undefined, runtime);
  check('Other user cannot read session', [403, 404].includes(other.http), other.http);
  const javaOther = await request('B', `/im/agent/conversations/${created}`);
  check('Java independently checks session owner', [403, 404].includes(javaOther.http) || [403, 404].includes(javaOther.json.code));
  if (process.argv.includes('--navigation')) {
    // Run this option through the web-api package's `node --import tsx` loader.
    const { resolveRuntimeNavigation } = await import(new URL('locode-www/vendor/claude-lib/apps/web-api/src/runtimeNavigation.ts', root));
    const menus = await request('A', `/sys/auth/modules/${app}`);
    const candidates = [];
    const visit = value => {
      if (!value || typeof value !== 'object') return;
      if (value.moduleType === 'O' && (value.isInToolbar === true || value.isInToolbar === 'T') && value.pageCode) candidates.push(value);
      Object.values(value).forEach(visit);
    };
    visit(menus.json.data);
    check('Live authorized menu candidates exist', candidates.length > 0);
    for (const menu of candidates) {
      const reference = { source: 'menu', id: menu.moduleId };
      const target = await resolveRuntimeNavigation({ reference, scope: inventory.scope,
        userId: inventory.identities.find(i => i.login === 'UserA').userCode,
        headers: new Headers({ 'x-auth-token': tokens.get('A') }) }, { baseUrl: base, fetch });
      const validated = await request('A', `/sessions/${created}/navigation`, 'POST',
        { reference, definitionDigest: target.definitionDigest }, runtime);
      check(`Menu ${menu.moduleId}: live navigation revalidation`, validated.http === 200 && validated.json.pageId === menu.pageCode);
      const stale = await request('A', `/sessions/${created}/navigation`, 'POST',
        { reference, definitionDigest: '0'.repeat(64) }, runtime);
      check(`Menu ${menu.moduleId}: changed page digest rejected`, stale.http === 409);
    }
    const reviewer = inventory.identities.find(i => i.login === 'UserB').userCode;
    const tasks = await request('B', `/flow/task/userTasks?applicationId=${app}&userCode=${reviewer}&pageNo=1&pageSize=50`);
    const ownTasks = tasks.json.data?.objList?.filter(task => task.userCode === reviewer && task.applicationId === app && task.nodeType === 'C');
    check('Reviewer has own active pilot tasks', ok(tasks) && ownTasks?.length > 0);
    for (const [index, task] of ownTasks.slice(0, 3).entries()) {
      const target = await resolveRuntimeNavigation({ reference: { source: 'task', id: task.nodeInstId },
        scope: inventory.scope, userId: reviewer, headers: new Headers({ 'x-auth-token': tokens.get('B') }) }, { baseUrl: base, fetch });
      check(`Reviewer task ${index + 1}: published instance binding`, target.applicationId === app && target.params.nodeInstId === task.nodeInstId);
    }
  }
  if (process.argv.includes('--seed')) {
    await writeFile(new URL('p1-smoke-session.json', output), JSON.stringify({ applicationId: app, sessionId: created, marker: 'P1 no-model restart probe' }));
    retain = true;
  }
} catch (error) {
  report.failure = error.message;
  process.exitCode = 1;
} finally {
  if (created && !retain) {
    const cleanup = await request('A', `/sessions/${created}`, 'DELETE', undefined, runtime).catch(() => null);
    report.checks.push({ name: 'Temporary session removed', passed: cleanup?.http === 200 });
    if (cleanup?.http !== 200) process.exitCode = 1;
  }
  const suffix = process.argv.includes('--verify-restart') ? 'restart' : 'smoke';
  await writeFile(new URL(`p1-runtime-${suffix}.json`, output), JSON.stringify(report, null, 2));
  console.log(JSON.stringify(report, null, 2));
}
