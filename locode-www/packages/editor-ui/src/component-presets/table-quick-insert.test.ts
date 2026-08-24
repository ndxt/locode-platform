import { describe, expect, it } from 'vitest';
import { getBuiltinContract, type ContextValueSchema, type PageSchema } from '@shenbi/schema';
import { applyTableQuickInsertPreset, createTableQuickInsertPreview } from './table-quick-insert';

function createMetadataSchema(): ContextValueSchema {
  return {
    kind: 'object',
    source: { type: 'metadata-table', id: 'users', label: '用户表' },
    properties: {
      id: {
        kind: 'string',
        required: true,
        source: { type: 'metadata-table', id: 'users.id', label: '用户 ID' },
      },
      userName: {
        kind: 'string',
        source: { type: 'metadata-table', id: 'users.userName', label: '用户名' },
      },
      age: {
        kind: 'number',
        source: { type: 'metadata-table', id: 'users.age', label: '年龄' },
      },
    },
  };
}

function createOpaqueIdMetadataSchema(label = '用户表'): ContextValueSchema {
  return {
    ...createMetadataSchema(),
    source: {
      type: 'metadata-table',
      id: 'fFZrXxx8SwSj2cBBCEmB6Q',
      label,
    },
  };
}

function createPageSchema(overrides: Partial<PageSchema> = {}): PageSchema {
  return {
    id: 'page',
    name: 'Page',
    body: [],
    ...overrides,
  };
}

describe('table quick insert preset', () => {
  it('builds preview names and prefers id as rowKey', () => {
    const preview = createTableQuickInsertPreview(createPageSchema(), {
      metadataSchema: createMetadataSchema(),
      selectedFieldKeys: ['id', 'userName'],
    });

    expect(preview.stateName).toBe('usersTableData');
    expect(preview.queryMethodName).toBe('queryUsersTable');
    expect(preview.rowKey).toBe('id');
    expect(preview.selectedFields.map((field) => field.key)).toEqual(['id', 'userName']);
  });

  it('ignores opaque metadata ids when generating names', () => {
    const preview = createTableQuickInsertPreview(createPageSchema(), {
      metadataSchema: createOpaqueIdMetadataSchema(),
      selectedFieldKeys: ['id', 'userName'],
    });

    expect(preview.tableBaseName).toBe('table');
    expect(preview.stateName).toBe('tableData');
    expect(preview.queryMethodName).toBe('queryTable');
    expect(preview.changeMethodName).toBe('handleTableChange');
  });

  it('uses readable table names from metadata labels before opaque ids', () => {
    const preview = createTableQuickInsertPreview(createPageSchema(), {
      metadataSchema: createOpaqueIdMetadataSchema('AI 日志 / 用户表 (users)'),
      selectedFieldKeys: ['id'],
    });

    expect(preview.tableBaseName).toBe('users');
    expect(preview.stateName).toBe('usersTableData');
    expect(preview.queryMethodName).toBe('queryUsersTable');
  });

  it('uses the right side of grouped metadata labels as the table name', () => {
    const preview = createTableQuickInsertPreview(createPageSchema(), {
      metadataSchema: createOpaqueIdMetadataSchema('AI 日志 / 用户表 users'),
      selectedFieldKeys: ['id'],
    });

    expect(preview.tableBaseName).toBe('users');
    expect(preview.stateName).toBe('usersTableData');
  });

  it('inserts table node, table state, query draft, and change method in one schema', () => {
    const contract = getBuiltinContract('Table');
    expect(contract).toBeTruthy();

    const result = applyTableQuickInsertPreset(createPageSchema(), {
      contract: contract!,
      metadataSchema: createMetadataSchema(),
      selectedFieldKeys: ['id', 'userName'],
      rowKey: 'userName',
      insertPosition: { index: 0 },
    });

    expect(result.schema.lifecycle?.onMount).toBeUndefined();
    expect(result.schema.state?.usersTableData?.default).toEqual({
      loading: false,
      objList: [],
      pageDesc: { pageNo: 1, pageSize: 10, totalRows: 0 },
      selectedKeys: [],
      filters: {},
      sorter: {},
    });
    expect(result.schema.state?.usersTableLoading).toBeUndefined();
    expect(result.schema.state?.usersTableData?.schema?.properties?.loading).toEqual(
      expect.objectContaining({ kind: 'boolean' }),
    );
    expect(
      result.schema.state?.usersTableData?.schema?.properties?.objList?.items?.properties,
    ).toEqual(
      expect.objectContaining({
        id: expect.objectContaining({ kind: 'string' }),
        userName: expect.objectContaining({ kind: 'string' }),
      }),
    );
    expect(
      result.schema.state?.usersTableData?.schema?.properties?.objList?.items?.properties?.age,
    ).toBeUndefined();

    const body = result.schema.body;
    const tableNode = Array.isArray(body) ? body[0] : body;
    expect(tableNode?.component).toBe('Table');
    expect(tableNode?.props?.rowKey).toBe('userName');
    expect(tableNode?.props?.dataSource).toBe('{{ state.usersTableData.objList }}');
    expect(tableNode?.props?.loading).toBe('{{ state.usersTableData.loading }}');
    expect(tableNode?.props?.pagination).toEqual(
      expect.objectContaining({
        current: '{{ state.usersTableData.pageDesc.pageNo }}',
        pageSize: '{{ state.usersTableData.pageDesc.pageSize }}',
        total: '{{ state.usersTableData.pageDesc.totalRows }}',
      }),
    );
    expect(tableNode?.props?.rowSelection).toEqual(
      expect.objectContaining({
        selectedRowKeys: '{{ state.usersTableData.selectedKeys }}',
      }),
    );
    expect(tableNode?.columns).toEqual([
      { title: '用户 ID', dataIndex: 'id', key: 'id' },
      { title: '用户名', dataIndex: 'userName', key: 'userName' },
    ]);
    expect(tableNode?.events?.onChange?.[0]).toEqual(
      expect.objectContaining({ type: 'callMethod', name: 'handleUsersTableChange' }),
    );
    expect(tableNode?.events?.['rowSelection.onChange']?.[0]).toEqual(
      expect.objectContaining({ type: 'setState', key: 'usersTableData' }),
    );

    expect(result.schema.methods?.query).toBeUndefined();
    const queryAction = result.schema.methods?.queryUsersTable?.body?.[0] as
      | { body?: unknown[]; finally?: unknown[] }
      | undefined;
    expect(queryAction).toEqual(
      expect.objectContaining({
        type: 'tryCatch',
        body: expect.arrayContaining([
          expect.objectContaining({
            type: 'setState',
            key: 'usersTableData',
            value:
              '{{ Object.assign({}, state.usersTableData, { loading: true, selectedKeys: [] }) }}',
          }),
          expect.objectContaining({ type: 'callGateway', method: 'GET', gatewayFileId: '' }),
        ]),
      }),
    );
    expect(queryAction?.finally).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          type: 'setState',
          key: 'usersTableData',
          value: '{{ Object.assign({}, state.usersTableData, { loading: false }) }}',
        }),
      ]),
    );
    expect(result.schema.methods?.handleUsersTableChange?.body).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ type: 'callMethod', name: 'queryUsersTable' }),
      ]),
    );
  });

  it('deduplicates generated state and method names', () => {
    const contract = getBuiltinContract('Table');
    expect(contract).toBeTruthy();

    const result = applyTableQuickInsertPreset(
      createPageSchema({
        state: {
          usersTableData: { type: 'object' },
        },
        methods: {
          queryUsersTable: { body: [] },
          handleUsersTableChange: { body: [] },
        },
      }),
      {
        contract: contract!,
        metadataSchema: createMetadataSchema(),
        selectedFieldKeys: ['id'],
        insertPosition: { index: 0 },
      },
    );

    expect(result.preview.stateName).toBe('usersTableData2');
    expect(result.preview.queryMethodName).toBe('queryUsersTable2');
    expect(result.preview.changeMethodName).toBe('handleUsersTableChange2');
  });

  it('displays Desc while sending the code key for server sorting and filtering', () => {
    const contract = getBuiltinContract('Table');
    expect(contract).toBeTruthy();
    const metadataSchema: ContextValueSchema = {
      kind: 'object',
      source: { type: 'metadata-table', id: 'orders', label: '订单表' },
      properties: {
        statusDesc: {
          kind: 'string',
          source: {
            type: 'computed',
            id: 'orders.statusDesc',
            label: '状态',
            description: 'displayFor=status; referenceKind=dictionary',
          },
        },
      },
    };
    const result = applyTableQuickInsertPreset(createPageSchema(), {
      contract: contract!,
      metadataSchema,
      selectedFieldKeys: ['statusDesc'],
      insertPosition: { index: 0 },
    });
    const tableNode = Array.isArray(result.schema.body)
      ? result.schema.body[0]
      : result.schema.body;
    expect(tableNode?.columns).toEqual([
      { title: '状态', dataIndex: 'statusDesc', key: 'status', sorter: true },
    ]);
    const queryAction = result.schema.methods?.queryOrdersTable?.body?.[0] as {
      body?: Array<{ type?: string; params?: unknown }>;
    };
    const gateway = queryAction.body?.find((action) => action.type === 'callGateway');
    expect(gateway?.params).toEqual(
      expect.stringContaining('params.filters || state.ordersTableData.filters'),
    );
    expect(gateway?.params).toEqual(
      expect.stringContaining(
        '{ sort: (params.sorter || state.ordersTableData.sorter).columnKey ||',
      ),
    );
    expect(gateway?.params).not.toEqual(expect.stringContaining('filters:'));
    expect(result.schema.methods?.handleOrdersTableChange?.body?.[0]).toMatchObject({
      type: 'setState',
      value: expect.stringContaining('filters: params.filters || {}, sorter: params.sorter || {}'),
    });
    expect(result.schema.methods?.handleOrdersTableChange?.body?.[1]).toMatchObject({
      type: 'callMethod',
      name: 'queryOrdersTable',
      params: {
        pagination: '{{ params.pagination }}',
        filters: '{{ params.filters || {} }}',
        sorter: '{{ params.sorter || {} }}',
      },
    });
  });
});
