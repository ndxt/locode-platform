const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');
const ts = require('../../../../../../../locode-www/node_modules/typescript');
const base = path.resolve(__dirname, '../基础数据迁移');
function compile(file, resolver) {
  const module = { exports: {} };
  const code = ts.transpileModule(fs.readFileSync(file, 'utf8'), {compilerOptions:{module:ts.ModuleKind.CommonJS,jsx:ts.JsxEmit.React}}).outputText;
  new Function('module','exports','require','setInterval','clearInterval',code)(module,module.exports,resolver,()=>1,()=>{});
  return module.exports;
}
const shared=compile(path.join(base,'基础数据迁移工作台.modules/shared.tsx'));
const fixture={applicationId:'app',topUnit:'tenant',sourceUnits:{rows:[{unitcode:'old',unitname:'厅机关',parentunit:'0'},{unitcode:'child',unitname:'处室',parentunit:'old'}]},targetUnits:{tenant:{unitName:'厅机关'},branch:{unitName:'其他机构'}},configuration:{version:1,data:{roots:{}}},latestComparison:{id:'c',version:2,state:'READY'},stages:[]};
assert.deepEqual(shared.suggestUnitRoots(fixture),{source:'old',target:undefined,mode:'ROOT'});
assert.deepEqual(fixture.configuration.data.roots,{},'suggesting never persists a binding');
assert.equal(shared.suggestUnitRoots({...fixture,configuration:{data:{roots:{old:'existing'}}}}).mode,'BIND');
assert.deepEqual(shared.suggestUnitRoots({...fixture,configuration:{data:{rootPlacements:{old:{mode:'PARENT',parentUnit:'branch'}}}}}),{source:'old',target:'branch',mode:'PARENT'});
assert.equal(shared.suggestUnitRoots({...fixture,targetUnits:{}}).mode,'ROOT','top level does not require existing units');
const antd=Object.fromEntries(['Modal','Space','Button','Card','Row','Col','Alert','Tag','Spin','Segmented','Switch','Select','Checkbox','Steps','Table','Drawer','Statistic','Progress','Collapse','Empty','Result'].map(k=>[k,k]));
antd.Typography={Text:'Text',Title:'Title',Paragraph:'Paragraph'};
function nodes(tree){return tree&&typeof tree==='object'?[tree,...(tree.children||[]).flatMap(nodes),...nodes(tree.props?.action),...nodes(tree.props?.footer)]:[];}
function makeHooks(){let cursor=0,mounted=false;const state=[],effects=[];return {React:{Fragment:'Fragment',createElement:(type,props,...children)=>({type,props:props||{},children:children.flat(Infinity)}),useState(initial){const i=cursor++;if(!(i in state))state[i]=initial;return [state[i],v=>{state[i]=typeof v==='function'?v(state[i]):v;}];},useRef(initial){const i=cursor++;return state[i]||=( {current:initial});},useEffect(cb){if(!mounted)effects.push(cb);}},render(fn){cursor=0;const tree=nodes(fn());mounted=true;return tree;},mount(){effects.forEach(f=>f());}};}
const flush=()=>new Promise(r=>setImmediate(r));
async function test(){
 const workspaceMarker=()=>{}, hooks=makeHooks(), calls=[];
 const Page=compile(path.join(base,'基础数据迁移工作台.page.tsx'),name=>name.endsWith('/shared')?shared:name.endsWith('/object-workspace')?{default:workspaceMarker}:{default(){},ACTIVE_RUN_STATES:[]}).default;
 let configFails=true, deferred, previewMode='pending', nativeCalls=0;
 const gateway=async(id,request)=>{
  const name=Object.keys(shared.API).find(k=>shared.API[k]===id);calls.push({name,body:request?.body});
  if(name==='overview')return {code:0,data:fixture};
  if(name==='configure'){
   if(configFails)throw new Error('配置版本已变化，请刷新后再保存');
   fixture.configuration={version:2,data:{roots:request.body.roots,rootPlacements:request.body.rootPlacements}};return {code:0,data:fixture.configuration};
  }
  if(name==='compare'){fixture.latestComparison={id:'fresh',state:'READY',version:2};return {code:0,data:{comparisonId:'fresh'}};}
  if(name==='previewScope'){
   if(previewMode==='error')throw new Error('网络连接失败');
   return new Promise(resolve=>{deferred=resolve;});
  }
  if(name==='synchronize'){nativeCalls++;throw new Error('目标数据发生变化，请重新预检');}
  throw new Error('Unexpected API '+name);
 };
 const render=()=>hooks.render(()=>Page({React:hooks.React,antd,icons:{},locode:{gateway}}));
 const button=(tree,label)=>tree.find(n=>n.type==='Button'&&n.children.includes(label));
 const modal=(tree,title)=>tree.find(n=>n.type==='Modal'&&n.props.title.startsWith(title));
 let tree=render();hooks.mount();await flush();tree=render();
 button(tree,'机构树').props.onClick();tree=render();
 await tree.find(n=>n.type===workspaceMarker).props.preview({kind:'STAGE',stageId:2},'全部机构');tree=render();
 assert.equal(modal(tree,'确认迁移').props.open,true,'click immediately opens visible feedback');
 assert.ok(tree.some(n=>n.type==='Alert'&&n.props.title==='请先设置机构迁入位置，当前范围尚不能迁移'));
 assert.equal(calls.filter(c=>c.name==='previewScope').length,0);
 button(tree,'设置迁入位置').props.onClick();tree=render();
 assert.equal(modal(tree,'设置机构迁入位置').props.open,true);
 assert.equal(tree.find(n=>n.type==='Select').props.value,'old');
 const destination=()=>tree.find(n=>n.type==='Segmented'&&n.props.options?.some(o=>o.value==='ROOT'));
 assert.equal(destination().props.value,'ROOT');
 assert.ok(tree.some(n=>n.type==='Alert'&&n.props.title==='旧根机构将迁为顶层机构'));
 assert.ok(tree.some(n=>n.type==='Card'&&n.props.title==='迁入后的层级示意'));
 assert.ok(tree.some(n=>n.type==='Text'&&n.children.includes('处室')));
 assert.equal(modal(tree,'确认迁移').props.open,false,'root setup closes the obsolete migration preview');
 destination().props.onChange('PARENT');tree=render();
 assert.equal(modal(tree,'设置机构迁入位置').props.okButtonProps.disabled,true,'changing destinations requires an explicit target');
 const otherTarget=tree.find(n=>n.type==='Select'&&n.props.placeholder==='请选择当前租户下的已有机构');
 assert.deepEqual(otherTarget.props.options.map(o=>o.value),['tenant','branch'],'all current tenant organizations can be selected as a parent');
 otherTarget.props.onChange('branch');tree=render();
 assert.equal(modal(tree,'设置机构迁入位置').props.okButtonProps.disabled,false);
 destination().props.onChange('ROOT');tree=render();
 assert.equal(calls.filter(c=>c.name==='configure').length,0,'opening suggestions never auto-saves');
 await modal(tree,'设置机构迁入位置').props.onOk();tree=render();
 assert.equal(modal(tree,'设置机构迁入位置').props.open,true);
 assert.ok(tree.some(n=>n.type==='Alert'&&n.props.description==='配置版本已变化，请刷新后再保存'));
 configFails=false;await modal(tree,'设置机构迁入位置').props.onOk();tree=render();
 assert.equal(modal(tree,'设置机构迁入位置').props.open,false);
 assert.equal(calls.filter(c=>c.name==='compare').length,1);
 assert.equal(calls.filter(c=>c.name==='configure').at(-1).body.preserveRootAttributes,false);
 assert.deepEqual(calls.filter(c=>c.name==='configure').at(-1).body.rootPlacements,{old:{mode:'ROOT'}},'top-level placement is explicit and does not bind an existing unit');
 assert.equal(nativeCalls,0,'saving an association never starts migration');
 let pending=tree.find(n=>n.type===workspaceMarker).props.preview({kind:'STAGE',stageId:2},'全部机构');tree=render();
 assert.equal(modal(tree,'确认迁移').props.open,true);
 assert.equal(modal(tree,'确认迁移').props.okButtonProps.disabled,true);
 assert.ok(tree.some(n=>n.type==='Text'&&n.children.includes('正在计算迁移范围与前置依赖，请稍候…')));
 deferred({code:0,data:{executable:2,total:2,actions:{CREATE:1},stages:[]}});await pending;tree=render();
 assert.equal(modal(tree,'确认迁移').props.okButtonProps.disabled,false);
 await modal(tree,'确认迁移').props.onOk();tree=render();
 assert.ok(tree.some(n=>n.type==='Alert'&&n.props.title==='迁移任务尚未启动'&&n.props.description.includes('目标数据发生变化')));
 assert.equal(nativeCalls,1);
 previewMode='error';await tree.find(n=>n.type===workspaceMarker).props.preview({kind:'STAGE',stageId:2},'全部机构');tree=render();
 assert.ok(tree.some(n=>n.type==='Alert'&&n.props.title==='迁移预览未完成'&&n.props.description==='网络连接失败'));
 assert.equal(modal(tree,'确认迁移').props.okButtonProps.disabled,true);
 previewMode='pending';pending=tree.find(n=>n.type===workspaceMarker).props.preview({kind:'STAGE',stageId:2},'全部机构');tree=render();modal(tree,'确认迁移').props.onCancel();
 deferred({code:0,data:{executable:2}});await pending;tree=render();
 assert.equal(modal(tree,'确认迁移').props.open,false,'a delayed response must not reopen a cancelled preview');
 const savedTargets=fixture.targetUnits;fixture.targetUnits={};
 tree.find(n=>n.type===workspaceMarker).props.configureRoot('old');tree=render();
 destination().props.onChange('ROOT');tree=render();
 assert.ok(tree.some(n=>n.type==='Alert'&&n.props.title==='旧根机构将迁为顶层机构'));
 assert.equal(modal(tree,'设置机构迁入位置').props.okButtonProps.disabled,false);
 fixture.targetUnits=savedTargets;
 console.log('Explicit no-parent destination, hierarchy preview, empty-parent guard, association/recheck and migration feedback checks passed');
}
test().catch(e=>{console.error(e);process.exitCode=1;});
