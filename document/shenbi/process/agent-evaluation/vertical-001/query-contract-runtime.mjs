import assert from 'node:assert/strict';
import { access, writeFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { connectActor } from './actor-client.mjs';
import { canonicalJson } from './contract-verification.mjs';

const [output] = process.argv.slice(2);
assert.ok(output);
try { await access(output); throw new Error('Preserve existing query evidence'); }
catch (error) { if (error.code !== 'ENOENT') throw error; }
const { default: Ajv } = await import(new URL(
  '../../../../../locode-www/vendor/claude-lib/packages/locode-mcp/node_modules/ajv/dist/ajv.js', import.meta.url));
const ajv = new Ajv({ strict: false, allErrors: true, validateFormats: false });
const hash = value => createHash('sha256').update(canonicalJson(value)).digest('hex');
const actor = await connectActor('A');
const queries = [
  ['6ee970ec815ef310114b71', { itemName: 'AI_TEST_9d2ca7da', pageNo: 1, pageSize: 100 }],
  ['d6f05a9de92ef7e83de493', { id: 'b8428e854d174094b16757de3d0f2029' }],
];
const report = { caseId: 'VERTICAL-001', observedAt: new Date().toISOString(),
  targetDenominator: 15, requirementDenominator: 12, globalComplete: false,
  writes: 0, actorUserCode: actor.userCode, artifacts: [],
  boundaries: ['Only original two affected query APIs and existing records; no business writes.',
    'Stored fakeData is checked without transformation; expression-based examples require separate native fake execution.',
    'JSON Schema type/required/shape checks only; format and full business semantics are not accepted here.'] };
for (const [fileId, query] of queries) {
  const document = await actor.client.request(`/dde/meta/${fileId}`);
  const schema = document.responses.find(r => String(r.statusCode).startsWith('2'))?.schema;
  assert.ok(schema);
  const validate = ajv.compile(schema);
  const response = await actor.client.requestWithResponse(`/dde/run/${fileId}`, { query });
  const runtimeSchemaMatches = validate(response.payload);
  const runtimeErrors = runtimeSchemaMatches ? [] : structuredClone(validate.errors);
  let example = document.fakeData;
  if (typeof example === 'string') example = JSON.parse(example);
  const storedExampleSchemaMatches = validate(example);
  const storedExampleErrors = storedExampleSchemaMatches ? [] : structuredClone(validate.errors);
  const documentAfter = await actor.client.request(`/dde/meta/${fileId}`);
  assert.equal(hash(document), hash(documentAfter), 'Contract changed during observation');
  const rows = fileId === queries[0][0] ? response.data.objList : [response.data];
  assert.ok(Array.isArray(rows) && rows.length > 0);
  assert.ok(rows.every(row => row.applicantId === actor.userCode));
  report.artifacts.push({ fileId, documentSha256: hash(document), query,
    stableContract: true, status: response.status, businessCode: response.businessCode,
    runtimePayloadSha256: hash(response.payload), runtimeSchemaMatches, runtimeErrors,
    storedExampleSha256: hash(example), storedExampleSchemaMatches, storedExampleErrors,
    ownerIsolationObserved: true, recordIds: rows.map(row => row.id),
    actualStatuses: rows.map(row => row.status) });
}
await writeFile(output, JSON.stringify(report, null, 2) + '\n');
console.log(JSON.stringify({ output, artifacts: report.artifacts.map(a => ({fileId:a.fileId,
  runtimeSchemaMatches:a.runtimeSchemaMatches, storedExampleSchemaMatches:a.storedExampleSchemaMatches,
  runtimeErrors:a.runtimeErrors, storedExampleErrors:a.storedExampleErrors})) }));
