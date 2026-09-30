import assert from 'node:assert/strict';
import { access, readFile, writeFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { connectActor } from './actor-client.mjs';
import { canonicalJson } from './contract-verification.mjs';

const [baselinePath, output, changedField] = process.argv.slice(2);
assert.ok(baselinePath && output && changedField === 'fakeData');
try { await access(output); throw new Error('Preserve metadata comparison'); }
catch (error) { if (error.code !== 'ENOENT') throw error; }
const baseline=JSON.parse(await readFile(baselinePath,'utf8'));
assert.equal(baseline.targetDenominator,15); assert.equal(baseline.requirementDenominator,12);
const hash=value=>createHash('sha256').update(canonicalJson(value)).digest('hex');
const {client}=await connectActor('A');
const artifacts=[];
for(const original of baseline.artifacts) {
  const document=await client.request(`/dde/meta/${original.fileId}`);
  assert.equal(document.optApiId,original.fileId); assert.equal(document.applicationId,'TestOnt01');
  const fieldSha256=Object.fromEntries(Object.keys(original.fieldSha256).map(key=>[key,hash(document[key])]));
  for(const [key,value] of Object.entries(original.fieldSha256)) {
    if(key===changedField) assert.notEqual(fieldSha256[key],value,'Reviewed field did not change');
    else assert.equal(fieldSha256[key],value,`Unreviewed ${key} changed`);
  }
  const after=await client.request(`/dde/meta/${original.fileId}`);
  assert.equal(hash(document),hash(after),'Contract changed during comparison');
  artifacts.push({fileId:original.fileId,documentSha256:hash(document),fieldSha256,
    changedField,unreviewedPublishedMetadataPreserved:true,stableDocument:true});
}
const report={caseId:'VERTICAL-001',observedAt:new Date().toISOString(),baselinePath,
  targetDenominator:15,requirementDenominator:12,globalComplete:false,writes:0,artifacts,
  boundary:'Native published canonical metadata field comparison; no query graph or full runtime acceptance is inferred.'};
await writeFile(output,JSON.stringify(report,null,2)+'\n');
console.log(JSON.stringify({output,passed:artifacts.length,changedField}));
