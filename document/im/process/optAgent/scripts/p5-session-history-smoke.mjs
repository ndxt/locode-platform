// Run from repository root. TestOnt01 fixtures only; no model or business API calls.
// --setup creates 22 empty conversations and a temporary published page.
// --verify checks paging and the original records; --cleanup removes owned fixtures.
import assert from 'node:assert/strict';
import { readFile, writeFile } from 'node:fs/promises';
import { randomUUID } from 'node:crypto';

const reportFile = 'locode-platform-core/target/p5-session-history.json';
const { token } = JSON.parse(await readFile(
  process.env.LOCODE_ACCEPTANCE_AUTH_FILE || 'locode-platform-core/target/p5-auth.json', 'utf8'));
const origin = process.env.LOCODE_ACCEPTANCE_ORIGIN || 'http://localhost:8890';
const headers = { 'content-type': 'application/json', 'x-auth-token': token };
const runtime = '/api/agent/runtime';
const java = '/apis/locode/im/agent/conversations';
const app = 'TestOnt01';
let report;
try { report = JSON.parse(await readFile(reportFile, 'utf8')); } catch {}
const save = () => writeFile(reportFile, JSON.stringify(report, null, 2));
async function call(path, method = 'GET', body, expected = 200) {
  const response = await fetch(origin + path, { method, headers, signal: AbortSignal.timeout(20000),
    ...(body === undefined ? {} : { body: JSON.stringify(body) }) });
  const payload = await response.json();
  assert.equal(response.status, expected, `Unexpected status for ${method} ${path}`);
  if (expected === 200 && 'code' in payload) assert.equal(payload.code, 0);
  return payload;
}
async function list() {
  const rows = [], cursors = new Set();
  let cursor;
  do {
    const result = await call(`${runtime}/sessions?applicationId=${app}${cursor ? '&cursor=' + encodeURIComponent(cursor) : ''}`);
    assert.ok(result.sessions.length <= 20);
    rows.push(...result.sessions);
    cursor = result.nextCursor;
    if (cursor) { assert.ok(!cursors.has(cursor)); cursors.add(cursor); }
  } while (cursor);
  assert.equal(new Set(rows.map(row => row.sessionId)).size, rows.length);
  return rows;
}
const baseline = rows => rows.map(item => ({ id: item.sessionId, updatedAt: item.updatedAt })).sort((a, b) => a.id.localeCompare(b.id));
const originals = rows => baseline(rows.filter(item => !report.sessions.includes(item.sessionId)));

if (process.argv.includes('--setup')) {
  assert.ok(!report || report.cleaned, 'Clean the previous checkpoint before setup.');
  report = { at: new Date().toISOString(), sessions: [], original: baseline(await list()), modelCalls: 0, businessWrites: 0 };
  await save();
  for (let index = 1; index <= 22; index++) {
    const session = await call(`${runtime}/sessions`, 'POST', { applicationId: app, profileId: 'default' });
    report.sessions.push(session.sessionId); await save();
    const stored = (await call(`${java}/${session.sessionId}`)).data;
    stored.state.session.title = `P5历史分页验收 ${String(index).padStart(2, '0')}`;
    await call(`${java}/${session.sessionId}`, 'PUT', { applicationId: app, revision: stored.revision, state: stored.state });
  }
  assert.equal((await list()).length, report.original.length + 22);
  report.originalPage = (await call('/apis/locode/page/info/definition/mu4w7smip6i4mi')).data;
  const page = structuredClone(report.originalPage.page);
  const bubble = page.body.children.flatMap(item => item.children ?? []).find(item => item.component === 'AgentBubble');
  assert.ok(bubble);
  Object.assign(bubble.props, { showConversationList: true, showHeader: true, fillContainer: false, width: 900, height: 620, conversationListCollapsible: false, conversationListWidth: 300 });
  report.pageId = randomUUID().replaceAll('-', ''); await save();
  await call('/apis/locode/page/info/draft?fileType=page', 'POST', { pageId: report.pageId, pageName: 'P5 会话分页临时验收', applicationId: app, topUnit: 'Toftxj8v', moduleId: 'TestOnt01_common', pageDefinition: JSON.stringify(page), dataStructure: JSON.stringify(report.originalPage.structure ?? {}) });
  const status = (await call('/apis/locode/page/info/publication-status?applicationId=' + app)).data.find(item => item.pageId === report.pageId);
  await call('/apis/locode/page/info/publish/' + report.pageId, 'POST', { expectedDraftDigest: status.draftDigest });
  report.published = true; await save();
  console.log(`${origin}/applications/#/app/${app}/page/${report.pageId}`);
} else if (process.argv.includes('--verify')) {
  const rows = await list();
  assert.deepEqual(originals(rows), report.original);
  assert.equal(rows.length, report.original.length + report.sessions.length);
  const first = await call(`${runtime}/sessions?applicationId=${app}`);
  assert.equal(first.sessions.length, 20);
  assert.ok(first.nextCursor);
  for (const item of first.sessions) {
    assert.ok(!('messages' in item)); assert.ok(!('state' in item));
  }
  await call(`${runtime}/sessions?applicationId=${app}&cursor=invalid`, 'GET', undefined, 400);
  const second = await call(`${runtime}/sessions?applicationId=${app}&cursor=${encodeURIComponent(first.nextCursor)}`);
  assert.equal(second.nextCursor, undefined);
  report.verified = { firstPage: first.sessions.length, secondPage: second.sessions.length, uniqueRecords: rows.length, originalsUnchanged: true };
  await save(); console.log(JSON.stringify(report.verified));
} else if (process.argv.includes('--cleanup')) {
  const rows = await list();
  for (const id of report.sessions.filter(id => rows.some(row => row.sessionId === id))) {
    const summary = await call(`${runtime}/sessions/${id}/summary`);
    assert.equal(summary.canDelete, true);
    await call(`${runtime}/sessions/${id}`, 'DELETE', { revision: summary.revision });
  }
  assert.deepEqual(baseline(await list()), report.original);
  if (report.pageId) await call('/apis/locode/page/info/recycle/' + report.pageId, 'POST');
  if (report.originalPage) assert.deepEqual((await call('/apis/locode/page/info/definition/mu4w7smip6i4mi')).data, report.originalPage);
  report.cleaned = true; await save(); console.log('Only test fixtures cleaned; original page and sessions unchanged.');
} else throw Error('Use --setup, --verify or --cleanup.');
