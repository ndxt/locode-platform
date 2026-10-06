import React from 'react';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { i18n } from '@shenbi/i18n';
import { buttonContract, type PageSchema, type SchemaNode } from '@shenbi/schema';
import { SetterPanel } from './SetterPanel';

afterEach(async () => {
  cleanup();
  await i18n.changeLanguage('zh-CN');
});

it('updates visible controls while retaining search, selection and canonical page data', async () => {
  await i18n.changeLanguage('zh-CN');
  const selectedNode: SchemaNode = {
    id: 'keep-selected',
    component: 'Button',
    props: { loading: true, type: 'primary' },
    children: '用户按钮正文',
  };
  const schema: PageSchema = { body: [selectedNode] };
  const original = JSON.stringify({ schema, contract: buttonContract });
  const onPatchProps = vi.fn();
  const onPatchSchema = vi.fn();
  render(
    <SetterPanel
      selectedNode={selectedNode}
      contract={buttonContract}
      schema={schema}
      activeTab="props"
      onPatchProps={onPatchProps}
      onPatchSchema={onPatchSchema}
    />,
  );
  const search = screen.getByRole('textbox', { name: '搜索属性' });
  fireEvent.change(search, { target: { value: 'loading' } });
  const configuredFilter = screen.getByRole('button', { name: '只看已配置' });
  fireEvent.click(configuredFilter);
  const writes = onPatchProps.mock.calls.length;
  await act(async () => {
    await i18n.changeLanguage('en-US');
  });
  expect(screen.getByRole('textbox', { name: 'Search properties' })).toBe(search);
  expect(search).toHaveValue('loading');
  expect(configuredFilter).toHaveAttribute('aria-pressed', 'true');
  expect(screen.getByText('Configured only')).toBeInTheDocument();
  expect(screen.getByRole('button', { name: 'Interaction' })).toBeInTheDocument();
  expect(onPatchProps).toHaveBeenCalledTimes(writes);
  expect(onPatchSchema).not.toHaveBeenCalled();
  expect(JSON.stringify({ schema, contract: buttonContract })).toBe(original);
  await act(async () => {
    await i18n.changeLanguage('zh-CN');
  });
  expect(screen.getByRole('textbox', { name: '搜索属性' })).toBe(search);
  expect(search).toHaveValue('loading');
  expect(configuredFilter).toHaveAttribute('aria-pressed', 'true');
  expect(onPatchProps).toHaveBeenCalledTimes(writes);
});
