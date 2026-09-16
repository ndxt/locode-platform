import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { createRequire } from 'node:module';

// Explicit integration test: creates two marked requests and completes only their review tasks.
// No automatic write retries, grants, publication, SQL, stock movements or existing task handling.
const resumePath = process.argv[2] === '--resume' ? process.argv[3] : undefined;
if (!(process.argv.length === 3 && process.argv[2] === '--run') && !(process.argv.length === 4 && resumePath)) {
  console.log('Usage: node p0-pilot-business-acceptance.mjs --run | --resume <checkpoint.json>\nCreates two AI_TEST_P0 requests; resume is allowed only after a known failed read. Never retries UNKNOWN writes.');
  process.exit(0);
}
const root = new URL('../../../../../', import.meta.url);
const require = createRequire(new URL('locode-www/vendor/claude-lib/packages/locode-mcp/package.json', root));
const Ajv = require('ajv');
const ajv = new Ajv({ allErrors: true, strict: true });
const bundle = JSON.parse(await readFile(new URL('../p0-pilot-contracts.json', import.meta.url), 'utf8'));
const validators = new Map(bundle.artifacts.map(a => [a.optApiId, ajv.compile(a.extProps.responses[0].schema)]));
const source = await readFile(new URL('document/model-design/process/test-ontplogy-case.md', root), 'utf8');
const base = process.env.OPT_AGENT_HTTP_BASE ?? 'http://127.0.0.1:8080/apis';
const previous = resumePath ? JSON.parse(await readFile(resumePath, 'utf8')) : undefined;
if (previous) {
  assert.match(previous.runId, /^\d+$/);
  assert.equal(previous.passed, false);
  assert.ok(previous.calls.every(c => c.status !== 'UNKNOWN' && c.status !== 'STARTED'), 'Reconcile unknown outcomes before resuming');
  assert.ok(previous.calls.filter(c => c.status === 'FAILED').every(c => c.apiId === '77d4ab11d98e'), 'Only known failed detail reads can resume');
  assert.equal(previous.calls.at(-1)?.apiId, '77d4ab11d98e');
  assert.equal(previous.calls.at(-1)?.status, 'FAILED');
  for (const sample of previous.samples) {
    assert.ok(['approve', 'reject'].includes(sample.decision));
    assert.equal(sample.marker, `AI_TEST_P0_${previous.runId}_${sample.decision}`);
    assert.ok(sample.requestId && sample.flowInstId, 'Existing sample identity missing');
  }
}
const runId = previous?.runId ?? new Date().toISOString().replace(/[^0-9]/g, '');
const output = new URL('locode-platform-core/target/', root);
const report = previous ?? { at: new Date().toISOString(), runId, businessWrites: true, roleChanges: false,
  publication: false, passed: false, samples: [], calls: [], checks: [] };
await mkdir(output, { recursive: true });
if (previous) {
  await writeFile(new URL(`opt-agent-p0-business-${runId}-before-resume-${Date.now()}.json`, output), JSON.stringify(previous, null, 2));
  report.resumedAt = new Date().toISOString();
  delete report.error;
}
async function checkpoint() {
  const json = JSON.stringify(report, null, 2) + '\n';
  await writeFile(new URL(`opt-agent-p0-business-${runId}.json`, output), json);
  await writeFile(new URL('opt-agent-p0-business-latest.json', output), json);
}
async function login(role) {
  const match = role === 'admin' ? source.match(/username：([^\s]+) password：([^\s。]+)/)
    : source.match(new RegExp(`^\\| ${role} \\| (User${role}) \\| ([^|]+) \\|`, 'm'));
  assert.ok(match, 'Documented account missing');
  const response = await fetch(base + '/sys/auth/testLogin', {
    method: 'POST', headers: { 'Content-Type': 'application/json', Origin: new URL(base).origin },
    body: JSON.stringify({ username: match[1], password: match[2].trim(), topUnit: 'Toftxj8v', loginSource: 'web-opt-agent-p0-business' }),
    signal: AbortSignal.timeout(20000), redirect: 'error',
  });
  const token = response.headers.get('x-auth-token');
  assert.equal((await response.json()).code, 0, 'Login failed');
  assert.ok(token);
  return async (path, body) => {
    const response = await fetch(base + path, {
      method: body === undefined ? 'GET' : 'POST',
      headers: { 'Content-Type': 'application/json', Origin: new URL(base).origin, 'x-auth-token': token },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
      signal: AbortSignal.timeout(45000), redirect: 'error',
    });
    return { http: response.status, body: await response.json() };
  };
}
function success(result) {
  assert.equal(result.http, 200);
  assert.equal(result.body.code, 0, result.body.message);
  return result.body.data;
}
async function invoke(caller, id, payload, sample) {
  const call = { apiId: id, sample: sample?.decision, status: 'STARTED' };
  report.calls.push(call);
  await checkpoint();
  let result;
  try {
    result = await caller('/dde/run/' + id + (typeof payload === 'string' ? '?' + payload : ''), typeof payload === 'string' ? undefined : payload);
  } catch (error) {
    call.status = 'UNKNOWN';
    await checkpoint();
    throw error;
  }
  call.http = result.http;
  call.code = result.body.code;
  call.status = result.http === 200 && result.body.code === 0 ? 'SUCCEEDED' : 'FAILED';
  // Capture identifiers before schema validation so a mismatch cannot hide a successful write.
  if (sample && result.body.data) {
    for (const key of ['requestId', 'flowInstId', 'nodeInstId']) {
      if (typeof result.body.data[key] === 'string') sample[key] = result.body.data[key];
    }
  }
  await checkpoint();
  const data = success(result);
  const validate = validators.get(id);
  call.schemaValid = validate(result.body);
  if (!call.schemaValid) call.schemaErrors = validate.errors;
  await checkpoint();
  assert.ok(call.schemaValid, `Response contract mismatch for ${id}`);
  return data;
}
try {
  const admin = await login('admin'), applicant = await login('A'), reviewer = await login('B');
  for (const artifact of bundle.artifacts) {
    const draft = success(await admin('/dde/info/draft/' + artifact.optApiId));
    assert.equal(draft.topUnit, bundle.scope.topUnit);
    assert.equal(draft.applicationId, bundle.scope.applicationId);
    assert.equal(createHash('sha256').update(JSON.stringify(draft.dataOptDescJson)).digest('hex'), artifact.sourceExecutionSha256, 'Execution changed since contract preparation');
  }
  for (const decision of ['approve', 'reject']) {
    let sample = report.samples.find(s => s.decision === decision);
    if (!sample) {
      sample = { decision, marker: `AI_TEST_P0_${runId}_${decision}` };
      report.samples.push(sample);
    }
    if (sample.finalState) continue;
    // On resume verify the existing marked record before using its identifiers.
    if (sample.requestId) {
      const head = success(await admin(`/res/data/_B7-adZPSvm9Nx5CBgx0Zw?requestId=${encodeURIComponent(sample.requestId)}`));
      assert.equal(head.purpose, sample.marker);
      assert.equal(head.applicantId, 'Urlk7ejo');
      assert.equal(head.reviewState, 'pending');
    }
    const saved = sample.requestId ? { requestId: sample.requestId } : await invoke(applicant, '56efbc810574', {
      collector: 'AI_TEST_P0', department: 'AI_TEST_P0契约验证', purpose: sample.marker,
      lines: [{ productName: 'AI_TEST柴油', specification: 'AI_TEST_0号', quantity: 1.25 }],
    }, sample);
    assert.ok(saved.requestId);
    const submitted = sample.flowInstId ? { flowInstId: sample.flowInstId } : await invoke(applicant, 'f047ddfb0e9b', { requestId: saved.requestId }, sample);
    const nodes = success(await admin(`/flow/manager/instance/${submitted.flowInstId}/nodeList`));
    const active = (Array.isArray(nodes) ? nodes : nodes.objList).filter(n => n.nodeState === 'N');
    assert.equal(active.length, 1, 'Expected exactly one active task for the new request');
    sample.nodeInstId = active[0].nodeInstId;
    await checkpoint();
    const task = { objectKey: saved.requestId, nodeInstId: sample.nodeInstId };
    const detail = await invoke(reviewer, '77d4ab11d98e', task, sample);
    assert.equal(detail.detail.requestId, saved.requestId);
    assert.equal(detail.detail.purpose, sample.marker);
    assert.equal(detail.lines.length, 1);
    await invoke(reviewer, decision === 'approve' ? 'ba1315d64e57' : '5fbf4f7d6c9d', task, sample);
    const head = success(await admin(`/res/data/_B7-adZPSvm9Nx5CBgx0Zw?requestId=${encodeURIComponent(saved.requestId)}`));
    assert.equal(head.reviewState, decision === 'approve' ? 'approved' : 'rejected');
    assert.equal(head.purpose, sample.marker);
    sample.finalState = head.reviewState;
    report.checks.push({ name: decision + ' persisted state', passed: true });
    await checkpoint();
  }
  const date = new Date();
  const fromDate = new Date(date.getTime() - 86400000).toISOString().slice(0, 10);
  const toDate = new Date(date.getTime() + 172800000).toISOString().slice(0, 10);
  const rows = await invoke(applicant, 'b1a109e628c7', new URLSearchParams({ fromDate, toDate }).toString());
  for (const sample of report.samples) assert.ok(rows.some(row => row.requestId === sample.requestId && row.reviewState === sample.finalState));
  report.checks.push({ name: 'query returns both new requests with final states', passed: true });
  report.passed = true;
} catch (error) {
  report.error = error.message;
  process.exitCode = 1;
} finally {
  await checkpoint();
  console.log(JSON.stringify({ passed: report.passed, samples: report.samples, error: report.error, calls: report.calls.length }));
}
