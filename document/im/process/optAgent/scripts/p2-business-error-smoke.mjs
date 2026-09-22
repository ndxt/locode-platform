import assert from 'node:assert/strict';
import {readFile,writeFile} from 'node:fs/promises';
const origin='http://127.0.0.1:8890';
const accounts=await readFile('document/model-design/process/test-ontplogy-case.md','utf8');const a=accounts.match(/^\| A \| (UserA) \| ([^|]+) \|/m);
const login=await fetch(origin+'/apis/locode/sys/auth/testLogin',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({username:a[1],password:a[2].trim(),topUnit:'Toftxj8v'})});const token=login.headers.get('x-auth-token');assert.ok(token);
const headers={'content-type':'application/json','x-auth-token':token};
async function req(path,method='GET',body){const r=await fetch(origin+path,{method,headers,...(body?{body:JSON.stringify(body)}:{})});const p=await r.json();assert.equal(r.status,200,path+': '+JSON.stringify(p));return p;}
const report={at:new Date().toISOString(),modelCalls:0,businessWrites:0,checks:[],errors:[]};let id;
try{
const tool=(await req('/apis/locode/dde/meta/mcp-tools/fb9a0c137bda9408f5cc0a?applicationId=TestOnt01&topUnit=Toftxj8v')).data;assert.equal(tool._meta.execution.effect,'read');
const reference={optApiId:tool._meta.optApiId,definitionDigest:tool._meta.definitionDigest};
id=(await req('/api/agent/runtime/sessions','POST',{applicationId:'TestOnt01',modelProvider:'zhipu',model:'glm-5.3'})).sessionId;assert.ok(id);
const base='/api/agent/runtime/sessions/'+id;
const first=(await req(base+'/form','POST',{reference,values:{fromDate:'2026-08-08',toDate:'2026-08-01',reviewState:'all'}})).form;
const failed=(await req(base+'/form/submit','POST',{revision:first.revision})).form;
assert.equal(failed.execution.status,'received');assert.notEqual(failed.execution.result.code,0);
assert.deepEqual(failed.values,first.values);report.errorCode=failed.execution.result.code;report.checks.push('real DDE rejects reversed dates; parameter values remain available');
const corrected=(await req(base+'/form','PUT',{revision:failed.revision,values:{...failed.values,fromDate:'2026-07-01'}})).form;
assert.deepEqual(corrected.values,{fromDate:'2026-07-01',toDate:'2026-08-01',reviewState:'all'});assert.equal(corrected.execution,undefined);
const completed=(await req(base+'/form/submit','POST',{revision:corrected.revision})).form;
assert.equal(completed.execution.result.code,0);report.checks.push('changing only the invalid start date preserves end date and reviewState; real read succeeds');
const replay=(await req(base+'/form/submit','POST',{revision:corrected.revision})).form;assert.deepEqual(replay.execution,completed.execution);report.checks.push('repeat submission returns the recorded response');
}catch(e){report.errors.push(e.message);process.exitCode=1;}finally{
if(id){const base='/api/agent/runtime/sessions/'+id;try{const f=(await req(base+'/form')).form;if(f)await req(base+'/form','DELETE',{revision:f.revision});await req(base,'DELETE');report.checks.push('temporary session cleaned');}catch(e){report.errors.push('cleanup: '+e.message);}}
await writeFile('locode-platform-core/target/p2-business-error-smoke.json',JSON.stringify(report,null,2));console.log(JSON.stringify(report));}
