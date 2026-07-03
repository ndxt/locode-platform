import type { PageSchema, SchemaNode } from '@shenbi/schema';
import type { PageTestStep, TestCaseDraftInput, TestTargetFile } from './types';

function targetBase(target: TestTargetFile) {
  const base = {
    targetFileId: target.id,
    targetFileType: target.fileType,
    name: '',
    enabled: true,
    source: 'ai' as const,
    tags: ['ai', 'node-derived', 'page-behavior'],
  };
  return target.path ? { ...base, targetPath: target.path } : base;
}

function pageCase(
  target: TestTargetFile,
  name: string,
  steps: PageTestStep[],
  _schema: PageSchema,
  tags: string[] = [],
): TestCaseDraftInput {
  return {
    ...targetBase(target),
    name,
    tags: ['ai', 'node-derived', 'page-behavior', ...tags],
    content: {
      kind: 'page',
      steps,
    },
  };
}

function staticCase(target: TestTargetFile): TestCaseDraftInput {
  return {
    ...targetBase(target),
    name: '静态结构检查',
    tags: ['ai', 'node-derived', 'static', 'page-schema'],
    content: {
      kind: 'page-static',
      validatorVersion: 1,
      checks: ['schema', 'components', 'events', 'forms', 'tables', 'dialogs', 'gateway', 'antd'],
    },
  };
}

function isNode(value: unknown): value is SchemaNode {
  return (
    value !== null && typeof value === 'object' && !Array.isArray(value) && 'component' in value
  );
}

export function collectPageNodes(schema?: PageSchema): SchemaNode[] {
  const nodes: SchemaNode[] = [];
  const walk = (value: unknown) => {
    if (Array.isArray(value)) {
      value.forEach(walk);
      return;
    }
    if (!isNode(value)) return;
    nodes.push(value);
    walk(value.children);
    const slots = value.slots;
    if (slots && typeof slots === 'object') {
      Object.values(slots).forEach(walk);
    }
    (value.columns ?? []).forEach((column) => {
      walk(column.render);
      walk(column.editRender);
    });
    const propColumns = value.props?.columns;
    if (Array.isArray(propColumns)) {
      propColumns.forEach((column) => {
        if (!column || typeof column !== 'object') return;
        const record = column as Record<string, unknown>;
        walk(record.render);
        walk(record.editRender);
      });
    }
  };
  if (schema) {
    walk(schema.body);
    walk(schema.dialogs);
    Object.values(schema.templates ?? {}).forEach(walk);
  }
  return nodes;
}

function findFirst(nodes: SchemaNode[], component: string): SchemaNode | undefined {
  return nodes.find((node) => node.component === component);
}

function nodeText(node: SchemaNode): string {
  const values = [
    typeof node.children === 'string' ? node.children : undefined,
    typeof node.props?.title === 'string' ? node.props.title : undefined,
    typeof node.props?.label === 'string' ? node.props.label : undefined,
  ];
  return values.filter(Boolean).join(' ');
}

function findButtonsByText(nodes: SchemaNode[], keywords: string[]): SchemaNode[] {
  return nodes.filter((node) => {
    if (node.component !== 'Button') return false;
    const text = nodeText(node);
    return keywords.some((keyword) => text.includes(keyword));
  });
}

function findButtonByText(nodes: SchemaNode[], keywords: string[]): SchemaNode | undefined {
  return findButtonsByText(nodes, keywords)[0];
}

function hasCallGatewayAction(value: unknown): boolean {
  if (Array.isArray(value)) return value.some(hasCallGatewayAction);
  if (!value || typeof value !== 'object') return false;
  const record = value as Record<string, unknown>;
  if (record.type === 'callGateway') return true;
  return Object.values(record).some(hasCallGatewayAction);
}

function hasGatewayCall(schema: PageSchema): boolean {
  return (
    hasCallGatewayAction(schema.methods) ||
    hasCallGatewayAction(schema.lifecycle) ||
    hasCallGatewayAction(schema.body) ||
    hasCallGatewayAction(schema.dialogs)
  );
}

function firstCallGatewayId(value: unknown): string | undefined {
  if (Array.isArray(value)) {
    for (const item of value) {
      const gatewayId = firstCallGatewayId(item);
      if (gatewayId) return gatewayId;
    }
    return undefined;
  }
  if (!value || typeof value !== 'object') return undefined;
  const record = value as Record<string, unknown>;
  if (record.type === 'callGateway' && typeof record.gatewayFileId === 'string') {
    return record.gatewayFileId;
  }
  for (const nested of Object.values(record)) {
    const gatewayId = firstCallGatewayId(nested);
    if (gatewayId) return gatewayId;
  }
  return undefined;
}

function findPayloadCandidate(value: unknown): Record<string, unknown> | undefined {
  if (Array.isArray(value)) {
    for (const item of value) {
      const payload = findPayloadCandidate(item);
      if (payload) return payload;
    }
    return undefined;
  }
  if (!value || typeof value !== 'object') return undefined;
  const record = value as Record<string, unknown>;
  for (const key of ['params', 'data', 'payload']) {
    const nested = record[key];
    if (nested && typeof nested === 'object' && !Array.isArray(nested)) {
      return nested as Record<string, unknown>;
    }
  }
  for (const nested of Object.values(record)) {
    const payload = findPayloadCandidate(nested);
    if (payload) return payload;
  }
  return undefined;
}

function locator(node: SchemaNode | undefined, text?: string): PageTestStep['locator'] {
  if (node?.id) return { nodeId: node.id };
  if (node?.component) return { component: node.component };
  return text ? { text } : undefined;
}

function firstValueField(nodes: SchemaNode[]): SchemaNode | undefined {
  return nodes.find((node) =>
    ['Input', 'Input.TextArea', 'InputNumber', 'Select', 'AutoComplete'].includes(node.component),
  );
}

function hasDialog(nodes: SchemaNode[], component: 'Drawer' | 'Modal'): boolean {
  return nodes.some((node) => node.component === component);
}

function firstBodyNode(schema: PageSchema): SchemaNode | undefined {
  if (Array.isArray(schema.body)) return schema.body.find(isNode);
  return isNode(schema.body) ? schema.body : undefined;
}

function walkSchemaNode(value: unknown, visit: (node: SchemaNode) => void) {
  if (Array.isArray(value)) {
    value.forEach((item) => walkSchemaNode(item, visit));
    return;
  }
  if (!isNode(value)) return;
  visit(value);
  walkSchemaNode(value.children, visit);
  const slots = value.slots;
  if (slots && typeof slots === 'object')
    Object.values(slots).forEach((slot) => walkSchemaNode(slot, visit));
  (value.columns ?? []).forEach((column) => {
    walkSchemaNode(column.render, visit);
    walkSchemaNode(column.editRender, visit);
  });
  const propColumns = value.props?.columns;
  if (Array.isArray(propColumns)) {
    propColumns.forEach((column) => {
      if (!column || typeof column !== 'object') return;
      const record = column as Record<string, unknown>;
      walkSchemaNode(record.render, visit);
      walkSchemaNode(record.editRender, visit);
    });
  }
}

function findValueControlInItem(item: SchemaNode): SchemaNode | undefined {
  let control: SchemaNode | undefined;
  walkSchemaNode(item.children, (node) => {
    if (
      !control &&
      ['Input', 'Input.TextArea', 'InputNumber', 'Select', 'AutoComplete', 'DatePicker'].includes(
        node.component,
      )
    ) {
      control = node;
    }
  });
  return control;
}

function collectFormValueControls(form: SchemaNode): Array<{
  name: string;
  item: SchemaNode;
  control: SchemaNode;
}> {
  const controls: Array<{ name: string; item: SchemaNode; control: SchemaNode }> = [];
  walkSchemaNode(form.children, (node) => {
    if (node.component !== 'Form.Item' || typeof node.props?.name !== 'string') return;
    const control = findValueControlInItem(node);
    if (control) controls.push({ name: node.props.name, item: node, control });
  });
  return controls;
}

function sampleValueForControl(component: string): unknown {
  if (component === 'InputNumber') return 1;
  if (component === 'Select') return '1';
  if (component === 'DatePicker') return '2026-07-01';
  return '测试';
}

function fillStepForControl(control: SchemaNode): PageTestStep {
  return {
    type: control.component === 'Select' ? 'select' : 'fill',
    locator: locator(control),
    value: sampleValueForControl(control.component),
    name: `填写${control.id ?? control.component}`,
  };
}

function hasSorterColumn(table: SchemaNode): boolean {
  return getTableColumns(table).some((column) => Boolean(column.sorter));
}

function getTableColumns(table: SchemaNode): Array<Record<string, unknown>> {
  const columns: Array<Record<string, unknown>> = [];
  if (Array.isArray(table.columns)) {
    table.columns.forEach((column) => {
      if (column && typeof column === 'object') columns.push(column as Record<string, unknown>);
    });
  }
  if (Array.isArray(table.props?.columns)) {
    table.props.columns.forEach((column) => {
      if (column && typeof column === 'object') columns.push(column as Record<string, unknown>);
    });
  }
  return columns;
}

export function buildPageDerivedTestCases(
  target: TestTargetFile,
  schema?: PageSchema,
): TestCaseDraftInput[] {
  const cases: TestCaseDraftInput[] = [staticCase(target)];
  if (!schema) return cases;

  const nodes = collectPageNodes(schema);
  const form = findFirst(nodes, 'Form');
  const table = findFirst(nodes, 'Table');
  const descriptions = findFirst(nodes, 'Descriptions');
  const input = firstValueField(nodes);
  const searchButton = findButtonByText(nodes, ['查询', '搜索']);
  const resetButton = findButtonByText(nodes, ['清空', '重置']);
  const detailButton = findButtonByText(nodes, ['详情', '查看']);
  const editButton = findButtonByText(nodes, ['编辑', '修改']);
  const deleteButton = findButtonByText(nodes, ['删除']);
  const submitButton = findButtonByText(nodes, ['保存', '提交', '确定']);
  const closeButton = findButtonByText(nodes, ['取消', '关闭']);
  const popconfirm = findFirst(nodes, 'Popconfirm');
  const hasDrawer = hasDialog(nodes, 'Drawer');
  const hasModal = hasDialog(nodes, 'Modal');
  const gatewayCallExists = hasGatewayCall(schema);
  const hasSearchControls = Boolean(searchButton || resetButton);
  const isStandaloneFormPage = Boolean(form && !table && !hasSearchControls);
  const bodyNode = firstBodyNode(schema);
  const defaultGatewayId = firstCallGatewayId(schema);

  cases.push(
    pageCase(
      target,
      '页面基础可见性',
      [
        {
          type: 'assertVisible',
          locator: locator(bodyNode) ?? { css: '[data-shenbi-node-id]' },
          name: '页面主体可见',
        },
      ],
      schema,
      ['smoke'],
    ),
  );

  if (descriptions) {
    cases.push(
      pageCase(
        target,
        '详情内容可见',
        [{ type: 'assertVisible', locator: locator(descriptions), name: '详情描述组件可见' }],
        schema,
        ['detail'],
      ),
    );
  }

  if (form && searchButton) {
    const steps: PageTestStep[] = [];
    if (input) {
      steps.push({
        type: 'fill',
        locator: locator(input),
        value: '测试',
        name: '输入查询条件',
      });
    }
    if (searchButton) {
      steps.push({
        type: 'click',
        locator: locator(searchButton, '查询'),
        name: '点击查询',
      });
    }
    if (gatewayCallExists) {
      steps.push({
        type: 'assertGatewayPayload',
        expected: { payload: {} },
        name: '请求 payload 可被拦截',
      });
    }
    cases.push(pageCase(target, '查询条件提交到列表接口', steps, schema, ['search']));
  }

  if (resetButton) {
    cases.push(
      pageCase(
        target,
        '查询条件清空',
        [
          ...(input
            ? [
                {
                  type: 'fill' as const,
                  locator: locator(input),
                  value: '测试',
                  name: '输入待清空值',
                },
              ]
            : []),
          { type: 'click', locator: locator(resetButton, '清空'), name: '点击清空' },
        ],
        schema,
        ['search', 'reset'],
      ),
    );
  }

  if (table) {
    const tablePayload = findPayloadCandidate(table.events);
    cases.push(
      pageCase(
        target,
        '表格分页参数',
        [
          { type: 'assertVisible', locator: locator(table), name: '表格可见' },
          { type: 'click', locator: { css: '.ant-pagination-next' }, name: '点击下一页' },
          ...(gatewayCallExists
            ? [
                {
                  type: 'assertGatewayPayload' as const,
                  expected: {
                    ...(defaultGatewayId ? { gatewayFileId: defaultGatewayId } : {}),
                    payload: tablePayload
                      ? pickKnownPayload(tablePayload, ['pageNo', 'pageSize', 'page', 'current'])
                      : {},
                  },
                  name: '分页请求参数正确',
                },
              ]
            : [{ type: 'assertTablePage' as const, expected: '1', name: '分页区域可见' }]),
        ],
        schema,
        ['table', 'pagination'],
      ),
    );
    if (hasSorterColumn(table)) {
      cases.push(
        pageCase(
          target,
          '表格排序参数',
          [
            { type: 'assertVisible', locator: locator(table), name: '表格可见' },
            { type: 'click', locator: { css: '.ant-table-column-sorters' }, name: '点击排序列' },
            ...(gatewayCallExists
              ? [
                  {
                    type: 'assertGatewayPayload' as const,
                    expected: {
                      ...(defaultGatewayId ? { gatewayFileId: defaultGatewayId } : {}),
                      payload: tablePayload
                        ? pickKnownPayload(tablePayload, [
                            'sortField',
                            'sortOrder',
                            'asc',
                            'desc',
                            'order',
                          ])
                        : {},
                    },
                    name: '排序请求参数正确',
                  },
                ]
              : [{ type: 'assertTableSort' as const, name: '排序状态可检测' }]),
          ],
          schema,
          ['table', 'sort'],
        ),
      );
    }
  }

  if (detailButton && (hasDrawer || hasModal)) {
    cases.push(
      pageCase(
        target,
        hasDrawer ? '详情入口打开抽屉' : '详情入口打开弹窗',
        [
          { type: 'click', locator: locator(detailButton, '详情'), name: '点击详情入口' },
          { type: hasDrawer ? 'assertDrawerOpen' : 'assertModalOpen', name: '确认详情层打开' },
        ],
        schema,
        ['detail', hasDrawer ? 'drawer' : 'modal'],
      ),
    );
  }

  if (editButton && (hasModal || hasDrawer)) {
    cases.push(
      pageCase(
        target,
        hasModal ? '编辑入口打开弹窗' : '编辑入口打开抽屉',
        [
          { type: 'click', locator: locator(editButton, '编辑'), name: '点击编辑入口' },
          { type: hasModal ? 'assertModalOpen' : 'assertDrawerOpen', name: '确认编辑层打开' },
        ],
        schema,
        ['edit', hasModal ? 'modal' : 'drawer'],
      ),
    );
  }

  if (deleteButton && popconfirm) {
    const deleteGatewayId = firstCallGatewayId(popconfirm) ?? defaultGatewayId;
    cases.push(
      pageCase(
        target,
        '删除确认提交请求',
        [
          { type: 'click', locator: locator(deleteButton, '删除'), name: '点击删除入口' },
          { type: 'confirmPopconfirm', name: '确认删除' },
          ...(deleteGatewayId
            ? [
                {
                  type: 'assertGatewayPayload' as const,
                  expected: { gatewayFileId: deleteGatewayId, payload: {} },
                  name: '删除请求 payload 可被拦截',
                },
              ]
            : []),
        ],
        schema,
        ['delete', 'popconfirm'],
      ),
    );
  }

  if (submitButton || isStandaloneFormPage) {
    const formGatewayId = firstCallGatewayId(schema.methods) ?? defaultGatewayId;
    cases.push(
      pageCase(
        target,
        '表单校验与提交入口',
        [
          { type: 'submitForm', locator: locator(form), name: '提交表单' },
          { type: 'assertFormError', name: '必填校验可见' },
        ],
        schema,
        ['form', 'validation'],
      ),
    );
    if (formGatewayId && form) {
      cases.push(
        pageCase(
          target,
          '表单成功提交请求',
          [
            ...collectFormValueControls(form)
              .slice(0, 8)
              .map(({ control }) => fillStepForControl(control)),
            submitButton
              ? { type: 'click', locator: locator(submitButton, '保存'), name: '点击保存' }
              : { type: 'submitForm', locator: locator(form), name: '提交表单' },
            {
              type: 'assertGatewayPayload',
              expected: { gatewayFileId: formGatewayId, payload: {} },
              name: '保存请求 payload 可被拦截',
            },
          ],
          schema,
          ['form', 'submit'],
        ),
      );
    }
  }

  if (closeButton && (hasModal || hasDrawer)) {
    cases.push(
      pageCase(
        target,
        '弹层关闭',
        [
          { type: 'click', locator: locator(closeButton, '关闭'), name: '点击关闭' },
          { type: 'assertDialogClosed', name: '弹层已关闭' },
        ],
        schema,
        ['dialog', 'close'],
      ),
    );
  }

  return cases;
}

function pickKnownPayload(
  payload: Record<string, unknown>,
  keys: string[],
): Record<string, unknown> {
  const picked: Record<string, unknown> = {};
  for (const key of keys) {
    if (payload[key] !== undefined) picked[key] = payload[key];
  }
  return picked;
}
