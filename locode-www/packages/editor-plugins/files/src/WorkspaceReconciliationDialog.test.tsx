import type { RemoteFileRecoveryPreview, RemoteFileRecoveryResult } from '@shenbi/editor-core';
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import React from 'react';
import { describe, expect, it, vi } from 'vitest';
import { WorkspaceReconciliationDialog } from './WorkspaceReconciliationDialog';

const preview: RemoteFileRecoveryPreview = {
  applicationId: 'app-a',
  applicationName: '审批系统',
  tenantId: '江苏省商务厅',
  revision: '7',
  generation: '9007199254740993',
  projectRevision: '4',
  parentId: null,
  directories: [{ id: 'folder-a', name: '资料', path: '/资料' }],
  items: [
    {
      identity: 'doc:1',
      fingerprint: 'f1',
      remoteId: '1',
      docType: 'tableDesign',
      name: '审批库',
      proposedName: '审批库 (2)',
      parentId: null,
      status: 'missing',
    },
    {
      identity: 'page:2',
      fingerprint: 'f2',
      remoteId: '2',
      docType: 'page',
      name: '审批页面',
      proposedName: '审批页面',
      parentId: 'folder-a',
      status: 'local-missing',
    },
    {
      identity: 'doc:3',
      fingerprint: 'f3',
      remoteId: '3',
      docType: 'document',
      name: '损坏文档',
      proposedName: '损坏文档',
      parentId: null,
      status: 'blocked',
      reason: '正文格式无法识别',
    },
    {
      identity: 'api:4',
      fingerprint: 'f4',
      remoteId: '4',
      docType: 'api',
      name: '已有接口',
      proposedName: '已有接口',
      parentId: null,
      status: 'registered',
    },
  ],
};
const complete: RemoteFileRecoveryResult = {
  revision: '8',
  items: [
    { identity: 'doc:1', status: 'recovered' },
    { identity: 'page:2', status: 'existing' },
  ],
  changedFileIds: ['1', '2'],
};

function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (error: unknown) => void;
  const promise = new Promise<T>((yes, no) => {
    resolve = yes;
    reject = no;
  });
  return { promise, resolve, reject };
}

describe('WorkspaceReconciliationDialog', () => {
  it('一致性模式显示动作与保护原因，完成后按真实动作汇总', async () => {
    const inspect = vi.fn().mockResolvedValue({
      ...preview,
      scope: 'consistency',
      items: [
        {
          ...preview.items[0],
          nodeId: 'node-db',
          action: 'remove-stale',
          reasonCode: 'remove-stale',
          reason: '后台已不存在',
        },
        { ...preview.items[1], nodeId: 'node-page', action: 'recycle' },
        { ...preview.items[2], reasonCode: 'protected', reason: '非活动标签正在生成，已跳过' },
      ],
    });
    const recover = vi.fn().mockResolvedValue({
      ...complete,
      changedFileIds: ['node-db'],
      items: [
        { identity: 'doc:1', nodeId: 'node-db', action: 'remove-stale', status: 'recovered' },
        { identity: 'page:2', status: 'skipped', message: '检查后开始编辑，已跳过' },
      ],
    });
    render(
      <WorkspaceReconciliationDialog
        open
        onInspectRemoteFiles={inspect}
        onRecoverRemoteFiles={recover}
        onClose={vi.fn()}
      />,
    );
    await screen.findByText('非活动标签正在生成，已跳过');
    expect(screen.getByText('后台已不存在')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: '修复选中项目（2）' }));
    await screen.findByText('检查后开始编辑，已跳过');
    expect(recover).toHaveBeenCalledWith(expect.objectContaining({ scope: 'consistency' }));
    expect(
      screen
        .getAllByRole('status')
        .some(
          (element) =>
            element.textContent?.includes('移除失效登记 1') &&
            element.textContent?.includes('未执行 1'),
        ),
    ).toBe(true);
  });

  it('后台省略根目录 parentId 时仍提交显式 null', async () => {
    const { parentId: _omittedRoot, ...wirePreview } = preview;
    const recover = vi.fn().mockResolvedValue(complete);
    render(
      <WorkspaceReconciliationDialog
        open
        workspaceId="app-a"
        onInspectRemoteFiles={vi.fn().mockResolvedValue(wirePreview)}
        onRecoverRemoteFiles={recover}
        onClose={vi.fn()}
      />,
    );
    await screen.findByText('审批库 (2)');
    fireEvent.click(screen.getByRole('button', { name: '修复选中项目（2）' }));
    await waitFor(() =>
      expect(recover).toHaveBeenCalledWith(
        expect.objectContaining({ parentId: null, previewRevision: '7' }),
      ),
    );
  });
  it('只在打开时检查，默认勾选漏登和本地缺失项目，并保留检查原因和拟定名称', async () => {
    const inspect = vi.fn().mockResolvedValue(preview);
    const recover = vi.fn().mockResolvedValue(complete);
    const props = {
      workspaceId: 'app-a',
      onInspectRemoteFiles: inspect,
      onRecoverRemoteFiles: recover,
      onClose: vi.fn(),
    };
    const view = render(<WorkspaceReconciliationDialog {...props} open={false} />);
    expect(inspect).not.toHaveBeenCalled();
    view.rerender(<WorkspaceReconciliationDialog {...props} open />);
    expect(await screen.findByText('审批库 (2)')).toBeInTheDocument();
    expect(screen.getByText('租户：江苏省商务厅 · 应用：审批系统')).toBeInTheDocument();
    expect(screen.getByLabelText('选择 审批库')).toBeChecked();
    expect(screen.getByLabelText('选择 审批页面')).toBeChecked();
    expect(screen.getByLabelText('选择 损坏文档')).toBeDisabled();
    expect(screen.getByLabelText('选择 损坏文档')).not.toBeChecked();
    expect(screen.getByText('正文格式无法识别')).toBeInTheDocument();
    expect(screen.queryByText('已有接口')).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: '修复选中项目（2）' }));
    await screen.findByText('成功 1 · 已存在 1 · 失败 0');
    expect(recover).toHaveBeenCalledExactlyOnceWith({
      previewRevision: '7',
      expectedGeneration: '9007199254740993',
      parentId: null,
      targets: [
        { identity: 'doc:1', fingerprint: 'f1' },
        { identity: 'page:2', fingerprint: 'f2' },
      ],
      idempotencyKey: expect.any(String),
    });
    expect(screen.getByRole('button', { name: '修复选中项目（2）' })).toBeDisabled();
  });

  it('选择目录后重新检查拟定名称，并仅提交勾选项目', async () => {
    const inspect = vi.fn().mockImplementation(async (parentId: string | null) => ({
      ...preview,
      parentId,
      items: preview.items.map((item) =>
        item.status === 'missing'
          ? { ...item, parentId, proposedName: parentId ? '审批库' : item.proposedName }
          : item,
      ),
    }));
    const recover = vi.fn().mockResolvedValue(complete);
    render(
      <WorkspaceReconciliationDialog
        open
        workspaceId="app-a"
        onInspectRemoteFiles={inspect}
        onRecoverRemoteFiles={recover}
        onClose={vi.fn()}
      />,
    );
    await screen.findByText('审批库 (2)');
    fireEvent.change(screen.getByRole('combobox', { name: '拟放置目录' }), {
      target: { value: 'folder-a' },
    });
    await screen.findByText('审批库');
    expect(inspect).toHaveBeenLastCalledWith('folder-a');
    fireEvent.click(screen.getByLabelText('选择 审批页面'));
    fireEvent.click(screen.getByRole('button', { name: '修复选中项目（1）' }));
    await waitFor(() =>
      expect(recover).toHaveBeenCalledWith(
        expect.objectContaining({
          parentId: 'folder-a',
          targets: [{ identity: 'doc:1', fingerprint: 'f1' }],
        }),
      ),
    );
  });

  it('检查失败与不支持明确报错，不能显示为空', async () => {
    const view = render(<WorkspaceReconciliationDialog open onClose={vi.fn()} />);
    expect(await screen.findByRole('alert')).toHaveTextContent('暂不支持检查目录与后台一致性');
    expect(screen.queryByText('目录与后台数据一致，未发现待修复项')).not.toBeInTheDocument();
    const inspect = vi.fn().mockRejectedValue(new Error('HTTP 403 无权限'));
    view.rerender(
      <WorkspaceReconciliationDialog open onInspectRemoteFiles={inspect} onClose={vi.fn()} />,
    );
    fireEvent.click(screen.getByRole('button', { name: '重新检查' }));
    await waitFor(() => expect(screen.getByRole('alert')).toHaveTextContent('HTTP 403 无权限'));
  });

  it('结果不确定时原样重试请求，保留同一幂等ID且阻止连续点击', async () => {
    const pending = deferred<RemoteFileRecoveryResult>();
    const recover = vi.fn().mockReturnValueOnce(pending.promise).mockResolvedValueOnce(complete);
    render(
      <WorkspaceReconciliationDialog
        open
        onInspectRemoteFiles={vi.fn().mockResolvedValue(preview)}
        onRecoverRemoteFiles={recover}
        onClose={vi.fn()}
      />,
    );
    const submit = await screen.findByRole('button', { name: '修复选中项目（2）' });
    fireEvent.click(submit);
    fireEvent.click(submit);
    expect(recover).toHaveBeenCalledTimes(1);
    await act(async () => pending.reject(new Error('请求超时')));
    const request = recover.mock.calls[0]![0];
    fireEvent.click(screen.getByRole('button', { name: '重试本次请求' }));
    await screen.findByText('成功 1 · 已存在 1 · 失败 0');
    expect(recover).toHaveBeenNthCalledWith(2, request);
  });

  it('部分成功与刷新失败保留逐项结果，未知项提供相同请求重试', async () => {
    const recover = vi.fn().mockResolvedValue({
      ...complete,
      items: [
        { identity: 'doc:1', status: 'recovered' },
        { identity: 'page:2', status: 'unknown', message: '回执待核对' },
      ],
      refreshError: '目录快照暂时不可用',
    });
    render(
      <WorkspaceReconciliationDialog
        open
        onInspectRemoteFiles={vi.fn().mockResolvedValue(preview)}
        onRecoverRemoteFiles={recover}
        onClose={vi.fn()}
      />,
    );
    fireEvent.click(await screen.findByRole('button', { name: '修复选中项目（2）' }));
    await screen.findByText('成功 1 · 已存在 0 · 失败 0 · 待确认 1');
    expect(screen.getByText('回执待核对')).toBeInTheDocument();
    expect(screen.getByRole('alert')).toHaveTextContent('目录快照暂时不可用');
    expect(screen.getByRole('button', { name: '重试本次请求' })).toBeEnabled();
  });

  it('关闭不取消已提交请求、也不重新打开；重新打开可查看已完成结果', async () => {
    const pending = deferred<RemoteFileRecoveryResult>();
    const inspect = vi.fn().mockResolvedValue(preview);
    const recover = vi.fn().mockReturnValue(pending.promise);
    const props = {
      workspaceId: 'app-a',
      onInspectRemoteFiles: inspect,
      onRecoverRemoteFiles: recover,
      onClose: vi.fn(),
    };
    const view = render(<WorkspaceReconciliationDialog {...props} open />);
    fireEvent.click(await screen.findByRole('button', { name: '修复选中项目（2）' }));
    expect(screen.getByText('请求已发出，关闭面板不会取消本次目录修复。')).toBeInTheDocument();
    view.rerender(<WorkspaceReconciliationDialog {...props} open={false} />);
    await act(async () => pending.resolve(complete));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    view.rerender(<WorkspaceReconciliationDialog {...props} open />);
    expect(screen.getByText('成功 1 · 已存在 1 · 失败 0')).toBeInTheDocument();
    expect(inspect).toHaveBeenCalledTimes(1);
  });

  it('切换工作区后忽略旧检查响应', async () => {
    const oldInspection = deferred<RemoteFileRecoveryPreview>();
    const inspectNew = vi.fn().mockResolvedValue({
      ...preview,
      applicationId: 'app-b',
      applicationName: '新应用',
      items: [],
    });
    const view = render(
      <WorkspaceReconciliationDialog
        open
        workspaceId="app-a"
        onInspectRemoteFiles={() => oldInspection.promise}
        onClose={vi.fn()}
      />,
    );
    view.rerender(
      <WorkspaceReconciliationDialog
        open
        workspaceId="app-b"
        onInspectRemoteFiles={inspectNew}
        onClose={vi.fn()}
      />,
    );
    await screen.findByText('目录与后台数据一致，未发现待修复项');
    await act(async () => oldInspection.resolve(preview));
    expect(within(screen.getByRole('dialog')).queryByText('审批库 (2)')).not.toBeInTheDocument();
    expect(screen.getByText(/应用：新应用/)).toBeInTheDocument();
  });

  it('切换工作区后旧提交完成不写入新面板，关闭检查后迟到结果不恢复面板', async () => {
    const pending = deferred<RemoteFileRecoveryResult>();
    const props = {
      onClose: vi.fn(),
      onInspectRemoteFiles: vi.fn().mockResolvedValue(preview),
      onRecoverRemoteFiles: vi.fn().mockReturnValue(pending.promise),
    };
    const view = render(<WorkspaceReconciliationDialog {...props} open workspaceId="app-a" />);
    fireEvent.click(await screen.findByRole('button', { name: '修复选中项目（2）' }));
    const secondCheck = deferred<RemoteFileRecoveryPreview>();
    const nextProps = {
      ...props,
      workspaceId: 'app-b',
      onInspectRemoteFiles: () => secondCheck.promise,
    };
    view.rerender(<WorkspaceReconciliationDialog {...nextProps} open />);
    await act(async () => pending.resolve(complete));
    expect(screen.queryByText('成功 1 · 已存在 1 · 失败 0')).not.toBeInTheDocument();
    view.rerender(<WorkspaceReconciliationDialog {...nextProps} open={false} />);
    await act(async () => secondCheck.resolve(preview));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(screen.queryByText('审批库 (2)')).not.toBeInTheDocument();
  });
});
