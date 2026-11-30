#!/usr/bin/env node
import { execFileSync } from 'node:child_process';
import { deepStrictEqual, throws } from 'node:assert';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { runInNewContext } from 'node:vm';

import { generatePageTemplate } from './generate-page-template.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(__dirname, '../../..');
const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'locode-crud-generation-'));

function assert(condition, message) {
  if (!condition) throw new Error(message);
}

const reusedApiPage = generatePageTemplate({
  pageKind: 'list',
  pageId: 'existing-page-01',
  entityName: '复用验证',
  apis: { query: 'existingQueryApi_01' },
  operations: ['view'],
  detailPageId: 'existingDetailPage_01',
  fields: [
    { name: 'id', label: '主键' },
    { name: 'name', label: '名称', searchable: true },
  ],
});
assert(reusedApiPage.id === 'existing-page-01', 'preserve an existing page id');
assert(JSON.stringify(reusedApiPage).includes('existingQueryApi_01'), 'reuse the actual API id');
for (const invalidId of ['', '../page', 'page/id']) {
  let rejected = false;
  try {
    generatePageTemplate({
      pageKind: 'list',
      pageId: invalidId,
      apis: { query: 'existingQueryApi_01' },
      fields: [{ name: 'id', label: '主键' }],
    });
  } catch {
    rejected = true;
  }
  assert(rejected, 'reject empty or path-like document identifiers');
}

function writeJson(fileName, doc) {
  fs.writeFileSync(path.join(tmpDir, fileName), `${JSON.stringify(doc, null, 2)}\n`, 'utf8');
}

writeJson('reused.page.json', reusedApiPage);

function apiDoc({ id, name, taskType, method, path: routePath, nodeKind, nodeId, nodeConfig }) {
  const startId = 'node_start';
  const endId = 'node_end';
  return {
    id,
    name,
    type: 'api-gateway',
    meta: {
      taskType,
      routeUrl: routePath,
      requestBodyType: 'obj',
      exitWhenError: taskType !== 'G',
    },
    nodes: [
      {
        id: startId,
        kind: 'start',
        label: '开始',
        position: { x: 100, y: 250 },
        config: { httpMethod: method, path: routePath },
      },
      {
        id: nodeId,
        kind: nodeKind,
        label: name,
        position: { x: 380, y: 250 },
        config: nodeConfig,
      },
      {
        id: endId,
        kind: 'end',
        label: '返回结果',
        position: { x: 660, y: 250 },
        config: {
          resultType: 'data',
          returnData: { __type__: 'variable', value: nodeId },
        },
      },
    ],
    edges: [
      {
        id: `edge-start-${nodeId}`,
        source: startId,
        sourceHandle: 'request',
        target: nodeId,
        targetHandle: nodeKind === 'query' ? 'params' : 'data',
      },
      {
        id: `edge-${nodeId}-end`,
        source: nodeId,
        sourceHandle: 'result',
        target: endId,
        targetHandle: 'result',
      },
    ],
  };
}

const tableId = '7a3e9b24a008';
const ids = {
  list: '1111aaaa0001',
  form: '2222bbbb0002',
  detail: '3333cccc0003',
  query: 'a1b2c3d4a018',
  get: 'b2c3d4e5a019',
  save: 'c3d4e5f6a01a',
  delete: 'd4e5f6a7a01b',
};

const fields = [
  {
    propertyName: 'userCode',
    name: 'USER_CODE',
    label: '用户编码',
    type: 'string',
    primaryKey: true,
    table: false,
    form: false,
    detail: true,
  },
  {
    propertyName: 'loginName',
    name: 'LOGIN_NAME',
    label: '登录名',
    type: 'string',
    required: true,
    table: true,
    form: true,
    detail: true,
  },
  {
    propertyName: 'userName',
    name: 'USER_NAME',
    label: '用户名',
    type: 'string',
    required: true,
    searchable: true,
    table: true,
    form: true,
    detail: true,
  },
  {
    propertyName: 'status',
    name: 'STATUS',
    label: '状态',
    type: 'select',
    required: true,
    table: true,
    form: true,
    detail: true,
    searchable: true,
    sortable: true,
    referenceType: '1',
    referenceData: 'userStatus',
  },
  {
    propertyName: 'managerCode',
    name: 'MANAGER_CODE',
    label: '负责人',
    form: true,
    table: true,
    detail: true,
    reference: { kind: 'user', displayPropertyName: 'managerCodeDesc' },
  },
  {
    propertyName: 'unitCode',
    name: 'UNIT_CODE',
    label: '所属机构',
    form: true,
    table: true,
    detail: true,
    referenceType: '1',
    referenceData: 'unitCode',
  },
  {
    propertyName: 'handlerCode',
    name: 'HANDLER_CODE',
    label: '办理人',
    form: true,
    table: false,
    detail: true,
    reference: {
      kind: 'user',
      pickerKind: 'unit-user',
      props: { unitCode: '{{ state.filterUnitCode }}', includeSubUnits: true },
    },
  },
  {
    propertyName: 'addTime',
    name: 'ADD_TIME',
    label: '添加时间',
    type: 'datetime',
    required: true,
    form: false,
    table: true,
    detail: true,
  },
  {
    propertyName: 'updateTime',
    name: 'UPDATE_TIME',
    label: '修改时间',
    type: 'datetime',
    required: true,
    form: false,
    table: false,
    detail: true,
  },
];

const commonSpec = {
  entityName: '用户',
  primaryKey: 'userCode',
  fields,
  navigationMode: 'route',
  apis: {
    query: ids.query,
    detail: ids.get,
    save: { id: ids.save, method: 'POST' },
    delete: { id: ids.delete, method: 'DELETE' },
  },
};

const listPage = generatePageTemplate({
  ...commonSpec,
  pageKind: 'list',
  pageId: ids.list,
  formPageId: ids.form,
  detailPageId: ids.detail,
  operations: ['add', 'edit', 'view', 'delete'],
});
const formPage = generatePageTemplate({
  ...commonSpec,
  pageKind: 'form',
  pageId: ids.form,
});
const detailPage = generatePageTemplate({
  ...commonSpec,
  pageKind: 'detail',
  pageId: ids.detail,
});
const noSearchListPage = generatePageTemplate({
  ...commonSpec,
  pageKind: 'list',
  pageId: 'no-search-list-01',
  formPageId: ids.form,
  detailPageId: ids.detail,
  operations: ['add', 'edit', 'view', 'delete'],
  fields: fields.map((field) => ({ ...field, searchable: false })),
});

assert(
  !noSearchListPage.body.children.some((node) => node.id === 'search-card'),
  'a list without searchable fields must not render a search panel',
);
assert(
  !noSearchListPage.methods.handleReset.body.some((action) => action.type === 'resetForm'),
  'a list without a search Form must not try to reset a missing Form',
);
assert(
  JSON.stringify(noSearchListPage.methods.handleReset.body) ===
    JSON.stringify(
      listPage.methods.handleReset.body.filter((action) => action.type !== 'resetForm'),
    ),
  'reset without a search Form must still clear filters, reset pageNo and query explicit empty filters',
);
assert(
  JSON.stringify(noSearchListPage.methods.query) === JSON.stringify(listPage.methods.query) &&
    JSON.stringify(noSearchListPage.methods.handleTableChange) ===
      JSON.stringify(listPage.methods.handleTableChange) &&
    JSON.stringify(noSearchListPage.state.pagination) === JSON.stringify(listPage.state.pagination),
  'omitting search fields must preserve API query, paging and sorting behavior',
);
writeJson('无筛选用户列表.page.json', noSearchListPage);

const dialogListPage = generatePageTemplate({
  ...commonSpec,
  pageKind: 'list',
  pageId: 'dialog-list-01',
  navigationMode: 'dialog',
  formPageId: ids.form,
  detailPageId: ids.detail,
  operations: ['add', 'edit', 'view', 'delete'],
});
for (const component of ['Modal', 'Drawer']) {
  const dialog = dialogListPage.dialogs.find((node) => node.component === component);
  assert(dialog, `generated embedded list should include a ${component}`);
  assert(
    dialog.props.mask.closable === false && dialog.props.keyboard === false,
    `${component} must not discard the current page/form by backdrop click or Esc`,
  );
  assert(dialog.props.closable === true, `${component} must keep its explicit X close control`);
  assert(!('maskClosable' in dialog.props), `${component} must use current mask.closable`);
}

const listText = JSON.stringify(listPage);
const formText = JSON.stringify(formPage);
const detailText = JSON.stringify(detailPage);

const searchForm = listPage.body.children.find((node) => node.id === 'search-card').children[0];
const searchLayout = searchForm.children[0];
assert(searchForm.props.layout === 'vertical', 'query fields must keep labels above controls');
assert(
  searchLayout.component === 'Container' && searchLayout.props.variant === 'query',
  'generated search areas must opt into the shared query layout',
);
assert(
  !searchLayout.props.style && !searchForm.props.theme,
  'generated search areas must inherit shared layout and label defaults',
);
assert(
  searchLayout.children
    .filter((node) => node.props?.name)
    .every(
      (node) =>
        node.children[0].props.style.width === '100%' && !node.props.style && !node.props.labelCol,
    ),
  'search controls fill their cells without repeating shared item or label styles',
);
assert(
  !formText.includes('"variant":"query"') && !detailText.includes('"variant":"query"'),
  'query layout must not leak into generated create/edit or detail pages',
);

assert(!listText.includes('批量删除'), 'standard CRUD list must not include batch delete button');
assert(
  !listText.includes('selectedRowKeys'),
  'standard CRUD list must not include selection state',
);
assert(!listText.includes('rowSelection'), 'standard CRUD list must not include rowSelection');
assert(
  Array.isArray(listPage.dialogs) && listPage.dialogs.length === 0,
  'route list should not generate dialogs',
);
assert(
  listPage.body && listPage.methods.handleEditRow.body[0].to.query.userCode,
  'edit route must pass userCode',
);
assert(
  listPage.methods.handleEditRow.body[0].to.params.userCode,
  'edit route must pass userCode into page params',
);
assert(
  listPage.methods.handleViewDetail.body[0].to.query.userCode,
  'detail route must pass userCode',
);
assert(
  listPage.methods.handleViewDetail.body[0].to.params.userCode,
  'detail route must pass userCode into page params',
);
assert(
  listPage.methods.handleDeleteRow.body[0].params.includes('userCode'),
  'DELETE payload must use the userCode query param',
);
assert(
  !formPage.params && formPage.paramsSchema.userCode.kind === 'string',
  'form key is declared without a default',
);
assert(formText.includes('setFormField'), 'edit load must set form fields after async detail');
assert(formText.includes('addTime'), 'create submit must include hidden required addTime default');
assert(
  formText.includes('updateTime'),
  'save submit must include hidden required updateTime default',
);
assert(
  !detailPage.params && detailPage.paramsSchema.userCode.kind === 'string',
  'detail key is declared without a default',
);
assert(
  detailPage.paramsSchema.userCode.required === true,
  'detail navigation requires its real record key',
);
assert(
  detailPage.description.includes('查看详情'),
  'detail purpose is available outside menu navigation',
);
assert(
  formPage.paramsSchema.userCode.required !== true,
  'combined create/edit must still allow creation without a record key',
);
assert(detailText.includes('params.userCode'), 'detail fetch/watch must use userCode');

// Evaluate the generated entry expressions with real scalar values, including a numeric zero key.
function evaluate(expression, context) {
  return JSON.parse(JSON.stringify(runInNewContext('(' + expression.slice(2, -2) + ')', context)));
}
const entrySpec = {
  pageId: 'entry-test',
  primaryKey: 'rowId',
  fields: [
    { name: 'rowId', type: 'number', primaryKey: true },
    { name: 'enabled', type: 'boolean', searchable: true },
    { name: 'rank', type: 'number', searchable: true },
    {
      name: 'mode',
      type: 'select',
      searchable: true,
      options: [{ value: 's', label: 'Summary', aliases: ['Brief'] }],
    },
    { name: 'internal', searchable: true },
    { name: 'day', type: 'date', searchable: true },
    { name: 'period', type: 'dateRange', searchable: true },
  ],
  apis: { query: ids.query, save: ids.save, detail: ids.get },
  paramsSchema: {
    enabled: { kind: 'boolean', description: 'Whether enabled' },
    rank: { kind: 'number', description: 'Minimum rank' },
    mode: { kind: 'string', description: 'View mode', enumFromState: 'modeOptions' },
    day: { kind: 'string', description: 'Calendar date' },
    period: { kind: 'array', items: { kind: 'string' }, description: 'Date range' },
  },
};
const entryList = generatePageTemplate({ ...entrySpec, pageKind: 'list' });
deepStrictEqual(entryList.paramsSchema, entrySpec.paramsSchema);
const autoDescribe = {
  ...entrySpec,
  fields: entrySpec.fields.map((field) =>
    field.name === 'rank'
      ? { ...field, label: '顺序号' }
      : field.name === 'enabled'
        ? { ...field, description: 'True or false according to the item state' }
        : field,
  ),
  paramsSchema: { rank: { kind: 'number' }, enabled: { kind: 'boolean' } },
};
assert(
  generatePageTemplate({ ...autoDescribe, pageKind: 'list' }).paramsSchema.rank.description ===
    '打开列表时筛选顺序号',
  'list input description follows the declared field label',
);
const describedForm = generatePageTemplate({ ...autoDescribe, pageKind: 'form' });
assert(
  describedForm.paramsSchema.rank.description === '新建时预填顺序号',
  'create-prefill description follows the field label',
);
assert(
  describedForm.paramsSchema.enabled.description === autoDescribe.fields[1].description,
  'keep the existing field description',
);
throws(
  () =>
    generatePageTemplate({
      ...entrySpec,
      pageKind: 'list',
      paramsSchema: { mode: { kind: 'boolean', enumFromState: 'modeOptions' } },
    }),
  /enumFromState/,
);
deepStrictEqual(entryList.state.modeOptions.default, entrySpec.fields[3].options);
assert(
  JSON.stringify(entryList.body).includes('{{ state.modeOptions }}'),
  'Select uses the declared static list',
);
const [writeFilters, firstQuery] = entryList.lifecycle.onMount;
const filterItems = entryList.body.children.find((node) => node.id === 'search-card').children[0]
  .children[0].children;
for (const [name, raw, expected] of [
  ['day', '2026-01-02', 'date:2026-01-02'],
  ['period', ['2026-01-02', '2026-01-03'], ['date:2026-01-02', 'date:2026-01-03']],
]) {
  const item = filterItems.find((node) => node.props.name === name);
  const display = runInNewContext('(function(value){' + item.props.getValueProps.body + '})(raw)', {
    raw,
    utils: { dayjs: (value) => 'date:' + value },
  });
  deepStrictEqual(JSON.parse(JSON.stringify(display.value)), expected);
  const stored = runInNewContext(
    '(function(date,text){' + item.props.getValueFromEvent.body + '})(display,raw)',
    { display, raw },
  );
  deepStrictEqual(stored, raw);
}
const request = entryList.methods.query.body.find((action) => action.type === 'callGateway');
const state = Object.fromEntries(
  Object.entries(entryList.state).map(([key, def]) => [key, def.default]),
);
for (const [params, expected] of [
  [
    { rank: 0, enabled: false, mode: 's', internal: 'ignore' },
    { rank: 0, enabled: false, mode: 's' },
  ],
  [{}, {}],
]) {
  const initialValues = evaluate(writeFilters.value, { params });
  deepStrictEqual(initialValues, expected);
  deepStrictEqual(evaluate(firstQuery.params.filters, { params }), expected);
  deepStrictEqual(evaluate(request.params, { state, params: { filters: initialValues } }), {
    ...expected,
    pageNo: 1,
    pageSize: 20,
  });
}
assert(
  !entryList.params && !listPage.paramsSchema,
  'implicit defaults and implicit exposure are omitted',
);
const entryForm = generatePageTemplate({
  ...entrySpec,
  pageKind: 'form',
  pageId: 'entry-form',
  params: { enabled: false },
});
const formBranch = entryForm.methods.loadDetail.body[0];
deepStrictEqual(entryForm.params, { enabled: false });
deepStrictEqual(evaluate(formBranch.if, { params: { rowId: 0 } }), true);
deepStrictEqual(evaluate(formBranch.if, { params: {} }), false);
deepStrictEqual(
  evaluate(formBranch.else[0].value, { params: { enabled: false, rank: 0, internal: 'ignore' } }),
  {
    enabled: false,
    rank: 0,
  },
);
const loadGateway = formBranch.then.find((action) => action.type === 'callGateway');
deepStrictEqual(evaluate(loadGateway.params, { params: { rowId: 0, rank: 9 } }), { rowId: 0 });
deepStrictEqual(
  evaluate(loadGateway.onSuccess.find((action) => action.key === 'formValues').value, {
    params: { rowId: 0, rank: 9 },
    response: { rowId: 0, rank: 3 },
  }),
  { rowId: 0, rank: 3 },
);
assert(
  entryForm.paramsSchema.rowId.kind === 'number' && !entryForm.paramsSchema.rowId.required,
  'numeric edit key stays optional',
);
const createOnly = generatePageTemplate({
  ...entrySpec,
  pageKind: 'form',
  apis: { save: ids.save },
});
deepStrictEqual(createOnly.paramsSchema, entrySpec.paramsSchema);
assert(
  createOnly.methods.loadDetail.body[0].key === 'formValues',
  'create-only form applies prefill directly',
);
const numericDetail = generatePageTemplate({ ...entrySpec, pageKind: 'detail', paramsSchema: {} });
assert(
  numericDetail.paramsSchema.rowId.kind === 'number' && numericDetail.paramsSchema.rowId.required,
  'numeric detail key is required',
);
deepStrictEqual(evaluate(numericDetail.watchers[0].handler[0].if, { params: {} }), false);
deepStrictEqual(evaluate(numericDetail.watchers[0].handler[0].if, { params: { rowId: 0 } }), true);
throws(
  () =>
    generatePageTemplate({
      ...entrySpec,
      pageKind: 'list',
      paramsSchema: { unknown: { kind: 'string' } },
    }),
  /visible/,
);
throws(
  () => generatePageTemplate({ ...entrySpec, pageKind: 'form', params: { internal: 'ignore' } }),
  /defaults/,
);
writeJson('declared-filters.page.json', entryList);
writeJson('declared-prefill.page.json', entryForm);
assert(
  listText.includes('"dataIndex":"statusDesc"'),
  'reference table column must display statusDesc',
);
assert(
  listText.includes('params.sorter.columnKey || params.sorter.field'),
  'reference-column sorting must prefer the original code stored in columnKey',
);
assert(
  listText.includes('"dataIndex":"statusDesc","key":"status","width"'),
  'reference table column must keep the code property as its key',
);
assert(listText.includes('"name":"status"'), 'search Form.Item must keep the status code field');
assert(listText.includes('DictionaryPicker'), 'dictionary search must use DictionaryPicker');
assert(formText.includes('UserPicker'), 'user reference form field must use UserPicker');
assert(formText.includes('UnitPicker'), 'unit reference form field must use UnitPicker');
assert(formText.includes('UnitUserPicker'), 'explicit unit-user field must use UnitUserPicker');
assert(
  detailText.includes('state.detail.statusDesc'),
  'detail must display the derived Desc field',
);

writeJson('用户列表.page.json', listPage);
writeJson('用户表单.page.json', formPage);
writeJson('用户详情.page.json', detailPage);
writeJson(
  '用户查询.api.json',
  apiDoc({
    id: ids.query,
    name: '用户查询',
    taskType: 'G',
    method: 'GET',
    path: '/users/list',
    nodeKind: 'query',
    nodeId: 'node_query',
    nodeConfig: {
      tableId,
      queryType: 'list',
      queryParams: {
        '(like)userName_lk': { __type__: 'template', value: '${__request_params.userName}' },
      },
      isAppendRequestParams: false,
      pageNo: { __type__: 'template', value: '${__request_params.pageNo}' },
      pageSize: { __type__: 'template', value: '${__request_params.pageSize}' },
      isReturnPageInfo: true,
      name: '查询用户列表',
    },
  }),
);
writeJson(
  '用户详情.api.json',
  apiDoc({
    id: ids.get,
    name: '用户详情',
    taskType: 'G',
    method: 'GET',
    path: '/users/detail',
    nodeKind: 'query',
    nodeId: 'node_query',
    nodeConfig: {
      tableId,
      queryType: 'get',
      withChildrenDeep: 0,
      isAppendRequestParams: true,
      name: '查询用户详情',
    },
  }),
);
writeJson(
  '用户保存.api.json',
  apiDoc({
    id: ids.save,
    name: '用户保存',
    taskType: 'P',
    method: 'POST',
    path: '/users/save',
    nodeKind: 'update',
    nodeId: 'node_update',
    nodeConfig: {
      tableId,
      updateType: 'merge',
      data: { __type__: 'variable', value: '__request_body' },
      name: '保存用户',
    },
  }),
);
writeJson(
  '用户删除.api.json',
  apiDoc({
    id: ids.delete,
    name: '用户删除',
    taskType: 'D',
    method: 'DELETE',
    path: '/users/delete',
    nodeKind: 'update',
    nodeId: 'node_update',
    nodeConfig: {
      tableId,
      updateType: 'delete',
      data: { __type__: 'variable', value: '__request_params' },
      name: '删除用户',
    },
  }),
);

execFileSync(
  process.execPath,
  [path.join(repoRoot, 'skills/locode/scripts/validate-locode-json.mjs'), tmpDir],
  { stdio: 'inherit' },
);

console.log('CRUD generation test passed');
