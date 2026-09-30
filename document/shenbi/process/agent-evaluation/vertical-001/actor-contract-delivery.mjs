import assert from 'node:assert/strict';
import { access, readFile, writeFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { connectActor } from './actor-client.mjs';
import { canonicalJson } from './contract-verification.mjs';

const [output, affectedIds, previousPath] = process.argv.slice(2);
assert.ok(output);
try { await access(output); throw new Error('Preserve existing contract evidence'); }
catch (error) { if (error.code !== 'ENOENT') throw error; }
const assignments = [
  ['6367092985e478d8bb1ac7', 'A'], ['6ee970ec815ef310114b71', 'A'],
  ['d6f05a9de92ef7e83de493', 'A'], ['adba441d42e44a31fbc274', 'B'],
  ['22d3b27f0db265df9ea2ed', 'A'], ['322857e86c216686fdae36', 'B'],
  ['a611b540138b4fd0e3676e', 'B'],
];
const affected = affectedIds ? new Set(affectedIds.split(',')) : new Set(assignments.map(([id]) => id));
assert.ok([...affected].every(id => assignments.some(([known]) => known === id)));
assert.ok(affected.size === assignments.length || previousPath, 'Partial verification requires prior evidence');
const previous = previousPath ? JSON.parse(await readFile(previousPath, 'utf8')) : null;
if (previous) {
  assert.equal(previous.targetDenominator, 15);
  assert.equal(previous.requirementDenominator, 12);
  assert.deepEqual(previous.apiDenominator, assignments.map(([id]) => id));
}
const report = { caseId: 'VERTICAL-001', observedAt: new Date().toISOString(), targetDenominator: 15,
  requirementDenominator: 12, apiDenominator: assignments.map(([id]) => id), artifacts: [], writes: 0,
  globalComplete: false, boundary: 'Native authorized A/B and denied U observation. Schema delivery is not runtime or business semantic acceptance; no permission changes.' };
const hash = value => createHash('sha256').update(canonicalJson(value)).digest('hex');
const actors = {};
for (const role of ['A', 'B', 'U']) actors[role] = await connectActor(role);
for (const [fileId, role] of assignments) {
  if (!affected.has(fileId)) {
    const prior = previous.artifacts.find(a => a.fileId === fileId && a.role === role);
    assert.ok(prior?.passed && prior.unauthorizedDenied);
    report.artifacts.push({ ...prior, evidenceScope: 'prior-version-not-rechecked',
      priorObservedAt: previous.observedAt, priorEvidencePath: previousPath });
    continue;
  }
  const record = { fileId, role, actorUserCode: actors[role].userCode, passed: false };
  record.evidenceScope = 'current-affected-version';
  report.artifacts.push(record);
  try {
    const document = await actors[role].client.request(`/dde/meta/${fileId}`);
    const query = { topUnit: 'Toftxj8v', applicationId: 'TestOnt01', detail: 'full' };
    const tool = await actors[role].client.request(`/dde/meta/mcp-tools/${fileId}`, { query });
    const documentAfter = await actors[role].client.request(`/dde/meta/${fileId}`);
    assert.equal(hash(documentAfter), hash(document), 'Concurrent metadata change invalidates this comparison');
    assert.equal(document.optApiId, fileId); assert.equal(tool._meta.optApiId, fileId);
    assert.equal(tool._meta.applicationId, 'TestOnt01');
    assert.equal(tool._meta.runUrl, `/dde/run/${fileId}`);
    assert.equal(tool._meta.httpMethod, document.httpMethod);
    assert.ok(tool.description.startsWith(document.optDesc));
    assert.deepEqual(tool.outputSchema, document.responses.find(r => String(r.statusCode).startsWith('2'))?.schema);
    const expectedRequired = [];
    const expectedNames = [];
    for (const param of document.parameters.filter(p => p.paramIn !== 'header')) {
      expectedNames.push(param.paramName);
      const field = tool.inputSchema.properties[param.paramName]; assert.ok(field);
      for (const key of ['type', 'description', 'format', 'enum', 'minimum', 'maximum', 'exclusiveMinimum',
        'exclusiveMaximum', 'multipleOf', 'minLength', 'maxLength', 'pattern', 'items', 'properties',
        'additionalProperties', 'oneOf', 'anyOf', 'allOf', '$ref', '$defs', 'const']) {
        if (Object.hasOwn(param, key)) assert.deepEqual(field[key], param[key]);
      }
      if (param.defaultValue != null) assert.deepEqual(field.default, param.defaultValue);
      if (param.required === true || param.paramIn === 'path') expectedRequired.push(param.paramName);
    }
    if (document.requestBody?.schema) {
      expectedNames.push('body');
      assert.deepEqual(tool.inputSchema.properties.body, document.requestBody.schema);
      if (document.requestBody.required === true) expectedRequired.push('body');
    }
    assert.deepEqual(Object.keys(tool.inputSchema.properties).sort(), expectedNames.sort());
    assert.deepEqual([...(tool.inputSchema.required ?? [])].sort(), expectedRequired.sort());
    Object.assign(record, { passed: true, documentSha256: hash(document), toolSha256: hash(tool),
      definitionDigest: tool._meta.definitionDigest, stableDocument: true,
      inputFields: expectedNames, requiredFields: expectedRequired, outputSchemaMatches: true,
      canonicalParameterConstraintsMatch: true, warnings: tool._meta.contractWarnings ?? [] });
    try {
      await actors.U.client.request(`/dde/meta/mcp-tools/${fileId}`, { query });
      record.unauthorizedDenied = false;
    } catch (error) {
      record.unauthorizedDenied = error.businessCode === 403;
      record.unauthorizedBusinessCode = error.businessCode ?? null;
    }
    assert.equal(record.unauthorizedDenied, true);
  } catch (error) {
    record.passed = false;
    record.failure = { businessCode: error.businessCode ?? null, httpStatus: error.httpStatus ?? null,
      reason: error instanceof assert.AssertionError ? error.message : 'Native actor contract read failed' };
  }
  await writeFile(output, JSON.stringify(report, null, 2) + '\n');
}
report.endedAt = new Date().toISOString();
await writeFile(output, JSON.stringify(report, null, 2) + '\n');
console.log(JSON.stringify({ output, passed: report.artifacts.filter(a => a.passed).length,
  denominator: assignments.length, currentVerified: affected.size, priorVersionCarried: assignments.length - affected.size,
  failures: report.artifacts.filter(a => !a.passed).map(a => ({id:a.fileId,failure:a.failure})) }));
