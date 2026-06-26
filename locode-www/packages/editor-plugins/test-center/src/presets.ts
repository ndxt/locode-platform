import type { PageSchema, SchemaNode } from '@shenbi/schema';
import type {
  ApiHttpMethod,
  ApiTestCaseContent,
  PageTestStep,
  TestCaseDraftInput,
  TestTargetFile,
} from './types';

function idSuffix() {
  return Date.now().toString(36);
}

function targetBase(target: TestTargetFile) {
  const base = {
    targetFileId: target.id,
    targetFileType: target.fileType,
    name: '',
    enabled: true,
    source: 'preset' as const,
    tags: ['preset'],
  };
  return target.path ? { ...base, targetPath: target.path } : base;
}

const BLANK_CERT_APPLY_QUERY_API_ID = 'a5b7c9d0';
const BLANK_CERT_APPLY_QUERY_PAGE_ID = 'b5ecfb54';
const BLANK_CERT_APPLY_QUERY_ROUTE = '/blank-cert-apply/list';
const LIST_QUERY_KEYS = new Set([
  'page',
  'pageNo',
  'current',
  'pageSize',
  'size',
  'sortField',
  'sortBy',
  'sortOrder',
  'order',
]);

const BLANK_CERT_APPLY_QUERY_SEED_DATA = [
  {
    applyId: 'APPLY-20260618-001',
    applyOrganization: '南京市',
    applyOrgCode: 'NJ',
    areaCode: 'NJ',
    applyDate: '2026-06-18 09:30:00',
    blankCertType: '1',
    blankCertTypeText: '外资批准证',
    applyNum: 20,
    isAgree: '0',
    isAgreeText: '待审核',
    isCollar: '0',
    isCollarText: '未出库',
    uncollarDays: 5,
  },
  {
    applyId: 'APPLY-20260617-002',
    applyOrganization: '苏州市',
    applyOrgCode: 'SZ',
    areaCode: 'SZ',
    applyDate: '2026-06-17 15:20:00',
    blankCertType: '2',
    blankCertTypeText: '港澳台批准证',
    applyNum: 8,
    isAgree: '1',
    isAgreeText: '同意',
    isCollar: '1',
    isCollarText: '已出库',
    uncollarDays: 0,
  },
  {
    applyId: 'APPLY-20260616-003',
    applyOrganization: '南京市',
    applyOrgCode: 'NJ',
    areaCode: 'NJ',
    applyDate: '2026-06-16 11:05:00',
    blankCertType: '1',
    blankCertTypeText: '外资批准证',
    applyNum: 12,
    isAgree: '1',
    isAgreeText: '同意',
    isCollar: '0',
    isCollarText: '未出库',
    uncollarDays: 7,
  },
];

function apiCase(
  target: TestTargetFile,
  name: string,
  method: ApiHttpMethod,
  content: Partial<ApiTestCaseContent>,
): TestCaseDraftInput {
  return {
    ...targetBase(target),
    name,
    content: {
      kind: 'api',
      executionMode: 'sandbox',
      method,
      path: target.path,
      expected: { status: 200 },
      assertions: [
        { target: 'status', operator: 'equals', expected: 200 },
        { target: '$.code', operator: 'equals', expected: 0 },
      ],
      sandbox: { seedData: [] },
      ...content,
    },
  };
}

function toPositiveInt(value: unknown, fallback: number): number {
  const parsed = Number(value);
  if (!Number.isFinite(parsed) || parsed <= 0) return fallback;
  return Math.floor(parsed);
}

function comparePresetValue(left: unknown, right: unknown): number {
  if (typeof left === 'number' && typeof right === 'number') return left - right;
  return String(left ?? '').localeCompare(String(right ?? ''), 'zh-Hans-CN', { numeric: true });
}

function buildStandardListResponse(
  records: Record<string, unknown>[],
  query: Record<string, unknown> = {},
) {
  const page = toPositiveInt(query.page ?? query.pageNo ?? query.current, 1);
  const pageSize = toPositiveInt(query.pageSize ?? query.size, 10);
  const sortField = typeof query.sortField === 'string' ? query.sortField : query.sortBy;
  const sortOrder = String(query.sortOrder ?? query.order ?? '').toLowerCase();
  let filtered = [...records];

  for (const [key, value] of Object.entries(query)) {
    if (LIST_QUERY_KEYS.has(key) || value === undefined || value === null || value === '') {
      continue;
    }
    filtered = filtered.filter((item) => {
      const actual = item[key];
      if (typeof actual === 'string' || typeof value === 'string') {
        return String(actual ?? '').includes(String(value));
      }
      return actual === value;
    });
  }

  if (typeof sortField === 'string' && sortField) {
    filtered.sort((left, right) => {
      const delta = comparePresetValue(left[sortField], right[sortField]);
      return sortOrder === 'desc' || sortOrder === 'descend' ? -delta : delta;
    });
  }

  const total = filtered.length;
  const start = (page - 1) * pageSize;
  return {
    code: 0,
    data: {
      list: filtered.slice(start, start + pageSize),
      total,
      page,
      pageSize,
    },
  };
}

function pageCase(
  target: TestTargetFile,
  name: string,
  steps: PageTestStep[],
  schema?: PageSchema,
): TestCaseDraftInput {
  return {
    ...targetBase(target),
    name,
    content: {
      kind: 'page',
      steps,
      ...(schema ? { schemaSnapshot: schema } : {}),
    },
  };
}

function blankCertApplyQueryApiCase(
  target: TestTargetFile,
  name: string,
  query: Record<string, unknown>,
  assertions: ApiTestCaseContent['assertions'],
  enabled = true,
): TestCaseDraftInput {
  return {
    ...apiCase(target, name, 'GET', {
      path: BLANK_CERT_APPLY_QUERY_ROUTE,
      query,
      expected: {
        status: 200,
        response: buildStandardListResponse(BLANK_CERT_APPLY_QUERY_SEED_DATA, query),
      },
      sandbox: {
        seedData: BLANK_CERT_APPLY_QUERY_SEED_DATA,
        idField: 'applyId',
      },
      assertions,
    }),
    enabled,
    tags: ['preset', 'blank-cert-apply-query'],
  };
}

function standardListAssertions(
  extra: NonNullable<ApiTestCaseContent['assertions']> = [],
): NonNullable<ApiTestCaseContent['assertions']> {
  return [
    { target: 'status', operator: 'equals', expected: 200 },
    { target: '$.code', operator: 'equals', expected: 0 },
    { target: '$.data', operator: 'typeOf', expected: 'object' },
    { target: '$.data.total', operator: 'typeOf', expected: 'number' },
    { target: '$.data.list', operator: 'typeOf', expected: 'array' },
    ...extra,
  ];
}

function buildBlankCertApplyQueryApiTestCases(target: TestTargetFile): TestCaseDraftInput[] {
  return [
    blankCertApplyQueryApiCase(
      target,
      '正常查询第一页',
      { pageNo: 1, pageSize: 15 },
      standardListAssertions([{ target: '$.data.list[0].applyId', operator: 'exists' }]),
    ),
    blankCertApplyQueryApiCase(
      target,
      '按地区筛选南京市',
      { areaCode: 'NJ', pageNo: 1, pageSize: 15 },
      standardListAssertions([
        { target: '$.data.total', operator: 'gte', expected: 1 },
        { target: '$.data.list[0].areaCode', operator: 'equals', expected: 'NJ' },
      ]),
    ),
    blankCertApplyQueryApiCase(
      target,
      '按证书类型筛选',
      { blankCertType: '1', pageNo: 1, pageSize: 15 },
      standardListAssertions([
        { target: '$.data.total', operator: 'gte', expected: 1 },
        { target: '$.data.list[0].blankCertType', operator: 'equals', expected: '1' },
      ]),
    ),
    blankCertApplyQueryApiCase(
      target,
      '分页第二页',
      { pageNo: 2, pageSize: 1 },
      standardListAssertions([
        { target: '$.data.page', operator: 'equals', expected: 2 },
        { target: '$.data.list[0].applyId', operator: 'exists' },
      ]),
    ),
    blankCertApplyQueryApiCase(
      target,
      '申请时间倒序',
      { sortField: 'applyDate', sortOrder: 'desc', pageNo: 1, pageSize: 15 },
      standardListAssertions([
        { target: '$.data.list[0].applyDate', operator: 'typeOf', expected: 'string' },
      ]),
    ),
    blankCertApplyQueryApiCase(
      target,
      '空结果查询',
      { areaCode: 'NO_SUCH', pageNo: 1, pageSize: 15 },
      standardListAssertions([{ target: '$.data.total', operator: 'equals', expected: 0 }]),
    ),
    blankCertApplyQueryApiCase(
      target,
      '失败示例：错误总数断言',
      { pageNo: 1, pageSize: 15 },
      [{ target: '$.data.total', operator: 'equals', expected: 999 }],
      false,
    ),
  ];
}

function buildBlankCertApplyQueryPageTestCases(
  target: TestTargetFile,
  schema?: PageSchema,
): TestCaseDraftInput[] {
  return [
    pageCase(
      target,
      '查询区域可见',
      [
        { type: 'assertVisible', locator: { nodeId: 'search-card' }, name: '查询卡片可见' },
        { type: 'assertVisible', locator: { nodeId: 'search-form' }, name: '查询表单可见' },
      ],
      schema,
    ),
    pageCase(
      target,
      '点击查询按钮',
      [
        { type: 'click', locator: { nodeId: 'btn-search' }, name: '点击查询按钮' },
        { type: 'assertVisible', locator: { nodeId: 'result-table' }, name: '结果表格仍可见' },
      ],
      schema,
    ),
    pageCase(
      target,
      '表格分页可见',
      [
        { type: 'assertVisible', locator: { nodeId: 'result-table' }, name: '结果表格可见' },
        { type: 'assertTablePage', expected: '1', name: '分页区域显示第一页' },
      ],
      schema,
    ),
  ].map((item) => ({
    ...item,
    tags: ['preset', 'blank-cert-apply-query'],
  }));
}

function walkNode(node: SchemaNode | SchemaNode[] | unknown, visit: (node: SchemaNode) => void) {
  if (Array.isArray(node)) {
    for (const item of node) walkNode(item, visit);
    return;
  }
  if (!node || typeof node !== 'object' || !('component' in node)) return;
  const schemaNode = node as SchemaNode;
  visit(schemaNode);
  walkNode(schemaNode.children, visit);
  for (const slot of Object.values(schemaNode.slots ?? {})) {
    walkNode(slot, visit);
  }
  for (const column of schemaNode.columns ?? []) {
    walkNode(column.render, visit);
    walkNode(column.editRender, visit);
  }
}

function collectComponents(schema?: PageSchema) {
  const nodes: SchemaNode[] = [];
  if (!schema) return nodes;
  walkNode(schema.body, (node) => nodes.push(node));
  walkNode(schema.dialogs, (node) => nodes.push(node));
  return nodes;
}

function findFirstNode(nodes: SchemaNode[], names: string[]) {
  const normalized = names.map((item) => item.toLowerCase());
  return nodes.find((node) =>
    normalized.some((name) => node.component.toLowerCase().includes(name)),
  );
}

function nodeLocator(node: SchemaNode | undefined, fallbackText?: string): PageTestStep['locator'] {
  if (node?.id) return { nodeId: node.id };
  if (node?.component) return { component: node.component };
  return fallbackText ? { text: fallbackText } : undefined;
}

export function buildApiPresetTestCases(target: TestTargetFile): TestCaseDraftInput[] {
  const seedData = [
    { id: 1, name: 'Alpha', status: 'enabled', createdAt: '2026-01-01' },
    { id: 2, name: 'Beta', status: 'disabled', createdAt: '2026-01-02' },
    { id: 3, name: 'Gamma', status: 'enabled', createdAt: '2026-01-03' },
  ];
  return [
    apiCase(target, '正常查询', 'GET', {
      query: { page: 1, pageSize: 10 },
      expected: {
        status: 200,
        response: buildStandardListResponse(seedData, { page: 1, pageSize: 10 }),
      },
      sandbox: { seedData },
      assertions: [
        { target: 'status', operator: 'equals', expected: 200 },
        { target: '$.code', operator: 'equals', expected: 0 },
        { target: '$.data.total', operator: 'typeOf', expected: 'number' },
        { target: '$.data.list', operator: 'typeOf', expected: 'array' },
      ],
    }),
    apiCase(target, '分页边界', 'GET', {
      query: { page: 2, pageSize: 2 },
      expected: {
        status: 200,
        response: buildStandardListResponse(seedData, { page: 2, pageSize: 2 }),
      },
      sandbox: { seedData },
      assertions: [
        { target: '$.code', operator: 'equals', expected: 0 },
        { target: '$.data.page', operator: 'equals', expected: 2 },
        { target: '$.data.list', operator: 'typeOf', expected: 'array' },
      ],
    }),
    apiCase(target, '排序 asc/desc', 'GET', {
      query: { page: 1, pageSize: 10, sortField: 'createdAt', sortOrder: 'desc' },
      expected: {
        status: 200,
        response: buildStandardListResponse(seedData, {
          page: 1,
          pageSize: 10,
          sortField: 'createdAt',
          sortOrder: 'desc',
        }),
      },
      sandbox: { seedData },
      assertions: [
        { target: '$.code', operator: 'equals', expected: 0 },
        { target: '$.data.list[0].createdAt', operator: 'exists' },
      ],
    }),
    apiCase(target, '组合筛选', 'GET', {
      query: { status: 'enabled', name: 'a', page: 1, pageSize: 10 },
      expected: {
        status: 200,
        response: buildStandardListResponse(seedData, {
          status: 'enabled',
          name: 'a',
          page: 1,
          pageSize: 10,
        }),
      },
      sandbox: { seedData },
      assertions: [
        { target: '$.code', operator: 'equals', expected: 0 },
        { target: '$.data.total', operator: 'gte', expected: 1 },
        { target: '$.data.list', operator: 'typeOf', expected: 'array' },
      ],
    }),
    apiCase(target, '必填参数缺失', 'GET', {
      requestSchema: { required: ['id'] },
      assertions: [{ target: 'status', operator: 'equals', expected: 200 }],
    }),
    apiCase(target, '参数类型错误', 'GET', {
      query: { page: 'bad' },
      requestSchema: { fieldTypes: { page: 'number' } },
    }),
    apiCase(target, '空结果', 'GET', {
      query: { name: '__empty__', page: 1, pageSize: 10 },
      expected: {
        status: 200,
        response: buildStandardListResponse(seedData, { name: '__empty__', page: 1, pageSize: 10 }),
      },
      sandbox: { seedData },
      assertions: [
        { target: '$.code', operator: 'equals', expected: 0 },
        { target: '$.data.total', operator: 'equals', expected: 0 },
        { target: '$.data.list', operator: 'typeOf', expected: 'array' },
      ],
    }),
    apiCase(target, '创建成功', 'POST', {
      body: { name: 'Delta', status: 'enabled' },
      expected: {
        status: 200,
        response: { code: 0, data: { id: 4, name: 'Delta', status: 'enabled' } },
      },
      sandbox: { seedData },
      assertions: [{ target: '$.data.name', operator: 'equals', expected: 'Delta' }],
    }),
    apiCase(target, '更新成功', 'PUT', {
      body: { id: 1, name: 'Alpha Updated' },
      expected: {
        status: 200,
        response: {
          code: 0,
          data: { id: 1, name: 'Alpha Updated', status: 'enabled', createdAt: '2026-01-01' },
        },
      },
      sandbox: { seedData },
      assertions: [{ target: '$.data.name', operator: 'equals', expected: 'Alpha Updated' }],
    }),
    apiCase(target, '删除成功', 'DELETE', {
      body: { id: 1 },
      expected: { status: 200, response: { code: 0, data: null } },
      sandbox: { seedData },
      assertions: [{ target: '$.data', operator: 'equals', expected: null }],
    }),
    apiCase(target, '权限/业务错误', 'GET', {
      expected: { status: 403, response: { code: 403, message: '无权限' } },
      sandbox: { mockStatus: 403, mockResponse: { code: 403, message: '无权限' } },
      assertions: [{ target: '$.code', operator: 'equals', expected: 403 }],
    }),
    apiCase(target, '重复提交', 'POST', {
      body: { requestId: `preset-${idSuffix()}` },
      expected: { status: 409, response: { code: 409, message: '重复提交' } },
      sandbox: { mockStatus: 409, mockResponse: { code: 409, message: '重复提交' } },
      assertions: [{ target: '$.code', operator: 'equals', expected: 409 }],
    }),
  ];
}

export function buildPagePresetTestCases(
  target: TestTargetFile,
  schema?: PageSchema,
): TestCaseDraftInput[] {
  const nodes = collectComponents(schema);
  const button = findFirstNode(nodes, ['button']);
  const modal = findFirstNode(nodes, ['modal']);
  const drawer = findFirstNode(nodes, ['drawer']);
  const table = findFirstNode(nodes, ['table']);
  const form = findFirstNode(nodes, ['form']);
  const tabs = findFirstNode(nodes, ['tabs', 'steps', 'menu']);
  const input = findFirstNode(nodes, ['input', 'select', 'search']);
  const cases: TestCaseDraftInput[] = [];

  if (button) {
    cases.push(
      pageCase(
        target,
        'Button：点击后触发交互',
        [{ type: 'click', locator: nodeLocator(button), name: '点击按钮' }],
        schema,
      ),
    );
  }
  if (modal || button) {
    cases.push(
      pageCase(
        target,
        'Modal/Drawer：入口打开与关闭',
        [
          { type: 'click', locator: nodeLocator(button ?? modal), name: '点击入口' },
          { type: modal ? 'assertModalOpen' : 'assertDrawerOpen', name: '确认弹层打开' },
        ],
        schema,
      ),
    );
  }
  if (drawer) {
    cases.push(
      pageCase(
        target,
        'Drawer：抽屉打开',
        [{ type: 'assertDrawerOpen', name: '抽屉可见' }],
        schema,
      ),
    );
  }
  if (table) {
    cases.push(
      pageCase(
        target,
        'Table：加载、分页、排序',
        [
          { type: 'assertVisible', locator: nodeLocator(table), name: '表格可见' },
          { type: 'assertTablePage', expected: '1', name: '分页状态正确' },
          { type: 'assertTableSort', name: '排序状态正确' },
        ],
        schema,
      ),
    );
  }
  if (form) {
    cases.push(
      pageCase(
        target,
        'Form：必填校验与提交',
        [
          { type: 'assertVisible', locator: nodeLocator(form), name: '表单可见' },
          { type: 'assertFormError', name: '必填错误可见' },
        ],
        schema,
      ),
    );
  }
  if (tabs) {
    cases.push(
      pageCase(
        target,
        'Tabs/Steps/Menu：切换后内容可见',
        [
          { type: 'click', locator: nodeLocator(tabs), name: '切换项' },
          { type: 'assertVisible', locator: nodeLocator(tabs), name: '切换后内容可见' },
        ],
        schema,
      ),
    );
  }
  if (input || button) {
    cases.push(
      pageCase(
        target,
        'Search/List：查询、重置、分页参数一致',
        [
          { type: 'fill', locator: nodeLocator(input), value: 'keyword', name: '输入查询条件' },
          { type: 'click', locator: nodeLocator(button), name: '点击查询' },
          { type: 'assertRequest', expected: 'keyword', name: '请求包含查询条件' },
        ],
        schema,
      ),
    );
  }

  if (!cases.length) {
    cases.push(
      pageCase(
        target,
        '页面基础可见性',
        [
          {
            type: 'assertVisible',
            locator: { css: '[data-shenbi-node-id]' },
            name: '页面节点可见',
          },
        ],
        schema,
      ),
    );
  }
  return cases;
}

export function buildPresetTestCasesForTarget(
  target: TestTargetFile,
  schema?: PageSchema,
): TestCaseDraftInput[] {
  if (target.id === BLANK_CERT_APPLY_QUERY_API_ID) {
    return buildBlankCertApplyQueryApiTestCases(target);
  }
  if (target.id === BLANK_CERT_APPLY_QUERY_PAGE_ID) {
    return buildBlankCertApplyQueryPageTestCases(target, schema);
  }
  return target.fileType === 'api'
    ? buildApiPresetTestCases(target)
    : buildPagePresetTestCases(target, schema);
}
