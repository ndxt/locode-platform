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
    expect(preview.loadingStateName).toBe('usersTableLoading');
    expect(preview.queryMethodName).toBe('query');
    expect(preview.rowKey).toBe('id');
    expect(preview.selectedFields.map((field) => field.key)).toEqual(['id', 'userName']);
  });

  it('inserts table node, table states, query draft, and change method in one schema', () => {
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
      objList: [],
      pageDesc: { pageNo: 1, pageSize: 10, totalRows: 0 },
      selectedKeys: [],
    });
    expect(result.schema.state?.usersTableLoading?.default).toBe(false);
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
    expect(tableNode?.props?.loading).toBe('{{ state.usersTableLoading }}');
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

    expect(result.schema.methods?.query?.body?.[0]).toEqual(
      expect.objectContaining({
        type: 'tryCatch',
        body: expect.arrayContaining([
          expect.objectContaining({ type: 'callGateway', gatewayFileId: '' }),
        ]),
      }),
    );
    expect(result.schema.methods?.handleUsersTableChange?.body).toEqual(
      expect.arrayContaining([expect.objectContaining({ type: 'callMethod', name: 'query' })]),
    );
  });

  it('deduplicates generated state and method names', () => {
    const contract = getBuiltinContract('Table');
    expect(contract).toBeTruthy();

    const result = applyTableQuickInsertPreset(
      createPageSchema({
        state: {
          usersTableData: { type: 'object' },
          usersTableLoading: { type: 'boolean' },
        },
        methods: {
          query: { body: [] },
          queryUsers: { body: [] },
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
    expect(result.preview.loadingStateName).toBe('usersTableLoading2');
    expect(result.preview.queryMethodName).toBe('queryUsers2');
    expect(result.preview.changeMethodName).toBe('handleUsersTableChange2');
  });
});
