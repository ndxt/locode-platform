import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFile, writeFile } from 'node:fs/promises';

// Offline preparation only. Input must be an authenticated draft readback; no HTTP or DB writes.
const root = new URL('../../../../../', import.meta.url);
const input = process.argv[2];
if (!input || process.argv.length !== 3) {
  console.error('Usage: node p0-build-pilot-contracts.mjs <six-drafts.json>');
  process.exit(1);
}
const drafts = JSON.parse(await readFile(input, 'utf8'));
const ids = ['56efbc810574', 'f047ddfb0e9b', 'ba1315d64e57', '5fbf4f7d6c9d', 'b1a109e628c7', '77d4ab11d98e'];
const string = description => ({ type: 'string', ...(description ? { description } : {}) });
const object = (properties, required = Object.keys(properties)) => ({ type: 'object', properties, required });
const array = items => ({ type: 'array', items });
const inputLine = object({
  productName: { ...string('产品名称，手填'), minLength: 1 },
  specification: { ...string('规格，手填'), minLength: 1 },
  quantity: { type: 'number', exclusiveMinimum: 0, multipleOf: 0.01, description: '申请数量，单位固定为升' },
});
const outputLine = object({
  lineId: string(), requestId: string(), productName: string(), specification: string(),
  quantity: { type: 'number' }, unit: { type: 'string', const: '升' },
}, ['productName', 'specification', 'quantity', 'unit']);
const head = object({
  requestId: string(), requestNo: string(), applicantId: string(), collector: string(),
  department: string(), purpose: string(), requestedAt: string('服务端申请时间；保留原始格式'),
  reviewState: { type: 'string', enum: ['draft', 'pending', 'approved', 'rejected'] },
}, ['requestId', 'requestNo', 'collector', 'department', 'purpose', 'reviewState']);
const queryRow = structuredClone(head);
delete queryRow.properties.applicantId;
queryRow.required = Object.keys(queryRow.properties);
const results = {
  [ids[0]]: object({ ...head.properties, p2_request_lines: array(outputLine) }, head.required),
  [ids[1]]: object({ requestId: string(), flowInstId: string(), flowCode: { type: 'string', const: 'de59e0c34e0e' }, reviewState: { type: 'string', const: 'pending' } }),
  [ids[2]]: object({ objectKey: string(), flowInstId: string(), nodeInstId: string(), state: { type: 'string', const: 'approved' }, approvalResult: { type: 'string', const: 'agree' } }),
  [ids[3]]: object({ objectKey: string(), flowInstId: string(), nodeInstId: string(), state: { type: 'string', const: 'rejected' }, approvalResult: { type: 'string', const: 'reject' } }),
  [ids[4]]: array(queryRow),
  [ids[5]]: object({ detail: head, lines: { ...array(outputLine), maxItems: 200 }, objectKey: string(), nodeInstId: string() }),
};
const expectedParams = [
  ['collector', 'department', 'purpose', 'lines'], ['requestId'], ['objectKey', 'nodeInstId'],
  ['objectKey', 'nodeInstId'], ['fromDate', 'toDate'], ['objectKey', 'nodeInstId'],
];
const artifacts = ids.map((id, index) => {
  const matches = drafts.filter(d => d.optApiId === id);
  assert.equal(matches.length, 1, `Expected one draft ${id}`);
  const draft = matches[0];
  assert.equal(draft.topUnit, 'Toftxj8v');
  assert.equal(draft.applicationId, 'TestOnt01');
  assert.equal(draft.moduleId, 'Mq37gdbdS4-vEr7jxWFGBw');
  assert.equal(draft.taskType, index === 4 ? 'G' : 'P');
  assert.ok(draft.dataOptDescJson?.nodes?.length, 'Missing execution graph');
  const extProps = structuredClone(draft.extProps);
  const raw = extProps.params;
  const params = Array.isArray(raw) ? raw.map(p => ({ ...p, paramName: p.paramName ?? p.name }))
    : Object.entries(raw).map(([paramName, description]) => ({ paramName, description, type: 'string' }));
  assert.deepEqual(params.map(p => p.paramName).sort(), [...expectedParams[index]].sort());
  extProps.params = params.map(p => ({
    ...p, paramIn: index === 4 ? 'query' : 'body', required: true,
    description: p.description ?? [p.label, p.note].filter(Boolean).join('；'),
    ...(p.paramName === 'lines' ? { minItems: 1, items: inputLine } : { minLength: 1 }),
    ...(p.paramName === 'purpose' ? { pattern: '\\S' } : {}),
    ...(index === 4 ? { format: 'date', pattern: '^\\d{4}-\\d{2}-\\d{2}$' } : {}),
  }));
  extProps.responses = [{
    statusCode: '200', description: '业务成功响应；必须先检查 HTTP 状态和 code，不能仅凭 HTTP 200 判成功',
    schema: object({ code: { type: 'integer', const: 0 }, message: string(), data: results[id] }, ['code', 'data']),
  }];
  const read = index >= 4;
  extProps['x-agent'] = {
    ...(extProps['x-agent'] ?? {}),
    execution: { effect: read ? 'read' : 'write', idempotent: read, openWorld: false,
      autoRetry: false, success: { httpStatus: 200, codePath: '$.code', codeEquals: 0, dataPath: '$.data' } },
    admission: { assistantWriteEnabled: false, reason: 'P0 identity, confirmation and result recovery are not yet accepted' },
    ...(index === 4 ? { resultLimits: { maxRows: 50, totalCountAvailable: false, mayBeTruncated: true } } : {}),
    ...(index === 5 ? { resultLimits: { maxRows: 200, totalCountAvailable: false, mayBeTruncated: true } } : {}),
  };
  return {
    optApiId: id, name: draft.optName,
    sourceExecutionSha256: createHash('sha256').update(JSON.stringify(draft.dataOptDescJson)).digest('hex'),
    sourceExtPropsSha256: createHash('sha256').update(JSON.stringify(draft.extProps)).digest('hex'),
    extProps,
  };
});
await writeFile(new URL('document/im/process/optAgent/p0-pilot-contracts.json', root), JSON.stringify({
  schemaVersion: 1, status: 'prepared-not-applied', scope: { topUnit: 'Toftxj8v', applicationId: 'TestOnt01' },
  note: 'Generated from authenticated draft readback. Verify current execution and metadata digests before applying through the official draft workflow. These declarations do not enforce runtime admission or replace authorization.',
  artifacts,
}, null, 2) + '\n');
console.log(`Prepared ${artifacts.length} contracts; no remote changes.`);
