const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');
const ts = require('../../../../../../../locode-www/node_modules/typescript');
const directory = path.resolve(__dirname, '../基础数据迁移/基础数据迁移工作台.modules');
function load(name) {
  const module = { exports: {} };
  const code = ts.transpileModule(fs.readFileSync(path.join(directory, name + '.tsx'), 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.React },
  }).outputText;
  new Function('module', 'exports', 'require', code)(module, module.exports, () => load('shared'));
  return module.exports;
}
const Task = load('task-progress').default;
const React = { Fragment: 'Fragment', createElement: (type, props, ...children) => ({ type, props: props || {}, children: children.flat(Infinity) }) };
const antd = Object.fromEntries(['Card', 'Space', 'Progress', 'Button', 'Tag', 'Modal', 'Alert', 'Statistic', 'Row', 'Col'].map(k => [k, k]));
antd.Typography = { Text: 'Text', Paragraph: 'Paragraph' };
function all(tree) { return tree && typeof tree === 'object' ? [tree, ...(tree.children || []).flatMap(all)] : []; }
function render(state, data = {}, error = '') {
  return all(Task({ React, antd, run: { id: 'test', state, data: { total: 200, completed: 20, controlAvailable: true, ...data } }, open: true, error, control() {}, setOpen() {}, results() {}, report() {} }));
}
function buttons(nodes) { return nodes.filter(n => n.type === 'Button').flatMap(n => n.children).join('|'); }
let nodes = render('RUNNING');
assert.ok(nodes.some(n => n.props['data-testid'] === 'migration-task-card'));
assert.ok(nodes.some(n => n.type === 'Modal' && n.props.open));
assert.match(buttons(nodes), /暂停/); assert.doesNotMatch(buttons(nodes), /继续迁移/);
nodes = render('PAUSING');
assert.ok(nodes.some(n => n.type === 'Alert' && n.props.title.includes('安全结束')));
assert.doesNotMatch(buttons(nodes), /暂停/);
nodes = render('PAUSED'); assert.match(buttons(nodes), /继续迁移/);
nodes = render('STOPPED'); assert.doesNotMatch(buttons(nodes), /停止本次任务|继续迁移|暂停/);
nodes = render('COMPLETED_WITH_ISSUES', { completed: 200, issueSkipped: 25, counts: { SUCCESS: 175, SKIPPED: 25 } });
assert.ok(nodes.some(n => n.type === 'Progress' && n.props.percent === 100 && n.props.strokeColor === '#faad14' && n.props.status === 'normal'));
assert.ok(nodes.some(n => n.type === 'Text' && n.children.includes('执行结束，仍有待处理项')));
nodes = render('RUNNING', {}, '连接超时');
assert.ok(nodes.some(n => n.type === 'Alert' && n.props.title === '暂时无法获取进度'));
assert.ok(nodes.some(n => n.type === 'Progress' && n.props.percent === 10));
nodes = all(Task({ React, antd, run: { state: 'PAUSED', data: {} }, controlError: '剩余数据发生变化，请重新预检' }));
assert.ok(nodes.some(n => n.type === 'Alert' && n.props.title === '操作未完成' && n.props.description.includes('重新预检')));
console.log('Task card, modal, controls, terminal results and network failure checks passed');

// Exercise the page's actual polling loop: a terminal task must keep retrying
// when fetching the refreshed comparison fails after a successful run poll.
async function verifyTerminalRefreshRecovery() {
  const file = path.resolve(directory, '../基础数据迁移工作台.page.tsx');
  const module = { exports: {} };
  const code = ts.transpileModule(fs.readFileSync(file, 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.React },
  }).outputText;
  let timer, cursor = 0, mounted = false;
  const slots = [], effects = [];
  const hooks = {
    ...React,
    useState(initial) {
      const i = cursor++;
      if (!(i in slots)) slots[i] = initial;
      return [slots[i], value => { slots[i] = typeof value === 'function' ? value(slots[i]) : value; }];
    },
    useRef(initial) {
      const i = cursor++;
      return slots[i] ||= { current: initial };
    },
    useEffect(callback) { if (!mounted) effects.push(callback); },
  };
  const shared = load('shared');
  new Function('module', 'exports', 'require', 'setInterval', 'clearInterval', code)(
    module, module.exports,
    name => name.endsWith('/shared') ? shared : name.endsWith('/task-progress') ? load('task-progress') : { default() {} },
    callback => { timer = callback; return 1; }, () => {},
  );
  let overviewCalls = 0, runCalls = 0;
  const task = { id: 'run-1', state: 'COMPLETED_WITH_ISSUES', data: { total: 200, completed: 200, refreshComparisonState: 'READY' } };
  const gateway = async id => {
    if (id === shared.API.run) { runCalls++; return { code: 0, data: task }; }
    assert.equal(id, shared.API.overview);
    overviewCalls++;
    if (overviewCalls === 2) throw new Error('network unavailable after completion');
    return { code: 0, data: { latestRun: task, latestComparison: { id: 'comparison-' + (overviewCalls === 1 ? 'old' : 'new'), state: 'READY', version: 2 }, stages: [] } };
  };
  function renderPage() {
    cursor = 0;
    const tree = module.exports.default({ React: hooks, antd: { ...antd, Typography: { ...antd.Typography, Title: 'Title' } }, icons: {}, locode: { gateway } });
    mounted = true;
    return all(tree);
  }
  const flush = () => new Promise(resolve => setImmediate(resolve));
  renderPage(); effects.forEach(callback => callback()); await flush(); renderPage();
  timer(); await flush(); renderPage();
  assert.equal(overviewCalls, 2);
  timer(); await flush(); renderPage();
  assert.equal(overviewCalls, 3, 'retry the failed terminal overview refresh');
  assert.equal(runCalls, 2);
  timer(); await flush(); renderPage();
  assert.equal(runCalls, 2, 'stop polling after terminal refresh succeeds');
  console.log('Terminal overview refresh recovers after network failure without permanent polling');
}
verifyTerminalRefreshRecovery().catch(error => { console.error(error); process.exitCode = 1; });
