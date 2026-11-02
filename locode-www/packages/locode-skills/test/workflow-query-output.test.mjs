import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import test from 'node:test';
import { readSkillFile } from '../src/index.mjs';

const nodeRoot = new URL('../../../skills/locode-api/references/nodes/', import.meta.url);
const flowPath = 'gateway-workflow/flow-query.md';
const taskPath = 'gateway-workflow/task-list.md';
const createPath = 'gateway-workflow/create-flow.md';
const submitPath = 'gateway-workflow/submit-flow.md';
const viewPath = 'gateway-workflow/view-flow.md';
const callPath = 'gateway-http/call-module.md';
const scriptPath = 'gateway-data-proc/script.md';
const read = (path) => readFile(new URL(path, nodeRoot), 'utf8');

test('workflow query references are generated from current canonical descriptors and bundled intact', async () => {
  const root = await mkdtemp(join(tmpdir(), 'locode-workflow-query-output-'));
  try {
    execFileSync(
      process.execPath,
      [
        fileURLToPath(
          new URL('../../../skills/locode-api/scripts/generate-api-node-refs.mjs', import.meta.url),
        ),
        '--output-dir',
        root,
      ],
      { stdio: 'pipe' },
    );
    for (const path of [
      flowPath,
      taskPath,
      createPath,
      submitPath,
      viewPath,
      callPath,
      scriptPath,
      'index.md',
    ]) {
      const actual = (await read(path)).replaceAll('\r\n', '\n');
      assert.equal(actual, await readFile(join(root, path), 'utf8'));
      assert.equal(readSkillFile('locode-api', `references/nodes/${path}`), actual);
    }
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test('flow, node and definition queries distinguish internal JavaBean getters from HTTP JSON', async () => {
  const content = await read(flowPath);
  assert.match(content, /flow\/node\/definition/);
  assert.match(content, /false[^\n]*根为 JSONArray/);
  assert.match(content, /Array\.isArray[^\n]*length[^\n]*map/);
  assert.match(content, /true[^\n]*内部数据集为 Java PageQueryResult/);
  assert.match(content, /bizModel\.getDataSet\('node_query'\)/);
  assert.match(content, /q\.getObjList\(\)/);
  for (const getter of ['getTotalRows', 'getPageNo', 'getPageSize']) {
    assert.ok(content.includes(`q.getPageDesc().${getter}()`));
  }
  assert.match(content, /内部不要读取 q\.objList\/q\.pageDesc/);
  assert.match(content, /只有 HTTP[^\n]*JSON[^\n]*\{objList,pageDesc\}/);
  assert.match(content, /不[^\n]*JSON\.parse[^\n]*整体转换/);
  assert.match(content, /records[^\n]*端口[^\n]*不是[^\n]*字段/);
  assert.match(content, /`records`: [^\n]*; any/);
});

test('ordinary task lists use real internal PageQueryResult getters rather than JSON or a tasks wrapper', async () => {
  const content = await read(taskPath);
  assert.match(content, /常规任务查询[^\n]*false[^\n]*根为 JSONArray/);
  assert.match(content, /true[^\n]*内部数据集为 Java PageQueryResult/);
  assert.match(content, /bizModel\.getDataSet\('node_tasks'\)/);
  assert.match(content, /q\.getObjList\(\)/);
  for (const getter of ['getTotalRows', 'getPageNo', 'getPageSize']) {
    assert.ok(content.includes(`q.getPageDesc().${getter}()`));
  }
  assert.match(content, /内部不要读取 q\.objList\/q\.pageDesc/);
  assert.match(content, /只有 HTTP[^\n]*JSON[^\n]*\{objList,pageDesc\}/);
  assert.match(content, /tasks[^\n]*端口[^\n]*不是[^\n]*字段/);
  assert.match(content, /`tasks`: [^\n]*; any/);
});

test('nodeOperators always returns a direct array even when pagination is requested', async () => {
  const content = await read(taskPath);
  assert.match(content, /nodeOperators[^\n]*始终[^\n]*数组/);
  assert.match(content, /isReturnPageInfo[^\n]*不改变数组根/);
  assert.match(content, /pageNo\/pageSize[^\n]*不参与分页[^\n]*公共参数校验/);
  assert.match(content, /pageNo>=1[^\n]*1<=pageSize<=1000/);
  assert.match(content, /直接[^\n]*node_tasks[^\n]*不[^\n]*node_tasks\.objList/);
});

test('create-flow scripts use real FlowInstance getters while typed reflection paths remain unchanged', async () => {
  const content = await read(createPath);
  assert.match(content, /flowVersion 可选/);
  assert.match(content, /省略或 null 使用最新正式版本/);
  assert.match(content, /正数指定正式版本/);
  const query = await read(flowPath);
  assert.match(query, /flowVersion 只选择读取的定义版本/);
  assert.match(query, /未指定 optParams.flowVersion 时启动最新正式版本/);
  assert.match(query, /显式正数则启动指定版本/);
  assert.doesNotMatch(content, /不支持 flowVersion|启动固定采用/);
  assert.doesNotMatch(query, /发起时传入读取的正版本|发起必须固定/);
  assert.match(content, /instance[^\n]*端口[^\n]*不增加[^\n]*字段/);
  assert.match(content, /bizModel\.getDataSet\('node_create_flow'\)/);
  assert.match(content, /flow\.getFlowInstId\(\)/);
  assert.match(content, /flow\.getInstState\(\)/);
  assert.match(content, /typed[^\n]*反射[^\n]*node_create_flow\.flowInstId/);
  assert.match(content, /HTTP[^\n]*JSON[^\n]*flowInstId 字段/);
});

test('workflow execution ports expose actual context and result shapes without old aliases', async () => {
  for (const path of [createPath, submitPath, viewPath, flowPath]) {
    const content = await read(path);
    assert.match(content, /`input`: [^\n]*; any/);
    assert.match(content, /从 config 读取/);
    assert.doesNotMatch(content, /^- `(?:flowId|params)`: /m);
  }
  assert.match(await read(createPath), /`instance`: [^\n]*; object/);
  const submit = await read(submitPath);
  assert.match(submit, /`nextNodeInstIds`: [^\n]*; array/);
  assert.match(submit, /List<String>/);
  assert.doesNotMatch(submit, /^- `result`: /m);
  assert.match(
    await read(viewPath),
    /`view`: [^\n]*; any[^\n]*nodeList[^\n]*数组[^\n]*flowGraph[^\n]*对象/,
  );
});

test('submodule execution input is separate from config.requestParams and __module_params', async () => {
  const content = await read(callPath);
  assert.match(content, /`input`: [^\n]*; any/);
  assert.match(content, /config\.optApiId[^\n]*config\.requestParams/);
  assert.match(content, /`requestParams`: [^\n]*__module_params/);
  assert.doesNotMatch(content, /^- `params`: /m);
});

test('script guidance preserves Java host boundaries and projects known fields before JSON serialization', async () => {
  const content = await read(scriptPath);
  assert.match(content, /Graal/);
  assert.doesNotMatch(content, /Nashorn/);
  assert.match(content, /__session_user[^\n]*UserInfo[^\n]*getUserCode\(\)\/getUserName\(\)/);
  assert.match(content, /禁止[^\n]*序列化整个用户对象/);
  assert.match(content, /JSONArray\/List[^\n]*Array\.isArray[^\n]*map/);
  assert.match(content, /ArrayList<Map>[^\n]*JSON\.stringify[^\n]*\[\{\},\{\}\]/);
  assert.match(content, /已知业务字段[^\n]*普通 JS 对象[^\n]*JSON\.stringify/);
  assert.match(content, /Long[^\n]*精确字符串[^\n]*不做 Number/);
  assert.match(content, /不得整体 JSON\.parse\(String\(javaObject\)\)/);
  assert.match(content, /typed[^\n]*反射点路径[^\n]*JS 属性语法/);
  const entry = readSkillFile('locode-api', 'SKILL.md');
  assert.match(entry, /script node contract[^\n]*references\/nodes\/gateway-data-proc\/script\.md/);
});
