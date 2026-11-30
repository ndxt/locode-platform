import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtemp, rm, rmdir, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { applicantIdentity, grade, isReviewedRead, questions, readBrowserHints, readHandlingTrace, readTrace, summarizeRows, task } from './repeat-read.mjs';

const rows = [{ requestId: 'sample-02' }, { requestId: 'sample-01' }];
const expected = { http: 200, code: 0, ...summarizeRows(rows) };
const tool = { toolId: task.apiId, readOnly: true, success: true, input: task.params, result: { result: [...rows].reverse() } };
const frame = (event, data) => `event: ${event}\r\ndata: ${JSON.stringify(data)}\r\n\r\n`;
const answerFrames = frame('message_delta', { text: '{"count":' }) +
  frame('message_delta', { text: '2}' }) + frame('message_done', { messageId: 'synthetic' });
const trace = readTrace(frame('tool_result', tool) + answerFrames);

test('applicant identity requires current explicit role and excludes tenant and project privileges', () => {
  const user = { userCode: task.userCode };
  const power = { applications: [task.applicationId], userRoles: [task.roleCode], userGroupRoles: {} };
  assert.equal(applicantIdentity(user, power).tenantGroupRole, null);
  const roles = (tenant, project) => ({
    ...power, userGroupRoles: {
      [task.topUnit]: { roleCode: tenant }, [task.applicationId]: { roleCode: project },
    },
  });
  const tenantOnly = { ...power, userGroupRoles: { [task.topUnit]: { roleCode: 'tenantMember' } } };
  assert.deepEqual(applicantIdentity(user, tenantOnly), {
    userCode: task.userCode, roleCode: task.roleCode, tenantGroupRole: 'tenantMember', projectGroupRole: null,
  });
  for (const role of ['tenantOwner', 'tenantAdmin', 'resourceAdmin', 'orgAdmin'])
    assert.throws(() => applicantIdentity(user, { ...power, userGroupRoles: { [task.topUnit]: { roleCode: role } } }), /ordinary TestOnt01 applicant/);
  for (const role of ['manager', 'member'])
    assert.throws(() => applicantIdentity(user, roles('tenantMember', role)), /ordinary TestOnt01 applicant/);
  assert.throws(() => applicantIdentity(user, { ...power, userGroupRoles: undefined }), /did not return/);
});

test('the normal C2 prompts have no browser catalog reads, while a named source selects that catalog only', async () => {
  const scope = { userCode: task.userCode, topUnit: task.topUnit, applicationId: task.applicationId, loginEpoch: 'test' };
  const tool = (optApiId, effect) => ({
    title: '我的出库申请查询（用途验收）',
    _meta: { ...scope, optApiId, definitionDigest: 'a'.repeat(64), execution: { effect } },
  });
  for (const prompt of Object.values(questions))
    assert.deepEqual(await readBrowserHints(scope, () => assert.fail('unrequested catalog read'), prompt), {});
  let reads = 0;
  const hints = await readBrowserHints(scope, async (path) => {
    reads++;
    const url = new URL(path, 'http://test.local');
    assert.equal(url.pathname, '/dde/meta/mcp-tools');
    assert.equal(url.searchParams.get('topUnit'), task.topUnit);
    assert.equal(url.searchParams.get('applicationId'), task.applicationId);
    return Response.json({ code: 0, data: { tools: [tool('different-read', 'read'), tool('write', 'write')] } });
  }, '查找接口：我的出库申请');
  assert.equal(reads, 1);
  assert.deepEqual(hints.candidates, [{ optApiId: 'different-read', definitionDigest: 'a'.repeat(64) }]);
  assert.deepEqual(hints.formCandidates, [{ optApiId: 'write', definitionDigest: 'a'.repeat(64) }]);
});

test('page-first evidence distinguishes a handling navigation from an ordinary entrance or API draft', () => {
  const navigation = { source: 'page', id: 'form', pageId: 'form', params: {} };
  const call = { toolId: 'navigation_page_form', success: true, readOnly: true,
    input: { handling: true }, result: { navigation } };
  const trace = readHandlingTrace(frame('tool_result', call) + frame('message_done', {}));
  assert.equal(trace.done, true);
  assert.equal(trace.navigation[0].handling, true);
  assert.deepEqual(trace.navigation[0].parameterNames, []);
  assert.deepEqual(trace.errors, []);
  const other = readHandlingTrace(frame('tool_result', { ...call, input: {} }) + frame('form_ready', {}));
  assert.equal(other.navigation[0].handling, false);
  assert.deepEqual(other.errors, ['form_ready']);
  const failure = readHandlingTrace(frame('error', { error: 'Model request failed (http_401): HTTP 401' }));
  assert.equal(failure.modelHttpStatus, 401);
  assert.deepEqual(failure.errors, ['error']);
});

test('the intent prompt omits the API name; the applicant, date and answer requirements match', () => {
  assert.equal(questions.named.replace('请用「我的出库申请查询（用途验收）」', ''), questions.intent);
  assert.doesNotMatch(questions.intent, /用途验收|b1a109e628c7|接口/);
});

test('same rows from a different API pass only for a reviewed equivalent on the intent question', () => {
  const another = { ...tool, toolId: 'another-query' };
  const trace = readTrace(frame('tool_result', another) + answerFrames);
  assert.deepEqual(grade(expected, trace).map((d) => d.field), ['tool.apiId']);
  assert.deepEqual(grade(expected, trace, [task.apiId, another.toolId]), []);
  const reviewed = { definitionDigest: 'a'.repeat(64) };
  const contract = { title: '我的出库申请查询（用途验收）', annotations: { readOnlyHint: true },
    _meta: { applicationId: task.applicationId, httpMethod: 'GET', execution: { effect: 'read' }, ...reviewed } };
  assert.equal(isReviewedRead(contract, reviewed), true);
  assert.equal(isReviewedRead(contract, undefined), false);
  assert.equal(isReviewedRead({ ...contract, _meta: { ...contract._meta, execution: { effect: 'unknown' } } }, reviewed), false);
  assert.equal(isReviewedRead(contract, { definitionDigest: 'b'.repeat(64) }), false);
});

test('two rows match the independent native read, including ids, inputs and answer', () => {
  assert.deepEqual(grade(expected, trace), []);
  assert.equal(trace.answer, '{"count":2}');
});

test('changing only the offline count identifies the two mismatched fields', () => {
  const differences = grade({ ...expected, count: 3 }, trace);
  assert.deepEqual(differences, [
    { field: 'tool.result.count', expected: 3, actual: 2 },
    { field: 'answer.count', expected: 3, actual: 2 },
  ]);
});

test('offline command regrades both recorded rounds without contacting a service', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'c2-read-'));
  const path = join(dir, 'synthetic-report.json');
  try {
    const rounds = [1, 2].map((attempt) => ({ attempt, trace }));
    await writeFile(path, JSON.stringify({ expected, rounds }));
    const script = fileURLToPath(new URL('./repeat-read.mjs', import.meta.url));
    const output = JSON.parse(execFileSync(process.execPath, [script, '--wrong-count', path], { encoding: 'utf8' }));
    assert.deepEqual(output.map((item) => item.attempt), [1, 2]);
    for (const item of output) {
      assert.deepEqual(item.original, []);
      assert.deepEqual(item.changed.map((field) => field.field), ['tool.result.count', 'answer.count']);
    }
  } finally {
    await rm(path, { force: true });
    await rmdir(dir);
  }
});

test('different primary keys fail even when the counts still agree', () => {
  const different = readTrace(frame('tool_result', { ...tool, result: { result: [rows[0], { requestId: 'other' }] } }) + answerFrames);
  assert.deepEqual(grade(expected, different).map((item) => item.field), ['tool.result.idsDigest']);
});

test('wrong API, dates, extra reads, unconfirmed writes, truncated streams and claimed success fail', () => {
  const cases = [
    [frame('tool_result', { ...tool, toolId: 'wrong' }) + answerFrames, 'tool.apiId'],
    [frame('tool_result', { ...tool, input: { ...task.params, toDate: '2026-12-12' } }) + answerFrames, 'tool.params'],
    [frame('tool_result', tool) + frame('tool_result', tool) + answerFrames, 'tool.calls'],
    [frame('tool_result', tool) + frame('tool_confirmation', {}) + answerFrames, 'stream.errors'],
    [frame('tool_result', tool) + frame('error', {}), 'stream.done'],
    [answerFrames, 'tool.calls'],
    [frame('tool_result', tool) + frame('message_delta', { text: '成功' }) + frame('message_done', {}), 'answer.count'],
  ];
  for (const [sse, field] of cases) assert.ok(grade(expected, readTrace(sse)).some((item) => item.field === field), field);
  assert.deepEqual(grade({ ...expected, code: 701 }, trace).map((item) => item.field), ['formal.code']);
});
