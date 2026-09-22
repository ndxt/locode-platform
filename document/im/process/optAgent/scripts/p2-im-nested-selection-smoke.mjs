// Real query -> nested request-body selector -> IM -> formal DDE echo; no business writes.
import assert from 'node:assert/strict';
import { writeFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { root, origin, token, headers, request, api, id, node, variable, draft, publish, cleanup } from './p2-fixture-kit.mjs';
assert.ok(process.argv.includes('--apply'));
const report = { at: new Date().toISOString(), created: [], grants: [], checks: [], errors: [], modelCalls: 0, businessWrites: 0 };
const output = new URL('locode-platform-core/target/p2-im-nested-selection-smoke.json', root);
let base, browser;
try {
  const toolId = id(), queryId = 'b1a109e628c7';
  const fixture = draft(toolId, 'P2嵌套对象参数回显', [node('start', 'start'), node('end', 'results', { resultType: 'data', returnData: variable('__request_body') })], {
    requestBody: { required: true, schema: { type: 'object', additionalProperties: false, properties: { requestId: { type: 'string' }, note: { type: 'string' } }, required: ['requestId', 'note'] } },
    'x-agent': { execution: { effect: 'read' } },
  });
  const role = (await api('/sys/power/userRole/Uuxbgvbt?topUnit=Toftxj8v'))[0].roleCode;
  await publish(fixture, report, role);
  const queryMeta = await api(`/dde/meta/mcp-tools/${queryId}?applicationId=TestOnt01&topUnit=Toftxj8v`);
  const formMeta = await api(`/dde/meta/mcp-tools/${toolId}?applicationId=TestOnt01&topUnit=Toftxj8v`);
  const rows = await api(`/dde/run/${queryId}?fromDate=2026-08-01&toDate=2026-08-08`);
  const session = await request('/api/agent/runtime/sessions', 'POST', { applicationId: 'TestOnt01', profileId: 'default', modelProvider: 'zhipu', model: 'glm-5.3' });
  report.sessionId = session.sessionId; base = '/api/agent/runtime/sessions/' + session.sessionId;
  report.modelCalls++;
  await writeFile(output, JSON.stringify(report, null, 2));
  const response = await fetch(origin + base + '/messages/stream', {
    method: 'POST', headers, signal: AbortSignal.timeout(240000), body: JSON.stringify({
      message: '查询我在2026-08-01（含）至2026-08-08（不含）的申请，把真实查询结果绑定到“P2嵌套对象参数回显”的 body.requestId 选择框，标签含单号、部门、状态。让我自己选择，再一次提交。已知 body.note=保留嵌套说明。不要替我选择，不要执行回显，不要编造候选。',
      candidates: [{ optApiId: queryId, definitionDigest: queryMeta._meta.definitionDigest }],
      formCandidates: [{ optApiId: toolId, definitionDigest: formMeta._meta.definitionDigest }], navigationCandidates: [],
    }),
  });
  const stream = await response.text();
  await writeFile(new URL('locode-platform-core/target/p2-im-nested-selection-model.txt', root), stream);
  assert.ok(stream.includes('event: form_ready') && !stream.includes('event: error'));
  const form = (await request(base + '/form')).form;
  const options = form.parameterOptions['body.requestId'];
  assert.ok(options.length > 1 && options.every(o => rows.some(r => r.requestId === o.value && o.label.includes(r.requestNo))));
  assert.deepEqual(form.values, { body: { note: '保留嵌套说明' } });
  const chosen = options[1];
  const { chromium } = createRequire(new URL('locode-www/apps/preview/package.json', root))('@playwright/test');
  browser = await chromium.launch({ headless: true, channel: 'chrome' });
  const context = await browser.newContext();
  await context.addInitScript(t => localStorage.setItem('locode2_store', JSON.stringify({ accessToken: t, user: { userCode: 'Uuxbgvbt' } })), token);
  const page = await context.newPage(), writes = [];
  page.on('pageerror', e => report.errors.push(e.message));
  page.on('request', r => { if (r.method() !== 'GET' && /\/im\/message\/(send|group)|\/page\/onetime/.test(r.url())) writes.push(r.url()); });
  await page.goto('http://127.0.0.1:5180/');
  await page.getByRole('button', { name: '个人业务助手', exact: true }).click();
  await page.getByLabel('body.requestId', { exact: true }).click({ timeout: 60000 });
  await Promise.all([page.waitForResponse(r => r.request().method() === 'PUT' && r.url().endsWith(base + '/form') && r.status() === 200), page.getByText(chosen.label, { exact: true }).click()]);
  await page.reload();
  await page.getByRole('button', { name: '个人业务助手', exact: true }).click();
  await page.getByRole('button', { name: /^提\s*交$/ }).waitFor({ timeout: 60000 });
  const saved = (await request(base + '/form')).form;
  assert.deepEqual(saved.values, { body: { note: '保留嵌套说明', requestId: chosen.value } });
  await Promise.all([page.waitForResponse(r => r.url().endsWith(base + '/form/submit') && r.status() === 200), page.getByRole('button', { name: /^提\s*交$/ }).click()]);
  report.receipt = (await request(base + '/form')).form.execution;
  assert.deepEqual(report.receipt.result.data, saved.values.body);
  assert.equal(report.receipt.result.code, 0);
  assert.deepEqual((await request(base + '/form/submit', 'POST', { revision: saved.revision })).form.execution, report.receipt);
  assert.deepEqual(writes, []); assert.deepEqual(report.errors, []);
  report.selectedId = chosen.value; report.optionCount = options.length;
  report.checks.push('Real GLM binds authorized rows to body.requestId; IM displays actual labels, retains sibling note, restores selected ID after reload and submits the correctly unwrapped body once; no chat/group or OneTimePage writes');
} catch (e) { report.errors.push(e.message); process.exitCode = 1; }
finally {
  await browser?.close();
  if (base) try { const form = (await request(base + '/form')).form; if (form) await request(base + '/form', 'DELETE', { revision: form.revision }); await request(base, 'DELETE'); report.sessionDeleted = true; } catch (e) { report.errors.push('cleanup: ' + e.message); }
  await cleanup(report);
  await writeFile(output, JSON.stringify(report, null, 2)); console.log(JSON.stringify(report));
}
