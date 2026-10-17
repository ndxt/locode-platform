import React from 'react';
import { act, cleanup, fireEvent, render, screen, within, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { i18n } from '@shenbi/i18n/core';
import { ModelDialogs } from './ModelDialogs';
import { SemanticRuleForm } from './SemanticRuleForm';
import { modelGraph } from './model-graph';
import { createModelDraft } from './model-creation';
import { OntologyUiError, ontologyErrorText } from './i18n';
import { createOntologyStudioPlugin } from './plugin';
import { PropertyDrawer } from './PropertyDrawer';

const model = {
  $schema: 'locode.business-ontology/v1',
  displayName: '客户自定义模型',
  objects: [
    {
      id: 'order',
      displayName: '用户订单',
      key: { properties: ['id'] },
      properties: [{ id: 'id', displayName: '单号', type: 'string' }],
    },
  ],
  links: [],
  actions: [],
  policies: [
    {
      id: 'view',
      object: 'order',
      operations: ['read'],
      roles: ['tenant_admin'],
      'x-rule': '保留业务规则',
    },
  ],
};
const changeLocale = (locale: 'zh-CN' | 'en-US') =>
  act(async () => {
    await i18n.changeLanguage(locale);
  });
beforeEach(() => changeLocale('zh-CN'));
afterEach(async () => {
  cleanup();
  vi.restoreAllMocks();
  await changeLocale('zh-CN');
});

it('names the existing bottom panel Design and updates its label without recreating the plugin', async () => {
  const plugin = createOntologyStudioPlugin();
  const design = plugin.contributes!.bottomPanelTabs![0]!;
  expect(design.label).toBe('设计');
  await changeLocale('en-US');
  expect(design.label).toBe('Design');
  expect(plugin.contributes!.bottomPanelTabs![0]).toBe(design);
  await changeLocale('zh-CN');
  expect(design.label).toBe('设计');
});

it.each([
  [false, '继续新增字段', 'Continue adding fields'],
  [true, '添加第一个字段', 'Add the first field'],
])('retains the translated content-level field action with empty=%s', async (empty, zh, en) => {
  const onAdd = vi.fn();
  const content = structuredClone(model);
  if (empty) content.objects[0]!.properties = [];
  const before = JSON.stringify(content);
  render(
    <PropertyDrawer
      model={content}
      objectIndex={0}
      readOnly={false}
      onChange={vi.fn()}
      onDialog={vi.fn()}
      onAdd={onAdd}
      registerCommit={() => () => {}}
    />,
  );
  const panel = screen.getByRole('region', { name: '字段编辑面板' });
  expect(within(panel).queryByText('用户订单', { exact: true })).toBeNull();
  expect(within(panel).queryByRole('button', { name: '新增字段', exact: true })).toBeNull();
  expect(within(panel).queryByRole('button', { name: /关闭/ })).toBeNull();
  const add = within(panel).getByRole('button', { name: zh });
  await changeLocale('en-US');
  expect(screen.getByRole('region', { name: 'Field editor panel' })).toBe(panel);
  expect(within(panel).getByRole('button', { name: en })).toBe(add);
  expect(within(panel).queryByRole('button', { name: 'Add field', exact: true })).toBeNull();
  expect(within(panel).queryByRole('button', { name: /close/i })).toBeNull();
  fireEvent.click(add);
  expect(onAdd).toHaveBeenCalledTimes(1);
  expect(JSON.stringify(content)).toBe(before);
});

it.each([
  ['UPPER', '未提交名称'],
  ['new_object', ' '],
])(
  'updates dialog labels and validation for ID %s without changing the draft',
  async (draftId, draftName) => {
    const onChange = vi.fn();
    const onClose = vi.fn();
    const before = JSON.stringify(model);
    render(
      <ModelDialogs
        dialog={{ kind: 'object' }}
        model={model}
        readOnly={false}
        onChange={onChange}
        onClose={onClose}
        onReveal={vi.fn()}
      />,
    );
    const dialog = screen.getByRole('dialog', { name: '新增对象' });
    const id = within(dialog).getByRole('textbox', { name: 'ID' });
    const name = within(dialog).getByRole('textbox', { name: '名称' });
    fireEvent.change(id, { target: { value: draftId } });
    fireEvent.change(name, { target: { value: draftName } });
    fireEvent.click(within(dialog).getByRole('button', { name: '确定' }));
    await waitFor(() =>
      expect(within(dialog).getByRole('alert').textContent).toContain('有效 ID 和名称'),
    );
    await changeLocale('en-US');
    expect(screen.getByRole('dialog', { name: 'Add object' })).toBe(dialog);
    expect(within(dialog).getByRole('textbox', { name: 'Name' })).toBe(name);
    expect(within(dialog).getByRole('button', { name: 'Confirm' })).toBeTruthy();
    expect(within(dialog).getByRole('alert').textContent).toBe(
      'Enter a valid ID and name; the ID must start with a lowercase letter',
    );
    expect((id as HTMLInputElement).value).toBe(draftId);
    expect((name as HTMLInputElement).value).toBe(draftName);
    expect(onChange).not.toHaveBeenCalled();
    expect(onClose).not.toHaveBeenCalled();
    expect(JSON.stringify(model)).toBe(before);
  },
);

it('updates local role lookup errors without repeating a request or changing policies', async () => {
  const onChange = vi.fn();
  render(
    <SemanticRuleForm
      model={model}
      collection="policies"
      index={0}
      readOnly={false}
      onChange={onChange}
    />,
  );
  await waitFor(() => expect(screen.getByText('当前宿主不提供角色查询')).toBeTruthy());
  await changeLocale('en-US');
  expect(screen.getByText('The current host does not provide role lookup')).toBeTruthy();
  expect(onChange).not.toHaveBeenCalled();
  expect(model.policies[0]?.roles).toEqual(['tenant_admin']);
});

it('keeps raw backend role errors in their original language during a switch', async () => {
  const execute = vi.fn(async () => {
    throw new Error('后台原始角色错误');
  });
  render(
    <SemanticRuleForm
      model={model}
      collection="policies"
      index={0}
      readOnly={false}
      onChange={vi.fn()}
      commands={{ execute } as never}
    />,
  );
  await screen.findByText('后台原始角色错误');
  await changeLocale('en-US');
  expect(screen.getByText('后台原始角色错误')).toBeTruthy();
  expect(execute).toHaveBeenCalledTimes(1);
});

it('projects translated help while preserving model labels and cardinality identifiers', async () => {
  const value = {
    objects: [{ id: 'a' }, { id: 'a' }, { id: 'b' }],
    links: [{ id: 'ab', displayName: '业务关联', from: 'a', to: 'b', cardinality: 'one-to-many' }],
  };
  const before = JSON.stringify(value);
  expect(modelGraph(value).issues[0]).toContain('对象 ID');
  await changeLocale('en-US');
  expect(modelGraph(value).issues[0]).toBe('Object ID missing or duplicated: a');
  expect(JSON.stringify(value)).toBe(before);
  const error = new OntologyUiError('modelGraph.objectIdentityInvalid', { id: '原始ID' });
  await changeLocale('zh-CN');
  expect(ontologyErrorText(error)).toBe('对象 ID 缺失或重复：原始ID');
});

it('creates the same canonical defaults under both locales', async () => {
  vi.spyOn(crypto, 'randomUUID').mockReturnValue('12345678-1234-1234-1234-123456789abc');
  const chinese = createModelDraft(model, { kind: 'object' });
  await changeLocale('en-US');
  expect(createModelDraft(model, { kind: 'object' })).toEqual(chinese);
  expect(chinese.model.objects).toEqual([
    ...model.objects,
    { id: 'object_12345678', key: { properties: [] }, properties: [] },
  ]);
});
