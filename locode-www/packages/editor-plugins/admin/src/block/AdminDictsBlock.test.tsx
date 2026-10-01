import React, { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { DATABASE_FIELD_TYPES, DATABASE_FIELD_TYPE_OPTIONS } from '@shenbi/schema';
import type { PluginContext } from '@shenbi/editor-plugin-api';
import { invokeAdminHostAction } from '../admin-host';
import type { AdminDictsBlockProps } from '../types';
import { AdminDictsBlock } from './AdminDictsBlock';

interface CapturedSelectProps {
  options: Array<{ value: string; label: string; disabled?: boolean }>;
  value: string | null;
  onOpenChange: (open: boolean) => void;
  onChange: (value: string | undefined) => void;
}

const selectState = vi.hoisted(() => ({
  props: undefined as CapturedSelectProps | undefined,
  message: { warning: vi.fn() },
}));

vi.mock('antd', () => ({
  App: { useApp: () => ({ message: selectState.message }) },
  message: selectState.message,
  Select: (props: CapturedSelectProps) => {
    selectState.props = props;
    return React.createElement('div');
  },
}));
vi.mock('../admin-host', () => ({ invokeAdminHostAction: vi.fn() }));
vi.mock('../admin-page-modules', () => ({
  getAdminPageModule: () => ({ id: 'admin.resource.dictionary' }),
}));

let root: Root;
let container: HTMLDivElement;
let contextId = 0;

beforeEach(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  vi.clearAllMocks();
  selectState.props = undefined;
  vi.mocked(invokeAdminHostAction).mockResolvedValue({ ok: true, data: [] });
  container = document.createElement('div');
  document.body.append(container);
  root = createRoot(container);
});

afterEach(async () => {
  await act(async () => root.unmount());
  container.remove();
  vi.unstubAllGlobals();
});

async function renderBlock(props: Omit<AdminDictsBlockProps, 'pluginContext'>) {
  const pluginContext = {
    id: `dictionary-test-${++contextId}`,
    backend: { topUnit: 'unit' },
  } as PluginContext;
  await act(async () => root.render(<AdminDictsBlock {...props} pluginContext={pluginContext} />));
}

async function openOptions() {
  await act(async () => selectState.props!.onOpenChange(true));
}

function expectCompleteFieldTypes() {
  const values = selectState.props!.options.map((option) => option.value);
  expect(values).toEqual(DATABASE_FIELD_TYPES);
  expect(values).toHaveLength(18);
  expect(values).not.toContain('list');
}

describe('AdminDictsBlock field type options', () => {
  it('offers all logical types before fetching a dictionary and preserves selected codes', async () => {
    const onChange = vi.fn();
    await renderBlock({ catalogCode: 'fieldType', onChange });
    expectCompleteFieldTypes();
    expect(selectState.props!.options).toEqual(DATABASE_FIELD_TYPE_OPTIONS);
    expect(invokeAdminHostAction).not.toHaveBeenCalled();
    await act(async () => selectState.props!.onChange('identity'));
    expect(onChange).toHaveBeenLastCalledWith('identity');
    await act(async () => selectState.props!.onChange('fileId'));
    expect(onChange).toHaveBeenLastCalledWith('fileId');
  });

  it.each(['empty', 'failed'] as const)(
    'retains all types when the dictionary read is %s',
    async (result) => {
      vi.mocked(invokeAdminHostAction).mockResolvedValue(
        result === 'empty' ? { ok: true, data: [] } : { ok: false, reason: '字典读取失败' },
      );
      await renderBlock({ catalogCode: 'fieldType', value: 'fileId' });
      expectCompleteFieldTypes();
      expect(selectState.props!.value).toBe('fileId');
      expect(selectState.props!.options.find((option) => option.value === 'fileId')?.label).toBe(
        '文件ID',
      );
      expect(invokeAdminHostAction).toHaveBeenCalledWith(
        expect.anything(),
        expect.objectContaining({ id: 'admin.resource.dictionary' }),
        'detail',
        { catalogCode: 'fieldType' },
      );
      if (result === 'failed') {
        expect(selectState.message.warning).toHaveBeenCalledWith('字典读取失败');
      }
    },
  );

  it('uses dictionary labels for supported codes without adding obsolete or SQL types', async () => {
    vi.mocked(invokeAdminHostAction).mockResolvedValue({
      ok: true,
      data: [
        { dataCode: 'string', dataValue: '文本字段' },
        { dataCode: 'fileId', dataValue: '附件编号' },
        { dataCode: 'list', dataValue: '旧列表' },
        { dataCode: 'VARCHAR2', dataValue: 'SQL类型' },
        { dataCode: 'STRING', dataValue: '旧大写别名' },
      ],
    });
    await renderBlock({ catalogCode: 'fieldType' });
    await openOptions();
    expectCompleteFieldTypes();
    expect(selectState.props!.options.find((option) => option.value === 'string')?.label).toBe(
      '文本字段',
    );
    expect(selectState.props!.options.find((option) => option.value === 'fileId')?.label).toBe(
      '附件编号',
    );
    expect(selectState.props!.options.map((option) => option.value)).not.toContain('VARCHAR2');
    expect(selectState.props!.options.map((option) => option.value)).not.toContain('STRING');
  });

  it.each(['VARCHAR2', 'list'])(
    'keeps an existing %s value without offering it as a new logical type',
    async (value) => {
      const onChange = vi.fn();
      await renderBlock({ catalogCode: 'fieldType', value, onChange });
      expectCompleteFieldTypes();
      expect(selectState.props!.value).toBe(value);
      expect(selectState.props!.options.map((option) => option.value)).not.toContain(value);
      expect(onChange).not.toHaveBeenCalled();
    },
  );

  it('keeps ordinary dictionary options and their current custom value without adding field types', async () => {
    vi.mocked(invokeAdminHostAction).mockResolvedValue({
      ok: true,
      data: [{ dataCode: 'ready', dataValue: '就绪' }],
    });
    await renderBlock({
      catalogCode: 'businessStatus',
      value: 'custom',
      disabledValues: ['ready'],
    });
    expect(selectState.props!.value).toBe('custom');
    expect(selectState.props!.options).toEqual([
      { value: 'custom', label: 'custom' },
      { value: 'ready', label: '就绪', disabled: true },
    ]);
    expect(selectState.props!.options.map((option) => option.value)).not.toContain('identity');
  });
});
