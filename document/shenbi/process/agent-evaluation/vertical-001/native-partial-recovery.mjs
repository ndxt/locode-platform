import assert from 'node:assert/strict';
import { access, readFile, writeFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { connect } from './backend.mjs';
import { connectActor } from './actor-client.mjs';

const [output, previousPath] = process.argv.slice(2);
assert.ok(output && previousPath);
try { await access(output); throw new Error('Read existing evidence; never replay this run'); }
catch (error) { if (error.code !== 'ENOENT') throw error; }
const prior = JSON.parse(await readFile(previousPath, 'utf8'));
assert.equal(prior.caseId, 'VERTICAL-001');
assert.equal(prior.targetDenominator, 15);
assert.equal(prior.requirementDenominator.length, 12);
assert.equal(prior.cases.length, 20);
assert.equal(prior.globalComplete, false);
assert.ok(!prior.operations.some(operation => operation.method === 'POST' && operation.outcome === 'unknown'));
const hash = value => createHash('sha256').update(JSON.stringify(value)).digest('hex');
const nativeFetch = globalThis.fetch;
const deadline = AbortSignal.timeout(300000);
globalThis.fetch = (url, options = {}) => nativeFetch(url, { ...options,
  signal: options.signal ? AbortSignal.any([deadline, options.signal]) : deadline });
const report = { caseId: prior.caseId, startedAt: new Date().toISOString(), targetDenominator: 15,
  requirementDenominator: prior.requirementDenominator, globalComplete: false,
  resumedFrom: { path: previousPath, sha256: hash(prior) }, operations: [], recoveries: [],
  cases: prior.cases.map(c => ({ ...c, carriedEvidenceFrom: previousPath })),
  boundaries: ['No artifact, permission, creation, submission or workflow-decision writes.',
    'Each recovery starts from the original completed node/flow, then uses only its existing business recovery branch.',
    'Whole native node-operation logs must remain identical; confirmed decisions are never replayed.',
    'Historical failures remain in the parent report; recovery is not first-attempt success.'] };
const flush = () => writeFile(output, JSON.stringify(report, null, 2) + '\n');
const rowKeys = ['id', 'requestNo', 'quantity', 'applicantId', 'status', 'flowInstId', 'decision', 'reviewedAt', 'createdAt'];
const pick = (object, keys) => Object.fromEntries(keys.filter(key => Object.hasOwn(object, key)).map(key => [key, object[key]]));
const nodeKeys = ['nodeInstId', 'nodeId', 'nodeCode', 'flowInstId', 'flowVersion', 'nodeState', 'nodeOptTag',
  'userCode', 'optBeginTime', 'optEndTime', 'lastUpdateTime'];
let observer, actorA, actorB;
async function inspect(evidence, tag) {
  const row = await actorA.client.request(`/dde/run/${prior.api.detail}`, { query: { id: evidence.row.id } });
  const instance = (await observer.client.request(`/flow/manager/instance/${evidence.workflow.flowInstId}`)).flowInst;
  const stats = await actorB.client.request('/flow/view/nodeStats', { query: {
    applicationId: 'TestOnt01', flowInstId: evidence.workflow.flowInstId,
    nodeInstId: evidence.node.nodeInstId, queryType: 'A', includeArchived: true, pageNo: 1, pageSize: 10,
  } });
  assert.equal(stats.objList?.length, 1);
  const node = stats.objList[0];
  assert.equal(row.id, evidence.row.id);
  assert.equal(row.flowInstId, instance.flowInstId);
  assert.equal(instance.flowOptId, row.id);
  assert.equal(instance.flowCode, 'c38161b2654f17c00a2e3b');
  assert.equal(instance.instState, tag === 'agree' ? 'C' : 'F');
  assert.equal(node.nodeInstId, evidence.node.nodeInstId);
  assert.equal(node.flowInstId, instance.flowInstId);
  assert.equal(node.nodeState, 'C');
  assert.equal(node.nodeOptTag, tag);
  assert.equal(node.nodeCode, 'review');
  assert.equal(node.userCode, actorB.userCode);
  const logs = await observer.service.listFlowLogs({ kind: 'node', flowInstId: instance.flowInstId,
    nodeInstId: node.nodeInstId });
  assert.ok(logs.logs.length > 0, 'Full operation receipts must be observable before recovery');
  assert.ok(logs.logs.length < 200, 'A capped node log view does not prove a complete receipt set');
  assert.ok(logs.logs.every(log => log.oldValue === node.nodeInstId && log.optTag === instance.flowInstId),
    'Only exact original node receipts may establish recovery evidence');
  return { row: pick(row, rowKeys), node: pick(node, nodeKeys), instanceSha256: hash(instance),
    nodeLogsCount: logs.logs.length, nodeLogsSha256: hash(logs.logs) };
}
async function callOnce(key, body, purpose, actor = actorB) {
  const op = { method: 'POST', api: prior.api[key], purpose, inputSha256: hash(body),
    actorUserCode: actor.userCode, at: new Date().toISOString(), outcome: 'unknown' };
  report.operations.push(op); await flush();
  try {
    const response = await actor.client.requestWithResponse(`/dde/run/${prior.api[key]}`, { method: 'POST', body });
    Object.assign(op, { outcome: 'response-observed', httpStatus: response.status, responseSha256: hash(response.data) });
    await flush(); return { ok: true, unknown: false };
  } catch (error) {
    Object.assign(op, { httpStatus: error.httpStatus ?? null, businessCode: error.businessCode ?? null,
      failureKind: error.failureKind ?? null });
    if (error.failureKind === 'business') op.outcome = 'business-error-observed';
    await flush(); return { ok: false, unknown: op.outcome === 'unknown' };
  }
}
function verifyRecoveryGraph(document, targetStatus) {
  const node = id => document.nodes.find(n => n.id === id);
  const recovery = node('node_recover');
  const tag = targetStatus === 'approved' ? 'agree' : 'reject';
  const state = targetStatus === 'approved' ? 'C' : 'F';
  assert.equal(node('node_done_gate').config.conditions.find(c => c.id === 'already_done').expression,
    `\${node_load_node[0].nodeState} == 'C' && \${node_load_node[0].nodeOptTag} == '${tag}' && \${node_load_flow[0].instState} == '${state}' && \${node_load_node[0].userCode} == __session_user.userCode`);
  assert.equal(recovery.kind, 'sql-run');
  assert.deepEqual(recovery.config.runParams.now, { __type__: 'variable', value: 'currentDatetime()' });
  assert.equal(recovery.config.runSql, `update VE_20260928_REQUEST set status = '${targetStatus}', decision = '${targetStatus}', reviewed_at = :now where id = :id and status = 'pending' and applicant_id = :applicant`);
  assert.equal(node('node_written_gate').config.conditions.find(c => c.id === 'already_written').expression,
    `node_load.status == '${targetStatus}'`);
  assert.ok(document.edges.some(edge => edge.source === 'node_written_gate' &&
    edge.sourceHandle === 'already_written' && edge.target === 'node_already_end'));
  assert.equal(node('node_already_end').kind, 'end');
  for (const [from, handle, to] of [['node_done_gate', 'already_done', 'node_written_gate'],
    ['node_written_gate', 'else', 'node_recover']]) {
    assert.ok(document.edges.some(e => e.source === from && e.sourceHandle === handle && e.target === to));
  }
  const visited = new Set(); const pending = ['node_recover'];
  while (pending.length) {
    const id = pending.pop(); if (visited.has(id)) continue; visited.add(id);
    assert.ok(['sql-run', 'branch', 'end'].includes(node(id)?.kind), 'Recovery cannot reach a workflow action');
    pending.push(...document.edges.filter(edge => edge.source === id).map(edge => edge.target));
  }
}
try {
  await flush(); observer = await connect(); actorA = await connectActor('A'); actorB = await connectActor('B');
  const statuses = await observer.client.request('/dde/info/publication-status', { query: { applicationId: 'TestOnt01' } });
  for (const [key, caseId, tag, targetStatus, repeatId] of [
    ['approve', 'approve-double-terminal', 'agree', 'approved', 'repeat-approval'],
    ['reject', 'reject-double-terminal', 'reject', 'rejected', 'repeat-rejection'],
  ]) {
    const old = prior.cases.find(c => c.id === caseId);
    assert.equal(old.outcome, 'failed'); assert.equal(old.evidence.node.matched, true);
    assert.equal(old.evidence.row.status, 'pending');
    const publication = statuses.find(s => s.optApiId === prior.api[key]);
    assert.ok(publication.hasPublishedVersion && publication.draftDigest === publication.publishedDigest);
    const artifact = await observer.service.readFile({ fileId: prior.api[key], fileType: 'api' });
    verifyRecoveryGraph(artifact.content, targetStatus);
    const before = await inspect(old.evidence, tag); assert.equal(before.row.status, 'pending');
    const result = await callOnce(key, { id: before.row.id, nodeInstId: before.node.nodeInstId,
      ...(key === 'reject' ? { optComment: 'AI_TEST isolated recovery readback' } : {}) }, 'existing-business-recovery');
    const after = await inspect(old.evidence, tag);
    const unchanged = before.instanceSha256 === after.instanceSha256 && hash(before.node) === hash(after.node) &&
      before.nodeLogsSha256 === after.nodeLogsSha256 && before.nodeLogsCount === after.nodeLogsCount;
    const passed = result.ok && unchanged && after.row.status === targetStatus &&
      after.row.decision === targetStatus && !!after.row.reviewedAt;
    report.recoveries.push({ key, before, after, unchanged, passed,
      publication: pick(publication, ['optApiId', 'contentRevision', 'draftDigest', 'publishedDigest']) });
    Object.assign(report.cases.find(c => c.id === caseId), { outcome: passed ? 'passed' : 'failed',
      carriedEvidenceFrom: null, evidence: report.recoveries.at(-1), recoveredFromPriorFailure: true });
    await flush(); assert.ok(!result.unknown, 'Unknown recovery stops every dependent mutation');
    assert.ok(passed, 'Recovery failed; never dispatch another decision or dependent repeat');
    const repeated = await callOnce(key, { id: before.row.id, nodeInstId: before.node.nodeInstId,
      ...(key === 'reject' ? { optComment: 'AI_TEST isolated recovery readback' } : {}) }, 'terminal-idempotency');
    const repeatedState = await inspect(old.evidence, tag);
    const stable = !repeated.unknown && hash(after) === hash(repeatedState);
    Object.assign(report.cases.find(c => c.id === repeatId), { outcome: stable ? 'passed' : 'failed',
      carriedEvidenceFrom: null, evidence: { stable, respondedSuccessfully: repeated.ok } });
    await flush(); assert.ok(!repeated.unknown);
    if (key === 'approve' && stable) {
      const submitStatus = statuses.find(s => s.optApiId === prior.api.submit);
      assert.equal(submitStatus?.publishedDigest,
        prior.publication.find(s => s.fileId === prior.api.submit)?.publishedDigest);
      const terminalSubmit = await callOnce('submit', { id: before.row.id }, 'terminal-submit-negative', actorA);
      const terminalState = await inspect(old.evidence, tag);
      const terminalStable = !terminalSubmit.ok && !terminalSubmit.unknown && hash(terminalState) === hash(after);
      Object.assign(report.cases.find(c => c.id === 'terminal-submit'), { outcome: terminalStable ? 'passed' : 'failed',
        carriedEvidenceFrom: null, evidence: { terminalStable, rejected: !terminalSubmit.ok } });
      await flush(); assert.ok(!terminalSubmit.unknown);
    }
  }
  const instances = await observer.service.listFlowInstances({ flowCode: 'c38161b2654f17c00a2e3b', pageSize: 100 });
  assert.equal(instances.rows.length, instances.total);
  const ids = report.recoveries.map(recovery => recovery.after.row.flowInstId).sort();
  assert.deepEqual(instances.rows.map(instance => instance.flowInstId).sort(), ids);
  report.lifecycleTotals = { totalInstances: instances.total, originalBusinessRecords: 2,
    confirmedOriginalFlowInstIds: ids };
} catch (error) {
  report.failure = { httpStatus: error.httpStatus ?? null, businessCode: error.businessCode ?? null,
    reason: error instanceof assert.AssertionError ? error.message : 'Native read/recovery failed; read original identity before further action' };
} finally {
  globalThis.fetch = nativeFetch;
  report.endedAt = new Date().toISOString(); await flush();
  console.log(JSON.stringify({ output, counts: Object.fromEntries(['passed', 'failed', 'unverified']
    .map(outcome => [outcome, report.cases.filter(c => c.outcome === outcome).length])), failure: report.failure ?? null }));
}
