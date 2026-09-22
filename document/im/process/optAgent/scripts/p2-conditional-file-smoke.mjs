import assert from 'node:assert/strict';
import { readFile, writeFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { root, origin, token, headers, request, api, id, node, variable, template, edge, graph, draft, sql, query, publish, cleanup } from './p2-fixture-kit.mjs';
assert.ok(process.argv.includes('--apply'));
const require = createRequire(new URL('locode-www/apps/preview/package.json', root));
const { chromium } = require('@playwright/test');
const table = 'p2_file_' + id().slice(0, 12), rowId = id();
const ids = { setup: id(), save: id(), query: id() };
const output = new URL('locode-platform-core/target/p2-conditional-file-smoke.json', root);
try { const prior = JSON.parse(await readFile(output, 'utf8')); assert.ok(prior.tableDropped && prior.recycled, 'Clean and archive prior evidence before a new fixture'); }
catch (e) { if (e.code !== 'ENOENT') throw e; }
const report = { at: new Date().toISOString(), table, rowId, ids, created: [], grants: [], checks: [], errors: [], modelCalls: 0 };
const checkpoint = () => writeFile(output, JSON.stringify(report, null, 2));
let browser, sessionPath, setup;
try {
  setup = draft(ids.setup, 'P2附件隔离表准备', [node('start', 'start'), sql('create_table',
    `create table ${table} (record_id varchar(32) primary key, owner_id varchar(32), category varchar(20), note varchar(200), proof_file_id varchar(128))`),
    node('end', 'results', { resultType: 'data', returnData: variable('create_table') })]);
  await api('/dde/info/draft', 'POST', setup); report.created.push(ids.setup); await checkpoint();
  await api('/dde/runDraft/' + ids.setup, 'POST', {}); report.tableCreated = true;
  const roleCode = (await api('/sys/power/userRole/Uuxbgvbt?topUnit=Toftxj8v'))[0].roleCode;
  const body = { type: 'object', additionalProperties: false, properties: {
    category: { type: 'string', enum: ['ordinary', 'expense'], title: '类别' },
    note: { type: 'string', minLength: 1, maxLength: 200, title: '用途' },
    proof: { type: 'string', format: 'locode-file-id', title: '业务凭证' },
  }, required: ['category', 'note'], if: { properties: { category: { const: 'expense' } }, required: ['category'] }, then: { required: ['proof'] } };
  const save = draft(ids.save, 'P2测试报销凭证登记', [node('start', 'start'), node('gate', 'branch'),
    node('file', 'fileCheck', { file: { __type__: 'fileId', value: '${__request_body.proof}' }, checkType: 'readability' }),
    sql('save', `insert into ${table}(record_id,owner_id,category,note,proof_file_id) values(:id,:owner,:category,:note,:proof)`, {
      id: rowId, owner: template('=__session_user.userCode'), category: variable('__request_body.category'),
      note: variable('__request_body.note'), proof: variable('__request_body.proof'),
    }), node('end', 'results', { resultType: 'data', returnData: template({ recordId: rowId, affectedRows: '=save.affectedRows' }) }),
  ], { params: [], requestBody: { required: true, schema: body }, responses: [{ statusCode: '200', schema: { type: 'object', properties: { recordId: { type: 'string' }, affectedRows: { type: 'integer' } } } }], 'x-agent': { execution: { effect: 'write' } } });
  save.optDesc = '隔离测试登记。expense 类别必须上传真实业务凭证；ordinary 不要求凭证。未知附件 ID 留空，使用卡片上传控件。保留用户已给用途。';
  save.dataOptDescJson.edges = [edge('start', 'gate'), edge('gate', 'file', "__request_body.category == 'expense'"), edge('gate', 'save', 'else'), edge('file', 'save'), edge('save', 'end')];
  await publish(save, report, roleCode); await checkpoint();
  await publish(draft(ids.query, 'P2查询本人凭证登记结果', [node('start', 'start'), query('rows', `select record_id,category,note,proof_file_id from ${table} where owner_id=:owner`, { owner: template('=__session_user.userCode') }), node('end', 'results', { resultType: 'data', returnData: variable('rows') })], {
    params: [], responses: [{ statusCode: '200', schema: { type: 'array', items: { type: 'object', properties: { recordId: { type: 'string' }, proofFileId: { type: 'string' } } } } }], 'x-agent': { execution: { effect: 'read' } },
  }, 'G'), report, roleCode); await checkpoint();
  const contract = await api(`/dde/meta/mcp-tools/${ids.save}?applicationId=TestOnt01&topUnit=Toftxj8v`);
  assert.equal(contract.inputSchema.properties.body.properties.proof.format, 'locode-file-id');
  assert.deepEqual(contract.inputSchema.properties.body.then.required, ['proof']);
  const session = await request('/api/agent/runtime/sessions', 'POST', { applicationId: 'TestOnt01', profileId: 'default', modelProvider: 'zhipu', model: 'glm-5.3' });
  report.sessionId = session.sessionId; sessionPath = '/api/agent/runtime/sessions/' + session.sessionId;
  report.modelCalls++; await checkpoint();
  const response = await fetch(origin + sessionPath + '/messages/stream', { method: 'POST', headers, signal: AbortSignal.timeout(240000), body: JSON.stringify({
    message: '请准备 P2测试报销凭证登记，类别 expense，用途 P2条件附件验收。我还没有上传凭证，请保留已知信息，让我在卡片上传，不要猜附件ID，也不要提交。',
    candidates: [], navigationCandidates: [], formCandidates: [{ optApiId: ids.save, definitionDigest: contract._meta.definitionDigest }],
  }) });
  const stream = await response.text(); await writeFile(new URL('locode-platform-core/target/p2-conditional-file-model.txt', root), stream);
  assert.ok(stream.includes('event: form_ready') && !stream.includes('event: error'), stream.slice(-600));
  let form = (await request(sessionPath + '/form')).form;
  assert.equal(form.values.body.category, 'expense'); assert.equal(form.values.body.note, 'P2条件附件验收'); assert.ok(!form.values.body.proof);
  const rejected = await fetch(origin + sessionPath + '/form/submit', { method: 'POST', headers, body: JSON.stringify({ revision: form.revision }) });
  assert.equal(rejected.status, 400); assert.deepEqual(await api('/dde/run/' + ids.query), []);
  report.checks.push('Real model retains known values and leaves conditional attachment missing; submit is refused without business dispatch');
  browser = await chromium.launch({ channel: 'chrome', headless: true });
  const context = await browser.newContext({ viewport: { width: 1440, height: 1100 } });
  await context.addInitScript(t => localStorage.setItem('locode2_store', JSON.stringify({ accessToken: t, user: { userCode: 'Uuxbgvbt' }, bootstrapAuth: { applicationId: 'TestOnt01', topUnit: 'Toftxj8v' } })), token);
  const page = await context.newPage();
  await page.goto(origin + '/#/app/TestOnt01/page/mu4w7smip6i4mi');
  const panel = page.locator('section[aria-label="接口参数补充"]');
  await panel.getByText('上传业务凭证', { exact: true }).waitFor({ timeout: 45000 });
  await panel.locator('input[type="file"]').setInputFiles({ name: table + '.txt', mimeType: 'text/plain', buffer: Buffer.from('P2 isolated business evidence ' + rowId) });
  await page.waitForResponse(r => r.url().endsWith(sessionPath + '/form') && r.request().method() === 'PUT' && r.status() === 200, { timeout: 45000 });
  form = (await request(sessionPath + '/form')).form;
  report.fileId = form.values.body.proof; assert.match(report.fileId, /^[A-Za-z0-9_-]+$/);
  const info = await api('/file/info/file/' + report.fileId); report.fileMetadata = { fileId: info.fileId, fileName: info.fileName, fileSize: info.fileSize };
  await page.reload(); await page.getByText(table + '.txt', { exact: true }).waitFor({ timeout: 30000 });
  const [submitted] = await Promise.all([page.waitForResponse(r => r.url().endsWith(sessionPath + '/form/submit')), page.getByRole('button', { name: /^提\s*交$/ }).click()]);
  assert.equal(submitted.status(), 200);
  report.receipt = (await request(sessionPath + '/form')).form.execution;
  assert.equal(report.receipt.result.code, 0);
  const rows = await api('/dde/run/' + ids.query); assert.equal(rows.length, 1); assert.equal(rows[0].proofFileId, report.fileId); assert.equal(rows[0].note, 'P2条件附件验收'); report.rows = rows;
  report.checks.push('Real platform upload binds the business field, reload restores filename, one browser submit persists that file ID and known values');
} catch (error) { report.errors.push(error.message); process.exitCode = 1; }
finally {
  await browser?.close();
  if (sessionPath) try { const form = (await request(sessionPath + '/form')).form; if (form) await request(sessionPath + '/form', 'DELETE', { revision: form.revision }); await request(sessionPath, 'DELETE'); report.sessionDeleted = true; } catch (e) { report.errors.push('session cleanup: ' + e.message); }
  // Keep exact fixture resources on failure for diagnosis; cleanup success after an evidence snapshot.
  await checkpoint();
  if (!report.errors.length) {
    setup.dataOptDescJson = graph([node('start', 'start'), sql('drop_table', `drop table ${table}`), node('end', 'results', { resultType: 'data', returnData: variable('drop_table') })]);
    await api('/dde/info/draft', 'PUT', setup); await api('/dde/runDraft/' + ids.setup, 'POST', {}); report.tableDropped = true;
    await cleanup(report);
    if (report.fileId) { await api('/file/info/file/' + report.fileId, 'DELETE'); report.fileDeleted = true; }
    await checkpoint();
  }
  console.log(JSON.stringify(report));
}
