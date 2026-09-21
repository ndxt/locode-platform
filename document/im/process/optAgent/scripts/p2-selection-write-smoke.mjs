// Real GLM query-derived selection, published browser submit, and stale business-state guard.
// TestOnt01 only; creates two marked drafts, completes the selected one's workflow, keeps audit data.
import assert from 'node:assert/strict';
import { readFile, writeFile } from 'node:fs/promises';
import { randomUUID } from 'node:crypto';
import { createRequire } from 'node:module';
const root = new URL('../../../../../', import.meta.url),
  origin = 'http://127.0.0.1:8890';
assert.ok(
  process.argv.includes('--apply'),
  'Use --apply for authorized test writes and model turns',
);
const output = new URL('locode-platform-core/target/p2-selection-write-smoke.json', root);
const resume = process.argv.includes('--resume');
const report = resume
  ? JSON.parse(await readFile(output, 'utf8'))
  : {
      at: new Date().toISOString(),
      marker: 'P2SELECT' + randomUUID().replaceAll('-', '').slice(0, 12),
      created: [],
      modelTurns: 0,
      checks: [],
      errors: [],
    };
if (resume) {
  assert.notEqual(
    report.submitAttempted,
    true,
    'Inspect business state before retrying an attempted submission',
  );
  assert.equal(report.submitted, undefined, 'Inspect existing workflow before resuming');
  report.previousErrors = [...(report.previousErrors ?? []), ...report.errors];
  report.errors = [];
}
const accounts = await readFile(
  new URL('document/model-design/process/test-ontplogy-case.md', root),
  'utf8',
);
async function checkpoint() {
  await writeFile(output, JSON.stringify(report, null, 2));
}
async function login(role, userCode) {
  const a = accounts.match(new RegExp(`^\\| ${role} \\| (User${role}) \\| ([^|]+) \\|`, 'm'));
  assert.ok(a);
  const r = await fetch(origin + '/apis/locode/sys/auth/testLogin', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({
      username: a[1],
      password: a[2].trim(),
      topUnit: 'Toftxj8v',
    }),
  });
  const token = r.headers.get('x-auth-token');
  assert.ok(token);
  const headers = { 'content-type': 'application/json', 'x-auth-token': token };
  return {
    userCode,
    token,
    headers,
    async req(path, method = 'GET', body) {
      const r = await fetch(origin + path, {
        method,
        headers,
        ...(body === undefined ? {} : { body: JSON.stringify(body) }),
        signal: AbortSignal.timeout(60000),
      });
      const p = await r.json();
      assert.equal(r.status, 200, path + ': ' + JSON.stringify(p));
      return p;
    },
  };
}
async function data(u, path, method = 'GET', body) {
  const p = await u.req('/apis/locode' + path, method, body);
  assert.equal(p.code, 0, path + ': ' + p.message);
  return p.data;
}
const sessions = [];
async function session(u) {
  const s = await u.req('/api/agent/runtime/sessions', 'POST', {
    applicationId: 'TestOnt01',
    modelProvider: 'zhipu',
    model: 'glm-5.3',
  });
  assert.ok(s.sessionId);
  const base = '/api/agent/runtime/sessions/' + s.sessionId;
  sessions.push({ u, base });
  return base;
}
async function contract(u, id) {
  return data(u, `/dde/meta/mcp-tools/${id}?applicationId=TestOnt01&topUnit=Toftxj8v`);
}
let browser;
let activePage;
try {
  const owner = await login('D', 'Uuxbgvbt');
  const today =
    report.created[0]?.requestedAt?.slice(0, 10) ??
    new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Shanghai' }).format(new Date());
  const tomorrow = new Date(Date.parse(today + 'T00:00:00Z') + 86400000).toISOString().slice(0, 10);
  const queryPath = `/dde/run/b1a109e628c7?fromDate=${today}&toDate=${tomorrow}`;
  const before = await data(owner, queryPath);
  assert.ok(
    before.length <= (resume ? 20 : 18),
    'Keep real query candidates within selection bound',
  );
  if (!resume) {
    for (let i = 0; i < 2; i++) {
      report.createAttempt = i;
      await checkpoint();
      const saved = await data(owner, '/dde/run/56efbc810574', 'POST', {
        collector: report.marker,
        department: 'P2同名选择测试',
        purpose: report.marker,
        lines: [{ productName: '柴油', specification: '0号', quantity: 1.25 }],
      });
      assert.ok(saved.requestId);
      report.created.push(saved);
      await checkpoint();
    }
  }
  assert.equal(report.created.length, 2, 'Never repeat an uncertain create');
  const selected = report.created[1];
  report.selectedId = selected.requestId;
  const rows = await data(owner, queryPath);
  assert.ok(rows.length >= 2 && rows.length <= 20);
  assert.ok(
    report.created.every((x) =>
      rows.some((y) => y.requestId === x.requestId && y.reviewState === 'draft'),
    ),
  );
  const query = await contract(owner, 'b1a109e628c7'),
    submitTool = await contract(owner, 'f047ddfb0e9b');
  const cards = [];
  for (let i = 0; i < 2; i++) {
    const base = await session(owner);
    report.modelTurns++;
    await checkpoint();
    const response = await fetch(origin + base + '/messages/stream', {
      method: 'POST',
      headers: owner.headers,
      signal: AbortSignal.timeout(240000),
      body: JSON.stringify({
        message: `请查询我在 ${today} 至 ${tomorrow}（不含）期间的真实申请，用查询结果的 selectionResultId 为“出库申请提交审核”的 requestId 创建对象选择卡片。不要替我选择或提交；values 保持空对象，selections 绑定结果 requestId，标签包含 requestNo、department、reviewState。不得编造选项。`,
        candidates: [
          {
            optApiId: 'b1a109e628c7',
            definitionDigest: query._meta.definitionDigest,
          },
        ],
        formCandidates: [
          {
            optApiId: 'f047ddfb0e9b',
            definitionDigest: submitTool._meta.definitionDigest,
          },
        ],
        navigationCandidates: [],
      }),
    });
    const transcript = await response.text();
    await writeFile(
      new URL(`locode-platform-core/target/p2-selection-write-model-${i}.txt`, root),
      transcript,
    );
    assert.equal(response.status, 200);
    assert.ok(
      !transcript.includes('event: error') && transcript.includes('event: form_ready'),
      'Model must query and prepare actual selection',
    );
    const form = (await owner.req(base + '/form')).form;
    assert.equal(form.values.requestId, undefined);
    assert.equal(form.execution, undefined);
    assert.ok(
      form.parameterOptions.requestId.every((o) =>
        rows.some((r) => r.requestId === o.value && o.label.includes(r.requestNo)),
      ),
    );
    const option = form.parameterOptions.requestId.find((o) => o.value === selected.requestId);
    assert.ok(option);
    cards.push({ base, form, option });
  }
  report.checks.push(
    'two independent real GLM queries bind stable record IDs, including same collector/department candidates',
  );
  const { chromium } = createRequire(new URL('locode-www/apps/preview/package.json', root))(
    '@playwright/test',
  );
  browser = await chromium.launch({ headless: true, channel: 'chrome' });
  const context = await browser.newContext({
    viewport: { width: 1440, height: 1000 },
  });
  await context.addInitScript(
    ({ token }) =>
      localStorage.setItem(
        'locode2_store',
        JSON.stringify({
          accessToken: token,
          user: { userCode: 'Uuxbgvbt' },
          bootstrapAuth: { topUnit: 'Toftxj8v', applicationId: 'TestOnt01' },
        }),
      ),
    { token: owner.token },
  );
  const page = await context.newPage();
  activePage = page;
  await page.goto(origin + '/#/app/TestOnt01/page/mu4w7smip6i4mi');
  // Restore the newest session before updating the older one, which changes list ordering.
  const currentCard = cards[1];
  await page
    .locator('section[aria-label="接口参数补充"]')
    .getByRole('combobox')
    .waitFor({ timeout: 45000 });
  await page.locator('section[aria-label="接口参数补充"]').getByRole('combobox').click();
  await Promise.all([
    page.waitForResponse(
      (r) => r.request().method() === 'PUT' && r.url().endsWith(currentCard.base + '/form'),
    ),
    page.getByText(currentCard.option.label, { exact: true }).last().click(),
  ]);
  const toSubmit = (await owner.req(currentCard.base + '/form')).form;
  assert.equal(toSubmit.values.requestId, selected.requestId);
  await page.reload();
  await page
    .locator('dd')
    .filter({ hasText: currentCard.option.label })
    .waitFor({ timeout: 45000 });
  report.checks.push(
    'real published browser chooses the stable ID and restores the selection after reload',
  );
  // Freeze the older card before the browser submits the newest one.
  const stale = (
    await owner.req(cards[0].base + '/form', 'PUT', {
      revision: cards[0].form.revision,
      values: { requestId: selected.requestId },
    })
  ).form;
  const other = stale;
  report.submitAttempted = true;
  await checkpoint();
  const [submittedResponse] = await Promise.all([
    page.waitForResponse(
      (r) => r.request().method() === 'POST' && r.url().endsWith(currentCard.base + '/form/submit'),
    ),
    page.getByRole('button', { name: /^提\s*交$/ }).click(),
  ]);
  const completed = (await submittedResponse.json()).form;
  assert.equal(completed.execution.result.code, 0);
  report.submitted = completed.execution.result.data;
  assert.equal(report.submitted.requestId, selected.requestId);
  assert.ok(report.submitted.flowInstId);
  await checkpoint();
  const replay = (
    await owner.req(currentCard.base + '/form/submit', 'POST', {
      revision: toSubmit.revision,
    })
  ).form;
  assert.deepEqual(replay.execution, completed.execution);
  const rejected = (
    await owner.req(cards[0].base + '/form/submit', 'POST', {
      revision: other.revision,
    })
  ).form;
  assert.equal(rejected.execution.result.code, 701);
  assert.equal(rejected.values.requestId, selected.requestId);
  report.checks.push(
    'selected request submits once; replay returns receipt; another pre-existing query-bound card rejects changed pending state and preserves selection',
  );
  await browser.close();
  browser = undefined;
  const nodes = await data(owner, `/flow/manager/instance/${report.submitted.flowInstId}/nodeList`);
  const active = (Array.isArray(nodes) ? nodes : nodes.objList).filter((n) => n.nodeState === 'N');
  assert.equal(active.length, 1);
  report.nodeInstId = active[0].nodeInstId;
  const reviewer = await login('B', 'Uscubjwi'),
    reviewBase = await session(reviewer),
    approve = await contract(reviewer, 'ba1315d64e57');
  const review = (
    await reviewer.req(reviewBase + '/form', 'POST', {
      reference: {
        optApiId: 'ba1315d64e57',
        definitionDigest: approve._meta.definitionDigest,
      },
      values: { objectKey: selected.requestId, nodeInstId: report.nodeInstId },
    })
  ).form;
  const reviewed = (
    await reviewer.req(reviewBase + '/form/submit', 'POST', {
      revision: review.revision,
    })
  ).form;
  assert.equal(reviewed.execution.result.code, 0);
  report.reviewed = reviewed.execution.result.data;
  await checkpoint();
  const after = await data(owner, queryPath);
  assert.equal(after.find((x) => x.requestId === selected.requestId).reviewState, 'approved');
  assert.equal(after.find((x) => x.requestId === report.created[0].requestId).reviewState, 'draft');
  const flow = await data(owner, `/flow/manager/instance/${report.submitted.flowInstId}`);
  assert.equal(flow.flowInst.instState, 'C');
  report.checks.push(
    'selected record completes actual approval while the other same-name candidate stays draft',
  );
  report.finalState = 'approved';
  report.retained =
    'Two marked test requests; selected request completed, other remains draft; no existing business record changed';
} catch (e) {
  if (activePage && !activePage.isClosed()) {
    await writeFile(
      new URL('locode-platform-core/target/p2-selection-write-browser.txt', root),
      await activePage.locator('body').innerText(),
    ).catch(() => {});
  }
  report.errors.push(e.message);
  process.exitCode = 1;
} finally {
  if (browser) await browser.close();
  for (const { u, base } of sessions) {
    try {
      const f = (await u.req(base + '/form')).form;
      if (f) await u.req(base + '/form', 'DELETE', { revision: f.revision });
      await u.req(base, 'DELETE');
    } catch (e) {
      report.errors.push('cleanup: ' + e.message);
      process.exitCode = 1;
    }
  }
  await checkpoint();
  console.log(JSON.stringify(report));
}
