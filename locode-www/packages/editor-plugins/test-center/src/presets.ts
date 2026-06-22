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
      assertions: [{ target: 'status', operator: 'equals', expected: 200 }],
      sandbox: { seedData: [] },
      ...content,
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
      sandbox: { seedData },
      assertions: [
        { target: 'status', operator: 'equals', expected: 200 },
        { target: '$.data.total', operator: 'gte', expected: 0 },
      ],
    }),
    apiCase(target, '分页边界', 'GET', {
      query: { page: 2, pageSize: 2 },
      sandbox: { seedData },
      assertions: [{ target: '$.data.page', operator: 'equals', expected: 2 }],
    }),
    apiCase(target, '排序 asc/desc', 'GET', {
      query: { page: 1, pageSize: 10, sortField: 'createdAt', sortOrder: 'desc' },
      sandbox: { seedData },
      assertions: [{ target: '$.data.list[0].id', operator: 'equals', expected: 3 }],
    }),
    apiCase(target, '组合筛选', 'GET', {
      query: { status: 'enabled', name: 'a', page: 1, pageSize: 10 },
      sandbox: { seedData },
      assertions: [{ target: '$.data.total', operator: 'gte', expected: 1 }],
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
      sandbox: { seedData },
      assertions: [{ target: '$.data.total', operator: 'equals', expected: 0 }],
    }),
    apiCase(target, '创建成功', 'POST', {
      body: { name: 'Delta', status: 'enabled' },
      sandbox: { seedData },
      assertions: [{ target: '$.data.name', operator: 'equals', expected: 'Delta' }],
    }),
    apiCase(target, '更新成功', 'PUT', {
      body: { id: 1, name: 'Alpha Updated' },
      sandbox: { seedData },
      assertions: [{ target: '$.data.name', operator: 'equals', expected: 'Alpha Updated' }],
    }),
    apiCase(target, '删除成功', 'DELETE', {
      params: { id: 1 },
      sandbox: { seedData },
      assertions: [{ target: '$.data', operator: 'equals', expected: null }],
    }),
    apiCase(target, '权限/业务错误', 'GET', {
      expected: { status: 403, response: { code: 403, message: '无权限' } },
      assertions: [{ target: '$.code', operator: 'equals', expected: 403 }],
    }),
    apiCase(target, '重复提交', 'POST', {
      body: { requestId: `preset-${idSuffix()}` },
      expected: { status: 409, response: { code: 409, message: '重复提交' } },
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
  return target.fileType === 'api'
    ? buildApiPresetTestCases(target)
    : buildPagePresetTestCases(target, schema);
}
