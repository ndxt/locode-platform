// BA05. BA05_TOKEN_FILE must contain an active codefan session. BA05_REPORT is an optional JSON evidence path.
import assert from 'node:assert/strict';
import { readFile, writeFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { sseEvents } from './repeat-read.mjs';

const portal = process.env.BA05_PORTAL ?? 'http://127.0.0.1:8890';
const java = process.env.C2_JAVA_BASE ?? 'http://127.0.0.1:8080/apis';
const applicationId = 'Pkxk4hh1';
const topUnit = 'Tudaelci';
const pageId = 'f0e9303fc51f5c5ef9de8a';
const unitCode = 'DAXX_Cbg';
const amount = '293f84f2c344cba7f3b7e6';
const month = 'de6163926db40ebd516fb8';
const questions = [
  '帮我找张报表，看开发一部 2026 年的项目金额并告诉我总额。',
  '在当前报表保留开发一部，只把年份换成 2025 年，告诉我总额。',
];
const scope = new URLSearchParams({ applicationId, topUnit });
const report = { startedAt: new Date().toISOString(), applicationId, topUnit, pageId, turns: [] };
const { chromium, expect } = createRequire(new URL(
  '../../../../../locode-www/apps/preview/package.json', import.meta.url,
))('@playwright/test');

async function saveEvidence() {
  if (process.env.BA05_REPORT)
    await writeFile(process.env.BA05_REPORT, JSON.stringify(report, null, 2), { mode: 0o600 });
}

function groupsOf(result) {
  assert(Array.isArray(result?.groups) && result.groups.length > 0, 'missing amount groups');
  const groups = result.groups.map((row) => {
    assert.equal(row.ownUnitCode, unitCode);
    assert(Number.isFinite(row.moneysum));
    return { probability: row.successProbability, yuan: row.moneysum };
  }).sort((a, b) => Number(a.probability) - Number(b.probability));
  assert.equal(new Set(groups.map((row) => row.probability)).size, groups.length);
  const groupSum = groups.reduce((sum, group) => sum + Math.round(group.yuan * 100), 0) / 100;
  assert.equal(groupSum, result.total, 'group sum and published scalar');
  return { groups, total: result.total };
}

function observeBrowser({ origin, token, topUnit }) {
  if (location.origin !== origin) return;
  if (!localStorage.getItem('locode2_store'))
    localStorage.setItem('locode2_store', JSON.stringify({ accessToken: token, topUnit }));
  window.ba05Streams = [];
  const original = window.fetch;
  window.fetch = async function (...args) {
    const response = await original.apply(this, args);
    if (new URL(response.url).pathname.endsWith('/messages/stream'))
      window.ba05Streams.push(response.clone().text());
    return response;
  };
}

async function ask(page, composer, question, turn) {
  const index = await page.evaluate(() => window.ba05Streams.length);
  await expect(composer).toBeEnabled();
  await composer.fill(question);
  const [response] = await Promise.all([
    page.waitForResponse((r) => new URL(r.url()).pathname.endsWith('/messages/stream'), { timeout: 60000 }),
    composer.press('Enter'),
  ]);
  turn.session = new URL(response.url()).pathname.split('/').at(-3);
  const input = response.request().postDataJSON();
  assert.equal(input.message, question);
  turn.activePage = input.activePage ?? null;
  turn.selectedModel = input.model;
  turn.initialNavigationCandidates = input.navigationCandidates?.map((c) => c.id) ?? [];
  turn.localHistoryCount = input.localHistory?.length ?? 0;
  assert.equal(response.status(), 200);
  await page.waitForFunction((index) => window.ba05Streams.length > index, index);
  const raw = await page.evaluate((index) => window.ba05Streams[index], index);
  const events = [...sseEvents(raw)];
  const calls = events.filter((event) => event.event === 'tool_result').map((event) => event.data);
  turn.calls = calls.map((call) => ({
    id: call.toolId, input: call.input, success: call.success,
    candidates: call.result?.entries?.map((entry) => ({ id: entry.id, title: entry.title })),
    loadedTools: call.result?.tools?.map((entry) => entry.id),
    message: call.result?.message,
  }));
  turn.modelReply = events.filter((e) => e.event === 'message_delta').map((e) => e.data.text).join('');
  turn.errors = events.filter((e) => e.event === 'error').map((e) => e.data.error);
  assert.deepEqual(turn.errors, [], 'stream errors');
  assert(events.some((e) => e.event === 'message_done'), 'incomplete model stream');
  assert(!calls.some((c) => [amount, month].some((id) => c.toolId.includes(id)) &&
    !['load_capability', 'search_capabilities'].includes(c.toolId)), 'duplicate direct business read');
  const proposals = calls.flatMap((c) => c.result?.navigation ? [c.result.navigation] : []);
  turn.issuedCards = proposals.map((n) => n.navigationId);
  assert(proposals.length > 0, 'no page query proposed');
  const proposal = proposals[0];
  turn.proposal = { id: proposal.navigationId, pageId: proposal.pageId, action: proposal.pageAction };
  return proposals;
}

async function main() {
  assert(process.env.BA05_TOKEN_FILE, 'Set BA05_TOKEN_FILE to a private codefan session file.');
  const token = (await readFile(process.env.BA05_TOKEN_FILE, 'utf8')).trim();
  const headers = { 'x-auth-token': token };
  const read = async (path) => {
    const response = await fetch(java + path, { headers, signal: AbortSignal.timeout(25000) });
    assert.equal(response.status, 200, path);
    const json = await response.json();
    assert.equal(json.code, 0, path);
    return json.data;
  };
  const [identity, power, app, pageMeta] = await Promise.all([
    read('/sys/auth/currentUser'), read('/sys/auth/userPower/' + topUnit),
    read('/app/info/' + applicationId), read('/page/meta/entries/' + pageId + '?' + scope),
  ]);
  assert.equal(identity.loginName, 'codefan');
  assert.equal(app.topUnit, topUnit);
  assert(power.applications.includes(applicationId));
  report.identity = { login: identity.loginName, userCode: identity.userCode,
    role: power.userGroupRoles?.[applicationId]?.roleCode };
  report.projectRevision = app.projectRevision;
  const actions = Object.entries(pageMeta.assistantActions ?? {});
  const actionEntry = actions.find(([, action]) => action.result?.apiId === amount);
  assert(actionEntry, 'published page is missing its amount query action');
  const [actionId, action] = actionEntry;
  report.action = { id: actionId, definitionDigest: pageMeta.definitionDigest, result: action.result };
  assert.equal(action.effect, 'query');
  assert.deepEqual(action.result.path, ['total']);
  assert.equal(action.result.unit, '元');
  const department = pageMeta.paramsSchema.unitCode.enumOptions.find((option) => option.value === unitCode);
  assert(department?.aliases?.includes('开发一部') || department?.label.includes('开发一部'));
  assert.deepEqual(action.gateways.map((g) => g.gatewayFileId).sort(), [amount, month].sort());
  for (const g of action.gateways)
    assert.deepEqual(g.bindings, { year: 'year', unitCode: 'unitCode' });

  const optionsResp = await fetch(portal + '/api/agent/runtime/model/options?applicationId=' +
    applicationId, { headers });
  assert.equal(optionsResp.status, 200);
  const options = await optionsResp.json();
  report.model = { provider: options.defaultProvider, model: options.defaultModel };

  const browser = await chromium.launch();
  let page;
  const operations = [];
  try {
    const context = await browser.newContext({ locale: 'zh-CN', viewport: { width: 1500, height: 900 } });
    await context.addInitScript(observeBrowser, { origin: new URL(portal).origin, token, topUnit });
    page = await context.newPage();
    const ws = page.getByRole('region', { name: '业务工作区' });
    const chat = page.getByRole('complementary', { name: '业务助手' });
    const composer = chat.getByPlaceholder('输入问题，Shift + Enter 换行');
    const panel = ws.getByRole('tabpanel');
    const yearField = panel.locator('.ant-picker input');
    const selectedDepartment = panel.locator('.ant-select').getByText(department.label, { exact: true });
    const direct = [];
    const sessions = [];
    page.on('response', (r) => {
      const url = new URL(r.url());
      if (url.pathname.endsWith('/runtime/sessions') && r.request().method() === 'POST')
        sessions.push(r.json().then((data) => data.sessionId));
      const match = url.pathname.match(/\/page-actions\/([^/]+)\/(resolve|query|complete)$/);
      if (match) operations.push({ id: match[1], op: match[2], status: r.status(),
        body: r.request().postDataJSON(), response: r.json().catch(() => null) });
      if (url.pathname.includes('/dde/run/'))
        direct.push({ id: url.pathname.split('/').at(-1), method: r.request().method() });
    });
    await page.goto(portal + '/applications/' + applicationId + '/app');
    await expect(composer).toBeVisible({ timeout: 30000 });
    const close = ws.getByRole('button', { name: /^关闭当前/ });
    while (await close.count()) await close.first().click();
    const fresh = chat.getByRole('button', { name: '新会话', exact: true });
    if (!await fresh.isVisible()) await chat.getByRole('button', { name: '展开会话侧栏' }).click();
    await fresh.click();
    await expect(ws.getByRole('tab')).toHaveCount(0);
    let previousNode;
    for (const [i, question] of questions.entries()) {
      const year = ['2026', '2025'][i];
      const values = { unitCode, year };
      const turn = { year, question };
      report.turns.push(turn);
      const startRead = direct.length;
      const startOp = operations.length;
      if (i > 0) {
        assert.equal(await panel.getAttribute('data-workspace-instance'), report.turns[0].instance);
        assert(await yearField.evaluate((current, previous) => current === previous, previousNode));
        await expect(selectedDepartment).toBeVisible();
        const label = await selectedDepartment.innerText();
        const choices = pageMeta.paramsSchema.unitCode.enumOptions.filter((o) => o.label === label);
        assert.equal(choices.length, 1, 'control must identify a unique published department');
        turn.beforeFilters = { year: await yearField.inputValue(), unitCode: choices[0].value };
        assert.deepEqual(turn.beforeFilters, { year: '2026', unitCode });
      }
      const proposals = await ask(page, composer, question, turn);
      const proposal = proposals[0];
      for (const candidate of proposals) {
        assert.equal(candidate.applicationId, applicationId);
        assert.equal(candidate.pageId, pageId);
        assert.equal(candidate.definitionDigest, pageMeta.definitionDigest);
        assert.equal(candidate.pageAction?.actionId, actionId);
        assert.equal(candidate.pageAction.mode, i === 0 ? 'open' : 'current');
        assert.deepEqual(candidate.pageAction.gateways, proposal.pageAction.gateways);
        assert.deepEqual({ ...turn.beforeFilters, ...candidate.pageAction.values }, values);
        if (i > 0) assert.equal(candidate.pageAction.bindingId, turn.activePage?.bindingId);
      }
      if (i === 0) {
        assert.equal(turn.activePage, null);
        assert.equal(turn.localHistoryCount, 0);
        assert.deepEqual(await Promise.all(sessions), [turn.session], 'new server conversation');
        assert.equal(new Set(turn.issuedCards).size, 1, 'one new-page proposal without a bound snapshot');
      } else {
        assert.equal(turn.session, report.turns[0].session);
        assert.equal(turn.activePage?.pageId, pageId);
        assert(turn.activePage?.bindingId);
      }
      const id = proposal.navigationId;
      const card = chat.getByRole('button', { name: '应用并查询：' + proposal.title, exact: true });
      if (!proposal.pageAction.autoOpen) {
        await expect(card).toHaveCount(1);
        await expect(card).toBeEnabled();
        await card.click({ timeout: 15000 });
        turn.clicked = true;
      }
      await expect.poll(() => operations.some((o) => o.id === id && o.op === 'complete'),
        { timeout: 30000, message: 'missing action receipt' }).toBe(true);
      const ops = operations.slice(startOp);
      assert.deepEqual([...new Set(ops.map((o) => o.id))], [id], 'only the retained card ran');
      turn.executedCardId = id;
      turn.operations = await Promise.all(ops.map(async (o) => {
        const resp = await o.response;
        return { op: o.op, http: o.status, bindingId: o.body.bindingId, api: o.body.gatewayFileId,
          values: o.body.values, answer: resp?.answer, status: resp?.status,
          displayAnswer: resp?.displayAnswer, error: resp?.error };
      }));
      const complete = turn.operations.filter((o) => o.op === 'complete');
      assert.equal(complete.length, 1);
      assert.equal(complete[0].status, 'success');
      assert.equal(complete[0].displayAnswer, true);
      assert(ops.every((o) => o.status === 200 && o.body.bindingId === complete[0].bindingId));
      assert.equal(ops.filter((o) => o.op === 'resolve').length, 1);
      if (i > 0) assert.equal(complete[0].bindingId, turn.activePage.bindingId);
      const queries = ops.filter((o) => o.op === 'query');
      assert.deepEqual(queries.map((o) => o.body.gatewayFileId).sort(), [amount, month].sort());
      const answers = [];
      for (const query of queries) {
        const api = query.body.gatewayFileId;
        assert.deepEqual(query.body.values, values);
        const formal = await read('/dde/run/' + api + '?' +
          new URLSearchParams({ applicationId, topUnit, ...values }));
        const actual = await query.response;
        if (api === amount) {
          turn.formal = groupsOf(formal);
          turn.actual = groupsOf(actual.data);
          assert.deepEqual(turn.actual, turn.formal, 'group-by-group check');
          assert(actual.answer?.includes(action.result.label + '：' + formal.total + ' 元'));
          assert(actual.answer.includes(amount) && actual.answer.includes('year=' + year) &&
            actual.answer.includes('unitCode=' + unitCode));
          answers.push(actual.answer);
        } else {
          const byMonth = (rows) => [...rows].sort((a, b) => a.month - b.month);
          assert.deepEqual(byMonth(actual.data), byMonth(formal), 'monthly totals by department and month');
          turn.monthlyRowCount = formal.length;
        }
      }
      assert.equal(answers.length, 1);
      const visibleAnswer = chat.getByText(answers[0], { exact: false }).last();
      await expect(visibleAnswer).toBeVisible();
      turn.displayedAnswer = await visibleAnswer.innerText();
      await expect(card).toHaveCount(0);
      const completedCards = chat.getByRole('button', { name: '页面查询完成。：' + proposal.title, exact: true });
      await expect(completedCards).toHaveCount(i + 1);
      turn.completedCardCount = await completedCards.count();
      await expect(ws.getByRole('tab')).toHaveCount(1);
      await expect(ws.getByRole('tab', { name: new RegExp(proposal.title) })).toHaveAttribute('aria-selected', 'true');
      const statistic = panel.locator('.ant-statistic').filter({ hasText: action.result.label });
      await expect(statistic).toBeVisible();
      const displayedTotal = await statistic.locator('.ant-statistic-content').innerText();
      const numeric = displayedTotal.replaceAll(',', '').replace(/\s+/g, '');
      assert.equal(numeric, String(turn.formal.total) + action.result.unit, 'published report Statistic');
      turn.displayedReportTotal = displayedTotal.trim();
      turn.instance = await panel.getAttribute('data-workspace-instance');
      assert(turn.instance);
      await expect(yearField).toHaveValue(year);
      await expect(selectedDepartment).toBeVisible();
      turn.visibleFilters = { year: await yearField.inputValue(), department: await selectedDepartment.innerText() };
      if (i === 0) previousNode = await yearField.elementHandle();
      else {
        assert.equal(turn.instance, report.turns[0].instance);
        assert(await yearField.evaluate((current, previous) => current === previous, previousNode),
          'report form was remounted');
        turn.sameMountedYearInput = true;
        turn.changedFilters = Object.keys(turn.visibleFilters)
          .filter((key) => turn.visibleFilters[key] !== report.turns[0].visibleFilters[key]);
        assert.deepEqual(turn.changedFilters, ['year']);
      }
      turn.directBusinessQueries = direct.slice(startRead).filter((r) => [month, amount].includes(r.id));
      assert.deepEqual(turn.directBusinessQueries, [], 'duplicate page GET alongside controlled queries');
      assert.equal(operations.length, startOp + 4, 'one resolve, two queries, one receipt');
      turn.passed = true;
      await saveEvidence();
    }
  } catch (error) {
    report.observedOperations = await Promise.all(operations.map(async (o) => ({
      operation: o.op, navigationId: o.id, http: o.status, api: o.body.gatewayFileId,
      values: o.body.values, error: (await o.response)?.error,
    })));
    report.lastVisibleChat = await page?.getByRole('complementary', { name: '业务助手' })
      .innerText({ timeout: 3000 }).then((s) => s.slice(-1500)).catch(() => undefined);
    throw error;
  } finally {
    await browser.close();
  }
}

try {
  await main();
  report.passed = true;
} catch (error) {
  report.passed = false;
  report.error = error.message;
  process.exitCode = 1;
} finally {
  report.endedAt = new Date().toISOString();
  await saveEvidence();
  console.log(JSON.stringify({ passed: report.passed, turns: report.turns.map((t) =>
    ({ year: t.year, passed: t.passed, errors: t.errors, answer: t.displayedAnswer })), error: report.error }));
}
