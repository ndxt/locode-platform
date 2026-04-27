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
    expect(preview.submitMethodName).toBe('handleUsersSubmit');
    expect(preview.failedMethodName).toBe('handleUsersSubmitFailed');
    expect(preview.selectedFields.map((field) => field.key)).toEqual(['id', 'userName']);
  });

  it('uses readable table names from metadata labels before opaque ids', () => {
    const preview = createFormQuickInsertPreview(createPageSchema(), {
      metadataSchema: createOpaqueIdMetadataSchema('AI 日志 / 用户表 (users)'),
      selectedFieldKeys: ['id'],
    });

    expect(preview.formBaseName).toBe('users');
    expect(preview.submitMethodName).toBe('handleUsersSubmit');
  });

  it('inserts form items, controls, submit methods, and events', () => {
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
      }),
    );
    expect(formNode?.events?.onFinish?.[0]).toEqual(
      expect.objectContaining({
        type: 'callMethod',
        name: 'handleUsersSubmit',
        params: { values: '{{ event }}' },
      }),
    );
    expect(formNode?.events?.onFinishFailed?.[0]).toEqual(
      expect.objectContaining({ type: 'callMethod', name: 'handleUsersSubmitFailed' }),
    );

    const items = formNode?.children as any[];
    expect(items).toHaveLength(6);
    expect(items[0]).toMatchObject({
      component: 'Form.Item',
      props: {
        name: 'userName',
        label: '用户名',
        rules: [{ required: true, message: '请输入用户名' }],
      },
      children: [{ component: 'Input' }],
    });
    expect(items[1]).toMatchObject({
      props: { name: 'age' },
      children: [{ component: 'InputNumber' }],
    });
    expect(items[2]).toMatchObject({
      props: { name: 'enabled', valuePropName: 'checked' },
      children: [{ component: 'Switch' }],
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
    expect(items[5]).toMatchObject({
      component: 'Form.Item',
      children: [
        { component: 'Button', props: { type: 'primary', htmlType: 'submit' }, children: '提交' },
        { component: 'Button', props: { htmlType: 'reset' }, children: '重置' },
      ],
    });

    expect(result.schema.methods?.handleUsersSubmit).toEqual({
      params: ['values'],
      body: [{ type: 'message', level: 'success', content: '提交成功' }],
    });
    expect(result.schema.methods?.handleUsersSubmitFailed).toEqual({
      params: ['errorInfo'],
      body: [{ type: 'message', level: 'error', content: '请检查表单内容' }],
    });
  });

  it('deduplicates generated method names', () => {
    const contract = getBuiltinContract('Form');
    expect(contract).toBeTruthy();

    const result = applyFormQuickInsertPreset(
      createPageSchema({
        methods: {
          handleUsersSubmit: { body: [] },
          handleUsersSubmitFailed: { body: [] },
        },
      }),
      {
        contract: contract!,
        metadataSchema: createMetadataSchema(),
        selectedFieldKeys: ['id'],
        insertPosition: { index: 0 },
      },
    );

    expect(result.preview.submitMethodName).toBe('handleUsersSubmit2');
    expect(result.preview.failedMethodName).toBe('handleUsersSubmitFailed2');
    const body = result.schema.body;
    const formNode = Array.isArray(body) ? body[0] : body;
    expect(formNode?.events?.onFinish?.[0]).toEqual(
      expect.objectContaining({ name: 'handleUsersSubmit2' }),
    );
  });
});
