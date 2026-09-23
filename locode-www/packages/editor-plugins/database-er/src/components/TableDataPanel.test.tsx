import React from 'react';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { ColumnDef } from '../types';
import { TableDataPanel, type TableDataPanelProps } from './TableDataPanel';

afterEach(cleanup);
const columns: ColumnDef[] = [
  {
    name: 'ID',
    propertyName: 'id',
    type: 'bigint',
    label: '编号',
    isPrimaryKey: true,
    autoIncrement: true,
  },
  { name: 'NAME', propertyName: 'name', type: 'varchar', label: '姓名', notNull: true },
  {
    name: 'AMOUNT',
    propertyName: 'amount',
    type: 'decimal',
    label: '金额',
    scale: 2,
    defaultValue: '0',
  },
  { name: 'NOTE', propertyName: 'note', type: 'text', label: '说明' },
];
const row = { id: '9007199254740993', name: '张三', amount: '2.00', note: null };
function panel(props: Partial<TableDataPanelProps> = {}) {
  return (
    <TableDataPanel
      tableKey="table-1"
      tableName="customers"
      columns={columns}
      result={{ rows: [row], pageNo: 1, pageSize: 20, total: 45 }}
      onCreate={vi.fn().mockResolvedValue(undefined)}
      onUpdate={vi.fn().mockResolvedValue(undefined)}
      onDelete={vi.fn().mockResolvedValue(undefined)}
      {...props}
    />
  );
}
function deferred() {
  let resolve!: () => void;
  const promise = new Promise<void>((done) => {
    resolve = done;
  });
  return { promise, resolve };
}

describe('TableDataPanel', () => {
  it('shows Chinese descriptions and physical field names, and views the full record', async () => {
    render(panel());
    expect(screen.getAllByText('姓名').length).toBeGreaterThan(0);
    expect(screen.getAllByText('NAME').length).toBeGreaterThan(0);
    fireEvent.click(screen.getByRole('button', { name: '查看记录' }));
    const dialog = await screen.findByRole('dialog');
    expect(within(dialog).getByText('9007199254740993')).toBeInTheDocument();
    expect(within(dialog).getByText('NULL')).toBeInTheDocument();
    expect(within(dialog).queryByRole('button', { name: '保存' })).not.toBeInTheDocument();
  });

  it('validates a create, omits defaults and generated key, and refreshes after success', async () => {
    const onCreate = vi.fn().mockResolvedValue(undefined);
    const onRefresh = vi.fn();
    render(panel({ onCreate, onRefresh }));
    fireEvent.click(screen.getByRole('button', { name: '新增记录' }));
    fireEvent.click(await screen.findByRole('button', { name: '新增', exact: true }));
    expect(onCreate).not.toHaveBeenCalled();
    expect(await screen.findByText('此字段必填')).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText('name 值'), { target: { value: '李四' } });
    fireEvent.change(screen.getByLabelText('note 值方式'), { target: { value: 'null' } });
    fireEvent.click(screen.getByRole('button', { name: '新增', exact: true }));
    await waitFor(() =>
      expect(onCreate).toHaveBeenCalledExactlyOnceWith({ name: '李四', note: null }),
    );
    expect(onRefresh).toHaveBeenCalledOnce();
  });

  it('edits only changed fields and keeps the primary key read-only', async () => {
    const onUpdate = vi.fn().mockResolvedValue(undefined);
    render(panel({ onUpdate }));
    fireEvent.click(screen.getByRole('button', { name: '编辑记录' }));
    await screen.findByRole('dialog');
    expect(screen.getByText('主键只读')).toBeInTheDocument();
    expect(screen.queryByLabelText('id 值')).not.toBeInTheDocument();
    fireEvent.change(screen.getByLabelText('amount 值'), {
      target: { value: '12345678901234567890.12' },
    });
    fireEvent.click(screen.getByRole('button', { name: '保存', exact: true }));
    await waitFor(() =>
      expect(onUpdate).toHaveBeenCalledExactlyOnceWith(
        { id: '9007199254740993' },
        { amount: '12345678901234567890.12' },
      ),
    );
  });

  it('requires deletion confirmation and blocks duplicate submissions while waiting', async () => {
    const pending = deferred();
    const onDelete = vi.fn(() => pending.promise);
    render(panel({ onDelete }));
    fireEvent.click(screen.getByRole('button', { name: '删除记录' }));
    const confirm = await screen.findByRole('button', { name: '确认删除' });
    expect(onDelete).not.toHaveBeenCalled();
    fireEvent.click(confirm);
    fireEvent.click(confirm);
    expect(onDelete).toHaveBeenCalledExactlyOnceWith({ id: '9007199254740993' });
    await act(async () => {
      pending.resolve();
      await pending.promise;
    });
    expect(await screen.findByText('记录已删除')).toBeInTheDocument();
  });

  it('leaves an error visible after a failed mutation and never automatically retries', async () => {
    const onDelete = vi.fn().mockRejectedValue(new Error('网络超时'));
    const onRefresh = vi.fn();
    render(panel({ onDelete, onRefresh }));
    fireEvent.click(screen.getByRole('button', { name: '删除记录' }));
    fireEvent.click(await screen.findByRole('button', { name: '确认删除' }));
    expect(await screen.findByText(/网络超时.*刷新核对结果/)).toBeInTheDocument();
    expect(onDelete).toHaveBeenCalledOnce();
    expect(onRefresh).not.toHaveBeenCalled();
    expect(screen.getByRole('button', { name: '确认删除' })).toBeDisabled();
  });

  it('retains edits after a timeout and requires a fresh result and explicit review before retrying', async () => {
    const onUpdate = vi.fn().mockRejectedValue(new Error('请求超时'));
    const onRefresh = vi.fn();
    const view = render(panel({ onUpdate, onRefresh }));
    fireEvent.click(screen.getByRole('button', { name: '编辑记录' }));
    fireEvent.change(await screen.findByLabelText('name 值'), { target: { value: '尚待核对' } });
    fireEvent.click(screen.getByRole('button', { name: '保存', exact: true }));
    await screen.findByText('写入结果尚未确认，已暂停重复提交');
    expect(screen.getByLabelText('name 值')).toHaveValue('尚待核对');
    expect(screen.getByRole('button', { name: '保存', exact: true })).toBeDisabled();
    expect(screen.queryByLabelText('已核对结果，允许继续操作')).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: '刷新核对' }));
    expect(onRefresh).toHaveBeenCalledOnce();
    view.rerender(panel({ onUpdate, onRefresh, loading: true }));
    expect(screen.queryByLabelText('已核对结果，允许继续操作')).not.toBeInTheDocument();
    view.rerender(
      panel({ onUpdate, onRefresh, result: { rows: [row], pageNo: 1, pageSize: 20, total: 45 } }),
    );
    fireEvent.click(await screen.findByLabelText('已核对结果，允许继续操作'));
    expect(screen.getByRole('button', { name: '保存', exact: true })).toBeEnabled();
    expect(screen.getByLabelText('name 值')).toHaveValue('尚待核对');
    expect(onUpdate).toHaveBeenCalledOnce();
  });

  it('prevents editing stale rows while a refreshed page is loading', () => {
    render(panel({ loading: true }));
    expect(screen.getByRole('button', { name: '编辑记录' })).toBeDisabled();
    expect(screen.getByRole('button', { name: '删除记录' })).toBeDisabled();
  });

  it('shows loading instead of a false empty state before data arrives', () => {
    render(panel({ loading: true, result: null }));
    expect(screen.getByRole('status')).toHaveTextContent('正在读取表数据');
    expect(screen.queryByText('暂无数据')).not.toBeInTheDocument();
  });

  it('uses a native date-time control and submits the backend format', async () => {
    const onUpdate = vi.fn().mockResolvedValue(undefined);
    render(
      panel({
        columns: [...columns, { name: 'occurred', type: 'TIMESTAMP' }],
        onUpdate,
        result: { rows: [{ ...row, occurred: '2026-09-22 08:20:00' }], pageNo: 1, pageSize: 20 },
      }),
    );
    fireEvent.click(screen.getByRole('button', { name: '编辑记录' }));
    const control = await screen.findByLabelText('occurred 值');
    expect(control).toHaveAttribute('type', 'datetime-local');
    fireEvent.change(control, { target: { value: '2026-09-22T09:10' } });
    fireEvent.click(screen.getByRole('button', { name: '保存', exact: true }));
    await waitFor(() =>
      expect(onUpdate).toHaveBeenCalledWith(
        { id: '9007199254740993' },
        { occurred: '2026-09-22 09:10:00' },
      ),
    );
  });

  it('disables edit/delete without a usable key, but permits viewing and adding', () => {
    render(panel({ columns: columns.map((column) => ({ ...column, isPrimaryKey: false })) }));
    expect(screen.getByRole('button', { name: '编辑记录' })).toBeDisabled();
    expect(screen.getByRole('button', { name: '删除记录' })).toBeDisabled();
    expect(screen.getByRole('button', { name: '查看记录' })).toBeEnabled();
    expect(screen.getByRole('button', { name: '新增记录' })).toBeEnabled();
  });

  it('renders unknown row fields read-only when metadata is absent', () => {
    render(panel({ columns: [] }));
    expect(screen.getByRole('button', { name: '新增记录' })).toBeDisabled();
    expect(screen.getByText('张三')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: '查看记录' })).toBeEnabled();
  });

  it('passes paging and explicit LIKE conditions to the host', async () => {
    const onQueryChange = vi.fn();
    render(panel({ onQueryChange }));
    fireEvent.click(screen.getByRole('button', { name: '筛选记录' }));
    fireEvent.change(screen.getByLabelText('筛选字段'), { target: { value: 'name' } });
    fireEvent.change(screen.getByLabelText('筛选条件'), { target: { value: 'like' } });
    fireEvent.change(screen.getByLabelText('筛选值'), { target: { value: '%张%' } });
    fireEvent.click(screen.getByRole('button', { name: '应用筛选' }));
    expect(onQueryChange).toHaveBeenLastCalledWith({
      pageNo: 1,
      pageSize: 20,
      filters: { name_lk: '%张%' },
    });
    fireEvent.click(screen.getByTitle('2'));
    expect(onQueryChange).toHaveBeenLastCalledWith({
      pageNo: 2,
      pageSize: 20,
      filters: { name_lk: '%张%' },
    });
  });

  it('reports edit state and confirms before discarding local edits', async () => {
    const onEditStateChange = vi.fn();
    render(panel({ onEditStateChange }));
    fireEvent.click(screen.getByRole('button', { name: '编辑记录' }));
    fireEvent.change(await screen.findByLabelText('name 值'), { target: { value: '修改' } });
    expect(onEditStateChange).toHaveBeenLastCalledWith({ dirty: true, saving: false });
    fireEvent.click(screen.getByRole('button', { name: '取消', exact: true }));
    expect(await screen.findByText('放弃本次编辑？')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: '放弃修改' }));
    await waitFor(() =>
      expect(onEditStateChange).toHaveBeenLastCalledWith({ dirty: false, saving: false }),
    );
  });

  it('ignores a mutation completion after switching tables without refreshing the new table', async () => {
    const pending = deferred();
    const onDelete = vi.fn(() => pending.promise);
    const onRefresh = vi.fn();
    const view = render(panel({ onDelete, onRefresh }));
    fireEvent.click(screen.getByRole('button', { name: '删除记录' }));
    fireEvent.click(await screen.findByRole('button', { name: '确认删除' }));
    view.rerender(panel({ tableKey: 'table-2', tableName: 'another', onDelete, onRefresh }));
    await act(async () => {
      pending.resolve();
      await pending.promise;
    });
    expect(screen.queryByText('记录已删除')).not.toBeInTheDocument();
    expect(onRefresh).not.toHaveBeenCalled();
  });
});
