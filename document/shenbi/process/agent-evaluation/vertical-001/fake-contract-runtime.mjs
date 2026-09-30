import assert from 'node:assert/strict';
import { access, readFile, writeFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { connectActor } from './actor-client.mjs';
import { canonicalJson } from './contract-verification.mjs';

const [output, affectedIds, previousPath] = process.argv.slice(2);
assert.ok(output);
try { await access(output); throw new Error('Preserve native fake evidence'); }
catch (error) { if (error.code !== 'ENOENT') throw error; }
const { default: Ajv } = await import(new URL(
  '../../../../../locode-www/vendor/claude-lib/packages/locode-mcp/node_modules/ajv/dist/ajv.js', import.meta.url));
const ajv = new Ajv({ strict: false, allErrors: true, validateFormats: false });
const hash = value => createHash('sha256').update(canonicalJson(value)).digest('hex');
const assignments = [
  ['6367092985e478d8bb1ac7','A','create'], ['6ee970ec815ef310114b71','A','my-list'],
  ['d6f05a9de92ef7e83de493','A','detail'], ['adba441d42e44a31fbc274','B','review-detail'],
  ['22d3b27f0db265df9ea2ed','A','submit'], ['322857e86c216686fdae36','B','approve'],
  ['a611b540138b4fd0e3676e','B','reject'],
];
const affected = affectedIds ? new Set(affectedIds.split(',')) : new Set(assignments.map(([id])=>id));
assert.ok([...affected].every(id=>assignments.some(([known])=>known===id)));
assert.ok(affected.size===assignments.length || previousPath, 'Partial observation needs full prior evidence');
const previous=previousPath?JSON.parse(await readFile(previousPath,'utf8')):null;
if(previous) assert.deepEqual(previous.apiDenominator,assignments.map(([id])=>id));
const actors = { A:await connectActor('A'), B:await connectActor('B') };
const report = {caseId:'VERTICAL-001',observedAt:new Date().toISOString(),targetDenominator:15,
  requirementDenominator:12,globalComplete:false,apiDenominator:assignments.map(([id])=>id),
  businessWrites:0,workflowWrites:0,artifacts:[],
  boundary:'Native ApiFakeController returns transformed fakeData without executing DDE nodes; HTTP POST here is only fake output. No business run, record creation, submission or decision replay. Format/business semantics remain unverified.'};
for (const [fileId,role,route] of assignments) {
  if(!affected.has(fileId)) {
    const prior=previous.artifacts.find(a=>a.fileId===fileId && a.role===role);
    assert.ok(prior?.observed);
    report.artifacts.push({...prior,evidenceScope:'prior-version-not-rechecked',
      priorObservedAt:previous.observedAt,priorEvidencePath:previousPath});
    continue;
  }
  const record={fileId,role,actorUserCode:actors[role].userCode,observed:false};
  record.evidenceScope='current-affected-version';
  report.artifacts.push(record);
  try {
    const document=await actors[role].client.request(`/dde/meta/${fileId}`);
    assert.equal(document.optApiId,fileId); assert.equal(document.applicationId,'TestOnt01');
    assert.equal(document.routeUrl,`/ve-req/${route}`);
    const validate=ajv.compile(document.responses.find(r=>/^2\d\d$/.test(r.statusCode)).schema);
    const path=`/dde/fake/gateway/TestOnt01/ve-req/${route}`;
    const response=await actors[role].client.requestWithResponse(path, {method:document.httpMethod,
      ...(document.httpMethod==='GET'?{query:{id:'b8428e854d174094b16757de3d0f2029',pageNo:1,pageSize:10}}:{body:{}})});
    const matches=validate(response.payload);
    const errors=matches?[]:structuredClone(validate.errors);
    const after=await actors[role].client.request(`/dde/meta/${fileId}`);
    assert.equal(hash(document),hash(after));
    Object.assign(record,{observed:true,method:document.httpMethod,path,status:response.status,
      stableContract:true,documentSha256:hash(document),nativePayloadSha256:hash(response.payload),
      nativePayloadKeys:response.payload&&typeof response.payload==='object'?Object.keys(response.payload):[],
      schemaMatches:matches,errors});
  } catch(error) {
    record.failure={businessCode:error.businessCode??null,httpStatus:error.httpStatus??null,
      reason:error instanceof assert.AssertionError?error.message:'Native fake observation failed'};
  }
  await writeFile(output,JSON.stringify(report,null,2)+'\n');
}
console.log(JSON.stringify({output,denominator:assignments.length,currentObservedTargets:affected.size,
  priorVersionCarried:assignments.length-affected.size,observed:report.artifacts.filter(a=>a.observed).length,
  matches:report.artifacts.filter(a=>a.schemaMatches).length,
  failed:report.artifacts.filter(a=>!a.schemaMatches).map(a=>({fileId:a.fileId,errors:a.errors,failure:a.failure}))}));
