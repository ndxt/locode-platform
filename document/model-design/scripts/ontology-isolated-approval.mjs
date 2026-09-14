import fs from 'node:fs';
import {randomBytes} from 'node:crypto';
import {fileURLToPath} from 'node:url';
const root=fileURLToPath(new URL('../../../',import.meta.url));
const base=process.env.ONTOLOGY_HTTP_BASE||'http://127.0.0.1:8080/apis';
const path=root+'/locode-platform-core/target/ontology-isolated-approval.json';
const info=fs.readFileSync(root+'/document/platform/测试环境信息.md','utf8').split('# 开发库')[0];
const username=info.match(/username\s*[:：]\s*(\S+)/i)?.[1], password=info.match(/password\s*[:：]\s*(\S+)/i)?.[1];
const state=fs.existsSync(path)?JSON.parse(fs.readFileSync(path,'utf8')):{base,runId:randomBytes(6).toString('hex'),checks:[]};
if(state.base!==base)throw new Error('State belongs to another server');
let token;
const save=()=>fs.writeFileSync(path,JSON.stringify(state,null,2));
async function req(route,method='GET',body,auth=true){
 console.log(method+' '+route);
 const res=await fetch(base+route,{method,headers:{Accept:'application/json',Origin:'http://localhost:8080',...(body?{'Content-Type':'application/json'}:{}),...(auth&&token?{'x-auth-token':token}:{})},...(body?{body:JSON.stringify(body)}:{}),signal:AbortSignal.timeout(60000)});
 const p=await res.json();
 if(route.endsWith('testLogin'))token=res.headers.get('x-auth-token');
 state.checks.push({route,method,http:res.status,code:p.code,time:new Date().toISOString()});save();
 if(res.status!==200||p.code!==0)throw new Error('HTTP '+res.status+' code='+p.code+' route='+route);
 return p.data;
}
try{
 const user=await req('/sys/auth/testLogin','POST',{username,password,loginSource:'web-ontology-isolated-approval',topUnit:'Txuy9xgj'},false);
 if(!token)throw new Error('Missing session');
 state.userCode=user.userCode;state.unitCode=user.primaryUnit||user.unitCode||'Txuy9xgj';save();
 const command=process.argv[2]||'inspect';
 if(!['inspect','provision','publish','start','submit-request','approve','verify','disable','check-failed-create','audit'].includes(command))throw new Error('Unknown command');
 delete state.error;
 if(command==='audit'){const logs=await req('/sys/log/query/workflow?topUnit=Txuy9xgj&moduleId=workflow&optTag='+state.flowInstId+'&startPos=1&maxSize=50');console.log('auditRows '+(logs?.length));state.auditQueryCount=logs?.length;save();}
 if(command==='check-failed-create'){await req('/app/info/ont'+state.runId);}
 if(command==='provision'){
  if(!state.applicationId){state.applicationId=await req('/app/info','POST',{applicationId:'ot'+state.runId.slice(0,6),appName:'本体隔离审批验收-'+state.runId,topUnit:'Txuy9xgj',projectManager:user.userCode,appDesc:'仅自动验收，非商务厅业务，禁止真实数据'});save();}
  if(!state.moduleId){const m=await req('/app/module','POST',{applicationId:state.applicationId,moduleName:'隔离申请审批',moduleType:'B'});state.moduleId=m.moduleId;save();}
  if(!state.flowCode){state.flowCode='ontf'+state.runId;save();
   const business=(id,name,approve=false)=>({nodeId:id,nodeCode:id,nodeType:'C',nodeName:name,optCode:'ont-test-'+id,roleType:'NO',optType:'A',...(approve?{optParam:JSON.stringify({approve:{mode:'S',dedup:false,reject:'end'}})}:{})});
   const ids=['start','request','approve','end'];
   const flowJsonDesc={nodeList:[{nodeId:'start',nodeType:'A',nodeName:'开始'},business('request','申请'),business('approve','审批',true),{nodeId:'end',nodeType:'F',nodeName:'完成'}],transList:ids.slice(1).map((id,i)=>({transId:'t'+i,startNodeId:ids[i],endNodeId:id}))};
   await req('/flow/define/draft','POST',{flowCode:state.flowCode,applicationId:state.applicationId,moduleId:state.moduleId,flowName:'隔离申请审批-'+state.runId,flowDesc:'同一测试账号分步办理；不证明双人职责分离',flowJsonDesc});state.provisioned=true;save();
  }
 }
 if(command==='publish'){
  if(!state.provisioned)throw new Error('Provision first');
  const existing=await req('/flow/define/versions/'+state.flowCode);console.log('versions read');
  if(!state.version){state.version=await req('/flow/define/publish/'+state.flowCode,'POST',{});save();}
 }
 if(command==='disable'){await req('/flow/define/disable/'+state.flowCode,'PUT',{});state.disabled=true;save();}
 if(command==='start'){
  if(!state.version)throw new Error('Publish first');
  if(state.flowInstId)throw new Error('Instance exists: inspect before retry');
  state.flowInstId='onti'+state.runId;save();
  const inst=await req('/flow/engine/createInstance','POST',{flowCode:state.flowCode,flowVersion:state.version,flowInstId:state.flowInstId,moduleId:state.moduleId,flowOptId:'request-'+state.runId,flowOptName:'隔离申请验收',unitCode:state.unitCode,userCode:state.userCode,lockOptUser:true,workUserCode:state.userCode,variables:{requestTitle:'隔离验收申请',testRunId:state.runId}});
  state.instanceCreated=true;state.instanceState=inst.instState;save();
 }
 if(['submit-request','approve','verify'].includes(command)){
  if(!state.instanceCreated)throw new Error('No created instance');
  const nodes=await req('/flow/manager/instance/'+state.flowInstId+'/activeNodes');
  const definition=await req('/flow/define/detail/'+state.flowCode+'/'+state.version);
  const tasks=await req('/flow/task/userTasks?applicationId='+state.applicationId+'&userCode='+state.userCode+'&flowInstId='+state.flowInstId);
  const rows=tasks.objList||[];
  state.taskChecks=state.taskChecks||[];state.taskChecks.push({command,count:rows.length,nodeIds:rows.map(t=>t.nodeInstId)});save();
  if(command!=='verify'){
   const expected=command==='approve'?'approve':'request';
   const node=nodes.find(n=>definition.nodeList.some(d=>d.nodeId===n.nodeId&&d.nodeCode===expected));
   if(!node)throw new Error('Expected active node missing; inspect before retry: '+expected);
   if(!rows.some(t=>t.nodeInstId===node.nodeInstId&&t.userCode===state.userCode))throw new Error('Current user task missing');
   await req('/flow/engine/submitOpt','POST',{nodeInstId:node.nodeInstId,userCode:state.userCode,unitCode:state.unitCode,lockOptUser:true,workUserCode:state.userCode,nodeOptDesc:command==='approve'?'隔离验收同意':'提交隔离申请',...(command==='approve'?{approvalResult:'agree'}:{}),variables:{requestStatus:command==='approve'?'approved':'submitted'}});
   state[command]=true;save();
  }else{
   try{await req('/flow/manager/instance/'+state.flowInstId,'GET',undefined,false);}catch{}
   state.anonymousDenied=state.checks.at(-1)?.http===401;
   const detail=await req('/flow/manager/instance/'+state.flowInstId);
   const allNodes=await req('/flow/manager/instance/'+state.flowInstId+'/nodeList');
   const variables=await req('/flow/engine/flowVariables/'+state.flowInstId);
   const logs=await req('/flow/manager/flowLogs/'+state.flowInstId);
   state.finalEvidence={instState:detail.flowInst.instState,activeNodes:nodes.length,pendingTasks:rows.length,nodes:allNodes.map(n=>({id:n.nodeInstId,state:n.nodeState,tag:n.nodeOptTag,description:n.nodeOptDesc})),variables,logCount:Array.isArray(logs)?logs.length:(logs.objList||[]).length};
   state.workflowPassed=detail.flowInst.instState==='C'&&nodes.length===0&&rows.length===0&&state['submit-request']===true&&state.approve===true&&variables.some(v=>v.varName==='requestStatus'&&v.varValue==='approved')&&variables.some(v=>v.varName==='_approveResult_approve'&&v.varValue==='agree')&&allNodes.some(n=>n.nodeState==='C'&&n.nodeOptTag==='agree');
   state.passed=state.workflowPassed&&state.finalEvidence.logCount>0&&state.anonymousDenied;
   save();if(!state.passed)throw new Error('Final assertions failed');
  }
 }
 if(state.flowInstId){const inst=await req('/flow/manager/instance/'+state.flowInstId);console.log(JSON.stringify({instanceState:inst.flowInst.instState,topUnit:inst.flowInst.topUnit,flowOptId:inst.flowInst.flowOptId}));const nodes=await req('/flow/manager/instance/'+state.flowInstId+'/activeNodes');console.log('activeNodes '+JSON.stringify(nodes.map(n=>({nodeInstId:n.nodeInstId,nodeState:n.nodeState}))));}
 console.log(JSON.stringify({applicationId:state.applicationId,moduleId:state.moduleId,flowCode:state.flowCode,version:state.version}));
}catch(e){state.error=String(e.message).replaceAll(password||'__none__','[REDACTED]').replaceAll(token||'__none__','[REDACTED]');save();console.error(state.error);process.exitCode=1;}
