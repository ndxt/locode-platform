import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { i18n } from '@shenbi/i18n';
import { TablePropertiesPanel } from './panels/TablePropertiesPanel';
import { TableBatchPatchPanel } from './components/TableBatchPatchPanel';
import { databaseErPlugin } from './plugin';
import { databaseErLocaleResources, erMessage, resolveErMessage } from './i18n';
import { buildTableDataValues } from './components/table-data-model';
import {
  BACKEND_DATABASE_OPTIONS,
  toDatabaseResourceCreateInput,
} from './panels/database-resource-wizard';

vi.mock('./components/ErCanvas', () => ({ ERCanvasRenderer: () => null }));

beforeEach(async () => {
  await i18n.changeLanguage('zh-CN');
});
afterEach(async () => {
  cleanup();
  await i18n.changeLanguage('zh-CN');
});

describe('ER display locale and business-data boundary', () => {
  it('updates properties and preserves the same unsaved input, fingerprint and protection state', async () => {
    const values = {
      tableName: 'ORDERS',
      tableLabelName: '订单',
      tableComment: '原文说明',
      deleteTagField: '',
      checkVersionField: '',
      fulltextSearch: 'F',
      writeOptLog: 'F',
    };
    const save = vi.fn();
    const state = vi.fn();
    render(
      <TablePropertiesPanel
        values={values}
        resourceName="业务数据库"
        canRename
        draftFingerprint="original"
        onSave={save}
        onEditStateChange={state}
      />,
    );
    const input = screen.getByLabelText('描述');
    fireEvent.change(input, { target: { value: '未保存备注 mixed' } });
    state.mockClear();
    await act(async () => {
      await i18n.changeLanguage('en-US');
    });
    expect(screen.getByLabelText('Description')).toBe(input);
    expect(input).toHaveValue('未保存备注 mixed');
    expect(screen.getByLabelText('Display name')).toHaveValue('订单');
    expect(screen.getByRole('button', { name: 'Save properties' })).toBeEnabled();
    expect(state).not.toHaveBeenCalled();
    expect(save).not.toHaveBeenCalled();
    await act(async () => {
      await i18n.changeLanguage('zh-CN');
    });
    expect(screen.getByLabelText('描述')).toBe(input);
    expect(values.tableComment).toBe('原文说明');
  });
  it('updates an open batch form and built-in field labels without modifying value codes or draft input', async () => {
    const execute = vi.fn();
    render(
      <TableBatchPatchPanel
        action="addColumn"
        rows={[]}
        execute={execute}
        onClose={vi.fn()}
        onWritten={vi.fn()}
      />,
    );
    const field = screen.getByLabelText('字段名');
    fireEvent.change(field, { target: { value: 'MiXeD_NAME' } });
    const originalTypeOptions = BACKEND_DATABASE_OPTIONS.map((option) => option.value);
    await act(async () => {
      await i18n.changeLanguage('en-US');
    });
    expect(screen.getByLabelText('Column name')).toBe(field);
    expect(field).toHaveValue('MIXED_NAME');
    expect(screen.getByText('String')).toBeTruthy();
    expect(BACKEND_DATABASE_OPTIONS.map((option) => option.value)).toEqual(originalTypeOptions);
    expect(execute).not.toHaveBeenCalled();
    const input = {
      serviceName: '业务连接',
      dbtype: 'mysql' as const,
      username: '中文账号',
      password: 'secret',
      serviceUrlOverride: 'jdbc:mysql://localhost/business',
    };
    expect(toDatabaseResourceCreateInput(input)).toEqual({
      serviceName: '业务连接',
      dbtype: 'mysql',
      username: '中文账号',
      password: 'secret',
      serviceUrl: 'jdbc:mysql://localhost/business',
    });
  });
  it('uses paired semantic resources and live manifest getters and explicitly keyed feedback only', async () => {
    const panel = databaseErPlugin.contributes!.fileContextPanels![0]!;
    const render = panel.render;
    const message = erMessage('ui.enterAColumnName');
    expect(panel.label).toBe('分组');
    const zh = databaseErLocaleResources['zh-CN'];
    const en = databaseErLocaleResources['en-US'];
    const flatten = (value: unknown, prefix = ''): Record<string, string> =>
      Object.fromEntries(
        Object.entries(value as Record<string, unknown>).flatMap(([key, child]) =>
          typeof child === 'string'
            ? [[prefix + key, child]]
            : Object.entries(flatten(child, prefix + key + '.')),
        ),
      );
    expect(Object.keys(flatten(zh)).sort()).toEqual(Object.keys(flatten(en)).sort());
    expect(
      Object.values(flatten(en)).every((text) => text.trim() && !/\p{Script=Han}/u.test(text)),
    ).toBe(true);
    await i18n.changeLanguage('en-US');
    expect(panel.label).toBe('Groups');
    expect(panel.render).toBe(render);
    expect(resolveErMessage(message)).toBe('Enter a column name');
    expect(resolveErMessage('后台原文')).toBe('后台原文');
    const invalid = buildTableDataValues([{ name: 'AGE', type: 'integer' }], {
      AGE: { mode: 'value', text: 'invalid' },
    });
    expect(invalid.errors.AGE).toBe('Enter an integer');
    await i18n.changeLanguage('zh-CN');
    expect(invalid.errors.AGE).toBe('请输入整数');
  });
});
