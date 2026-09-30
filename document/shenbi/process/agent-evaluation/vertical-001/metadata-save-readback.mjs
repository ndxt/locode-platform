import assert from 'node:assert/strict';
import { access, writeFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { connect } from './backend.mjs';
import { canonicalJson, missingSchemaDescriptions } from './contract-verification.mjs';

const [output] = process.argv.slice(2);
assert.ok(output);
try { await access(output); throw new Error('Preserve existing metadata readback'); }
catch (error) { if (error.code !== 'ENOENT') throw error; }
const { client } = await connect();
const hash = value => createHash('sha256').update(canonicalJson(value)).digest('hex');
const ids = ['6ee970ec815ef310114b71', 'd6f05a9de92ef7e83de493'];
const before = await client.request('/dde/info/publication-status', { query: { applicationId: 'TestOnt01' } });
const artifacts = [];
for (const fileId of ids) {
  const draft = await client.request(`/dde/info/draft/${fileId}`);
  assert.equal(draft.optApiId, fileId); assert.equal(draft.applicationId, 'TestOnt01');
  assert.equal(draft.moduleId, '9608a7606877b2452a1cdc');
  const canonical = { params: draft.extProps.params, requestBody: draft.extProps.requestBody,
    responses: draft.extProps.responses, optDesc: draft.optDesc, fakeData: draft.fakeData };
  artifacts.push({ fileId, moduleId: draft.moduleId, lastUpdateTime: draft.lastUpdateTime,
    nativeGraphSha256: hash(draft.dataOptDescJson), canonicalMetadataSha256: hash(canonical),
    responseSchemaSha256: hash(draft.extProps.responses),
    unreviewedContractFieldsSha256: hash({ params: draft.extProps.params, requestBody: draft.extProps.requestBody,
      optDesc: draft.optDesc, fakeData: draft.fakeData, extensions: Object.fromEntries(Object.entries(draft.extProps)
        .filter(([key])=>!['params','requestBody','responses'].includes(key))) }),
    responseDescriptionsMissing: draft.extProps.responses.flatMap((r,i)=>missingSchemaDescriptions(r.schema,`responses[${i}]`)),
    publication: before.find(row=>row.optApiId===fileId) });
}
const after = await client.request('/dde/info/publication-status', { query: { applicationId: 'TestOnt01' } });
for (const fileId of ids) assert.deepEqual(before.find(r=>r.optApiId===fileId),after.find(r=>r.optApiId===fileId));
const report = { caseId:'VERTICAL-001', observedAt:new Date().toISOString(), targetDenominator:15,
  requirementDenominator:12, globalComplete:false, writes:0, stableVersions:true, artifacts };
await writeFile(output, JSON.stringify(report,null,2)+'\n');
console.log(JSON.stringify({output, artifacts:artifacts.map(a=>({id:a.fileId,missing:a.responseDescriptionsMissing.length,
  lastUpdateTime:a.lastUpdateTime}))}));
