// Restore the previously approved parameter-only fixture, select a real business object, then recycle.
import assert from 'node:assert/strict';
import { readFile, writeFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { root, origin, token, headers, request, api } from './p2-fixture-kit.mjs';
assert.ok(process.argv.includes('--apply'));
const fixture=JSON.parse(await readFile(new URL('locode-platform-core/target/p2-page-parameter-fixtures.json',root))).artifacts.find(a=>a.fileType==='react-page');
const pageId=fixture.fileId, queryId='b1a109e628c7';
const report={at:new Date().toISOString(),pageId,queryId,checks:[],errors:[],modelCalls:0,businessWrites:0};
const output=new URL('locode-platform-core/target/p2-real-page-selection-smoke.json',root);
const checkpoint=()=>writeFile(output,JSON.stringify(report,null,2));
let base,browser,restored=false;
try{
 const recycled=await api('/page/info/recycle?applicationId=TestOnt01&pageSize=500');
 assert.ok(recycled.objList.some(p=>p.pageId===pageId&&p.applicationId==='TestOnt01'),'Only restore the known recycled test page');
 await api('/page/info/recover/'+pageId,'POST');restored=true;
 const meta=await api('/page/meta/entries/'+pageId+'?applicationId=TestOnt01');assert.equal(meta.paramsSchema.recordId.required,true);
 const contract=await api(`/dde/meta/mcp-tools/${queryId}?applicationId=TestOnt01&topUnit=Toftxj8v`);
 const rows=await api('/dde/run/'+queryId+'?fromDate=2026-08-01&toDate=2026-08-08');assert.ok(rows.length>1&&rows.length<=20);
 const session=await request('/api/agent/runtime/sessions','POST',{applicationId:'TestOnt01',profileId:'default',modelProvider:'zhipu',model:'glm-5.3'});report.sessionId=session.sessionId;base='/api/agent/runtime/sessions/'+session.sessionId;report.modelCalls++;await checkpoint();
 const response=await fetch(origin+base+'/messages/stream',{method:'POST',headers,signal:AbortSignal.timeout(240000),body:JSON.stringify({
  message:'请查询我在2026-08-01至2026-08-08（不含）的申请，使用真实查询结果为“P2 参数链路验收 React（临时）”页面的 recordId 提供对象选择，让我自己选择申请再打开页面。recordId 对应查询记录的 requestId，标签展示单号、部门、审批状态。保留 count=0、enabled=false、filter={"ids":[]}。不要替我选择、不要编造候选、不要提交业务。',
  candidates:[{optApiId:queryId,definitionDigest:contract._meta.definitionDigest}],formCandidates:[],navigationCandidates:[{source:'page',id:pageId}],
 })});const stream=await response.text();await writeFile(new URL('locode-platform-core/target/p2-real-page-selection-model.txt',root),stream);assert.ok(!stream.includes('event: error'),stream.slice(-600));
 const conversation=await request(base);const targets=conversation.messages.flatMap(m=>m.navigation??[]);const target=targets.find(t=>t.pageId===pageId);assert.ok(target?.parameterOptions?.recordId?.length>1,'Actual page parameter options must be persisted');
 const options=target.parameterOptions.recordId;assert.ok(options.every(o=>rows.some(r=>r.requestId===o.value&&o.label.includes(r.requestNo))));assert.ok(!target.parameterValues.recordId);
 const chosen=options[1];report.selectedId=chosen.value;report.optionCount=options.length;
 const {chromium}=createRequire(new URL('locode-www/apps/preview/package.json',root))('@playwright/test');browser=await chromium.launch({headless:true,channel:'chrome'});const context=await browser.newContext();
 await context.addInitScript(t=>localStorage.setItem('locode2_store',JSON.stringify({accessToken:t,user:{userCode:'Uuxbgvbt'},bootstrapAuth:{applicationId:'TestOnt01',topUnit:'Toftxj8v'}})),token);
 const page=await context.newPage();page.on('pageerror',e=>report.errors.push(e.message));const writes=[];page.on('request',r=>{if(r.method()!=='GET'&&/\/dde\/run\/|\/form\/submit/.test(r.url()))writes.push(r.url());});
 await page.goto(origin+'/#/app/TestOnt01/page/mu4w7smip6i4mi');await page.getByLabel('recordId',{exact:true}).click({timeout:45000});
 await Promise.all([page.waitForResponse(r=>r.request().method()==='PUT'&&r.url().endsWith(base+'/navigation')&&r.status()===200),page.getByText(chosen.label,{exact:true}).click()]);
 await page.reload();await page.locator('dd').filter({hasText:chosen.label}).waitFor({timeout:45000});
 await page.getByRole('button',{name:'打开页面：'+target.title,exact:true}).click();await page.waitForURL(url=>url.hash.includes('recordId='+chosen.value));await page.getByTestId('p2-params').waitFor();
 report.rendered=JSON.parse(await page.getByTestId('p2-params').innerText());assert.deepEqual(report.rendered,{count:0,enabled:false,filter:{ids:[]},recordId:chosen.value});
 await page.reload();await page.getByTestId('p2-params').waitFor();assert.deepEqual(JSON.parse(await page.getByTestId('p2-params').innerText()),report.rendered);assert.deepEqual(writes,[]);assert.deepEqual(report.errors,[]);
 report.checks.push('Real model query creates page parameter choices from actual authorized records; browser selects a stable ID, reload restores it, one open reaches the published React host with typed known values and selected ID; host reload preserves them');
}catch(e){report.errors.push(e.message);process.exitCode=1;}
finally{await browser?.close();if(base)try{await request(base,'DELETE');report.sessionDeleted=true;}catch(e){report.errors.push('cleanup: '+e.message);}if(restored){await api('/page/info/recycle/'+pageId,'POST');report.recycled=true;}await checkpoint();console.log(JSON.stringify(report));}
