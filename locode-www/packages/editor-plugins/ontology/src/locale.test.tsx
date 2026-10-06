import React from 'react';
import { act, cleanup, fireEvent, render, screen, within, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { i18n } from '@shenbi/i18n/core';
import { ModelForm } from './ModelForm';
import { SemanticRuleForm } from './SemanticRuleForm';
import { modelGraph } from './model-graph';
import { createModelDraft } from './model-creation';
import { OntologyUiError, ontologyErrorText } from './i18n';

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

it('updates mounted form labels and existing local validation without changing draft values', async () => {
  const onChange = vi.fn();
  const before = JSON.stringify(model);
  render(<ModelForm value={model} onChange={onChange} readOnly={false} />);
  const form = screen.getByRole('form', { name: '新增对象' });
  const id = within(form).getByRole('textbox', { name: '新对象 ID' });
  const name = within(form).getByRole('textbox', { name: '新对象名称' });
  fireEvent.change(id, { target: { value: 'UPPER' } });
  fireEvent.change(name, { target: { value: '未提交名称' } });
  fireEvent.submit(form);
  expect(within(form).getByRole('alert').textContent).toContain('有效语义 ID');
  await changeLocale('en-US');
  expect(screen.getByRole('form', { name: 'Add Object' })).toBe(form);
  expect(within(form).getByRole('alert').textContent).toBe('Enter a valid semantic ID and name');
  expect((id as HTMLInputElement).value).toBe('UPPER');
  expect((name as HTMLInputElement).value).toBe('未提交名称');
  expect(onChange).not.toHaveBeenCalled();
  expect(JSON.stringify(model)).toBe(before);
});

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
