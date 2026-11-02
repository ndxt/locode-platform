import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { TableBatchPatchPanel } from './TableBatchPatchPanel';
import type { TableOperationRow } from '../table-operations';

const rows: TableOperationRow[] = [
  {
    key: 'db:T',
    resourceId: 'db',
    tableName: 'T',
    tableId: 'draft',
    label: '测试',
    pendingDraft: true,
    status: '待发布',
    eligible: true,
    reason: '',
  },
];

describe('TableBatchPatchPanel field types', () => {
  it('refreshes only the selected targets submitted in the completed batch', async () => {
    const execute = vi.fn(async () => ({ written: 1 }));
    const onWritten = vi.fn(async () => {});
    render(
      <TableBatchPatchPanel
        action="addColumn"
        rows={[
          ...rows,
          { ...rows[0]!, key: 'other:OTHER', resourceId: 'other', tableName: 'OTHER' },
        ]}
        execute={execute}
        onClose={() => {}}
        onWritten={onWritten}
      />,
    );
    fireEvent.click(within(screen.getByText('OTHER').closest('tr')!).getByRole('checkbox'));
    fireEvent.change(screen.getByRole('textbox', { name: '字段名' }), {
      target: { value: 'NOTE' },
    });
    fireEvent.click(screen.getByRole('button', { name: '确认修改' }));
    await waitFor(() =>
      expect(onWritten).toHaveBeenCalledExactlyOnceWith([{ resourceId: 'db', tableName: 'T' }]),
    );
    expect(execute).toHaveBeenCalledWith({
      action: 'addColumn',
      targets: rows,
      props: { columnName: 'NOTE', fieldType: 'string' },
    });
  });

  it.each([
    ['decimal', '定点数', { maxLength: 20, scale: 5 }],
    ['money', '金额', { maxLength: 24, scale: 4 }],
    ['fileId', '文件ID', { maxLength: 64 }],
    ['enum', '枚举名称', { maxLength: 64 }],
    ['bytes', '二进制', {}],
    ['identity', '自增字段', { mandatory: true }],
  ] as const)('submits %s as the logical type with supported sizes', async (code, label, sizes) => {
    const execute = vi.fn(async () => ({ written: 1 }));
    render(
      <TableBatchPatchPanel
        action="addColumn"
        rows={rows}
        execute={execute}
        onClose={() => {}}
        onWritten={async () => {}}
      />,
    );
    fireEvent.change(screen.getByRole('textbox', { name: '字段名' }), {
      target: { value: 'new_Field' },
    });
    fireEvent.mouseDown(screen.getByRole('combobox', { name: '字段类型' }));
    fireEvent.change(screen.getByRole('combobox', { name: '字段类型' }), {
      target: { value: code },
    });
    fireEvent.click(await screen.findByText(label));
    const length = screen.getByRole('spinbutton', { name: '字段长度' });
    const scale = screen.getByRole('spinbutton', { name: '字段小数位' });
    if (code === 'decimal') {
      expect(length).toBeEnabled();
      expect(scale).toBeEnabled();
      fireEvent.change(length, { target: { value: '20' } });
      fireEvent.change(scale, { target: { value: '5' } });
    } else {
      expect(length).toBeDisabled();
      expect(scale).toBeDisabled();
      if ('maxLength' in sizes) expect(length).toHaveValue(String(sizes.maxLength));
      if ('scale' in sizes) expect(scale).toHaveValue(String(sizes.scale));
    }
    fireEvent.click(screen.getByRole('button', { name: '确认修改' }));
    await waitFor(() =>
      expect(execute).toHaveBeenCalledWith({
        action: 'addColumn',
        targets: rows,
        props: { columnName: 'NEW_FIELD', fieldType: code, ...sizes },
      }),
    );
  });

  it('clears inapplicable decimal sizes after changing the type', async () => {
    const execute = vi.fn(async () => ({}));
    render(
      <TableBatchPatchPanel
        action="addColumn"
        rows={rows}
        execute={execute}
        onClose={() => {}}
        onWritten={async () => {}}
      />,
    );
    fireEvent.change(screen.getByRole('textbox', { name: '字段名' }), {
      target: { value: 'created' },
    });
    fireEvent.mouseDown(screen.getByRole('combobox', { name: '字段类型' }));
    fireEvent.click(await screen.findByText('定点数'));
    fireEvent.change(screen.getByRole('spinbutton', { name: '字段长度' }), {
      target: { value: '20' },
    });
    fireEvent.change(screen.getByRole('spinbutton', { name: '字段小数位' }), {
      target: { value: '5' },
    });
    fireEvent.mouseDown(screen.getByRole('combobox', { name: '字段类型' }));
    fireEvent.click(await screen.findByText('日期型'));
    fireEvent.click(screen.getByRole('button', { name: '确认修改' }));
    await waitFor(() =>
      expect(execute).toHaveBeenCalledWith({
        action: 'addColumn',
        targets: rows,
        props: { columnName: 'CREATED', fieldType: 'date' },
      }),
    );
  });
});
