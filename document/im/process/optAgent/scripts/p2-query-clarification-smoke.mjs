// Real read-only model acceptance; no generated time range or business writes.
import assert from 'node:assert/strict';
import { writeFile } from 'node:fs/promises';
import { root, origin, headers, request, api } from './p2-fixture-kit.mjs';
assert.ok(process.argv.includes('--model'));
const toolId = 'fb9a0c137bda9408f5cc0a';
const report = { at: new Date().toISOString(), checks: [], errors: [], modelCalls: 0, businessWrites: 0 };
let base;
async function model(message, tag, reference) {
  report.modelCalls++;
  const response = await fetch(origin + base + '/messages/stream', {
    method: 'POST', headers, signal: AbortSignal.timeout(240000),
    body: JSON.stringify({ message, candidates: [reference], formCandidates: [reference], navigationCandidates: [] }),
  });
  const stream = await response.text();
  await writeFile(new URL('locode-platform-core/target/p2-query-' + tag + '.txt', root), stream);
  assert.equal(response.status, 200);
  assert.ok(!stream.includes('event: error'), stream.slice(-600));
  return stream.split('\n\n').filter(Boolean).map(block => {
    const data = block.split('\n').find(line => line.startsWith('data: '));
    const type = block.split('\n').find(line => line.startsWith('event: '))?.slice(7).trim();
    return data ? { type, ...JSON.parse(data.slice(6)) } : {};
  });
}
try {
  const meta = await api(`/dde/meta/mcp-tools/${toolId}?applicationId=TestOnt01&topUnit=Toftxj8v`);
  const reference = { optApiId: toolId, definitionDigest: meta._meta.definitionDigest };
  const session = await request('/api/agent/runtime/sessions', 'POST', {
    applicationId: 'TestOnt01', profileId: 'default', modelProvider: 'zhipu', model: 'glm-5.3',
  });
  report.sessionId = session.sessionId;
  base = '/api/agent/runtime/sessions/' + session.sessionId;
  const first = await model('查询我最近一段时间的申请单统计，审批状态包含全部。', 'ambiguous', reference);
  const conversation = await request(base);
  report.firstMessages = conversation.messages.filter(m => m.role === 'assistant').map(m => m.content);
  assert.ok(!first.some(e => e.type === 'tool_result' && e.toolId === toolId), 'Must clarify undefined period before reading');
  const pending = (await request(base + '/form')).form;
  if (pending) {
    assert.equal(pending.values.reviewState, 'all');
    assert.equal(pending.values.fromDate, undefined);
    assert.equal(pending.values.toDate, undefined);
  }
  report.checks.push('Undefined recent period is clarified without inventing dates; known all-state condition is retained');
  const second = await model('时间是2026年8月1日（含）至2026年9月1日（不含），其他条件保持不变，请补齐已有统计卡片。', 'complete', reference);
  const expected = await api(`/dde/run/${toolId}?fromDate=2026-08-01&toDate=2026-09-01&reviewState=all`);
  const completed = (await request(base + '/form')).form;
  assert.ok(second.some(e => e.type === 'form_ready'));
  assert.deepEqual(completed.values, { fromDate: '2026-08-01', toDate: '2026-09-01', reviewState: 'all' });
  if (pending) assert.equal(completed.formId, pending.formId);
  const submitted = (await request(base + '/form/submit', 'POST', { revision: completed.revision })).form;
  assert.equal(submitted.execution.result.code, 0);
  report.queryResult = submitted.execution.result.data;
  assert.deepEqual(report.queryResult, expected);
  assert.deepEqual((await request(base + '/form/submit', 'POST', { revision: completed.revision })).form.execution, submitted.execution);
  report.checks.push('Explicit inclusive/exclusive dates fill the same card, retaining all-state; one submit reads the formal current-user result and replay returns the same receipt');
} catch (e) {
  report.errors.push(e.message); process.exitCode = 1;
} finally {
  if (base) try {
    const pending = (await request(base + '/form')).form;
    if (pending) await request(base + '/form', 'DELETE', { revision: pending.revision });
    await request(base, 'DELETE'); report.sessionDeleted = true;
  } catch (e) { report.errors.push('cleanup: ' + e.message); }
  await writeFile(new URL('locode-platform-core/target/p2-query-clarification-smoke.json', root), JSON.stringify(report, null, 2));
  console.log(JSON.stringify(report));
}
