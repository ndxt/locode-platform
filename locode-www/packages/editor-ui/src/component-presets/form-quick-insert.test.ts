import { describe, expect, it } from 'vitest';
import { getBuiltinContract, type ContextValueSchema, type PageSchema } from '@shenbi/schema';
import { applyFormQuickInsertPreset, createFormQuickInsertPreview } from './form-quick-insert';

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
        required: true,
        source: { type: 'metadata-table', id: 'users.userName', label: '用户名' },
      },
      age: {
        kind: 'number',
        source: { type: 'metadata-table', id: 'users.age', label: '年龄' },
      },
      enabled: {
        kind: 'boolean',
        source: { type: 'metadata-table', id: 'users.enabled', label: '启用' },
      },
      status: {
        kind: 'string',
        enum: ['enabled', 'disabled'],
        source: { type: 'metadata-table', id: 'users.status', label: '状态' },
      },
      createdAt: {
        kind: 'string',
        source: { type: 'metadata-table', id: 'users.createdAt', label: '创建时间' },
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

describe('form quick insert preset', () => {
  it('builds preview names from metadata', () => {
    const preview = createFormQuickInsertPreview(createPageSchema(), {
      metadataSchema: createMetadataSchema(),
      selectedFieldKeys: ['id', 'userName'],
    });

    expect(preview.formBaseName).toBe('users');
    expect(preview.formDataStateName).toBe('usersFormData');
    expect(preview.loadMethodName).toBe('loadUsersFormData');
    expect(preview.submitMethodName).toBe('handleUsersSubmit');
    expect(preview.selectedFields.map((field) => field.key)).toEqual(['id', 'userName']);
  });

  it('uses readable table names from metadata labels before opaque ids', () => {
    const preview = createFormQuickInsertPreview(createPageSchema(), {
      metadataSchema: createOpaqueIdMetadataSchema('AI 日志 / 用户表 (users)'),
      selectedFieldKeys: ['id'],
    });

    expect(preview.formBaseName).toBe('users');
    expect(preview.loadMethodName).toBe('loadUsersFormData');
    expect(preview.submitMethodName).toBe('handleUsersSubmit');
  });

  it('inserts selectable form items, initial data state, load method, submit method, and events', () => {
    const contract = getBuiltinContract('Form');
    expect(contract).toBeTruthy();

    const result = applyFormQuickInsertPreset(createPageSchema(), {
      contract: contract!,
      metadataSchema: createMetadataSchema(),
      selectedFieldKeys: ['userName', 'age', 'enabled', 'status', 'createdAt'],
      insertPosition: { index: 0 },
    });

    const body = result.schema.body;
    const formNode = Array.isArray(body) ? body[0] : body;
    expect(formNode?.component).toBe('Form');
    expect(formNode?.props).toEqual(
      expect.objectContaining({
        name: 'users',
        layout: 'vertical',
        scrollToFirstError: true,
        initialValues: '{{ state.usersFormData }}',
      }),
    );
    expect(formNode?.events?.onFinish?.[0]).toEqual(
      expect.objectContaining({
        type: 'callMethod',
        name: 'handleUsersSubmit',
        params: { values: '{{ event }}' },
      }),
    );
    expect(formNode?.events?.onFinishFailed).toBeUndefined();

    const items = Array.isArray(formNode?.children) ? formNode.children : [];
    expect(items).toHaveLength(5);
    expect(items[0]).toMatchObject({
      id: expect.stringMatching(/userName|username/i),
      component: 'Form.Item',
      props: {
        name: 'userName',
        label: '用户名',
        rules: [{ required: true, message: '请输入用户名' }],
      },
      children: [{ id: expect.any(String), component: 'Input' }],
    });
    expect(items[1]).toMatchObject({
      props: { name: 'age' },
      children: [{ id: expect.any(String), component: 'InputNumber' }],
    });
    expect(items[2]).toMatchObject({
      props: { name: 'enabled', valuePropName: 'checked' },
      children: [{ id: expect.any(String), component: 'Switch' }],
    });
    expect(items[3]).toMatchObject({
      props: { name: 'status' },
      children: [
        {
          component: 'Select',
          props: {
            allowClear: true,
            options: [
              { label: 'enabled', value: 'enabled' },
              { label: 'disabled', value: 'disabled' },
            ],
          },
        },
      ],
    });
    expect(items[4]).toMatchObject({
      props: { name: 'createdAt' },
      children: [{ component: 'DatePicker' }],
    });
    expect(items.some((item) => item?.component === 'Button')).toBe(false);
    expect(
      items.flatMap((item) => item.children ?? []).some((item) => item?.component === 'Button'),
    ).toBe(false);

    expect(result.schema.state?.usersFormData).toEqual({
      type: 'object',
      default: {},
      schema: expect.objectContaining({
        kind: 'object',
        properties: expect.objectContaining({
          userName: expect.objectContaining({ kind: 'string' }),
          age: expect.objectContaining({ kind: 'number' }),
        }),
      }),
    });
    expect(result.schema.methods?.loadUsersFormData?.body).toEqual([
      expect.objectContaining({
        type: 'callGateway',
        method: 'GET',
        gatewayFileId: '',
        onSuccess: [
          {
            type: 'setState',
            key: 'usersFormData',
            value: '{{ response?.data ?? response ?? {} }}',
          },
        ],
      }),
    ]);
    expect(result.schema.methods?.handleUsersSubmit).toEqual({
      params: ['values'],
      body: [{ type: 'message', level: 'success', content: '提交成功' }],
    });
    expect(result.schema.methods?.handleUsersSubmitFailed).toBeUndefined();
  });

  it('deduplicates generated state and method names', () => {
    const contract = getBuiltinContract('Form');
    expect(contract).toBeTruthy();

    const result = applyFormQuickInsertPreset(
      createPageSchema({
        state: {
          usersFormData: { type: 'object' },
        },
        methods: {
          loadUsersFormData: { body: [] },
          handleUsersSubmit: { body: [] },
        },
      }),
      {
        contract: contract!,
        metadataSchema: createMetadataSchema(),
        selectedFieldKeys: ['id'],
        insertPosition: { index: 0 },
      },
    );

    expect(result.preview.formDataStateName).toBe('usersFormData2');
    expect(result.preview.loadMethodName).toBe('loadUsersFormData2');
    expect(result.preview.submitMethodName).toBe('handleUsersSubmit2');
    const body = result.schema.body;
    const formNode = Array.isArray(body) ? body[0] : body;
    expect(formNode?.events?.onFinish?.[0]).toEqual(
      expect.objectContaining({ name: 'handleUsersSubmit2' }),
    );
  });

  it('generates platform pickers for simple metadata references', () => {
    const contract = getBuiltinContract('Form');
    expect(contract).toBeTruthy();
    const metadataSchema: ContextValueSchema = {
      kind: 'object',
      source: { type: 'metadata-table', id: 'orders', label: '订单表' },
      properties: {
        status: {
          kind: 'string',
          customType: 'dict:orderStatus',
          source: {
            type: 'metadata-table',
            id: 'orders.status',
            label: '状态',
            description: 'referenceKind=dictionary; dict=orderStatus; displayProperty=statusDesc',
          },
        },
        ownerCode: {
          kind: 'string',
          customType: 'system:user',
          source: {
            type: 'metadata-table',
            id: 'orders.ownerCode',
            label: '负责人',
            description: 'referenceKind=user; displayProperty=ownerCodeDesc',
          },
        },
        unitCode: {
          kind: 'string',
          customType: 'system:unit',
          source: {
            type: 'metadata-table',
            id: 'orders.unitCode',
            label: '机构',
            description: 'referenceKind=unit; displayProperty=unitCodeDesc',
          },
        },
        regionCode: {
          kind: 'string',
          customType: 'dict:regionalAddress',
          source: {
            type: 'metadata-table',
            id: 'orders.regionCode',
            label: '区域',
            description:
              'referenceKind=compound-dictionary; dict=regionalAddress; displayProperty=regionCodeDesc',
          },
        },
        addressCode: {
          kind: 'string',
          source: {
            type: 'metadata-table',
            id: 'orders.addressCode',
            label: '地址映射',
            description: 'referenceKind=compound-dictionary',
          },
        },
      },
    };

    const result = applyFormQuickInsertPreset(createPageSchema(), {
      contract: contract!,
      metadataSchema,
      selectedFieldKeys: ['status', 'ownerCode', 'unitCode', 'regionCode', 'addressCode'],
      insertPosition: { index: 0 },
    });
    const formNode = Array.isArray(result.schema.body) ? result.schema.body[0] : result.schema.body;
    const controls = (Array.isArray(formNode?.children) ? formNode.children : []).map(
      (item) => item.children?.[0],
    );
    expect(controls).toEqual([
      expect.objectContaining({
        component: 'DictionaryPicker',
        props: expect.objectContaining({ catalogCode: 'orderStatus' }),
      }),
      expect.objectContaining({ component: 'UserPicker' }),
      expect.objectContaining({ component: 'UnitPicker' }),
      expect.objectContaining({ component: 'Input' }),
      expect.objectContaining({ component: 'Input' }),
    ]);
    expect(controls.filter((control) => control?.component === 'DictionaryPicker')).toHaveLength(1);
  });
});
