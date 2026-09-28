import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { TableOperationPanel } from './TableOperationPanel';
import type { TableOperationRow, TableOperationService } from '../table-operations';
import type { DatabaseSchemaBundle } from '../types';

const rows: TableOperationRow[] = ['orders', 'outside', 'already'].map((tableName) => ({
  key: tableName,
  tableName,
  tableId: `draft-${tableName}`,
  label: `中文 ${tableName}`,
  pendingDraft: tableName !== 'already',
  status: tableName === 'already' ? '已发布' : '待发布更新',
  eligible: tableName !== 'already',
  reason: tableName === 'already' ? '没有待发布变更' : '',
}));
function host(): TableOperationService {
  return {
    assertReady: vi.fn(),
    read: vi.fn(async () => rows),
    preview: vi.fn(async () => ({ fingerprint: 'reviewed', sql: [] })),
    write: vi.fn(),
    accept: vi.fn(),
  };
}
afterEach(cleanup);

describe('TableOperationPanel', () => {
  it('selects the resource pending tables and preserves hidden selections when searching', async () => {
    const service = host();
    render(
      <TableOperationPanel
        operation="publish"
        resourceName="测试库"
        initialRows={rows}
        service={service}
        onClose={vi.fn()}
      />,
    );
    expect(screen.getByRole('button', { name: '预览变更（2）' })).toBeEnabled();
    expect(screen.getByRole('checkbox', { name: '选择表 already' })).toBeDisabled();
    fireEvent.change(screen.getByRole('textbox', { name: '搜索批量操作表' }), {
      target: { value: 'orders' },
    });
    fireEvent.click(screen.getByRole('checkbox', { name: '选择表 orders' }));
    expect(screen.getByRole('button', { name: '预览变更（1）' })).toBeEnabled();
    fireEvent.click(screen.getByRole('button', { name: '选择全部待发布表' }));
    fireEvent.click(screen.getByRole('button', { name: '预览变更（2）' }));
    await screen.findByRole('button', { name: '确认发布（2）' }, { timeout: 5000 });
    expect(service.preview).toHaveBeenCalledTimes(2);
    fireEvent.click(screen.getByRole('button', { name: '清空选择' }));
    expect(screen.queryByLabelText('发布 SQL 预览')).toBeNull();
    expect(screen.getByRole('button', { name: '预览变更（0）' })).toBeDisabled();
  });

  it('stops after one rejection, prevents duplicate submission, and retries only failures after preview', async () => {
    const service = host();
    const state = rows.map((r) => ({ ...r }));
    let rejectOutside = true;
    service.read = vi.fn(async () => state);
    service.write = vi.fn(async (row) => {
      if (row.key === 'outside' && rejectOutside)
        throw Object.assign(new Error('校验失败'), { status: 400 });
      Object.assign(state.find((r) => r.key === row.key)!, {
        eligible: false,
        status: '已发布',
        completed: true,
        reason: '没有待发布变更',
      });
      return {} as DatabaseSchemaBundle;
    });
    service.accept = vi.fn(() => state);
    render(
      <TableOperationPanel
        operation="publish"
        resourceName="测试库"
        initialRows={rows}
        service={service}
        onClose={vi.fn()}
      />,
    );
    fireEvent.click(screen.getByRole('button', { name: '预览变更（2）' }));
    const confirm = await screen.findByRole('button', { name: '确认发布（2）' }, { timeout: 5000 });
    fireEvent.click(confirm);
    fireEvent.click(confirm);
    await waitFor(() =>
      expect(screen.getByText('成功 1 · 跳过 0 · 失败 1 · 待核实 0')).toBeTruthy(),
    );
    expect(service.write).toHaveBeenCalledTimes(2);
    rejectOutside = false;
    fireEvent.click(screen.getByRole('button', { name: '仅重试失败项（1）' }));
    fireEvent.click(await screen.findByRole('button', { name: '确认发布（1）' }));
    await waitFor(() =>
      expect(screen.getByText('成功 2 · 跳过 0 · 失败 0 · 待核实 0')).toBeTruthy(),
    );
    expect(service.write).toHaveBeenCalledTimes(3);
    expect(service.write).toHaveBeenLastCalledWith(expect.objectContaining({ key: 'outside' }), {
      fingerprint: 'reviewed',
      sql: [],
    });
  });

  it('requires the reverse-engineering notice that preserves drafts and clears consent when selection changes', () => {
    render(
      <TableOperationPanel
        operation="sync"
        resourceName="测试库"
        initialRows={rows}
        service={host()}
        onClose={vi.fn()}
      />,
    );
    const confirm = screen.getByRole('button', { name: '确认反向工程（2）' });
    expect(confirm).toBeDisabled();
    fireEvent.click(
      screen.getByRole('checkbox', {
        name: '已了解：按物理结构更新元数据及正式基线，保留草稿正文',
      }),
    );
    expect(confirm).toBeEnabled();
    fireEvent.click(screen.getByRole('checkbox', { name: '选择表 orders' }));
    expect(screen.getByRole('button', { name: '确认反向工程（1）' })).toBeDisabled();
  });
});
