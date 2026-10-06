import React from 'react';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { changeLanguage } from '@shenbi/i18n';
import { BUILTIN_STATE_PRESETS } from '@shenbi/schema';
import { StatePresetTemplatePicker } from '../../../packages/editor-ui/src/panels/StatePresetTemplatePicker';
import { ContextMetadataSchemaPicker } from '../../../packages/editor-ui/src/panels/ContextMetadataSchemaPicker';
import { resolveNodeDropIndicator } from '../../../packages/editor-ui/src/canvas/drop-indicator';
import { collectPageReferences } from '../../../packages/editor-plugins/files/src/file-references';
import { ReferencesDialog } from '../../../packages/editor-plugins/files/src/ReferencesDialog';
import { ContextSchemaEditor } from '../../../packages/editor-ui/src/context-schema-editor';

afterEach(async () => {
  cleanup();
  await changeLanguage('zh-CN');
});

it('refreshes preset descriptions without changing selection, generated data, or canonical templates', async () => {
  const canonical = JSON.stringify(BUILTIN_STATE_PRESETS);
  const onResultChange = vi.fn();
  render(<StatePresetTemplatePicker onResultChange={onResultChange} />);
  fireEvent.click(screen.getByTestId('state-preset-table-state'));
  const checkbox = screen.getByTestId('state-preset-field-selectedRows');
  fireEvent.click(checkbox);
  const result = onResultChange.mock.lastCall![0];
  const calls = onResultChange.mock.calls.length;
  const raw = JSON.stringify(result);
  await act(async () => {
    await changeLanguage('en-US');
  });
  expect(screen.getByText('Table state')).toBeInTheDocument();
  expect(
    screen.getByText('Common table state: loading, pagination, selection, sorting, and data'),
  ).toBeInTheDocument();
  expect(screen.getByTestId('state-preset-field-selectedRows')).toBe(checkbox);
  expect(checkbox).not.toBeChecked();
  expect(onResultChange).toHaveBeenCalledTimes(calls);
  expect(JSON.stringify(result)).toBe(raw);
  expect(JSON.stringify(BUILTIN_STATE_PRESETS)).toBe(canonical);
});

it('updates a retained local metadata error without rerunning the schema callback', async () => {
  const onSchemaChange = vi.fn();
  render(<ContextMetadataSchemaPicker onSchemaChange={onSchemaChange} />);
  expect(screen.getByText('当前宿主命令服务不可用')).toBeInTheDocument();
  const calls = onSchemaChange.mock.calls.length;
  await act(async () => {
    await changeLanguage('en-US');
  });
  expect(screen.getByText('The host command service is unavailable')).toBeInTheDocument();
  expect(onSchemaChange).toHaveBeenCalledTimes(calls);
});

it('preserves an uncommitted field name while translating type options and fixed labels', async () => {
  const onChange = vi.fn();
  const value = { kind: 'object' as const, properties: { userField: { kind: 'string' as const } } };
  const canonical = JSON.stringify(value);
  render(<ContextSchemaEditor value={value} onChange={onChange} />);
  const draft = screen.getByPlaceholderText('字段名');
  fireEvent.change(draft, { target: { value: 'userDraft' } });
  await act(async () => {
    await changeLanguage('en-US');
  });
  expect(screen.getByText('Object fields')).toBeInTheDocument();
  expect(screen.getByPlaceholderText('Field name')).toBe(draft);
  expect(draft).toHaveValue('userDraft');
  expect(screen.getAllByRole('option', { name: 'String' }).length).toBeGreaterThan(0);
  expect(onChange).not.toHaveBeenCalled();
  expect(JSON.stringify(value)).toBe(canonical);
});

it('keeps an active drag target and its label getter while switching language', async () => {
  const indicator = resolveNodeDropIndicator(
    'user-node',
    { top: 0, left: 0, width: 100, height: 100 },
    50,
    true,
    '用户组件',
  );
  const target = indicator.target;
  expect(indicator.label).toBe('放入 用户组件');
  expect(Object.getOwnPropertyDescriptor(indicator, 'label')?.get).toBeTypeOf('function');
  await changeLanguage('en-US');
  expect(indicator.label).toBe('Drop into 用户组件');
  expect(indicator.target).toBe(target);
  expect(indicator.targetLabel).toBe('用户组件');
});

it('updates a retained local reference error without rescanning or changing the file title', async () => {
  const readFile = vi.fn(async () => 'invalid authored source');
  const error = await collectPageReferences({
    tree: [{ id: 'page', name: '用户页面', type: 'file', fileType: 'page', path: '/page' }],
    targetFileId: 'page',
    readFile,
  }).catch((reason: unknown) => reason);
  const state = {
    target: { fileId: 'page', name: '用户页面' },
    status: 'error' as const,
    get errorMessage() {
      return error instanceof Error ? error.message : String(error);
    },
  };
  render(<ReferencesDialog state={state} onOpenSource={vi.fn()} onClose={vi.fn()} />);
  expect(screen.getByText('引用扫描失败：源文档格式无效')).toBeInTheDocument();
  const dialog = screen.getByRole('dialog');
  await act(async () => {
    await changeLanguage('en-US');
  });
  expect(screen.getByText('Reference scan failed: Invalid source document')).toBeInTheDocument();
  expect(screen.getByRole('dialog')).toBe(dialog);
  expect(screen.getByText('Reference Sources · 用户页面')).toBeInTheDocument();
  expect(readFile).toHaveBeenCalledTimes(1);
});
