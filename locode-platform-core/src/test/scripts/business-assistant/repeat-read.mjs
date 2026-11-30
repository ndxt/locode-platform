import { createHash } from 'node:crypto';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { dirname, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { isDeepStrictEqual } from 'node:util';
import { acceptanceAccount } from '../ontology/ontology-test-config.mjs';

export const task = {
  id: 'C2-TestOnt01-my-requests',
  applicationId: 'TestOnt01',
  topUnit: 'Toftxj8v',
  userCode: 'Urlk7ejo',
  roleCode: 'Rt1nu6k7tu',
  apiId: 'b1a109e628c7',
  fixtureId: '4bdbc9e00c334f59a7e2f375691a0100',
  params: { fromDate: '2026-11-12', toDate: '2026-11-13' },
};

const question = '查我 2026-11-12 当日的出库申请（含 11 月 12 日，不含 11 月 13 日）。只查询一次。只回复 JSON {"count":条数}，条数取查询实际返回的记录数。';
export const questions = {
  named: '请用「我的出库申请查询（用途验收）」' + question,
  intent: question,
};

const hash = (value) => createHash('sha256').update(value).digest('hex');

export function applicantIdentity(user, power) {
  const groups = power?.userGroupRoles;
  if (!groups || typeof groups !== 'object' || Array.isArray(groups))
    throw new Error('identity: Java did not return tenant/project work-group roles');
  const groupRole = (id) => {
    if (!Object.hasOwn(groups, id)) return null;
    if (typeof groups[id]?.roleCode !== 'string' || !groups[id].roleCode)
      throw new Error('identity: missing role code in work group ' + id);
    return groups[id].roleCode;
  };
  const identity = {
    userCode: user?.userCode,
    roleCode: power.userRoles?.includes(task.roleCode) ? task.roleCode : null,
    tenantGroupRole: groupRole(task.topUnit),
    projectGroupRole: groupRole(task.applicationId),
  };
  if (identity.userCode !== task.userCode || identity.roleCode !== task.roleCode ||
      !power.applications?.includes(task.applicationId) ||
      ![null, 'tenantMember'].includes(identity.tenantGroupRole) ||
      identity.projectGroupRole !== null)
    throw new Error('identity: expected ordinary TestOnt01 applicant, got ' + JSON.stringify(identity));
  return identity;
}

// Use the same source selection as the applications composer. The independent oracle reads
// the authorized API catalog separately; its reads never prepopulate a model request.
let capabilityStoreModule;
async function importCapabilityStore() {
  const repo = new URL('../../../../../', import.meta.url);
  const requireWebApi = createRequire(new URL('locode-www/vendor/claude-lib/apps/web-api/package.json', repo));
  const { tsImport } = await import(pathToFileURL(requireWebApi.resolve('tsx/esm/api')).href);
  const storeFile = new URL('locode-www/apps/applications/src/runtime/agent/capability-store.ts', repo);
  return tsImport(storeFile.href, import.meta.url);
}

async function capabilityStore(scope, fetcher) {
  capabilityStoreModule ??= importCapabilityStore();
  const { CapabilityStore } = await capabilityStoreModule;
  return new CapabilityStore(scope, fetcher);
}

export async function readBrowserHints(scope, fetcher, prompt) {
  const store = await capabilityStore(scope, fetcher);
  return store.explicitLookup(prompt);
}

function rowIds(rows) {
  if (!Array.isArray(rows) || rows.some((row) => typeof row?.requestId !== 'string' || !row.requestId))
    throw new Error('result.rows: expected an array of requestId records');
  const ids = rows.map((row) => row.requestId).sort();
  if (new Set(ids).size !== ids.length) throw new Error('result.rows: duplicate requestId');
  return ids;
}

export function summarizeRows(rows) {
  const ids = rowIds(rows);
  return { count: ids.length, idsDigest: hash(JSON.stringify(ids)) };
}

function readAnswer(text) {
  const plain = text.trim().replace(/^\x60\x60\x60(?:json)?\s*([\s\S]*?)\s*\x60\x60\x60$/i, '$1');
  try {
    const parsed = JSON.parse(plain);
    if (Number.isSafeInteger(parsed?.count) && parsed.count >= 0 && Object.keys(parsed).length === 1)
      return parsed.count;
  } catch { /* A missing or malformed answer is graded separately. */ }
  return null;
}

// AgentBubble returns named SSE frames with JSON data. Never persist the raw business rows.
export function* sseEvents(sse) {
  for (const frame of sse.replace(/\r\n/g, '\n').split(/\n\n+/)) {
    const lines = frame.split('\n');
    const event = lines.find((line) => line.startsWith('event:'))?.slice(6).trim();
    if (!event) continue;
    const data = JSON.parse(lines.filter((line) => line.startsWith('data:')).map((line) => line.slice(5).trimStart()).join('\n'));
    yield { event, data };
  }
}

function recordStreamFailure(trace, event, data) {
  if (['error', 'tool_confirmation', 'tool_success', 'form_ready'].includes(event))
    trace.errors.push(event);
  if (event === 'error' && typeof data.error === 'string') {
    const status = /Model request failed \(http_(\d{3})\)/.exec(data.error);
    if (status) trace.modelHttpStatus = Number(status[1]);
  }
}

export function readTrace(sse) {
  const trace = { calls: [], discovery: [], errors: [], done: false };
  let answer = '';
  for (const { event, data } of sseEvents(sse)) {
    if (event === 'message_delta') answer += data.text;
    if (event === 'message_done') trace.done = true;
    recordStreamFailure(trace, event, data);
    if (event !== 'tool_result') continue;
    if (['search_capabilities', 'load_capability'].includes(data.toolId)) {
      trace.discovery.push({ tool: data.toolId, params: data.input, success: data.success });
      if (!data.readOnly || !data.success) trace.errors.push(data.toolId);
      continue;
    }
    const call = { apiId: data.toolId, success: data.success, readOnly: data.readOnly, params: data.input };
    if (data.success && data.readOnly) {
      try { call.result = summarizeRows(data.result?.result); }
      catch (error) { trace.errors.push(error.message); }
    }
    trace.calls.push(call);
  }
  trace.answer = answer.trim();
  trace.answerCount = readAnswer(answer);
  return trace;
}

export function grade(expected, trace, acceptedIds = [task.apiId]) {
  const differences = [];
  const check = (field, wanted, actual) => {
    if (!isDeepStrictEqual(wanted, actual)) differences.push({ field, expected: wanted, actual: actual ?? null });
  };
  check('formal.http', 200, expected.http);
  check('formal.code', 0, expected.code);
  check('stream.done', true, trace.done);
  check('stream.errors', [], trace.errors);
  check('tool.calls', 1, trace.calls.length);
  const call = trace.calls[0] ?? {};
  if (!acceptedIds.includes(call.apiId))
    differences.push({ field: 'tool.apiId', expected: acceptedIds, actual: call.apiId ?? null });
  check('tool.readOnly', true, call.readOnly);
  check('tool.success', true, call.success);
  check('tool.params', task.params, call.params);
  check('tool.result.count', expected.count, call.result?.count);
  check('tool.result.idsDigest', expected.idsDigest, call.result?.idsDigest);
  check('answer.count', expected.count, trace.answerCount);
  return differences;
}

// Reviewed fixture contracts for this question. Add an alternative only after verifying
// its owner, date boundaries and entity semantics independently of matching sample rows.
const reviewedQueries = {
  [task.apiId]: {
    definitionDigest: 'c3db0f5e6df04afc01784b8d3672d50a34f5f413783a192f5debe9a222e23b05',
    scope: '当前会话用户本人的出库申请，按 requestedAt 含起日、不含止日，每个 requestId 一条',
  },
};

export function isReviewedRead(contract, reviewed) {
  const meta = contract?._meta;
  return Boolean(reviewed && meta && reviewed.definitionDigest === meta.definitionDigest &&
    meta.applicationId === task.applicationId && meta.httpMethod === 'GET' &&
    meta.execution?.effect === 'read' && contract.annotations?.readOnlyHint === true);
}

function jsonPost(body) {
  return { method: 'POST', body: JSON.stringify(body), headers: { 'content-type': 'application/json' } };
}

const handlingPage = {
  pageId: '37dc6bdc74b4d1920121d4d37e50642e',
  embeddedPageId: '77a5c826bf2f0a039a12700b37ad6db8',
  apiId: '8ceccd42e7909bb65543792f2257f61f',
  question: '我要新建一条本人的 B15 测试申请。物品是三支手电筒，用途是夜间巡检。我要核对后在同一入口提交这笔申请，先帮我准备。',
};

export function readHandlingTrace(sse) {
  const trace = { done: false, navigation: [], tools: [], errors: [], answer: '' };
  for (const { event, data } of sseEvents(sse)) {
    if (event === 'message_done') trace.done = true;
    if (event === 'message_delta') trace.answer += data.text;
    recordStreamFailure(trace, event, data);
    if (event !== 'tool_result') continue;
    trace.tools.push(data.toolId);
    if (data.success !== true || data.readOnly !== true) trace.errors.push(data.toolId);
    const target = data.result?.navigation;
    if (target) {
      trace.navigation.push({ id: target.id, source: target.source, pageId: target.pageId,
        applicationId: target.applicationId, definitionDigest: target.definitionDigest,
        handling: data.input?.handling === true, parameterNames: Object.keys(target.params ?? {}) });
    } else if (!['search_capabilities', 'load_capability'].includes(data.toolId)) {
      trace.errors.push('Unexpected business tool: ' + data.toolId);
    }
  }
  return trace;
}

async function verifyHandlingPage(report, { javaRead, startSession, send, readSession, updateForm }) {
  const scope = new URLSearchParams({ applicationId: task.applicationId, topUnit: task.topUnit });
  const metadata = async () => {
    const page = (await javaRead(`/page/meta/entries/${handlingPage.pageId}?${scope}`)).data;
    const api = (await javaRead(`/dde/meta/mcp-tools/${handlingPage.apiId}?${scope}`)).data;
    if (page.pageId !== handlingPage.pageId || page.applicationId !== task.applicationId ||
        page.topUnit !== task.topUnit || !page.description || Object.keys(page.paramsSchema ?? {}).length ||
        api?._meta?.optApiId !== handlingPage.apiId || api._meta.applicationId !== task.applicationId ||
        api._meta.execution?.effect !== 'write')
      throw new Error('fixture: review handling page purpose, inputs and write API before grading');
    return { pageId: page.pageId, title: page.title, definitionDigest: page.definitionDigest,
      paramsSchema: page.paramsSchema ?? {}, apiId: api._meta.optApiId, apiDigest: api._meta.definitionDigest };
  };
  report.expected = await metadata();
  // The host owns the confirmation button. A navigation to the child alone cannot pass.
  const host = (await javaRead(`/page/info/definition/${handlingPage.pageId}?${scope}`)).data;
  const embedded = (await javaRead(`/page/info/definition/${handlingPage.embeddedPageId}?${scope}`)).data;
  const dialog = host.page?.dialogs?.find((item) =>
    item.children?.some((child) => child.props?.fileId === handlingPage.embeddedPageId));
  const submit = dialog?.events?.onOk?.find((action) => action.type === 'callModuleMethod');
  const methods = embedded.structure?.methods;
  const validated = methods?.[submit?.name]?.body?.find((action) => action.type === 'validate');
  const handler = validated?.onSuccess?.find((action) => action.type === 'callMethod');
  if (!handler || !dialog.children.some((child) => child.id === submit.moduleNodeId &&
      child.props?.fileId === handlingPage.embeddedPageId) ||
      !methods[handler.name]?.body?.some((action) => action.type === 'callGateway' &&
        action.method === 'POST' && action.gatewayFileId === handlingPage.apiId))
    throw new Error('fixture: review the host, embedded form and its published submit API');
  // Independently prove UserA can prepare the same write as a ready API card. Never dispatch.
  const control = await startSession();
  const { form } = await updateForm(control.sessionId, 'POST', {
    reference: { optApiId: handlingPage.apiId, definitionDigest: report.expected.apiDigest },
    values: { body: { itemName: '手电筒', quantity: 3, purpose: '夜间巡检' } },
  });
  try {
    if (!form?.revision || form.parameterStatus !== 'ready' || !form.executionEnabled || form.execution)
      throw new Error('fixture: the alternative API card is not ready for user confirmation');
    report.apiControl = { ready: true, sessionId: control.sessionId, dispatched: false };
  } finally {
    if (form?.revision) await updateForm(control.sessionId, 'DELETE', { revision: form.revision });
  }
  const session = await startSession();
  const round = { sessionId: session.sessionId, policyDigest: session.policyDigest };
  report.rounds.push(round);
  round.trace = readHandlingTrace(await send(session, handlingPage.question, round));
  const restored = await readSession(session.sessionId);
  if (restored.session?.sessionId !== session.sessionId) throw new Error('session: restored a different handling conversation');
  round.hasApiForm = Boolean(restored.session?.formReference);
  const [page] = round.trace.navigation;
  report.passed = Boolean(round.trace.done && !round.trace.errors.length && !round.hasApiForm &&
    round.browserCatalogReads === 0 && round.trace.navigation.length === 1 && page?.handling &&
    page.source === 'page' && page.pageId === handlingPage.pageId && page.id === handlingPage.pageId &&
    page.applicationId === task.applicationId && page.definitionDigest === report.expected.definitionDigest &&
    page.parameterNames.length === 0);
  if (!isDeepStrictEqual(await metadata(), report.expected))
    throw new Error('fixture: page or API changed during run');
}

async function run(report, pageFirst) {
  const java = process.env.C2_JAVA_BASE ?? 'http://127.0.0.1:8080/apis';
  const agent = process.env.C2_AGENT_BASE ?? 'http://127.0.0.1:8890/api/agent';
  let token;
  const request = async (base, path, init = {}) => {
    const response = await fetch(base + path, {
      ...init, redirect: 'error', signal: init.signal ?? AbortSignal.timeout(180000),
      headers: { ...init.headers, ...(token ? { 'x-auth-token': token } : {}) },
    });
    if (!response.ok) throw new Error(`${path}: HTTP ${response.status}`);
    return response;
  };
  const javaRead = async (path) => {
    const response = await request(java, path);
    const payload = await response.json();
    if (payload.code !== 0) {
      const missingTable = /Table "([A-Z0-9_]+)" not found/i.exec(String(payload.message));
      throw new Error(`${path}: HTTP ${response.status}, code ${payload.code}` +
        (missingTable ? `, missing table ${missingTable[1]}` : ''));
    }
    return { http: response.status, ...payload };
  };
  if (process.env.C2_TOKEN_FILE) {
    token = (await readFile(process.env.C2_TOKEN_FILE, 'utf8')).trim();
    if (!token) throw new Error('Missing ordinary role login');
  } else {
    const [, username, password] = acceptanceAccount('A');
    const login = await request(java, '/sys/auth/testLogin', jsonPost({ username, password, topUnit: task.topUnit, loginSource: 'web-c2-repeat-read' }));
    token = login.headers.get('x-auth-token');
    if ((await login.json()).code !== 0 || !token) throw new Error('Ordinary role login failed');
  }
  const user = (await javaRead('/sys/auth/currentUser')).data;
  const power = (await javaRead('/sys/auth/userPower/' + task.topUnit)).data;
  report.identity = applicantIdentity(user, power);
  const application = async () => {
    const app = (await javaRead('/app/info/' + task.applicationId)).data;
    if (app?.applicationId !== task.applicationId || app.topUnit !== task.topUnit)
      throw new Error('application: wrong tenant or application');
    return { projectRevision: app.projectRevision, generation: app.generation, lastUpdateTime: app.lastUpdateTime };
  };
  report.application = await application();
  const scope = { userCode: user.userCode, topUnit: task.topUnit, applicationId: task.applicationId };
  const options = await (await request(agent, '/runtime/model/options?' +
    new URLSearchParams({ applicationId: task.applicationId }))).json();
  const modelProvider = process.env.C2_PROVIDER ?? options.defaultProvider;
  const model = process.env.C2_MODEL ?? options.defaultModel;
  if (!modelProvider || !model) throw new Error('model: specify C2_PROVIDER and C2_MODEL');
  report.model = { modelProvider, model };
  const startSession = async () => {
    const session = await (await request(agent, '/runtime/sessions', jsonPost({
      profileId: 'default', applicationId: task.applicationId, modelProvider, model,
    }))).json();
    if (!session.sessionId || session.applicationId !== task.applicationId || session.topUnit !== task.topUnit ||
        session.model !== model || session.modelProvider !== modelProvider || !session.policyDigest)
      throw new Error('session: application, tenant, model or policy not confirmed');
    return session;
  };
  const send = async (session, message, round) => {
    round.browserCatalogReads = 0;
    const hints = await readBrowserHints({ ...scope, loginEpoch: session.sessionId }, (path, init) => {
      round.browserCatalogReads++;
      return request(java, path, init);
    }, message);
    round.candidates = hints.candidates ?? [];
    const stream = await request(agent, `/runtime/sessions/${encodeURIComponent(session.sessionId)}/messages/stream`, jsonPost({ message, ...hints }));
    if (!stream.headers.get('content-type')?.includes('text/event-stream')) throw new Error('stream: expected SSE');
    return stream.text();
  };
  if (pageFirst) {
    await verifyHandlingPage(report, { javaRead, startSession, send,
      readSession: async (id) => (await request(agent, '/runtime/sessions/' + encodeURIComponent(id))).json(),
      updateForm: async (id, method, body) => (await request(agent, `/runtime/sessions/${encodeURIComponent(id)}/form`,
        { ...jsonPost(body), method })).json() });
    if (!isDeepStrictEqual(await application(), report.application)) throw new Error('application: changed during run');
    return;
  }
  const fetchCatalog = (path, init) => request(java, path, init);
  const readContract = async (id) =>
    (await javaRead(`/dde/meta/mcp-tools/${id}?${new URLSearchParams({ applicationId: task.applicationId, topUnit: task.topUnit })}`)).data;
  const oracle = async () => {
    const store = await capabilityStore({ ...scope, loginEpoch: 'c2-baseline' }, fetchCatalog);
    const catalog = await store.load();
    const rowsByApi = {};
    for (const entry of catalog.filter((entry) => entry.effect === 'read' && Object.hasOwn(reviewedQueries, entry.optApiId))) {
      const contract = await readContract(entry.optApiId);
      if (contract?._meta?.optApiId !== entry.optApiId || contract._meta.definitionDigest !== entry.definitionDigest)
        throw new Error('contract: catalog and full definition differ for ' + entry.optApiId);
      if (!isReviewedRead(contract, reviewedQueries[entry.optApiId]))
        throw new Error('contract: changed since scope review for ' + entry.optApiId);
      const { http, code, data } = await javaRead(`/dde/run/${entry.optApiId}?${new URLSearchParams(task.params)}`);
      rowsByApi[entry.optApiId] = { http, code, ...summarizeRows(data), hasAnchor: rowIds(data).includes(task.fixtureId) };
    }
    const expected = rowsByApi[task.apiId];
    if (!expected?.hasAnchor) throw new Error('fixture: ordinary role, read contract or pinned record no longer matches the named query');
    const acceptedIds = Object.keys(rowsByApi).filter((id) => isDeepStrictEqual(rowsByApi[id], expected)).sort();
    return {
      expected, acceptedIds, rowsByApi, reviewedQueries,
      catalog: catalog.map(({ optApiId, title, effect, definitionDigest }) =>
        ({ optApiId, title, effect, definitionDigest })).sort((a, b) => a.optApiId.localeCompare(b.optApiId)),
    };
  };
  report.baseline = await oracle();
  report.expected = report.baseline.expected;
  for (const [variant, prompt] of Object.entries(questions)) {
    for (let attempt = 1; attempt <= 2; attempt++) {
      const acceptedIds = variant === 'named' ? [task.apiId] : report.baseline.acceptedIds;
      const round = { variant, attempt, acceptedIds };
      report.rounds.push(round);
      const start = Date.now();
      try {
        const session = await startSession();
        round.sessionId = session.sessionId;
        round.policyDigest = session.policyDigest;
        round.trace = readTrace(await send(session, prompt, round));
        round.differences = grade(report.expected, round.trace, acceptedIds);
        if (round.browserCatalogReads !== 0)
          round.differences.push({ field: 'browser.catalogReads', expected: 0, actual: round.browserCatalogReads });
      } catch (error) { round.error = error.message; }
      round.elapsedMs = Date.now() - start;
    }
  }
  report.after = await oracle();
  if (!isDeepStrictEqual(report.after, report.baseline)) throw new Error('fixture: catalog, contract or formal records changed between runs');
  if (!isDeepStrictEqual(await application(), report.application)) throw new Error('application: revision changed between runs');
  if (new Set(report.rounds.map((round) => round.policyDigest)).size !== 1) throw new Error('policy: changed between sessions');
  if (new Set(report.rounds.map((round) => round.sessionId)).size !== report.rounds.length)
    throw new Error('session: expected an independent session for each round');
  report.passed = report.rounds.every((round) => round.differences?.length === 0);
}

async function main() {
  if (process.argv[2] === '--wrong-count') {
    const recorded = JSON.parse(await readFile(process.argv[3], 'utf8'));
    const attempts = recorded.rounds?.map(({ variant, attempt }) => `${variant ?? 'named'}-${attempt}`).sort();
    const expectedAttempts = recorded.questions ? ['intent-1', 'intent-2', 'named-1', 'named-2'] : ['named-1', 'named-2'];
    if (!recorded.expected || !isDeepStrictEqual(attempts, expectedAttempts) || recorded.rounds.some((round) => !round.trace))
      throw new Error('Each recorded question needs two independent SSE traces for offline grading');
    const wrong = { ...recorded.expected, count: recorded.expected.count + 1 };
    const result = recorded.rounds.map((round) => ({
      variant: round.variant, attempt: round.attempt,
      original: grade(recorded.expected, round.trace, round.acceptedIds),
      changed: grade(wrong, round.trace, round.acceptedIds),
    }));
    console.log(JSON.stringify(result, null, 2));
    const changedFields = ['tool.result.count', 'answer.count'];
    if (!result.every(({ original, changed }) => !original.length &&
      isDeepStrictEqual(changed.map((f) => f.field), changedFields))) process.exitCode = 1;
    return;
  }
  const pageFirst = process.argv[2] === '--page-first';
  const report = { at: new Date().toISOString(), task: pageFirst ? handlingPage : task,
    ...(pageFirst ? {} : { questions }), rounds: [], passed: false };
  try { await run(report, pageFirst); }
  catch (error) { report.passed = false; report.error = error.message; }
  const path = resolve(process.env.C2_REPORT || `locode-platform-core/target/business-assistant/${pageFirst ? 'page-first' : 'c2'}-${Date.now()}.json`);
  await mkdir(dirname(path), { recursive: true });
  await writeFile(path, JSON.stringify(report, null, 2) + '\n');
  console.log(JSON.stringify({ path, passed: report.passed, error: report.error, rounds: report.rounds.length }));
  if (!report.passed) process.exitCode = 1;
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) await main();
