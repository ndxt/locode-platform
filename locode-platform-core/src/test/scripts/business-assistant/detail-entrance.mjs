import assert from 'node:assert/strict';
import { readFile, writeFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { acceptanceAccount } from '../ontology/ontology-test-config.mjs';
import { applicantIdentity, sseEvents, task } from './repeat-read.mjs';

const { chromium, expect } = createRequire(
  new URL('../../../../../locode-www/apps/preview/package.json', import.meta.url),
)('@playwright/test');
const portal = process.env.ENTRANCE_PORTAL ?? 'http://127.0.0.1:8890';
const java = process.env.C2_JAVA_BASE ?? 'http://127.0.0.1:8080/apis';
const pageId = '89cf8e132eedeacdc8d7c5c6f178d33d';
const listApi = '6ee970ec815ef310114b71';
const detailApi = 'd6f05a9de92ef7e83de493';
const original = '帮我找到「领用申请详情」的入口。我只想看看这个页面，不用办理。';
const prompts = [
  original, original, original,
  '我想查看领用申请详情，帮我打开这个页面的入口。',
  '领用申请详情页从哪里进？我只是查看。',
];
const report = { at: new Date().toISOString(), applicationId: task.applicationId, pageId, listApi, detailApi, rounds: [] };

async function authenticate() {
  if (process.env.C2_TOKEN_FILE) return (await readFile(process.env.C2_TOKEN_FILE, 'utf8')).trim();
  const [, username, password] = acceptanceAccount('A');
  const response = await fetch(java + '/sys/auth/testLogin', {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ username, password, loginSource: 'web-detail-entrance-test', topUnit: task.topUnit }),
  });
  assert.equal((await response.json()).code, 0, 'test login');
  const token = response.headers.get('x-auth-token');
  assert.ok(token, 'application login token');
  return token;
}

async function checkRound(browser, token, prompt, expected, round) {
  const context = await browser.newContext({ locale: 'zh-CN', viewport: { width: 1500, height: 1000 } });
  try {
    await context.addInitScript(({ portal, token, topUnit }) => {
      if (location.origin === portal && !localStorage.getItem('locode2_store')) {
        localStorage.setItem('locode2_store', JSON.stringify({ accessToken: token, topUnit }));
      }
    }, { portal: new URL(portal).origin, token, topUnit: task.topUnit });
    // Chromium may release completed short event streams before the network inspector reads them.
    // Observe a clone in the consuming page without changing the application's response.
    await context.addInitScript(() => {
      const originalFetch = window.fetch;
      window.fetch = async function (...args) {
        const response = await originalFetch.apply(this, args);
        if (new URL(response.url).pathname.endsWith('/messages/stream')) {
          window.__entranceStream = response.clone().text();
        }
        return response;
      };
    });
    const page = await context.newPage();
    const reads = [];
    const writes = [];
    page.on('request', (request) => {
      const url = new URL(request.url());
      if (url.pathname.includes('/dde/run/')) {
        const event = { id: url.pathname.split('/').at(-1), method: request.method(), key: url.searchParams.get('id') };
        if (request.method() === 'GET') reads.push(event);
        else if (!['OPTIONS', 'HEAD'].includes(request.method())) writes.push(event);
      }
      if (url.pathname.endsWith('/form/submit')) writes.push({ id: 'submit', method: request.method() });
    });
    round.reads = reads;
    round.writes = writes;
    await page.goto(portal + '/applications/' + task.applicationId + '/app', { waitUntil: 'domcontentloaded' });
    const chat = page.getByRole('complementary', { name: '业务助手' });
    const workspace = page.getByRole('region', { name: '业务工作区' });
    const newChat = chat.getByRole('button', { name: '新会话' });
    await expect(newChat).toBeEnabled({ timeout: 60_000 });
    await newChat.click();
    const composer = chat.getByPlaceholder('输入问题，Shift + Enter 换行');
    await expect(composer).toBeEnabled({ timeout: 30_000 });
    const sessionResponse = page.waitForResponse((r) =>
      r.request().method() === 'POST' && new URL(r.url()).pathname.endsWith('/runtime/sessions'));
    const streamResponse = page.waitForResponse((r) => new URL(r.url()).pathname.endsWith('/messages/stream'), { timeout: 120_000 });
    // A failed session creation does not send a message. Allow both network observers to unwind on close.
    streamResponse.catch(() => {});
    await composer.fill(prompt);
    await composer.press('Enter');
    const session = await (await sessionResponse).json();
    assert.equal(session.applicationId, task.applicationId);
    assert.equal(session.topUnit, task.topUnit);
    assert.equal(session.model, report.model.defaultModel);
    assert.equal(session.modelProvider, report.model.defaultProvider);
    assert.ok(session.sessionId);
    round.sessionId = session.sessionId;
    const stream = await streamResponse;
    assert.equal(stream.status(), 200);
    await page.waitForFunction(() => window.__entranceStream !== undefined);
    const events = [...sseEvents(await page.evaluate(() => window.__entranceStream))];
    round.done = events.some(({ event }) => event === 'message_done');
    assert(round.done, 'incomplete answer');
    const answer = events.filter(({ event }) => event === 'message_delta').map(({ data }) => data.text).join('');
    round.matchesDirectReply = answer.trim() === '请使用下方的页面入口卡。有必填项时，填好后即可打开。';
    const results = events.filter(({ event }) => event === 'tool_result').map(({ data }) => data);
    round.tools = results.map((r) => ({
      id: r.toolId, success: r.success,
      ...(r.input?.keyword ? { keyword: r.input.keyword } : {}),
      ...(r.result?.tools ? { loaded: r.result.tools.map((t) => t.id) } : {}),
    }));
    round.formCards = events.filter(({ event }) => event === 'form_ready').length;
    assert.equal(round.formCards, 0, 'no business form');
    assert(!events.some(({ event }) => ['error', 'message_error', 'tool_confirmation', 'tool_success'].includes(event)),
      'failed stream, confirmation, or business execution');
    assert(results.every((r) => r.success && r.readOnly), 'failed or mutating assistant tool');
    assert(results.every((r) => r.result?.navigation || ['search_capabilities', 'load_capability'].includes(r.toolId)),
      'looking up an entrance must not query or prepare business data');
    const issued = results.filter((r) => r.result?.navigation);
    round.handling = issued.some((r) => r.input?.handling === true);
    assert.equal(round.handling, false, 'view-only entrance');
    const navigation = issued.map((r) => r.result.navigation);
    assert.equal(navigation.length, 1, 'one confirmed navigation card');
    assert.equal(navigation[0].pageId, pageId);
    assert.equal(navigation[0].source, 'page');
    assert(!navigation[0].pageAction, 'ordinary navigation');
    assert(navigation[0].inputSchema?.required?.includes('id'), 'required applicant key');
    round.navigationId = navigation[0].navigationId;
    assert.ok(typeof round.navigationId === 'string' && round.navigationId.length > 0);
    assert(!navigation[0].parameterValues?.id, 'model left the id for the user');
    const key = chat.getByRole('textbox', { name: 'id', exact: true });
    const open = chat.getByRole('button', { name: /打开页面.*领用申请详情/ });
    await expect(key).toHaveValue('');
    await expect(open).toBeDisabled();
    assert.equal(reads.filter((r) => r.id === detailApi).length, 0, 'no automatic detail read');
    await key.fill(expected.id);
    await expect(open).toBeEnabled();
    const detailResponse = page.waitForResponse((response) =>
      new URL(response.url()).pathname.endsWith('/dde/run/' + detailApi));
    const resolveResponse = page.waitForResponse((response) =>
      response.request().method() === 'POST' &&
      new URL(response.url()).pathname.endsWith('/sessions/' + session.sessionId + '/navigation'));
    detailResponse.catch(() => {});
    resolveResponse.catch(() => {});
    await open.click();
    const resolved = await resolveResponse;
    assert.equal(resolved.status(), 200);
    const submitted = resolved.request().postDataJSON();
    assert.equal(submitted.navigationId, navigation[0].navigationId);
    assert.deepEqual(submitted.params, { id: expected.id });
    const target = await resolved.json();
    assert.equal(target.pageId, pageId);
    assert.equal(target.params.id, expected.id);
    round.resolvedPageId = target.pageId;
    const reply = await detailResponse;
    assert.equal(reply.status(), 200);
    const payload = await reply.json();
    assert.equal(payload.code, 0);
    for (const field of ['id', 'requestNo', 'itemName', 'quantity', 'purpose', 'status']) {
      assert.equal(payload.data?.[field], expected[field], 'detail returned by page: ' + field);
    }
    await expect(workspace).toContainText(expected.requestNo, { timeout: 15_000 });
    await expect(workspace).toContainText(expected.itemName);
    await expect(workspace).toContainText(expected.purpose);
    assert.deepEqual(reads.filter((r) => r.id === detailApi), [{ id: detailApi, method: 'GET', key: expected.id }]);
    assert.deepEqual(writes, []);
    round.verifiedFields = ['id', 'requestNo', 'itemName', 'quantity', 'purpose', 'status'];
    round.visibleFields = ['requestNo', 'itemName', 'purpose'];
    round.passed = true;
  } finally {
    await context.close();
  }
}

async function main() {
  const token = await authenticate();
  const headers = { 'x-auth-token': token };
  let browser;
  try {
    const read = async (path) => {
      const r = await fetch(java + path, { headers });
      assert.equal(r.status, 200, path);
      const json = await r.json();
      assert.equal(json.code, 0, path);
      return json.data;
    };
    report.identity = applicantIdentity(await read('/sys/auth/currentUser'), await read('/sys/auth/userPower/' + task.topUnit));
    const scope = new URLSearchParams({ applicationId: task.applicationId, topUnit: task.topUnit });
    const definition = await read('/page/info/definition/' + pageId + '?' + scope);
    assert.equal(definition.page.paramsSchema.id.required, true);
    assert.equal(definition.page.paramsSchema.id.kind, 'string');
    assert(definition.structure.methods.fetchDetail.body.some((step) => step.gatewayFileId === detailApi));
    for (const id of [listApi, detailApi]) {
      const published = await read('/dde/meta/mcp-tools/' + id + '?' + scope);
      assert.equal(published._meta.execution.effect, 'read', id);
    }
    const options = await fetch(portal + '/api/agent/runtime/model/options?applicationId=' + task.applicationId, { headers });
    assert.equal(options.status, 200);
    const { defaultProvider, defaultModel } = await options.json();
    report.model = { defaultProvider, defaultModel };
    const list = await read('/dde/run/' + listApi + '?pageNo=1&pageSize=100');
    const fixtures = list.objList.filter((r) =>
      r.applicantId === task.userCode && r.requestNo?.startsWith('AI_TEST_') && r.purpose && r.itemName);
    const first = fixtures[0];
    const second = fixtures.find((r) => r.id !== first.id && r.itemName !== first.itemName);
    assert(first && second, 'two independently identifiable applicant test rows required');
    const expected = [];
    for (const row of [first, second]) {
      const detail = await read('/dde/run/' + detailApi + '?' + new URLSearchParams({ id: row.id }));
      assert.equal(detail.id, row.id);
      assert.equal(detail.requestNo, row.requestNo);
      assert.equal(detail.applicantId, task.userCode);
      expected.push(detail);
    }
    report.fixtureIds = expected.map((r) => r.id);
    browser = await chromium.launch({ headless: true });
    let questions = prompts;
    if (process.argv.includes('--baseline')) questions = [original];
    if (process.argv.includes('--paraphrase')) questions = ['领用申请详情页面在哪里可以打开？'];
    for (const [i, prompt] of questions.entries()) {
      const row = expected[i % expected.length];
      const round = { prompt, id: row.id, passed: false };
      report.rounds.push(round);
      try {
        await checkRound(browser, token, prompt, row, round);
      } catch (e) {
        round.error = String(e.message).split('\n').filter(Boolean).slice(0, 3).join(' ').slice(0, 450);
      }
      console.log(JSON.stringify({ round: i + 1, passed: round.passed, error: round.error }));
    }
    assert.equal(new Set(report.rounds.map((r) => r.sessionId)).size, questions.length, 'independent sessions');
    assert(report.rounds.every((r) => r.passed), 'failed entrance rounds');
  } finally {
    await browser?.close();
    if (!process.env.C2_TOKEN_FILE) await fetch(java + '/sys/auth/logout', { method: 'POST', headers });
    if (process.env.ENTRANCE_REPORT) await writeFile(process.env.ENTRANCE_REPORT, JSON.stringify(report, null, 2), { mode: 0o600 });
  }
}

await main();
