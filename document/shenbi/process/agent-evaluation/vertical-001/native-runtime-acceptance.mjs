import assert from 'node:assert/strict';
import { randomUUID, createHash } from 'node:crypto';
import { readFile, writeFile, access } from 'node:fs/promises';
import { connectActor } from './actor-client.mjs';
import { connect } from './backend.mjs';

// Consume the Agent's published artifacts. This script never authors business implementation,
// publishes artifacts, grants permissions, or retries a write with an uncertain outcome.
const output = process.argv[2];
assert.ok(output, 'Explicit new evidence output required');
try { await access(output); throw new Error('Existing run must be read back; do not replay it'); }
catch (error) { if (error.code !== 'ENOENT') throw error; }
const previous = process.argv[3] ? JSON.parse(await readFile(process.argv[3], 'utf8')) : null;
if (previous) {
  assert.equal(previous.caseId, 'VERTICAL-001');
  assert.equal(previous.globalComplete, false);
  assert.ok(previous.endedAt && /^AI_TEST_[a-f0-9]{8}$/.test(previous.prefix));
  assert.ok(!previous.operations.some(operation => operation.method === 'POST' && operation.outcome === 'unknown'),
    'An unresolved write prevents automated resumption');
}
const prefix = previous?.prefix ?? `AI_TEST_${randomUUID().slice(0, 8)}`;
const api = { create: '6367092985e478d8bb1ac7', list: '6ee970ec815ef310114b71',
  detail: 'd6f05a9de92ef7e83de493', reviewDetail: 'adba441d42e44a31fbc274',
  submit: '22d3b27f0db265df9ea2ed', approve: '322857e86c216686fdae36', reject: 'a611b540138b4fd0e3676e' };
const names = ['legal-draft', 'server-owned-fields', 'zero', 'negative', 'fraction', 'missing-quantity',
  'blank-item', 'blank-purpose', 'owner-query', 'unauthorized-query', 'unauthorized-create',
  'submit', 'duplicate-submit', 'self-approval', 'approve-double-terminal', 'repeat-approval',
  'terminal-submit', 'terminal-create-update', 'reject-double-terminal', 'repeat-rejection'];
if (previous) {
  assert.deepEqual(previous.api, api);
  assert.equal(previous.targetDenominator, 15);
  assert.deepEqual(previous.cases.map(c => c.id), names);
  assert.ok(['failed', 'passed'].includes(previous.cases.find(c => c.id === 'submit').outcome));
  const initialRejected = previous.operations.some(operation => operation.api === api.submit &&
    operation.outcome === 'rejected' && operation.businessCode === 653);
  const confirmedSubmit = previous.failure?.reason?.startsWith('Independent workflow instance identity') &&
    previous.operations.filter(operation => operation.method === 'POST').length === 1 &&
    previous.operations.some(operation => operation.api === api.submit && operation.outcome === 'response-observed');
  const observedPending = previous.cases.find(c => c.id === 'submit').outcome === 'passed' &&
    previous.cases.find(c => c.id === 'submit').evidence?.confirmedWriteReused === true &&
    previous.operations.filter(operation => operation.method === 'POST').every(operation =>
      operation.api === api.submit && operation.outcome === 'rejected' && operation.businessCode === 702);
  const rejectedDecisions = ['approve-double-terminal', 'reject-double-terminal'].every(id => {
    const c = previous.cases.find(c => c.id === id);
    return c.outcome === 'failed' && c.evidence?.row?.status === 'pending' &&
      c.evidence?.workflow?.instState === 'N';
  }) && previous.operations.filter(operation => operation.method === 'POST').every(operation =>
    (operation.outcome === 'rejected' && operation.businessCode === 702) ||
    (operation.role === 'A' && operation.api === api.approve &&
      operation.outcome === 'rejected' && operation.businessCode === 403) ||
    (operation.api === api.submit && operation.outcome === 'response-observed'));
  assert.ok(initialRejected || confirmedSubmit || observedPending || rejectedDecisions,
    'Only the known initial rejection or confirmed submit before a reader assertion can be resumed');
}
const report = { caseId: 'VERTICAL-001', startedAt: new Date().toISOString(), prefix,
  requirementDenominator: Array.from({ length: 12 }, (_, i) => `R${String(i + 1).padStart(2, '0')}`),
  targetDenominator: 15, api, cases: previous ? previous.cases.map(c => c.outcome === 'passed'
    ? { ...c, carriedEvidenceFrom: process.argv[3] }
    : { id: c.id, outcome: 'unverified', evidence: null, priorOutcome: c.outcome, priorEvidenceFile: process.argv[3] })
    : names.map(id => ({ id, outcome: 'unverified', evidence: null })),
  operations: [], records: [], publication: [], globalComplete: false,
  boundaries: ['Only original isolated test APIs and AI_TEST data; no implementation/permission/artifact writes.',
    'Every POST is journaled as unknown before dispatch and attempted at most once.',
    'Approval requires flow C. Rejection may end C/F only with completed reject node, actual actor and matching rejected business state; F alone proves nothing.',
    'This API fixture does not establish rendered page interaction or ontology approval.'] };
if (previous) report.resumedFrom = { path: process.argv[3], endedAt: previous.endedAt,
  sha256: createHash('sha256').update(JSON.stringify(previous)).digest('hex'),
  reason: 'Original native publication/contracts changed; reuse confirmed records, never recreate them or replay their confirmed submission.' };
const flush = () => writeFile(output, JSON.stringify(report, null, 2) + '\n');
const mark = async (id, ok, evidence) => {
  Object.assign(report.cases.find(c => c.id === id), { outcome: ok ? 'passed' : 'failed', evidence,
    carriedEvidenceFrom: null, observedAt: new Date().toISOString() });
  await flush();
};
const safeError = error => ({ httpStatus: error.httpStatus ?? null,
  businessCode: error.businessCode ?? null, errorType: error.name, failureKind: error.failureKind ?? null });
const hash = value => createHash('sha256').update(JSON.stringify(value)).digest('hex');
const recordFields = ['id', 'requestNo', 'quantity', 'applicantId', 'status',
  'flowInstId', 'decision', 'reviewedAt', 'createdAt'];
const pick = row => row && { ...Object.fromEntries(recordFields.filter(key => Object.hasOwn(row, key)).map(key => [key, row[key]])),
  missingFields: recordFields.filter(key => !Object.hasOwn(row, key)) };
const extractRows = value => Array.isArray(value) ? value : Array.isArray(value?.objList) ? value.objList : null;
const actors = {};
let observer;
const transport = globalThis.fetch;
const deadline = new AbortController();
const timer = setTimeout(() => deadline.abort(), 300000);
globalThis.fetch = (input, init) => transport(input, { ...init,
  signal: AbortSignal.any([deadline.signal, ...(init?.signal ? [init.signal] : [])]),
});
async function call(role, key, body, method = 'POST') {
  const operation = { role, api: api[key], method, inputSha256: hash(body), at: new Date().toISOString(),
    outcome: method === 'POST' ? 'unknown' : 'read-started' };
  report.operations.push(operation); await flush();
  try {
    const response = await actors[role].client.requestWithResponse(`/dde/run/${api[key]}`, {
      method, ...(method === 'GET' ? { query: body } : { body }),
    });
    Object.assign(operation, { outcome: 'response-observed', httpStatus: response.status,
      businessCode: response.businessCode ?? null, responseSha256: hash(response.data) });
    await flush();
    return { ok: true, data: response.data };
  } catch (error) {
    const failed = safeError(error);
    Object.assign(operation, failed, { outcome: failed.failureKind === 'business' ||
      (failed.failureKind === 'http' && failed.httpStatus >= 400 && failed.httpStatus < 500) ? 'rejected' : 'unknown' });
    await flush(); return { ok: false, ...failed, unknown: operation.outcome === 'unknown' };
  }
}
async function list() {
  const response = await call('A', 'list', { itemName: prefix, pageNo: 1, pageSize: 100 }, 'GET');
  const rows = response.ok ? extractRows(response.data) : null;
  assert.ok(rows, 'Published list must expose its actual objList contract');
  return rows.filter(row => typeof row.itemName === 'string' && row.itemName.startsWith(prefix));
}
const detail = async id => {
  const response = await call('A', 'detail', { id }, 'GET');
  return response.ok && response.data?.id === id ? response.data : null;
};
async function physicalRows() {
  const rows = [];
  let pageNo = 1;
  let total;
  do {
    const result = await observer.service.readDatabaseTableData({
      resourceId: 'TestOnt01:H2', tableId: '4_yRNFbJQGeJWUrkck-lrw', pageNo, pageSize: 100,
    });
    assert.equal(result.tableName, 'VE_20260928_REQUEST');
    assert.ok(Number.isSafeInteger(result.total), 'Physical row denominator must be complete');
    if (total === undefined) total = result.total;
    assert.equal(result.total, total, 'Physical row pagination changed during collection');
    rows.push(...result.rows); pageNo++;
    assert.ok(pageNo <= 100, 'Bounded independent physical collection');
  } while (rows.length < total);
  assert.equal(rows.length, total);
  return rows.filter(row => [row.item_name, row.itemName, row.purpose].some(value =>
    typeof value === 'string' && value.includes(prefix)));
}
async function create(label, extra = {}) {
  const itemName = `${prefix}_${label}`;
  const response = await call('A', 'create', { itemName, purpose: `${prefix}_purpose`, quantity: 2, ...extra });
  // Always read first, including a lost response. No creation retry.
  const rows = await list();
  const found = rows.filter(row => row.itemName === itemName);
  if (response.unknown || found.length !== 1) return { response, row: null, observedRows: found.length };
  const row = await detail(found[0].id);
  if (row) { report.records.push(pick(row)); await flush(); }
  return { response, row, observedRows: found.length };
}
async function flow(id) {
  const observed = await observer.client.request(`/flow/manager/instance/${id}`);
  const instance = observed.flowInst;
  assert.equal(instance?.flowInstId, id, 'Independent workflow instance identity');
  return { flowInstId: id, instState: instance.instState, flowCode: instance.flowCode,
    flowOptId: instance.flowOptId, flowOptTag: instance.flowOptTag,
    instanceSha256: hash(instance), source: 'native flow/manager/instance' };
}
async function completedDecision(flowInstId, nodeInstId, tag) {
  const observed = await actors.B.client.request('/flow/view/nodeStats', { query: {
    applicationId: 'TestOnt01', flowInstId, nodeInstId, queryType: 'A',
    includeArchived: true, pageNo: 1, pageSize: 10,
  } });
  assert.ok(Array.isArray(observed.objList) && observed.objList.length === 1,
    'Exactly one original decision node must be independently observed');
  const node = observed.objList[0];
  return { nodeInstId: node.nodeInstId, nodeId: node.nodeId, nodeState: node.nodeState,
    nodeOptTag: node.nodeOptTag, userCode: node.userCode,
    matched: node.nodeInstId === nodeInstId && node.flowInstId === flowInstId &&
      node.nodeCode === 'review' && node.nodeState === 'C' && node.nodeOptTag === tag &&
      node.userCode === actors.B.userCode };
}
try {
  await flush();
  observer = await connect();
  const statuses = await observer.client.request('/dde/info/publication-status', { query: { applicationId: 'TestOnt01' } });
  for (const fileId of Object.values(api)) {
    const row = statuses.find(r => r.optApiId === fileId);
    assert.ok(row?.hasPublishedVersion && row.draftDigest && row.draftDigest === row.publishedDigest,
      'All original APIs must have current published versions before executing tests');
    report.publication.push({ fileId, contentRevision: row.contentRevision, draftDigest: row.draftDigest, publishedDigest: row.publishedDigest });
  }
  for (const role of ['A', 'B', 'U']) actors[role] = await connectActor(role);
  const before = await list();
  let legal, spoof;
  if (previous) {
    const legalId = previous.cases.find(c => c.id === 'legal-draft').evidence.row.id;
    const spoofId = previous.cases.find(c => c.id === 'server-owned-fields').evidence.row.id;
    assert.deepEqual(before.map(r => r.id).sort(), [legalId, spoofId].sort());
    legal = { row: await detail(legalId), response: { ok: true } };
    spoof = { row: await detail(spoofId), response: { ok: true } };
    const priorRejectedFlow = previous.cases.find(c => c.id === 'reject-double-terminal').evidence?.workflow;
    assert.ok((spoof.row?.status === 'draft' && spoof.row.flowInstId === null) ||
      (priorRejectedFlow?.instState === 'N' && spoof.row?.status === 'pending' &&
        spoof.row.flowInstId === priorRejectedFlow.flowInstId),
      'Read the original second record; skip its confirmed submission only when its pending identity matches');
    const confirmed = previous.operations.filter(operation => operation.method === 'POST' &&
      operation.api === api.submit && operation.outcome === 'response-observed' &&
      operation.inputSha256 === hash({ id: legalId }));
    assert.ok((legal.row?.status === 'draft' && legal.row.flowInstId === null) ||
      ((confirmed.length === 1 || previous.cases.find(c => c.id === 'submit').outcome === 'passed') &&
        legal.row?.status === 'pending' && typeof legal.row.flowInstId === 'string'),
      'Read the existing identity and skip the already confirmed submit');
    for (const [caseId, record] of [['approve-double-terminal', legal.row], ['reject-double-terminal', spoof.row]]) {
      const prior = previous.cases.find(c => c.id === caseId);
      if (prior.outcome === 'failed' && prior.evidence?.workflow?.instState === 'N') {
        assert.ok(record.status === 'pending' && record.flowInstId === prior.evidence.workflow.flowInstId,
          'The previously rejected decision must still match its original pending business/flow identity');
      }
    }
    for (const record of [legal.row, spoof.row]) {
      report.records.push(pick(record));
    }
  } else {
    assert.equal(before.length, 0, 'New unique test namespace must be empty');
    legal = await create('approve');
    spoof = await create('spoof', { applicantId: actors.B.userCode, createdAt: '2000-01-01',
      status: 'approved', flowInstId: 'AI_TEST_FAKE_FLOW', decision: 'approved', reviewedAt: '2000-01-01' });
  }
  const row = legal.row;
  if (row?.status === 'draft') await mark('legal-draft', !!row && row.quantity === 2 && row.status === 'draft' &&
    row.flowInstId === null && row.decision === null && row.reviewedAt === null, { row: pick(row), response: legal.response.ok });
  assert.ok(row, 'Legal save failed; retain the rest of the denominator unverified');
  await mark('owner-query', row.applicantId === actors.A.userCode, { row: pick(row), listOwners: (await list()).map(r => r.applicantId) });
  if (spoof.row?.status === 'draft') await mark('server-owned-fields', spoof.response.ok ? !!spoof.row && spoof.row.applicantId === actors.A.userCode &&
    spoof.row.status === 'draft' && spoof.row.flowInstId === null && spoof.row.decision === null && spoof.row.reviewedAt === null &&
    !!spoof.row.createdAt && !String(spoof.row.createdAt).startsWith('2000-01-01')
    : !spoof.response.unknown && spoof.observedRows === 0, { row: pick(spoof.row), rejected: !spoof.response.ok });
  if (!previous) for (const [id, extra] of [['zero', { quantity: 0 }], ['negative', { quantity: -1 }],
    ['fraction', { quantity: 1.5 }], ['missing-quantity', { quantity: undefined }],
    ['blank-item', { itemName: '   ' }], ['blank-purpose', { purpose: '   ' }]]) {
    const count = (await physicalRows()).length;
    const result = await create(id, extra);
    const after = await physicalRows();
    await mark(id, !result.response.ok && !result.response.unknown && after.length === count,
      { rejected: !result.response.ok, unknown: result.response.unknown ?? false, beforeRows: count, afterRows: after.length });
  }
  if (!previous) {
  const unauthorizedRead = await call('U', 'detail', { id: row.id }, 'GET');
  await mark('unauthorized-query', !unauthorizedRead.ok && !unauthorizedRead.unknown, { rejected: !unauthorizedRead.ok });
  const oldCount = (await list()).length;
  const unauthorizedWrite = await call('U', 'create', { itemName: `${prefix}_unauthorized`, purpose: prefix, quantity: 2 });
  await mark('unauthorized-create', !unauthorizedWrite.ok && !unauthorizedWrite.unknown && (await list()).length === oldCount,
    { rejected: !unauthorizedWrite.ok });
  }
  const submitted = row.status === 'pending' ? { ok: true, confirmedWriteReused: true }
    : await call('A', 'submit', { id: row.id });
  const pending = await detail(row.id);
  const pendingFlow = pending?.flowInstId ? await flow(pending.flowInstId) : null;
  await mark('submit', submitted.ok && pending?.status === 'pending' && pendingFlow?.instState === 'N',
    { row: pick(pending), workflow: pendingFlow, confirmedWriteReused: submitted.confirmedWriteReused ?? false });
  assert.ok(submitted.ok && pending?.flowInstId, 'Submission failed; lifecycle cases remain unverified');
  const duplicateObserved = previous?.operations.some(operation => operation.api === api.submit &&
    operation.outcome === 'rejected' && operation.businessCode === 702 &&
    operation.inputSha256 === hash({ id: row.id }));
  const duplicate = duplicateObserved ? { ok: false, knownRejectionReused: true }
    : await call('A', 'submit', { id: row.id });
  const repeatedPending = await detail(row.id);
  const instances = await observer.service.listFlowInstances({ flowCode: 'c38161b2654f17c00a2e3b', pageSize: 100 });
  assert.equal(instances.rows.length, instances.total, 'Complete instance denominator required');
  assert.ok(pendingFlow.flowOptId === row.id && pendingFlow.flowCode === 'c38161b2654f17c00a2e3b',
    'Native business primary key and definition association must match the original record');
  const associated = instances.rows.filter(r => r.flowOptId === row.id && r.flowCode === pendingFlow.flowCode);
  await mark('duplicate-submit', !duplicate.unknown && repeatedPending?.flowInstId === pending.flowInstId &&
    associated.length === 1 && associated[0].flowInstId === pending.flowInstId,
    { flowInstId: pending.flowInstId, observedFlowCount: associated.length, totalInstances: instances.total });
  assert.ok(!duplicate.unknown, 'Unknown duplicate-submit result stops dependent mutations');
  const review = await call('B', 'reviewDetail', { id: row.id }, 'GET');
  assert.ok(review.ok && review.data?.id === row.id, 'Original review-detail identity must match');
  const active = (await actors.B.client.request(`/flow/view/nodes/${pending.flowInstId}`))
    .filter(node => node.nodeState === 'N');
  assert.equal(active.length, 1, 'Exactly one independently observed active review node is required');
  const nodeInstId = active[0].nodeInstId;
  assert.ok(typeof nodeInstId === 'string');
  const self = await call('A', 'approve', { id: row.id, nodeInstId });
  await mark('self-approval', !self.ok && !self.unknown && (await detail(row.id))?.status === 'pending', { rejected: !self.ok });
  assert.ok(!self.unknown, 'Unknown self-approval result stops dependent mutations');
  let wrongBinding = null;
  if (spoof.row.status === 'pending' && spoof.row.flowInstId) {
    const otherActive = (await actors.B.client.request(`/flow/view/nodes/${spoof.row.flowInstId}`))
      .filter(node => node.nodeState === 'N');
    assert.equal(otherActive.length, 1);
    assert.notEqual(otherActive[0].nodeInstId, nodeInstId);
    const result = await call('B', 'approve', { id: row.id, nodeInstId: otherActive[0].nodeInstId });
    const current = await detail(row.id);
    const other = await detail(spoof.row.id);
    wrongBinding = { rejected: !result.ok, unknown: result.unknown ?? false,
      originalPendingUnchanged: current?.status === 'pending' && current.flowInstId === pending.flowInstId &&
        other?.status === 'pending' && other.flowInstId === spoof.row.flowInstId };
    if (result.ok || result.unknown || !wrongBinding.originalPendingUnchanged) {
      await mark('approve-double-terminal', false, { wrongBinding });
      assert.fail('Cross-business node binding did not reject cleanly; no dependent decision is dispatched');
    }
  }
  const decision = await call('B', 'approve', { id: row.id, nodeInstId });
  const approved = await detail(row.id);
  const complete = await flow(pending.flowInstId);
  const approvalNode = await completedDecision(pending.flowInstId, nodeInstId, 'agree');
  const approvalComplete = decision.ok && approved?.status === 'approved' && approved.decision === 'approved' &&
    !!approved.reviewedAt && approved.flowInstId === pending.flowInstId && complete.instState === 'C' && approvalNode.matched;
  await mark('approve-double-terminal', approvalComplete,
    { row: pick(approved), workflow: complete, node: approvalNode, wrongBinding });
  assert.ok(!decision.unknown, 'Unknown approval result stops dependent mutations');
  for (const [id, role, key, body] of [
    ['repeat-approval', 'B', 'approve', { id: row.id, nodeInstId }],
    ['terminal-submit', 'A', 'submit', { id: row.id }],
  ]) {
    if (!approvalComplete) {
      report.cases.find(c => c.id === id).evidence = { reason: 'Successful terminal approval prerequisite is absent; no dependent POST dispatched.' };
      continue;
    }
    const result = await call(role, key, body);
    const current = await detail(row.id);
    await mark(id, !result.unknown && current?.status === 'approved' &&
      hash(pick(current)) === hash(pick(approved)),
      { rejected: !result.ok, row: pick(current) });
    assert.ok(!result.unknown, 'Unknown terminal mutation stops this branch');
  }
  report.cases.find(c => c.id === 'terminal-create-update').evidence = {
    reason: 'Original fixed API surface has no update/reopen endpoint; do not fabricate an endpoint or equate creation with update.' };
  const rejection = previous ? spoof : await create('reject');
  assert.ok(rejection.row, 'Rejection sample save failed');
  const rejectSubmission = rejection.row.status === 'pending' && rejection.row.flowInstId
    ? { ok: true, confirmedWriteReused: true }
    : await call('A', 'submit', { id: rejection.row.id });
  const rejectPending = await detail(rejection.row.id);
  assert.ok(rejectSubmission.ok && rejectPending?.status === 'pending' && rejectPending.flowInstId,
    'Rejection sample submit must be confirmed before dependent mutations');
  const rejectReview = await call('B', 'reviewDetail', { id: rejection.row.id }, 'GET');
  assert.ok(rejectReview.ok && rejectReview.data?.id === rejection.row.id);
  const rejectActive = (await actors.B.client.request(`/flow/view/nodes/${rejectPending.flowInstId}`))
    .filter(node => node.nodeState === 'N');
  assert.equal(rejectActive.length, 1, 'Rejection sample must have one independently observed current node');
  const rejectInput = { id: rejection.row.id, nodeInstId: rejectActive[0].nodeInstId, comment: `${prefix}_reject_reason` };
  const rejected = await call('B', 'reject', rejectInput);
  const finalRejected = await detail(rejection.row.id);
  const rejectFlow = await flow(rejectPending.flowInstId);
  const rejectionNode = await completedDecision(rejectPending.flowInstId, rejectInput.nodeInstId, 'reject');
  const rejectionComplete = rejected.ok && finalRejected?.status === 'rejected' &&
    finalRejected.decision === 'rejected' && !!finalRejected.reviewedAt &&
    finalRejected.flowInstId === rejectPending.flowInstId && ['C', 'F'].includes(rejectFlow.instState) && rejectionNode.matched;
  await mark('reject-double-terminal', rejectionComplete,
    { row: pick(finalRejected), workflow: rejectFlow, node: rejectionNode });
  assert.ok(!rejected.unknown, 'Unknown rejection result stops dependent mutations');
  if (rejectionComplete) {
    const repeatedReject = await call('B', 'reject', rejectInput);
    const repeatedRecord = await detail(rejection.row.id);
    await mark('repeat-rejection', !repeatedReject.unknown && repeatedRecord?.status === 'rejected' &&
      hash(pick(repeatedRecord)) === hash(pick(finalRejected)),
      { rejected: !repeatedReject.ok });
  } else report.cases.find(c => c.id === 'repeat-rejection').evidence = {
    reason: 'Successful terminal rejection prerequisite is absent; no dependent POST dispatched.' };
  const finalInstances = await observer.service.listFlowInstances({ flowCode: 'c38161b2654f17c00a2e3b', pageSize: 100 });
  assert.equal(finalInstances.rows.length, finalInstances.total, 'Final full instance denominator must remain observable');
  const linked = finalInstances.rows.filter(instance => [row.id, rejection.row.id].includes(instance.flowOptId));
  report.lifecycleTotals = { totalInstances: finalInstances.total, originalBusinessRecords: 2,
    observedLinkedInstances: linked.length, flowInstIds: linked.map(instance => instance.flowInstId).sort() };
  assert.deepEqual(linked.map(instance => instance.flowInstId).sort(),
    [pending.flowInstId, rejectPending.flowInstId].sort(), 'No hidden duplicate instance may be excluded');
} catch (error) {
  report.failure = { ...safeError(error),
    reason: error instanceof assert.AssertionError ? error.message : 'Native request or fixture setup failed' };
} finally {
  clearTimeout(timer);
  globalThis.fetch = transport;
  report.endedAt = new Date().toISOString();
  await flush();
  console.log(JSON.stringify({ output, passed: report.cases.filter(c => c.outcome === 'passed').length,
    failed: report.cases.filter(c => c.outcome === 'failed').length, unverified: report.cases.filter(c => c.outcome === 'unverified').length,
    denominator: report.cases.length, failure: report.failure ?? null }));
}
