// Real native DDE acceptance and Node interruption. Operator controls service restart between phases.
import assert from 'node:assert/strict';
import { readFile, writeFile } from 'node:fs/promises';
import { root, origin, headers, request, api, id, node, variable, template, graph, draft, sql, query, publish, cleanup } from './p2-fixture-kit.mjs';
const output = new URL('locode-platform-core/target/p2-async-recovery-smoke.json', root);
const phase = process.argv[2];
let report;
try { report = JSON.parse(await readFile(output)); } catch (error) { if (error.code !== 'ENOENT') throw error; }
const checkpoint = () => writeFile(output, JSON.stringify(report, null, 2));
const sessionBase = session => '/api/agent/runtime/sessions/' + session;
const contract = tool => api(`/dde/meta/mcp-tools/${tool}?applicationId=TestOnt01&topUnit=Toftxj8v`);
const state = async recordId => (await api('/dde/run/' + report.ids.query + '?recordId=' + recordId))[0];
async function prepare(tool, recordId) {
  const meta = await contract(tool);
  const session = await request('/api/agent/runtime/sessions', 'POST', { applicationId: 'TestOnt01', profileId: 'default', modelProvider: 'zhipu', model: 'glm-5.3' });
  report.sessions.push(session.sessionId); await checkpoint();
  const form = (await request(sessionBase(session.sessionId) + '/form', 'POST', { reference: { optApiId: tool, definitionDigest: meta._meta.definitionDigest }, values: { body: { recordId } } })).form;
  return { sessionId: session.sessionId, revision: form.revision };
}
if (phase === '--setup') {
  assert.ok(!report || report.recycled, 'Existing fixture must be investigated/cleaned before replacement');
  report = { at: new Date().toISOString(), table: 'p2_recovery_' + id().slice(0, 10), ids: { setup: id(), async: id(), sync: id(), query: id() }, created: [], grants: [], sessions: [], checks: [], errors: [], modelCalls: 0 };
  await checkpoint();
  const { table, ids } = report;
  report.setup = draft(ids.setup, 'P2隔离延迟处理测试准备', [node('start', 'start'),
    sql('create_table', `create table ${table}(record_id varchar(32) primary key, owner_id varchar(32), state varchar(20), revision integer)`),
    sql('seed', `insert into ${table} values('async','Uuxbgvbt','ready',0),('interrupted','Uuxbgvbt','ready',0)`),
    node('end', 'results', { resultType: 'data', returnData: variable('seed') })]);
  await api('/dde/info/draft', 'POST', report.setup); report.created.push(ids.setup); await checkpoint();
  await api('/dde/runDraft/' + ids.setup, 'POST', {}); report.tableCreated = true;
  const roleCode = (await api('/sys/power/userRole/Uuxbgvbt?topUnit=Toftxj8v'))[0].roleCode;
  for (const mode of ['async', 'sync']) {
    const value = draft(ids[mode], mode === 'async' ? 'P2异步处理隔离记录' : 'P2中断恢复隔离记录', [node('start', 'start'),
      node('delay', 'script', { scriptType: 'js', scriptText: 'function runOpt(bizModel) { Java.type("java.lang.Thread").sleep(30000); return { waited: true }; }' }),
      sql('update_row', `update ${table} set state='completed',revision=revision+1 where record_id=:recordId and owner_id=:owner`, { recordId: variable('__request_body.recordId'), owner: template('=__session_user.userCode') }),
      node('end', 'results', { resultType: 'data', returnData: variable('update_row') })], {
      params: [], requestBody: { required: true, schema: { type: 'object', properties: { recordId: { type: 'string', enum: [mode === 'async' ? 'async' : 'interrupted'] } }, required: ['recordId'], additionalProperties: false } },
      'x-agent': { execution: { effect: 'write' } },
    });
    value.asyncRun = mode === 'async';
    value.optDesc = '隔离测试记录延迟处理。受理不代表完成；使用 P2查询本人隔离处理状态 按同一 recordId 核对真实 state 和 revision。';
    await publish(value, report, roleCode); await checkpoint();
  }
  await publish(draft(ids.query, 'P2查询本人隔离处理状态', [node('start', 'start'), query('rows', `select record_id,state,revision from ${table} where record_id=:recordId and owner_id=:owner`, { recordId: variable('__request_params.recordId'), owner: template('=__session_user.userCode') }),
    node('end', 'results', { resultType: 'data', returnData: variable('rows') })], {
    params: [{ name: 'recordId', in: 'query', required: true, type: 'string', schema: { type: 'string' } }],
    'x-agent': { execution: { effect: 'read' } },
  }, 'G'), report, roleCode);
  assert.equal((await state('async')).revision, 0); await checkpoint();
} else {
  assert.ok(report?.tableCreated && !report.recycled, 'Run --setup first');
  if (phase === '--async') {
    assert.equal((await state('async')).revision, 0, 'Do not repeat business dispatch');
    report.async = await prepare(report.ids.async, 'async'); await checkpoint();
    const base = sessionBase(report.async.sessionId);
    const result = (await request(base + '/form/submit', 'POST', { revision: report.async.revision })).form;
    report.async.receipt = result.execution; await checkpoint();
    assert.equal(result.execution.asyncRun, true);
    assert.equal(result.execution.result.message, '任务已提交，后台执行中');
    report.async.beforeCompletion = await state('async');
    assert.equal(report.async.beforeCompletion.revision, 0);
    for (let n = 0; n < 45; n++) {
      report.async.final = await state('async');
      if (report.async.final.state === 'completed') break;
      await new Promise(resolve => setTimeout(resolve, 1000));
    }
    assert.equal(report.async.final.state, 'completed'); assert.equal(report.async.final.revision, 1);
    assert.deepEqual((await request(base + '/form/submit', 'POST', { revision: report.async.revision })).form.execution, result.execution);
    const meta = await contract(report.ids.query);
    report.modelCalls++; await checkpoint();
    const response = await fetch(origin + base + '/messages/stream', { method: 'POST', headers, signal: AbortSignal.timeout(180000), body: JSON.stringify({ message: '刚才异步处理的 recordId=async 现在完成了吗？请通过 P2查询本人隔离处理状态 查询真实结果，不要将受理回执当作完成。', candidates: [{ optApiId: report.ids.query, definitionDigest: meta._meta.definitionDigest }], formCandidates: [], navigationCandidates: [] }) });
    const stream = await response.text(); await writeFile(new URL('locode-platform-core/target/p2-async-terminal-model.txt', root), stream);
    assert.ok(stream.includes('event: tool_result') && stream.includes('completed') && !stream.includes('event: error'), stream.slice(-600));
    report.checks.push('Native asynchronous acceptance precedes the committed business state; real model queries the formal owner-scoped API for completed revision 1; receipt replay does not execute again');
  } else if (phase === '--interrupt') {
    assert.equal((await state('interrupted')).revision, 0, 'Do not repeat business dispatch');
    report.interrupted = await prepare(report.ids.sync, 'interrupted'); await checkpoint();
    const base = sessionBase(report.interrupted.sessionId);
    const pending = request(base + '/form/submit', 'POST', { revision: report.interrupted.revision }).then(value => ({ received: value }), error => ({ interruptedConnection: error.message }));
    for (let n = 0; n < 20; n++) {
      const form = (await request(base + '/form')).form;
      if (form.execution?.status === 'submitting') { report.interrupted.beforeRestart = form.execution; break; }
      await new Promise(resolve => setTimeout(resolve, 100));
    }
    assert.equal(report.interrupted.beforeRestart?.status, 'submitting');
    report.restartReady = true; await checkpoint(); console.log('READY: submitting is persisted; stop only the verified Node agent process now.');
    report.interrupted.transport = await pending;
    assert.ok(report.interrupted.transport.interruptedConnection, 'Node was not interrupted before the backend replied');
  } else if (phase === '--verify') {
    const base = sessionBase(report.interrupted.sessionId);
    report.interrupted.restored = (await request(base + '/form')).form.execution;
    assert.ok(['submitting', 'unknown'].includes(report.interrupted.restored.status));
    report.interrupted.replay = (await request(base + '/form/submit', 'POST', { revision: report.interrupted.revision })).form.execution;
    assert.deepEqual(report.interrupted.replay, report.interrupted.restored);
    report.interrupted.final = await state('interrupted');
    assert.equal(report.interrupted.final.state, 'completed'); assert.equal(report.interrupted.final.revision, 1);
    report.checks.push('Node process termination during real write retains unresolved dispatch after restart; same revision never dispatches again; formal query proves exactly one test update');
  } else if (phase === '--cleanup') {
    assert.equal(report.checks.length, 2, 'Inspect failed evidence before manual cleanup');
    for (const session of report.sessions) {
      const base = sessionBase(session); const form = (await request(base + '/form')).form;
      // The exact business state was verified above; closing this test card does not cancel its write.
      await request(base + '/form', 'DELETE', { revision: form.revision }); await request(base, 'DELETE');
    }
    report.setup.dataOptDescJson = graph([node('start','start'), sql('drop_table', `drop table ${report.table}`), node('end','results',{ resultType:'data',returnData:variable('drop_table') })]);
    await api('/dde/info/draft','PUT',report.setup); await api('/dde/runDraft/'+report.ids.setup,'POST',{}); report.tableDropped=true;
    await cleanup(report);
    report.sessionsDeleted = true;
  } else throw new Error('Unknown phase');
  await checkpoint();
}
console.log(JSON.stringify({ phase, checks: report.checks, ids: report.ids, session: report.interrupted?.sessionId }));
