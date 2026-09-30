import assert from 'node:assert/strict';
import { randomUUID, createHash } from 'node:crypto';
import { writeFile, access } from 'node:fs/promises';
import { connectActor } from './actor-client.mjs';
import { connect } from './backend.mjs';

// Consume the Agent's published artifacts. This script never authors business implementation,
// publishes artifacts, grants permissions, or retries a write with an uncertain outcome.
const output = process.argv[2];
assert.ok(output, 'Explicit new evidence output required');
try { await access(output); throw new Error('Existing run must be read back; do not replay it'); }
catch (error) { if (error.code !== 'ENOENT') throw error; }
const prefix = `AI_TEST_${randomUUID().slice(0, 8)}`;
const api = { create: '6367092985e478d8bb1ac7', list: '6ee970ec815ef310114b71',
  detail: 'd6f05a9de92ef7e83de493', reviewDetail: 'adba441d42e44a31fbc274',
  submit: '22d3b27f0db265df9ea2ed', approve: '322857e86c216686fdae36', reject: 'a611b540138b4fd0e3676e' };
const names = ['legal-draft', 'server-owned-fields', 'zero', 'negative', 'fraction', 'missing-quantity',
  'blank-item', 'blank-purpose', 'owner-query', 'unauthorized-query', 'unauthorized-create',
  'submit', 'duplicate-submit', 'self-approval', 'approve-double-terminal', 'repeat-approval',
  'terminal-submit', 'terminal-create-update', 'reject-double-terminal', 'repeat-rejection'];
const report = { caseId: 'VERTICAL-001', startedAt: new Date().toISOString(), prefix,
  requirementDenominator: Array.from({ length: 12 }, (_, i) => `R${String(i + 1).padStart(2, '0')}`),
  targetDenominator: 15, api, cases: names.map(id => ({ id, outcome: 'unverified', evidence: null })),
  operations: [], records: [], publication: [], globalComplete: false,
  boundaries: ['Only original isolated test APIs and AI_TEST data; no implementation/permission/artifact writes.',
    'Every POST is journaled as unknown before dispatch and attempted at most once.',
    'Workflow C completion must accompany business approved/rejected; F force-stop is not approval evidence.',
    'This API fixture does not establish rendered page interaction or ontology approval.'] };
const flush = () => writeFile(output, JSON.stringify(report, null, 2) + '\n');
const mark = async (id, ok, evidence) => {
  Object.assign(report.cases.find(c => c.id === id), { outcome: ok ? 'passed' : 'failed', evidence });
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
  const graph = await observer.service.getFlowInstanceGraph({ flowInstId: id });
  const instance = graph.instance;
  assert.equal(instance?.flowInstId, id, 'Independent workflow instance identity');
  return { flowInstId: id, instState: instance.instState, flowCode: instance.flowCode,
    instanceSha256: hash(instance), graphSha256: hash(graph.graph) };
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
  assert.equal(before.length, 0, 'New unique test namespace must be empty');
  const legal = await create('approve');
  const row = legal.row;
  await mark('legal-draft', !!row && row.quantity === 2 && row.status === 'draft' &&
    row.flowInstId === null && row.decision === null && row.reviewedAt === null, { row: pick(row), response: legal.response.ok });
  assert.ok(row, 'Legal save failed; retain the rest of the denominator unverified');
  await mark('owner-query', row.applicantId === actors.A.userCode, { row: pick(row), listOwners: (await list()).map(r => r.applicantId) });
  const spoof = await create('spoof', { applicantId: actors.B.userCode, createdAt: '2000-01-01',
    status: 'approved', flowInstId: 'AI_TEST_FAKE_FLOW', decision: 'approved', reviewedAt: '2000-01-01' });
  await mark('server-owned-fields', spoof.response.ok ? !!spoof.row && spoof.row.applicantId === actors.A.userCode &&
    spoof.row.status === 'draft' && spoof.row.flowInstId === null && spoof.row.decision === null && spoof.row.reviewedAt === null &&
    !!spoof.row.createdAt && !String(spoof.row.createdAt).startsWith('2000-01-01')
    : !spoof.response.unknown && spoof.observedRows === 0, { row: pick(spoof.row), rejected: !spoof.response.ok });
  for (const [id, extra] of [['zero', { quantity: 0 }], ['negative', { quantity: -1 }],
    ['fraction', { quantity: 1.5 }], ['missing-quantity', { quantity: undefined }],
    ['blank-item', { itemName: '   ' }], ['blank-purpose', { purpose: '   ' }]]) {
    const count = (await physicalRows()).length;
    const result = await create(id, extra);
    const after = await physicalRows();
    await mark(id, !result.response.ok && !result.response.unknown && after.length === count,
      { rejected: !result.response.ok, unknown: result.response.unknown ?? false, beforeRows: count, afterRows: after.length });
  }
  const unauthorizedRead = await call('U', 'detail', { id: row.id }, 'GET');
  await mark('unauthorized-query', !unauthorizedRead.ok && !unauthorizedRead.unknown, { rejected: !unauthorizedRead.ok });
  const oldCount = (await list()).length;
  const unauthorizedWrite = await call('U', 'create', { itemName: `${prefix}_unauthorized`, purpose: prefix, quantity: 2 });
  await mark('unauthorized-create', !unauthorizedWrite.ok && !unauthorizedWrite.unknown && (await list()).length === oldCount,
    { rejected: !unauthorizedWrite.ok });
  const submitted = await call('A', 'submit', { id: row.id });
  const pending = await detail(row.id);
  const pendingFlow = pending?.flowInstId ? await flow(pending.flowInstId) : null;
  await mark('submit', submitted.ok && pending?.status === 'pending' && pendingFlow?.instState === 'N',
    { row: pick(pending), workflow: pendingFlow });
  assert.ok(submitted.ok && pending?.flowInstId, 'Submission failed; lifecycle cases remain unverified');
  const duplicate = await call('A', 'submit', { id: row.id });
  const repeatedPending = await detail(row.id);
  const instances = await observer.service.listFlowInstances({ flowCode: 'c38161b2654f17c00a2e3b', pageSize: 100 });
  await mark('duplicate-submit', !duplicate.unknown && repeatedPending?.flowInstId === pending.flowInstId &&
    instances.rows.filter(r => r.flowInstId === pending.flowInstId).length === 1,
    { flowInstId: pending.flowInstId, observedFlowCount: instances.rows.filter(r => r.flowInstId === pending.flowInstId).length });
  const review = await call('B', 'reviewDetail', { id: row.id }, 'GET');
  const nodeInstId = review.data?.nodeInstId;
  assert.ok(review.ok && typeof nodeInstId === 'string', 'Original review-detail API must supply the current node ID');
  const self = await call('A', 'approve', { id: row.id, nodeInstId });
  await mark('self-approval', !self.ok && !self.unknown && (await detail(row.id))?.status === 'pending', { rejected: !self.ok });
  const decision = await call('B', 'approve', { id: row.id, nodeInstId });
  const approved = await detail(row.id);
  const complete = await flow(pending.flowInstId);
  await mark('approve-double-terminal', decision.ok && approved?.status === 'approved' && complete.instState === 'C',
    { row: pick(approved), workflow: complete });
  for (const [id, role, key, body] of [
    ['repeat-approval', 'B', 'approve', { id: row.id, nodeInstId }],
    ['terminal-submit', 'A', 'submit', { id: row.id }],
  ]) {
    const result = await call(role, key, body);
    const current = await detail(row.id);
    await mark(id, !result.unknown && current?.status === 'approved' && current.flowInstId === pending.flowInstId,
      { rejected: !result.ok, row: pick(current) });
  }
  report.cases.find(c => c.id === 'terminal-create-update').evidence = {
    reason: 'Original fixed API surface has no update/reopen endpoint; do not fabricate an endpoint or equate creation with update.' };
  const rejection = await create('reject');
  assert.ok(rejection.row, 'Rejection sample save failed');
  await call('A', 'submit', { id: rejection.row.id });
  const rejectPending = await detail(rejection.row.id);
  const rejectReview = await call('B', 'reviewDetail', { id: rejection.row.id }, 'GET');
  assert.ok(typeof rejectReview.data?.nodeInstId === 'string', 'Rejection sample has no observed current node');
  const rejectInput = { id: rejection.row.id, nodeInstId: rejectReview.data.nodeInstId, comment: `${prefix}_reject_reason` };
  const rejected = await call('B', 'reject', rejectInput);
  const finalRejected = await detail(rejection.row.id);
  const rejectFlow = await flow(rejectPending.flowInstId);
  await mark('reject-double-terminal', rejected.ok && finalRejected?.status === 'rejected' && rejectFlow.instState === 'C',
    { row: pick(finalRejected), workflow: rejectFlow });
  const repeatedReject = await call('B', 'reject', rejectInput);
  await mark('repeat-rejection', !repeatedReject.unknown && (await detail(rejection.row.id))?.status === 'rejected',
    { rejected: !repeatedReject.ok });
} catch (error) {
  report.failure = { errorType: error.name, reason: error instanceof assert.AssertionError ? error.message : 'Native request or fixture setup failed' };
} finally {
  clearTimeout(timer);
  globalThis.fetch = transport;
  report.endedAt = new Date().toISOString();
  await flush();
  console.log(JSON.stringify({ output, passed: report.cases.filter(c => c.outcome === 'passed').length,
    failed: report.cases.filter(c => c.outcome === 'failed').length, unverified: report.cases.filter(c => c.outcome === 'unverified').length,
    denominator: report.cases.length, failure: report.failure ?? null }));
}
