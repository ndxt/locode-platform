import React from 'react';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { ColumnDef } from '../types';
import { findVisibleButton, getVisibleButton } from '../test/queries';
import {
  TableDataPanel,
  type TableDataPanelProps,
  type TableDataLeaveGuard,
} from './TableDataPanel';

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
const second = { ...row, id: '9007199254740994', name: '李四' };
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
function cell(field: string, index = 0) {
  return document.querySelectorAll<HTMLElement>('[data-data-cell][data-field="' + field + '"]')[
    index
  ]!;
}
function enter(field: string, value: string, index = 0) {
  fireEvent.doubleClick(cell(field, index));
  const control = screen.getByLabelText(field + ' 值');
  fireEvent.change(control, { target: { value } });
  fireEvent.keyDown(control, { key: 'Enter' });
}
const save = () => fireEvent.click(getVisibleButton('保存修改'));
function deferred() {
  let resolve!: () => void;
  const promise = new Promise<void>((done) => {
    resolve = done;
  });
  return { promise, resolve };
}

describe('TableDataPanel', () => {
  it('previews a complete record in a side panel without a modal', () => {
    render(panel());
    expect(screen.getAllByText('姓名').length).toBeGreaterThan(0);
    expect(screen.getAllByText('NAME').length).toBeGreaterThan(0);
    fireEvent.click(getVisibleButton('查看记录'));
    const details = screen.getByRole('complementary', { name: '记录详情' });
    expect(within(details).getByText(row.id)).toBeInTheDocument();
    expect(within(details).getByText('NULL')).toBeInTheDocument();
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    fireEvent.click(getVisibleButton('关闭详情'));
    expect(screen.queryByRole('complementary')).not.toBeInTheDocument();
  });

  it('stages edits in multiple rows and sends changed fields only on Save', async () => {
    const onUpdate = vi.fn().mockResolvedValue(undefined);
    const onRefresh = vi.fn();
    render(
      panel({ onUpdate, onRefresh, result: { rows: [row, second], pageNo: 1, pageSize: 20 } }),
    );
    enter('name', '张三（修改）');
    enter('amount', '12345678901234567890.12', 1);
    expect(onUpdate).not.toHaveBeenCalled();
    expect(screen.getByRole('status')).toHaveTextContent('修改 2');
    save();
    await waitFor(() => expect(onUpdate).toHaveBeenCalledTimes(2));
    expect(onUpdate).toHaveBeenNthCalledWith(1, { id: row.id }, { name: '张三（修改）' });
    expect(onUpdate).toHaveBeenNthCalledWith(
      2,
      { id: second.id },
      { amount: '12345678901234567890.12' },
    );
    expect(onRefresh).toHaveBeenCalledOnce();
    expect(await screen.findByText('已保存 2 条修改')).toBeInTheDocument();
  });

  it('displays fixed-point response text and reopens the exact saved value', async () => {
    const initial = '9999999999999999.98';
    const changed = '9999999999999999.99';
    const onUpdate = vi.fn().mockResolvedValue(undefined);
    const result = (amount: string) => ({ rows: [{ ...row, amount }], pageNo: 1, pageSize: 20 });
    const view = render(panel({ onUpdate, result: result(initial) }));
    expect(cell('amount')).toHaveTextContent(initial);
    fireEvent.doubleClick(cell('amount'));
    const input = screen.getByLabelText('amount 值');
    expect(input).toHaveValue(initial);
    fireEvent.change(input, { target: { value: changed } });
    fireEvent.keyDown(input, { key: 'Enter' });
    save();
    await waitFor(() =>
      expect(onUpdate).toHaveBeenCalledExactlyOnceWith({ id: row.id }, { amount: changed }),
    );
    view.unmount();
    render(panel({ result: result(changed) }));
    fireEvent.doubleClick(cell('amount'));
    expect(screen.getByLabelText('amount 值')).toHaveValue(changed);
  });

  it('validates the whole batch before any write and points to the invalid cell', async () => {
    const onUpdate = vi.fn();
    render(panel({ onUpdate, result: { rows: [row, second], pageNo: 1, pageSize: 20 } }));
    enter('name', '已编辑');
    enter('amount', 'not-a-number', 1);
    save();
    expect(onUpdate).not.toHaveBeenCalled();
    expect(screen.getByLabelText('amount 值')).toHaveValue('not-a-number');
    expect(screen.getByRole('alert')).toHaveTextContent('请输入有效数字');
  });

  it('stages a blank row, validates required values and omits generated/default values', async () => {
    const onCreate = vi.fn().mockResolvedValue({ id: '9007199254740995', name: '新客户' });
    const onRefresh = vi.fn();
    render(panel({ onCreate, onRefresh }));
    fireEvent.click(getVisibleButton('新增记录'));
    save();
    expect(onCreate).not.toHaveBeenCalled();
    expect(screen.getByRole('alert')).toHaveTextContent('此字段必填');
    fireEvent.change(screen.getByLabelText('name 值'), { target: { value: '新客户' } });
    fireEvent.keyDown(screen.getByLabelText('name 值'), { key: 'Enter' });
    fireEvent.doubleClick(cell('note'));
    fireEvent.change(screen.getByLabelText('note 值方式'), { target: { value: 'null' } });
    fireEvent.click(screen.getByRole('button', { name: '应用到表格' }));
    expect(onCreate).not.toHaveBeenCalled();
    save();
    await waitFor(() =>
      expect(onCreate).toHaveBeenCalledExactlyOnceWith({ name: '新客户', note: null }),
    );
    expect(onRefresh).toHaveBeenCalledOnce();
    expect(screen.getAllByText('9007199254740995').length).toBeGreaterThan(0);
  });

  it('drops an unsubmitted new row without calling delete', () => {
    const onDelete = vi.fn();
    const onCreate = vi.fn();
    render(panel({ onDelete, onCreate }));
    fireEvent.click(getVisibleButton('新增记录'));
    fireEvent.click(screen.getAllByRole('button', { name: '删除记录' })[0]!);
    expect(onDelete).not.toHaveBeenCalled();
    expect(onCreate).not.toHaveBeenCalled();
    expect(getVisibleButton('保存修改')).toBeDisabled();
  });

  it('stages deletion and undo restores an earlier edit', async () => {
    const onUpdate = vi.fn().mockResolvedValue(undefined);
    const onDelete = vi.fn().mockResolvedValue(undefined);
    render(panel({ onUpdate, onDelete }));
    enter('name', '保留修改');
    fireEvent.click(getVisibleButton('删除记录'));
    expect(cell('name').closest('tr')).toHaveClass('is-deleted');
    expect(onDelete).not.toHaveBeenCalled();
    fireEvent.click(getVisibleButton('撤销删除'));
    expect(cell('name')).toHaveTextContent('保留修改');
    save();
    await waitFor(() =>
      expect(onUpdate).toHaveBeenCalledWith({ id: row.id }, { name: '保留修改' }),
    );
    expect(onDelete).not.toHaveBeenCalled();
  });

  it('coalesces an update followed by delete into one delete and prevents duplicate saves', async () => {
    const pending = deferred();
    const onDelete = vi.fn(() => pending.promise);
    const onUpdate = vi.fn();
    render(panel({ onDelete, onUpdate }));
    enter('name', '稍后删除');
    fireEvent.click(getVisibleButton('删除记录'));
    save();
    save();
    expect(onUpdate).not.toHaveBeenCalled();
    expect(onDelete).toHaveBeenCalledExactlyOnceWith({ id: row.id });
    expect(getVisibleButton('刷新数据')).toBeDisabled();
    await act(async () => {
      pending.resolve();
      await pending.promise;
    });
    expect(await screen.findByText('已保存 1 条修改')).toBeInTheDocument();
  });

  it('retains failed/unsent rows and never replays confirmed rows', async () => {
    const third = { ...row, id: '9007199254740995' };
    const onUpdate = vi
      .fn()
      .mockResolvedValueOnce(undefined)
      .mockRejectedValueOnce(new Error('权限不足'))
      .mockResolvedValue(undefined);
    const onRefresh = vi.fn();
    render(
      panel({
        onUpdate,
        onRefresh,
        result: { rows: [row, second, third], pageNo: 1, pageSize: 20 },
      }),
    );
    enter('name', 'A', 0);
    enter('name', 'B', 1);
    enter('name', 'C', 2);
    save();
    await screen.findByText('保存失败：权限不足');
    expect(onUpdate).toHaveBeenCalledTimes(2);
    expect(screen.getByRole('status')).toHaveTextContent('修改 2');
    expect(cell('name', 0)).toHaveTextContent('A');
    await waitFor(() => expect(getVisibleButton('保存修改')).not.toHaveClass('ant-btn-loading'));
    save();
    await waitFor(() => expect(onUpdate).toHaveBeenCalledTimes(4));
    expect(onUpdate.mock.calls.map(([keys]) => keys.id)).toEqual([
      row.id,
      second.id,
      second.id,
      third.id,
    ]);
    expect(onRefresh).toHaveBeenCalledTimes(2);
  });

  it('does not requeue acknowledged writes when refresh throws', async () => {
    const onUpdate = vi.fn().mockResolvedValue(undefined);
    render(
      panel({
        onUpdate,
        onRefresh: () => {
          throw new Error('读取失败');
        },
      }),
    );
    enter('name', '已经保存');
    save();
    await screen.findByText('修改已保存，读取最新数据失败，请刷新核对。');
    expect(getVisibleButton('保存修改')).toBeDisabled();
    expect(cell('name')).toHaveTextContent('已经保存');
    expect(onUpdate).toHaveBeenCalledOnce();
  });

  it('retains unknown writes and requires a fresh read plus explicit outcome before retry', async () => {
    const onUpdate = vi.fn().mockRejectedValue(new Error('请求超时'));
    const onRefresh = vi.fn();
    const view = render(panel({ onUpdate, onRefresh }));
    enter('name', '尚待核对');
    save();
    await screen.findByText(/写入结果尚未确认/);
    expect(cell('name')).toHaveTextContent('尚待核对');
    expect(getVisibleButton('保存修改')).toBeDisabled();
    expect(
      screen.queryByRole('button', { name: '已核对：未执行，允许重试' }),
    ).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: '刷新核对' }));
    expect(onRefresh).toHaveBeenCalledOnce();
    view.rerender(panel({ onUpdate, onRefresh, loading: true }));
    expect(
      screen.queryByRole('button', { name: '已核对：未执行，允许重试' }),
    ).not.toBeInTheDocument();
    view.rerender(panel({ onUpdate, onRefresh }));
    fireEvent.click(await screen.findByRole('button', { name: '已核对：未执行，允许重试' }));
    expect(getVisibleButton('保存修改')).toBeEnabled();
    expect(cell('name')).toHaveTextContent('尚待核对');
    expect(onUpdate).toHaveBeenCalledOnce();
  });

  it('clears an unknown write confirmed as applied without another write', async () => {
    const onDelete = vi.fn().mockRejectedValue(new Error('网络中断'));
    const onRefresh = vi.fn();
    const view = render(panel({ onDelete, onRefresh }));
    fireEvent.click(getVisibleButton('删除记录'));
    save();
    await screen.findByText(/写入结果尚未确认/);
    fireEvent.click(screen.getByRole('button', { name: '刷新核对' }));
    view.rerender(panel({ onDelete, onRefresh, result: { rows: [], pageNo: 1, pageSize: 20 } }));
    fireEvent.click(await screen.findByRole('button', { name: '已核对：修改已生效' }));
    expect(getVisibleButton('保存修改')).toBeDisabled();
    expect(onDelete).toHaveBeenCalledOnce();
  });

  it('blocks editing stale results while loading', () => {
    render(panel({ loading: true }));
    expect(getVisibleButton('编辑记录')).toBeDisabled();
    expect(getVisibleButton('删除记录')).toBeDisabled();
  });
  it('distinguishes loading from empty results', () => {
    render(panel({ loading: true, result: null }));
    expect(
      screen.getAllByRole('status').some((item) => item.textContent?.includes('正在读取表数据')),
    ).toBe(true);
    expect(screen.queryByText('暂无数据')).not.toBeInTheDocument();
  });
  it('keeps primary keys read-only and disables editing without reliable keys', () => {
    const view = render(panel());
    fireEvent.doubleClick(cell('id'));
    expect(screen.queryByLabelText('id 值')).not.toBeInTheDocument();
    view.rerender(
      panel({ columns: columns.map((column) => ({ ...column, isPrimaryKey: false })) }),
    );
    expect(getVisibleButton('编辑记录')).toBeDisabled();
    expect(getVisibleButton('删除记录')).toBeDisabled();
    expect(getVisibleButton('查看记录')).toBeEnabled();
    expect(getVisibleButton('新增记录')).toBeEnabled();
  });
  it('shows unknown fields read-only without metadata', () => {
    render(panel({ columns: [] }));
    expect(getVisibleButton('新增记录')).toBeDisabled();
    expect(screen.getByText('张三')).toBeInTheDocument();
  });
  it('honors read-only resources even through keyboard editing', () => {
    render(panel({ readOnly: true }));
    fireEvent.keyDown(cell('name'), { key: 'Enter' });
    expect(screen.queryByLabelText('name 值')).not.toBeInTheDocument();
    expect(getVisibleButton('编辑记录')).toBeDisabled();
  });

  it('uses date-time controls and preserves the backend format', async () => {
    const onUpdate = vi.fn().mockResolvedValue(undefined);
    render(
      panel({
        columns: [...columns, { name: 'occurred', type: 'TIMESTAMP' }],
        onUpdate,
        result: { rows: [{ ...row, occurred: '2026-09-22 08:20:00' }], pageNo: 1, pageSize: 20 },
      }),
    );
    fireEvent.doubleClick(cell('occurred'));
    expect(screen.getByLabelText('occurred 值')).toHaveAttribute('type', 'datetime-local');
    fireEvent.change(screen.getByLabelText('occurred 值'), {
      target: { value: '2026-09-22T09:10' },
    });
    save();
    await waitFor(() =>
      expect(onUpdate).toHaveBeenCalledWith({ id: row.id }, { occurred: '2026-09-22 09:10:00' }),
    );
  });

  it('applies long text in the side viewer to the same staged row', async () => {
    const onUpdate = vi.fn().mockResolvedValue(undefined);
    render(panel({ onUpdate }));
    enter('name', '新姓名');
    fireEvent.doubleClick(cell('note'));
    fireEvent.change(screen.getByLabelText('note 值方式'), { target: { value: 'value' } });
    fireEvent.change(screen.getByLabelText('note 值'), { target: { value: '第一行\n第二行' } });
    fireEvent.click(screen.getByRole('button', { name: '应用到表格' }));
    fireEvent.click(getVisibleButton('关闭详情'));
    expect(onUpdate).not.toHaveBeenCalled();
    save();
    await waitFor(() =>
      expect(onUpdate).toHaveBeenCalledWith(
        { id: row.id },
        { name: '新姓名', note: '第一行\n第二行' },
      ),
    );
  });
  it('supports Enter/Tab and Escape without writing on focus changes', () => {
    const onUpdate = vi.fn();
    render(panel({ onUpdate }));
    fireEvent.keyDown(cell('name'), { key: 'Enter' });
    fireEvent.change(screen.getByLabelText('name 值'), { target: { value: '未确认输入' } });
    fireEvent.keyDown(screen.getByLabelText('name 值'), { key: 'Escape' });
    expect(cell('name')).toHaveTextContent('张三');
    fireEvent.doubleClick(cell('name'));
    fireEvent.change(screen.getByLabelText('name 值'), { target: { value: '确认输入' } });
    fireEvent.keyDown(screen.getByLabelText('name 值'), { key: 'Tab' });
    expect(screen.getByLabelText('amount 值')).toBeInTheDocument();
    expect(cell('name')).toHaveTextContent('确认输入');
    expect(onUpdate).not.toHaveBeenCalled();
  });
  it('does not interpret an IME Enter as a commit', () => {
    render(panel());
    fireEvent.doubleClick(cell('name'));
    fireEvent.keyDown(screen.getByLabelText('name 值'), { key: 'Enter', isComposing: true });
    expect(screen.getByLabelText('name 值')).toBeInTheDocument();
  });

  it('guards paging and offers stay/discard/save without losing drafts', async () => {
    const onQueryChange = vi.fn();
    render(panel({ onQueryChange }));
    enter('name', '分页前修改');
    fireEvent.click(screen.getByTitle('2'));
    expect(await screen.findByRole('dialog')).toBeInTheDocument();
    expect(onQueryChange).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: '继续编辑' }));
    expect(cell('name')).toHaveTextContent('分页前修改');
    fireEvent.click(screen.getByTitle('2'));
    fireEvent.click(await screen.findByRole('button', { name: '放弃修改' }));
    await waitFor(() =>
      expect(onQueryChange).toHaveBeenCalledWith({ pageNo: 2, pageSize: 20, filters: {} }),
    );
  });
  it('keeps the leave dialog and current table when Save before leaving fails', async () => {
    const onQueryChange = vi.fn();
    const onUpdate = vi.fn().mockRejectedValue(new Error('校验失败'));
    render(panel({ onQueryChange, onUpdate }));
    enter('name', '不能离开');
    fireEvent.click(screen.getByTitle('2'));
    fireEvent.click(await findVisibleButton('保存后离开'));
    await screen.findByText(/校验失败。请继续编辑/);
    expect(onQueryChange).not.toHaveBeenCalled();
    expect(screen.getByRole('dialog')).toBeInTheDocument();
  });
  it('registers the same guard for host table switches and includes active cell input', async () => {
    const register = vi.fn();
    const onUpdate = vi.fn().mockResolvedValue(undefined);
    const onEditStateChange = vi.fn();
    render(panel({ onLeaveGuardChange: register, onUpdate, onEditStateChange }));
    fireEvent.doubleClick(cell('name'));
    fireEvent.change(screen.getByLabelText('name 值'), { target: { value: '尚未结束输入' } });
    expect(onEditStateChange).toHaveBeenLastCalledWith({ dirty: true, saving: false });
    let outcome!: Promise<boolean>;
    act(() => {
      outcome = (register.mock.calls.at(-1)![0] as TableDataLeaveGuard)();
    });
    fireEvent.click(await findVisibleButton('保存后离开'));
    await expect(outcome).resolves.toBe(true);
    expect(onUpdate).toHaveBeenCalledWith({ id: row.id }, { name: '尚未结束输入' });
  });
  it('passes paging and LIKE filters to the host when clean', async () => {
    const onQueryChange = vi.fn();
    render(panel({ onQueryChange }));
    fireEvent.click(getVisibleButton('筛选记录'));
    fireEvent.change(screen.getByLabelText('筛选字段'), { target: { value: 'name' } });
    fireEvent.change(screen.getByLabelText('筛选条件'), { target: { value: 'like' } });
    fireEvent.change(screen.getByLabelText('筛选值'), { target: { value: '%张%' } });
    fireEvent.click(getVisibleButton('应用筛选'));
    await waitFor(() =>
      expect(onQueryChange).toHaveBeenLastCalledWith({
        pageNo: 1,
        pageSize: 20,
        filters: { name_lk: '%张%' },
      }),
    );
  });
  it('ignores late mutation completion after the table identity changes', async () => {
    const pending = deferred();
    const onDelete = vi.fn(() => pending.promise);
    const onRefresh = vi.fn();
    const view = render(panel({ onDelete, onRefresh }));
    fireEvent.click(getVisibleButton('删除记录'));
    save();
    view.rerender(panel({ tableKey: 'other-table', onDelete, onRefresh }));
    await act(async () => {
      pending.resolve();
      await pending.promise;
    });
    expect(onRefresh).not.toHaveBeenCalled();
    expect(screen.queryByText('已保存 1 条修改')).not.toBeInTheDocument();
  });

  it('inserts each new row at the top but saves in first-modification order', async () => {
    const onCreate = vi.fn().mockResolvedValue(undefined);
    render(panel({ onCreate }));
    fireEvent.click(getVisibleButton('新增记录'));
    enter('name', '先添加');
    fireEvent.click(getVisibleButton('新增记录'));
    enter('name', '后添加');
    expect(cell('name', 0)).toHaveTextContent('后添加');
    expect(cell('name', 1)).toHaveTextContent('先添加');
    save();
    await waitFor(() => expect(onCreate).toHaveBeenCalledTimes(2));
    expect(onCreate.mock.calls.map(([values]) => values.name)).toEqual(['先添加', '后添加']);
  });

  it('backs up from an empty final page only after the confirmed refresh', async () => {
    const onDelete = vi.fn().mockResolvedValue(undefined);
    const onRefresh = vi.fn();
    const onQueryChange = vi.fn();
    const options = { onDelete, onRefresh, onQueryChange };
    const view = render(
      panel({ ...options, result: { rows: [row], pageNo: 3, pageSize: 20, total: 41 } }),
    );
    fireEvent.click(getVisibleButton('删除记录'));
    save();
    await waitFor(() => expect(onRefresh).toHaveBeenCalledOnce());
    expect(onQueryChange).not.toHaveBeenCalled();
    view.rerender(panel({ ...options, result: { rows: [], pageNo: 3, pageSize: 20, total: 40 } }));
    await waitFor(() =>
      expect(onQueryChange).toHaveBeenCalledExactlyOnceWith({
        pageNo: 2,
        pageSize: 20,
        filters: {},
      }),
    );
  });
});
