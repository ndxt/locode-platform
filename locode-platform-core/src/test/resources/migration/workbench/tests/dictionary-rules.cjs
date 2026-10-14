const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');
const ts = require('../../../../../../../locode-www/node_modules/typescript');
const base = path.resolve(__dirname, '../基础数据迁移/基础数据迁移工作台.modules');
function load(name) {
  const module = { exports: {} };
  const code = ts.transpileModule(fs.readFileSync(path.join(base, name + '.tsx'), 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.React } }).outputText;
  new Function('module','exports','require',code)(module,module.exports,() => load('shared'));
  return module.exports;
}
async function test() {
  const Page = load('rules-dialog').default;
  let cursor = 0, mounted = false, closed = 0, reloaded = 0;
  const state = [], effects = [], calls = [];
  const React = {
    createElement: (type, props, ...children) => ({ type, props: props || {}, children: children.flat(Infinity) }),
    useState(initial) { const i = cursor++; if (!(i in state)) state[i] = initial; return [state[i], v => { state[i] = typeof v === 'function' ? v(state[i]) : v; }]; },
    useEffect(callback) { if (!mounted) effects.push(callback); },
  };
  const antd = Object.fromEntries(['Modal','Table','Select','Button','Space','Alert','Checkbox','Tabs','Tag','Card','Statistic','Row','Col'].map(k => [k,k]));
  antd.Typography = { Text:'Text',Paragraph:'Paragraph' };
  const summary = { catalogIssues: 22, itemIssues:1174, sourceCatalogs:3, sourceItems:831, issues:1196, actions:{CREATE:1286, UPDATE:0,PRESERVE:71,UNCHANGED:273} };
  const response = { receipt:'bound-preview', count:834, before:summary, after:{...summary,catalogIssues:17,itemIssues:64,issues:81}, affected:summary, directResolved:750, dependencyResolved:365, newIssues:0,changedReason:2,remainingGroups:[] };
  function nodes(tree) { return tree && typeof tree === 'object' ? [tree,...(tree.children || []).flatMap(nodes),...(tree.props?.items || []).flatMap(i => nodes(i.children)),...nodes(tree.props?.footer)] : []; }
  const props = { React,antd,groups:[{groupId:'g',objectType:'DICTIONARY',reason:'DICTIONARY_STATUS_SEMANTICS',count:831}],open:true,scope:{comparisonId:'c',comparisonVersion:2},
    close:() => closed++,reload:async () => reloaded++,api:async (name,body) => { calls.push({name,body}); return response; } };
  function render() { cursor=0; const result=nodes(Page(props)); mounted=true; return result; }
  function button(tree,label) { return tree.find(n=>n.type==='Button' && n.children.includes(label)); }
  let tree=render();effects.forEach(f=>f());tree=render();
  assert.ok(button(tree,'模拟处理效果').props.disabled);
  button(tree,'选择全部有依据的建议').props.onClick();tree=render();
  assert.equal(tree.filter(n=>n.type==='Checkbox' && n.props.checked).length,6);
  await button(tree,'模拟处理效果').props.onClick();tree=render();
  assert.equal(calls[0].name,'rulesPreview');assert.equal(calls[0].body.presets.length,6);
  assert.equal(calls[0].body.receipt,undefined);
  assert.ok(tree.some(n=>n.type==='Table' && n.props.dataSource?.some(r=>r.key==='item' && r.after===64)));
  tree.find(n=>n.type==='Checkbox').props.onChange({target:{checked:false}});tree=render();
  assert.equal(button(tree,'保存规则并重新预检'),undefined,'changing a rule invalidates the previous receipt');
  await button(tree,'模拟处理效果').props.onClick();tree=render();
  await button(tree,'保存规则并重新预检').props.onClick();
  assert.equal(calls.at(-1).name,'rulesSave');assert.equal(calls.at(-1).body.receipt,'bound-preview');
  assert.equal(calls.at(-1).body.presets.length,5);assert.equal(closed,1);assert.equal(reloaded,1);
  assert.ok(calls.every(c=>['rulesPreview','rulesSave'].includes(c.name)),'rules never start a formal migration');
  console.log('Dictionary preset selection, real preview counts, receipt invalidation and save-only workflow checks passed');
}
test().catch(error=>{console.error(error);process.exitCode=1;});
