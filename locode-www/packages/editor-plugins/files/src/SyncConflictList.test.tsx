import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import React from 'react';
import { describe, expect, it, vi } from 'vitest';
import type { WorkspaceConflictRecord } from '@shenbi/editor-core';
import { SyncConflictList } from './SyncConflictList';

const conflicts = (count: number): WorkspaceConflictRecord[] =>
  Array.from({ length: count }, (_, i) => ({
    id: `conflict-${i}`,
    fileId: `node-${i}`,
    projectId: 'app',
    operationId: '',
    createdAt: i,
    fileName: '同名页面',
    filePath: `/业务${i}/同名页面.page.json`,
    reason: '文件版本已经变化',
  }));

describe('同步冲突管理', () => {
  it('按完整路径搜索同名文件，分页展示，全选跨页但筛选后清除旧选择', () => {
    render(<SyncConflictList tree={[]} conflicts={conflicts(24)} onResolve={vi.fn()} />);
    expect(screen.getAllByRole('article')).toHaveLength(10);
    expect(screen.getByText('本地路径：/业务0/同名页面.page.json')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('checkbox', { name: '全选筛选结果' }));
    expect(screen.getByText('已选 24 / 24 项')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: '下一页' }));
    expect(screen.getByRole('checkbox', { name: '选择 /业务10/同名页面.page.json' })).toBeChecked();
    fireEvent.change(screen.getByRole('searchbox'), { target: { value: '/业务23/' } });
    expect(screen.getAllByRole('article')).toHaveLength(1);
    expect(screen.getByText('已选 0 / 1 项')).toBeInTheDocument();
  });
  it('批量仅确认一次并串行处理，显示成功失败和跳过，不能重复提交', async () => {
    const entries = conflicts(3);
    entries[2]!.localContentMissing = true;
    let finish!: () => void;
    const resolve = vi
      .fn()
      .mockImplementationOnce(
        () =>
          new Promise<void>((r) => {
            finish = r;
          }),
      )
      .mockRejectedValueOnce(new Error('版本再次变化'));
    const confirm = vi.fn(async () => true);
    render(
      <SyncConflictList
        tree={[]}
        conflicts={entries}
        onResolve={resolve}
        confirmAction={confirm}
      />,
    );
    fireEvent.click(screen.getByRole('checkbox', { name: '全选筛选结果' }));
    fireEvent.click(screen.getByRole('button', { name: '批量保留本地' }));
    await waitFor(() => expect(resolve).toHaveBeenCalledTimes(1));
    expect(screen.getByRole('button', { name: '批量保留本地' })).toBeDisabled();
    expect(resolve).toHaveBeenCalledWith('conflict-0', 'keep-local', {
      confirmedFileIds: ['node-0', 'node-1', 'node-2'],
    });
    await act(async () => finish());
    await waitFor(() =>
      expect(screen.getByText(/成功 1 项，跳过 1 项，失败 1 项/)).toBeInTheDocument(),
    );
    expect(confirm).toHaveBeenCalledTimes(1);
    expect(resolve).toHaveBeenCalledTimes(2);
    expect(screen.getByText(/版本再次变化/)).toBeInTheDocument();
  });
  it('取消确认没有写入，旧身份副本不能混入批量', async () => {
    const entries = conflicts(2);
    entries[1]!.id = 'metadata-alias:old';
    const resolve = vi.fn();
    const confirm = vi.fn(async () => false);
    render(
      <SyncConflictList
        tree={[]}
        conflicts={entries}
        onResolve={resolve}
        confirmAction={confirm}
      />,
    );
    fireEvent.click(screen.getByRole('checkbox', { name: '全选筛选结果' }));
    expect(screen.getByText('已选 1 / 2 项')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: '批量接受远端' }));
    await waitFor(() => expect(confirm).toHaveBeenCalledTimes(1));
    expect(resolve).not.toHaveBeenCalled();
  });
  it('组件因工作区切换卸载后不再处理下一文件', async () => {
    let finish!: () => void;
    const resolve = vi.fn(
      () =>
        new Promise<void>((r) => {
          finish = r;
        }),
    );
    const view = render(
      <SyncConflictList
        tree={[]}
        conflicts={conflicts(2)}
        onResolve={resolve}
        confirmAction={async () => true}
      />,
    );
    fireEvent.click(screen.getByRole('checkbox', { name: '全选筛选结果' }));
    fireEvent.click(screen.getByRole('button', { name: '批量接受远端' }));
    await waitFor(() => expect(resolve).toHaveBeenCalledTimes(1));
    view.unmount();
    await act(async () => finish());
    expect(resolve).toHaveBeenCalledTimes(1);
  });
  it('显示远端路径和缺失路径的节点身份，不加载正文', () => {
    const entries = conflicts(2);
    entries[0]!.remoteFileId = 'remote-node';
    entries[0]!.remoteFilePath = '/远端/同名页面.page.json';
    delete entries[1]!.filePath;
    render(<SyncConflictList tree={[]} conflicts={entries} />);
    expect(screen.getByText('远端路径：/远端/同名页面.page.json')).toBeInTheDocument();
    expect(screen.getByText('本地路径：路径暂不可用（节点 node-1）')).toBeInTheDocument();
  });
});
