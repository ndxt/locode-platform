// Read the deployed synthetic example using an already authenticated private session.
import fs from 'node:fs';
import assert from 'node:assert/strict';
const origin=process.env.LOCODE_TEST_ORIGIN||'https://192.168.137.12:8088';
const state=JSON.parse(fs.readFileSync(process.env.LOCODE_EXAMPLE_STATE||'example/lab-state.json','utf8'));
const session=JSON.parse(fs.readFileSync(process.env.LOCODE_SESSION_FILE,'utf8'));
const cookie=session.tenant?.cookie||session.cookie;
assert.ok(cookie,'A private, valid session cookie is required; use normal captcha login');
const results=[];
async function api(route){const response=await fetch(origin+'/locode2/api'+route,{headers:{cookie,origin},signal:AbortSignal.timeout(30000)});const body=await response.json();assert.equal(response.status,200);assert.equal(body.code,0,body.message);return body.data;}
const order=await api('/dde/run/'+state.apis.detail+'?id=LAB-ORDER-001');assert.equal(order.status,'APPROVED');results.push('approved order');
const precise=await api('/dde/run/'+state.apis.detail+'?id=BATCH-001');assert.equal(precise.amount,'9999999999999999.99');results.push('exact decimal');
const rows=await api('/dde/run/'+state.apis.list+'?pageNo=1&pageSize=20');assert.ok(rows.objList.some(row=>row.id===order.id));assert.ok(rows.pageDesc);results.push('published list and pagination');
const ai=await api('/page/info/definition/'+state.pages.ai);assert.ok(JSON.stringify(ai).includes('国产环境验证成功'));results.push('published AI page');
await api('/page/info/definition/'+state.pages.react);results.push('published React definition');
const flow=await api('/flow/manager/instance/'+state.flowV4Instance);assert.equal(flow.flowInst.instState,'C');results.push('completed workflow');
const script=await api('/dde/run/loonglab_native_script');assert.equal(script[0].id,'SYNTHETIC-001');results.push('native Graal JS');
const sqlite=await api('/dde/run/loonglab_sqlite_roundtrip');assert.equal(sqlite[0].name,'国产SQLite往返');results.push('SQLite roundtrip and assignment');
const file=await fetch(origin+'/locode2/api/file/download/file/'+state.fileId,{headers:{cookie},signal:AbortSignal.timeout(30000)});assert.equal(file.status,200);assert.ok((await file.arrayBuffer()).byteLength>0);results.push('persistent file');
console.log(JSON.stringify({origin,passed:results},null,2));
