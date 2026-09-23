// TestOnt01 only: one real request/flow, a temporary approval+notice API, real GLM proposal.
import assert from 'node:assert/strict';
import { readFile, writeFile } from 'node:fs/promises';
import { root, origin, request, api, id, node, variable, template, edge, publish, cleanup } from './p2-fixture-kit.mjs';
assert.ok(process.argv.includes('--apply'));
const output = new URL('locode-platform-core/target/p2-flow-notice-smoke.json', root);
let prior;
try { prior=JSON.parse(await readFile(output)); } catch(e) { if(e.code!=='ENOENT') throw e; }
if(prior) {
  assert.ok(process.argv.includes('--resume') && prior.failedAttemptState?.flowState==='C' && prior.failedAttemptState.record?.reviewState==='pending', 'Inspect existing evidence before repeating a business write');
  await writeFile(new URL('locode-platform-core/target/p2-flow-notice-attempt1.json',root),JSON.stringify(prior,null,2));
}
const report = prior ?? { at: new Date().toISOString(), marker: 'P2NOTICE'+id().slice(0,10), created: [], grants: [], checks: [], errors: [], modelCalls:0 };
report.errors=[];
const checkpoint=()=>writeFile(output,JSON.stringify(report,null,2));
const {token: reviewerToken}=JSON.parse(await readFile(new URL('locode-platform-core/target/p2-0922-auth-b.json',root)));
const reviewerHeaders={'content-type':'application/json','x-auth-token':reviewerToken};
async function reviewer(path, method='GET',body) {
  const response=await fetch(origin+path,{method,headers:reviewerHeaders,...(body===undefined?{}:{body:JSON.stringify(body)}),signal:AbortSignal.timeout(240000)});
  const value=await response.json();assert.equal(response.status,200,JSON.stringify(value).slice(0,300));return value;
}
let sessionPath;
try {
  await checkpoint();
  if(!report.request) report.request = await api('/dde/run/56efbc810574','POST',{collector:'P2通知验收',department:'测试部门',purpose:report.marker,lines:[{productName:'测试油品',specification:'P2通知',quantity:1}]}); await checkpoint();
  if(!report.submission) report.submission = await api('/dde/run/f047ddfb0e9b','POST',{requestId:report.request.requestId}); await checkpoint();
  if(!report.nodeInstId) {
    const nodes=await api('/flow/manager/instance/'+report.submission.flowInstId+'/nodeList');
    const active=(Array.isArray(nodes)?nodes:nodes.objList).filter(n=>n.nodeState==='N'); assert.equal(active.length,1);report.nodeInstId=active[0].nodeInstId;
  }
  const source=await api('/dde/info/draft/ba1315d64e57');
  report.apiId ??= id();
  const draft={ optApiId:report.apiId, optName:'P2审批通过并通知申请人', optDesc:'仅本次隔离测试申请：先用原有正式流程规则审批通过，业务状态完成后发送站内通知给记录中的申请人。非本人待办、非测试目标拒绝。旧成功回执不重复执行。',
    applicationId:'TestOnt01',topUnit:'Toftxj8v',moduleId:source.moduleId, taskType:'P',requestBodyType:source.requestBodyType,asyncRun:false,routeUrl:'/p2-approval-notice-'+report.apiId,logLevel:0,
    extProps:structuredClone(source.extProps),dataOptDescJson:structuredClone(source.dataOptDescJson) };
  const graph=draft.dataOptDescJson;
  const first=graph.edges.find(e=>e.sourceNodeId==='start');const next=first.targetNodeId;first.targetNodeId='fixtureGate';
  graph.nodes.push(node('fixtureGate','branch'),node('fixtureError','results',{resultType:'error',returnData:{code:701,message:'仅允许本次测试目标'}}),
    node('notice','notice',{sendType:'inner',userType:'system',receivers:template('=loadRecord.applicantId'),subject:report.marker,content:template('测试申请 ${loadRecord.requestNo} 已通过审批；业务标识 ${loadRecord.requestId}。'),msgType:'notify',optTag:template('=loadRecord.requestId')}));
  graph.edges.push(edge('fixtureGate',next,`__request_body.objectKey == '${report.request.requestId}'`),edge('fixtureGate','fixtureError','else'));
  // Notify only after a fresh successful state update; existing approved/recovery receipts do not resend.
  const success=graph.edges.find(e=>e.targetNodeId==='end');success.targetNodeId='notice';graph.edges.push(edge('notice','end'));
  const recover=graph.edges.find(e=>e.targetNodeId==='recoveryEnd');recover.targetNodeId='recoveryNotice';
  graph.nodes.push({...structuredClone(graph.nodes.find(n=>n.id==='notice')),id:'recoveryNotice'});graph.edges.push(edge('recoveryNotice','recoveryEnd'));
  const role=(await api('/sys/power/userRole/Uscubjwi?topUnit=Toftxj8v'))[0].roleCode;
  if(report.created.includes(report.apiId)) {
    await api('/dde/info/draft','PUT',draft);
    const status=(await api('/dde/info/publication-status?applicationId=TestOnt01')).find(s=>s.optApiId===report.apiId);
    await api('/dde/info/publish/'+report.apiId,'POST',{expectedDraftDigest:status.draftDigest});
  } else await publish(draft,report,role);await checkpoint();
  const meta=(await reviewer(`/apis/locode/dde/meta/mcp-tools/${report.apiId}?applicationId=TestOnt01&topUnit=Toftxj8v`)).data;
  const session=await reviewer('/api/agent/runtime/sessions','POST',{applicationId:'TestOnt01',profileId:'default',modelProvider:'zhipu',model:'glm-5.3'});
  report.sessionId=session.sessionId;sessionPath='/api/agent/runtime/sessions/'+session.sessionId;
  report.modelCalls++;await checkpoint();
  const response=await fetch(origin+sessionPath+'/messages/stream',{method:'POST',headers:reviewerHeaders,signal:AbortSignal.timeout(240000),body:JSON.stringify({
    message:`请准备“P2审批通过并通知申请人”，审批这条测试申请并在通过后通知申请人。objectKey=${report.request.requestId}，nodeInstId=${report.nodeInstId}。使用组合接口保留顺序，我会一次提交，不要在执行前声称已审批或已通知。`,
    candidates:[],navigationCandidates:[],formCandidates:[{optApiId:report.apiId,definitionDigest:meta._meta.definitionDigest}],
  })});
  const stream=await response.text();await writeFile(new URL('locode-platform-core/target/p2-flow-notice-model.txt',root),stream);
  assert.ok(stream.includes('event: form_ready')&&!stream.includes('event: error'),stream.slice(-600));
  const form=(await reviewer(sessionPath+'/form')).form;
  assert.equal(form.values.objectKey,report.request.requestId);assert.equal(form.values.nodeInstId,report.nodeInstId);
  report.receipt=(await reviewer(sessionPath+'/form/submit','POST',{revision:form.revision})).form.execution;await checkpoint();
  assert.equal(report.receipt.result.code,0);
  assert.equal(report.receipt.result.data.state,'approved');
  const flow=await api('/flow/manager/instance/'+report.submission.flowInstId);assert.equal(flow.flowInst.instState,'C');report.flowState=flow.flowInst.instState;
  async function notices(){
    const rows=[]; for(const status of ['U','S','F']) {
      const result=await api('/sys/notice/list?topUnit=Toftxj8v&application=TestOnt01&noticeStatus='+status+'&pageSize=100');
      rows.push(...result.objList.filter(n=>JSON.stringify(n).includes(report.marker)));
    } return rows;
  }
  report.notices=await notices();assert.equal(report.notices.length,1);
  assert.equal(report.notices[0].userCode,'Uuxbgvbt');assert.equal(report.notices[0].sendType,'inner');
  assert.deepEqual((await reviewer(sessionPath+'/form/submit','POST',{revision:form.revision})).form.execution,report.receipt);
  assert.equal((await notices()).length,1);
  const duplicate=await reviewer('/apis/locode/dde/run/'+report.apiId,'POST',{objectKey:report.request.requestId,nodeInstId:report.nodeInstId});
  assert.equal(duplicate.code,0);assert.equal((await notices()).length,1);
  report.checks.push('Real GLM prepares one combined approval/notification card; original workflow reaches C, then one actual recipient-owned inner notification is persisted; same revision does not duplicate it');
  report.retained='One marked request, one completed native flow and one actual recipient notification retained for audit; no inventory movement';
} catch(error){report.errors.push(error.message);process.exitCode=1;}
finally {
  if(sessionPath)try{const f=(await reviewer(sessionPath+'/form')).form;if(f)await reviewer(sessionPath+'/form','DELETE',{revision:f.revision});await reviewer(sessionPath,'DELETE');report.sessionDeleted=true;}catch(e){report.errors.push('cleanup session: '+e.message);}
  if(!report.errors.length)await cleanup(report);
  await checkpoint();console.log(JSON.stringify(report));
}
