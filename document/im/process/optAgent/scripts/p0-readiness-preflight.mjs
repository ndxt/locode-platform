import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { createHash } from 'node:crypto';

// Read-only preparation inventory. No model, publication, role edit or business write.
const root = new URL('../../../../../', import.meta.url);
const inventory = JSON.parse(await readFile(new URL('../p0-testont01-resources.json', import.meta.url), 'utf8'));
const accounts = await readFile(new URL(inventory.sourceDocuments[0], root), 'utf8');
const base = process.env.OPT_AGENT_HTTP_BASE ?? 'http://127.0.0.1:8080/apis';
const runtime = process.env.OPT_AGENT_RUNTIME_BASE ?? 'http://127.0.0.1:8890/api/agent/runtime';
const pageIds = [...new Set([inventory.assistantEntry.pageId, ...inventory.pages.map(page => page.pageId),
  ...(inventory.navigationPreparation?.additionalMenuPages ?? []).map(page => page.pageId)])];
const report = { at: new Date().toISOString(), mode: 'read-only preparation audit', modelCalls: 0,
  businessWrites: false, roleChanges: false, publication: false, pages: [], runtime: null, checks: [] };
const tokens = new Map();
const sha = value => createHash('sha256').update(JSON.stringify(value)).digest('hex');
const status = result => ({ http: result.http, code: result.code ?? null });
const success = result => result.http === 200 && result.code === 0;
const parse = value => typeof value === 'string' ? JSON.parse(value) : value;
const check = (name, passed) => report.checks.push({ name, passed: Boolean(passed) });
const unwrapPage = value => value?.page ?? value;
function modules(value, found = []) {
  if (!value || typeof value !== 'object') return found;
  if (value.moduleId) found.push({ moduleId: value.moduleId, moduleName: value.moduleName,
    preModuleId: value.preModuleId, moduleType: value.moduleType,
    pageCode: value.pageCode ?? null });
  for (const child of Object.values(value)) if (child && typeof child === 'object') modules(child, found);
  return found;
}
function components(value, found = []) {
  if (!value || typeof value !== 'object') return found;
  if (value.component === 'AgentBubble') found.push({ nodeId: value.id,
    toolSetId: value.props?.toolSetId ?? null, agentProfileId: value.props?.agentProfileId ?? null });
  for (const child of Object.values(value)) if (child && typeof child === 'object') components(child, found);
  return found;
}
async function request(role, path, loginBody, origin = base) {
  if (loginBody && path !== '/sys/auth/testLogin') throw new Error('Mutations are forbidden');
  const response = await fetch(origin + path, { method: loginBody ? 'POST' : 'GET',
    headers: { 'Content-Type': 'application/json', Origin: new URL(origin).origin,
      ...(tokens.has(role) ? { 'x-auth-token': tokens.get(role) } : {}) },
    ...(loginBody ? { body: JSON.stringify(loginBody) } : {}),
    signal: AbortSignal.timeout(15000), redirect: 'manual' });
  if (loginBody && response.headers.get('x-auth-token')) tokens.set(role, response.headers.get('x-auth-token'));
  const json = await response.json().catch(() => ({}));
  return { http: response.status, code: json.code, data: json.data, raw: json,
    cacheControl: response.headers.get('cache-control'), etag: response.headers.get('etag') };
}
try {
  for (const role of ['D', 'A', 'B', 'U', 'O']) {
    const match = accounts.match(new RegExp(`^\\| ${role} \\| (User${role}) \\| ([^|]+) \\|`, 'm'));
    if (!match) throw new Error('Missing documented account');
    const login = await request(role, '/sys/auth/testLogin', { username: match[1], password: match[2].trim(),
      topUnit: role === 'O' ? inventory.negativeScopes[1].topUnit : inventory.scope.topUnit,
      loginSource: 'web-opt-agent-readiness' });
    report.checks.push({ name: `${role}: login`, passed: success(login) && tokens.has(role), ...status(login) });
    if (!success(login) || !tokens.has(role)) throw new Error('Login failed');
  }
  for (const pageId of pageIds) {
    const draft = await request('D', `/page/info/draft/${pageId}`);
    let schema = null;
    try { schema = parse(draft.data?.pageDefinition); } catch { /* Recorded as absent/invalid. */ }
    const pageSchema = unwrapPage(schema);
    let structure;
    try { structure = parse(draft.data?.dataStructure); } catch { /* Recorded as absent/invalid. */ }
    const page = { pageId, draft: { ...status(draft), applicationId: draft.data?.applicationId,
      topUnit: draft.data?.topUnit, moduleId: draft.data?.moduleId, pageName: draft.data?.pageName,
      publishTime: draft.data?.publishTime ?? null, schemaId: pageSchema?.id ?? null,
      pageDefinitionKeys: Object.keys(schema ?? {}), structureKeys: Object.keys(structure ?? {}),
      paramsSchema: pageSchema?.paramsSchema ?? structure?.paramsSchema ?? null,
      schemaDigest: schema ? sha(schema) : null, agentBubbles: components(schema) }, access: [] };
    for (const role of ['D', 'A', 'B', 'U', 'O', 'anonymous']) {
      const result = await request(role, `/page/info/definition/${pageId}`);
      page.access.push({ role, ...status(result), hasDefinition: Boolean(result.data?.page),
        schemaId: unwrapPage(result.data?.page)?.id ?? null, schemaDigest: result.data?.page ? sha(result.data.page) : null,
        cacheControl: result.cacheControl });
    }
    report.pages.push(page);
  }
  const app = await request('D', `/app/info/detail/${inventory.scope.applicationId}`);
  const policy = app.data?.appSetUp?.optAgent;
  report.application = { ...status(app), topUnit: app.data?.topUnit, policyKeys: Object.keys(policy ?? {}),
    enabled: policy?.enabled, allowedApiIds: policy?.allowedApiIds ?? [], schemaVersion: policy?.schemaVersion };
  const toolSets = await request('D', `/tool-sets?applicationId=${inventory.scope.applicationId}`, undefined, runtime);
  report.runtime = { ...status(toolSets), toolSets: (toolSets.raw?.toolSets ?? []).map(set => ({ id: set.id,
    applicationId: set.applicationId, name: set.name, toolCount: set.toolCount ?? set.tools?.length })) };
  report.catalogHeaders = {};
  for (const role of ['A', 'B']) {
    const result = await request(role, `/dde/meta/mcp-tools?applicationId=${inventory.scope.applicationId}&topUnit=${inventory.scope.topUnit}&detail=summary&limit=2`);
    report.catalogHeaders[role] = { ...status(result), cacheControl: result.cacheControl, etag: result.etag,
      responseKeys: Object.keys(result.data ?? {}) };
  }
  report.moduleCatalogs = {};
  report.tasks = {};
  for (const role of ['D', 'A', 'B', 'U', 'O']) {
    const menu = await request(role, `/sys/auth/modules/${inventory.scope.applicationId}`);
    report.moduleCatalogs[role] = { ...status(menu), modules: modules(menu.data) };
    if (role === 'A' || role === 'B') {
      const identity = inventory.identities.find(item => item.login === `User${role}`);
      const tasks = await request(role, `/flow/task/userTasks?applicationId=${inventory.scope.applicationId}&userCode=${identity.userCode}&pageSize=5&pageNo=1`);
      const rows = Array.isArray(tasks.data) ? tasks.data : tasks.data?.objList ?? tasks.data?.data ?? [];
      report.tasks[role] = { ...status(tasks), responseKeys: Object.keys(tasks.data ?? {}),
        rowCount: Array.isArray(rows) ? rows.length : null,
        rowFieldNames: Array.isArray(rows) && rows.length ? Object.keys(rows[0]) : [],
        totalRows: tasks.data?.pageDesc?.totalRows ?? null,
        assignments: Array.isArray(rows) ? rows.map(row => ({ userCode: row.userCode, flowCode: row.flowCode,
          flowVersion: row.flowVersion, pageId: row.optApiId, nodeType: row.nodeType,
          viewPageId: (() => { try { return parse(row.optParam)?.viewPageId ?? null; } catch { return null; } })(),
          nodeOptType: row.nodeOptType })) : [] };
    }
  }
  const reviewer = inventory.identities.find(item => item.login === 'UserB');
  const spoof = await request('A', `/flow/task/userTasks?applicationId=${inventory.scope.applicationId}&userCode=${reviewer.userCode}&pageSize=5&pageNo=1`);
  report.taskOwnerProbe = { requester: 'UserA', requestedOwner: 'UserB', ...status(spoof),
    returnedOwners: [...new Set((spoof.data?.objList ?? []).map(row => row.userCode))],
    rowCount: spoof.data?.objList?.length ?? null,
    interpretation: 'Personal task endpoint binds the authenticated session owner and authorized application/tenant; a requested other userCode must not return that user\'s tasks. Compare returnedOwners with the independently authenticated requester.' };
  report.navigationTargets = [];
  const targetIds = new Set([
    ...Object.values(report.moduleCatalogs).flatMap(catalog => catalog.modules.map(menu => menu.pageCode)),
    ...Object.values(report.tasks).flatMap(tasks => tasks.assignments.map(task => task.pageId)),
  ].filter(Boolean));
  for (const pageId of targetIds) {
    const draft = await request('D', `/page/info/draft/${encodeURIComponent(pageId)}`);
    const published = await request('anonymous', `/page/info/definition/${encodeURIComponent(pageId)}`);
    report.navigationTargets.push({ pageId, pageName: draft.data?.pageName ?? null,
      applicationId: draft.data?.applicationId ?? null, draftStatus: status(draft),
      publishedStatus: status(published), hasPublishedDefinition: Boolean(published.data?.page),
      referencedPilotApiIds: inventory.apis.filter(api => JSON.stringify(published.data ?? {}).includes(api.optApiId))
        .map(api => api.optApiId),
      menuRoles: Object.entries(report.moduleCatalogs).filter(([, catalog]) => catalog.modules.some(menu => menu.pageCode === pageId))
        .map(([role]) => role),
      activeTaskRoles: Object.entries(report.tasks).filter(([, tasks]) => tasks.assignments.some(task => task.pageId === pageId))
        .map(([role]) => role) });
  }
  report.oneTimePages = [];
  for (const role of ['anonymous', 'A', 'B']) {
    const result = await request(role, '/page/onetime/list?pageNo=1&pageSize=1');
    report.oneTimePages.push({ role, ...status(result), rowCount: result.data?.objList?.length ?? null });
    check(`OneTimePage: ${role === 'anonymous' ? 'anonymous denied' : role + ' authenticated list'}`,
      role === 'anonymous' ? [401, 403].includes(result.http) || [401, 403].includes(result.code) : success(result));
  }
  const entry = report.pages.find(page => page.pageId === inventory.assistantEntry.pageId);
  check('Assistant draft belongs to pilot application and tenant', entry?.draft.applicationId === inventory.scope.applicationId
    && entry?.draft.topUnit === inventory.scope.topUnit);
  check('Assistant draft contains AgentBubble', entry?.draft.agentBubbles.length > 0);
  // pageId lives in the persisted artifact metadata; a missing schema.id is valid.
  check('Persisted assistant schema has no conflicting root id', !entry?.draft.schemaId
    || entry.draft.schemaId === entry.pageId);
  for (const expected of inventory.pages) {
    const page = report.pages.find(item => item.pageId === expected.pageId);
    check(`${expected.purpose}: published definition retains anonymous access`,
      page?.access.some(access => access.role === 'anonymous' && access.code === 0 && access.hasDefinition));
  }
  const ownPage = inventory.pages.find(page => page.purpose === 'query-own-requests').pageId;
  const createPage = inventory.pages.find(page => page.purpose === 'create-request').pageId;
  for (const role of ['A', 'B']) {
    check(`${role}: own-query page has menu entry`, report.moduleCatalogs[role].modules.some(menu => menu.pageCode === ownPage));
    check(`${role}: create-request page has menu entry`, report.moduleCatalogs[role].modules.some(menu => menu.pageCode === createPage));
    check(`${role}: authenticated own tasks query`, report.tasks[role].code === 0);
  }
  for (const role of ['U', 'O']) check(`${role}: no pilot menu candidates`,
    report.moduleCatalogs[role].code === 0 && report.moduleCatalogs[role].modules.length === 0);
  report.passed = report.checks.every(item => item.passed);
  const createPageMenuRoles = ['A', 'B'].filter(role => report.moduleCatalogs[role].modules.some(menu => menu.pageCode === createPage));
  report.preparation = { checksScope: 'Existing behavior and resource inventory, not P1 functional acceptance',
    createPageMenuRoles,
    assistantPublished: entry.access.some(access => access.code === 0 && access.hasDefinition),
    navigationSamplesComplete: report.passed && createPageMenuRoles.length === 2,
    nextStep: createPageMenuRoles.length === 2
      ? 'Begin P1 dynamic capability implementation; publish assistant after toolSetId migration.'
      : 'User configures the application request-page menu and intended role grants; publish assistant after P1 toolSetId migration.' };
  report.finalPagePolicy = 'Published definitions remain anonymous; assistant candidates use existing menus and current-user active tasks; OneTimePage requires login and creator ownership.';
  if (!report.passed) process.exitCode = 1;
} catch (error) {
  // Never serialize server payloads, cookies, login credentials or tokens.
  report.error = { name: error?.name ?? 'Error' };
  process.exitCode = 1;
}
const target = new URL('locode-platform-core/target/p0-readiness-preflight.json', root);
await mkdir(new URL('./', target), { recursive: true });
await writeFile(target, JSON.stringify(report, null, 2) + '\n');
console.log(JSON.stringify(report, null, 2));
