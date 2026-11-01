import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import type {
  FileContent,
  FSNodeMetadata,
  VirtualFileSystemAdapter,
  WorkspaceSyncRecoveryBackup,
} from '@shenbi/editor-core';
import { WorkspaceRecoveryPanel } from './WorkspaceRecoveryPanel';

beforeEach(() => {
  const computedStyle = window.getComputedStyle;
  vi.spyOn(window, 'getComputedStyle').mockImplementation((element) => computedStyle(element));
  vi.stubGlobal(
    'matchMedia',
    vi.fn(() => ({ matches: false, addListener() {}, removeListener() {} })),
  );
  vi.stubGlobal(
    'ResizeObserver',
    class {
      observe() {}
      unobserve() {}
      disconnect() {}
    },
  );
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});
const backupNode: FSNodeMetadata = {
  id: 'api',
  name: 'api',
  type: 'file',
  docType: 'api',
  path: '/api.api.json',
  parentId: null,
  createdAt: 1,
  updatedAt: 1,
};
function fixture() {
  const remoteRevisions = {
    api: { exists: true, nodeRevision: 'n1', contentRevision: 'r1' },
    page: { exists: true },
  };
  const vfs = {
    getSyncDetails: vi.fn(async () => ({
      summary: {
        mode: 'v2',
        revision: '1',
        failed: 1,
        pending: 1,
        syncing: 0,
        conflicts: 0,
        online: true,
        blocked: { code: 'validation', message: '接口参数错误', fileIds: ['api'] },
      },
      operations: [],
      conflicts: [],
    })),
    getNode: vi.fn(async (_p: string, id: string) => ({
      ...backupNode,
      id,
      name: id === 'api' ? '阻塞接口' : '业务页面',
    })),
    inspectSyncRecovery: vi.fn(
      async (_projectId: string, fileId: string, options?: { localOnly?: boolean }) => {
        void options;
        return {
          fileId,
          affectedFileIds: ['api', 'page'],
          expectedLocalRevisions: { api: 1, page: 2 },
          remoteRevisions,
          restore: { allowed: true, reason: '远端目录和正文已核验' },
          deletion: { allowed: false, reason: '文件仍在远端目录中，不能清理' },
          localVersion: { available: true, updatedAt: 1000 },
          remoteVersion: { available: true, updatedAt: 2000 },
          localContent: { text: 'persisted-local' },
          localContents: { api: { text: 'persisted-local' }, page: { text: 'persisted-local' } },
          remoteContent: { text: 'server-version' },
          conflicts: [],
          unknownOperationIds: [],
        };
      },
    ),
    readFile: vi.fn(async () => ({ text: 'persisted-local' })),
    readRemoteFile: vi.fn(async () => ({ text: 'server-version' })),
    listSyncRecoveryBackups: vi.fn(async () => [
      {
        id: 'backup',
        createdAt: 1,
        resolution: 'accept-remote',
        files: [
          {
            fileId: 'api',
            node: backupNode,
            local: { text: 'backup-local' },
            remote: { text: 'backup-remote' },
          },
        ],
      },
    ]),
    restoreSyncRecoveryBackup: vi.fn(async () => {}),
  };
  const props = {
    open: true,
    projectId: 'project',
    fileId: 'api',
    vfs: vfs as unknown as VirtualFileSystemAdapter,
    getWorkingContent: () => ({ text: 'unsaved-editor' }),
    onResolve: vi.fn(async () => true),
    onRetry: vi.fn(async () => {}),
    onClose: vi.fn(),
    onChanged: vi.fn(),
  };
  return { vfs, props, remoteRevisions };
}

it.each([
  ['使用服务器内容', 'accept-remote'],
  ['保留本地并覆盖', 'keep-local'],
] as const)(
  'save conflicts apply the explicit choice %s with the inspected revisions',
  async (label, resolution) => {
    const f = fixture();
    render(<WorkspaceRecoveryPanel {...f.props} mode="save-conflict" />);
    await waitFor(() => expect(screen.getByRole('button', { name: label })).toBeEnabled());
    expect(screen.getByText('阻塞接口')).toBeInTheDocument();
    expect(screen.queryByRole('combobox')).not.toBeInTheDocument();
    expect(f.vfs.getSyncDetails).not.toHaveBeenCalled();
    expect(f.vfs.listSyncRecoveryBackups).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: label }));
    await waitFor(() => expect(f.props.onClose).toHaveBeenCalledOnce());
    expect(f.props.onResolve).toHaveBeenCalledExactlyOnceWith(
      'api',
      resolution,
      undefined,
      f.remoteRevisions,
      expect.objectContaining({ fileId: 'api', expectedLocalRevisions: { api: 1, page: 2 } }),
    );
  },
);

it('save-conflict overlay and cancellation do not resolve or discard the working copy', async () => {
  const f = fixture();
  render(<WorkspaceRecoveryPanel {...f.props} mode="save-conflict" />);
  await waitFor(() => expect(screen.getByRole('button', { name: '使用服务器内容' })).toBeEnabled());
  fireEvent.mouseDown(document.querySelector('.ant-modal-wrap')!);
  fireEvent.click(document.querySelector('.ant-modal-wrap')!);
  expect(f.props.onClose).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole('button', { name: '暂不处理' }));
  expect(f.props.onClose).toHaveBeenCalledOnce();
  expect(f.props.onResolve).not.toHaveBeenCalled();
  expect(f.props.getWorkingContent()).toEqual({ text: 'unsaved-editor' });
});

it('a changed remote retains the conflict dialog and requires a fresh comparison before another choice', async () => {
  const f = fixture();
  f.props.onResolve.mockRejectedValueOnce(new Error('服务器内容再次变化'));
  render(<WorkspaceRecoveryPanel {...f.props} mode="save-conflict" />);
  await waitFor(() => expect(screen.getByRole('button', { name: '保留本地并覆盖' })).toBeEnabled());
  fireEvent.click(screen.getByRole('button', { name: '保留本地并覆盖' }));
  await screen.findByText('服务器内容再次变化');
  expect(f.props.onClose).not.toHaveBeenCalled();
  expect(screen.getByRole('button', { name: '保留本地并覆盖' })).toBeDisabled();
  const nextRevisions = {
    ...f.remoteRevisions,
    api: { exists: true, nodeRevision: 'n2', contentRevision: 'r2' },
  };
  const preview = await f.vfs.inspectSyncRecovery('project', 'api');
  f.vfs.inspectSyncRecovery.mockResolvedValue({ ...preview, remoteRevisions: nextRevisions });
  fireEvent.click(screen.getByRole('button', { name: '刷新状态和比较' }));
  await waitFor(() => expect(screen.getByRole('button', { name: '使用服务器内容' })).toBeEnabled());
  fireEvent.click(screen.getByRole('button', { name: '使用服务器内容' }));
  await waitFor(() => expect(f.props.onClose).toHaveBeenCalledOnce());
  expect(f.props.onResolve).toHaveBeenLastCalledWith(
    'api',
    'accept-remote',
    undefined,
    nextRevisions,
    expect.objectContaining({ remoteRevisions: nextRevisions }),
  );
});

it('save-conflict inspection failures offer refresh and retain unsaved content for export', async () => {
  const f = fixture();
  f.vfs.inspectSyncRecovery.mockRejectedValueOnce(new Error('暂时无法读取服务器'));
  render(<WorkspaceRecoveryPanel {...f.props} mode="save-conflict" />);
  await screen.findByText('暂时无法读取服务器');
  expect(screen.getByRole('button', { name: '使用服务器内容' })).toBeDisabled();
  expect(screen.getByRole('button', { name: '导出本地副本' })).toBeEnabled();
  fireEvent.click(screen.getByRole('button', { name: '刷新状态和比较' }));
  await waitFor(() => expect(screen.getByRole('button', { name: '使用服务器内容' })).toBeEnabled());
  expect(f.props.onResolve).not.toHaveBeenCalled();
});

it('reports an applied local resolution with its actual synchronization failure and permits a fresh choice', async () => {
  const f = fixture();
  f.props.onResolve.mockRejectedValueOnce(
    Object.assign(new Error('服务器暂时离线，所选本地内容尚未同步'), {
      code: 'WORKSPACE_RECOVERY_PENDING',
      applied: true,
    }),
  );
  render(<WorkspaceRecoveryPanel {...f.props} mode="save-conflict" />);
  await waitFor(() => expect(screen.getByRole('button', { name: '保留本地并覆盖' })).toBeEnabled());
  fireEvent.click(screen.getByRole('button', { name: '保留本地并覆盖' }));
  await screen.findByText('服务器暂时离线，所选本地内容尚未同步');
  expect(screen.getByText('本地更改已应用，远端同步结果仍需核对。')).toBeInTheDocument();
  expect(
    screen.queryByText('本地修改仍保留。请刷新状态与比较后重新选择。'),
  ).not.toBeInTheDocument();
  expect(f.props.onClose).not.toHaveBeenCalled();
  expect(f.props.onResolve).toHaveBeenCalledOnce();
  fireEvent.click(screen.getByRole('button', { name: '刷新状态和比较' }));
  await waitFor(() => expect(screen.getByRole('button', { name: '使用服务器内容' })).toBeEnabled());
  fireEvent.click(screen.getByRole('button', { name: '使用服务器内容' }));
  await waitFor(() => expect(f.props.onClose).toHaveBeenCalledOnce());
});

it('remote inspection failure still permits export of a pending local body without dirty editor state', async () => {
  const f = fixture();
  f.vfs.inspectSyncRecovery.mockRejectedValueOnce(new Error('服务器暂时离线'));
  render(
    <WorkspaceRecoveryPanel
      {...f.props}
      mode="save-conflict"
      getWorkingContent={() => undefined}
    />,
  );
  await screen.findByText('服务器暂时离线');
  await waitFor(() => expect(screen.getByRole('button', { name: '导出本地副本' })).toBeEnabled());
  expect(f.props.onResolve).not.toHaveBeenCalled();
});

it('save-conflict resolution is deduplicated and late completion cannot close a different file', async () => {
  const f = fixture();
  let finish!: (value: boolean) => void;
  f.props.onResolve.mockImplementation(
    () =>
      new Promise<boolean>((resolve) => {
        finish = resolve;
      }),
  );
  const rendered = render(<WorkspaceRecoveryPanel {...f.props} mode="save-conflict" />);
  await waitFor(() => expect(screen.getByRole('button', { name: '保留本地并覆盖' })).toBeEnabled());
  fireEvent.click(screen.getByRole('button', { name: '保留本地并覆盖' }));
  fireEvent.click(screen.getByRole('button', { name: '保留本地并覆盖' }));
  expect(f.props.onResolve).toHaveBeenCalledOnce();
  rendered.rerender(
    <WorkspaceRecoveryPanel
      {...f.props}
      mode="save-conflict"
      projectId="other-project"
      fileId="page"
    />,
  );
  await screen.findByText('业务页面');
  await act(async () => finish(true));
  expect(f.props.onClose).not.toHaveBeenCalled();
});

function workspaceRebuildFixture() {
  const f = fixture();
  f.vfs.getSyncDetails.mockResolvedValue({
    summary: {
      mode: 'v2',
      revision: '1',
      failed: 0,
      pending: 0,
      syncing: 0,
      conflicts: 1,
      online: true,
      blocked: {
        code: 'PROJECT_GENERATION_REQUIRED',
        message: '本地项目代数缺失，需保留本地内容后重新载入。',
      },
    },
    operations: [],
    conflicts: [],
  } as never);
  const recoverWorkspace = vi.fn(
    async (
      _projectId: string,
      options: {
        source: 'local' | 'remote';
        fileIds?: string[];
        localContents?: Record<string, FileContent>;
        beforeApply?: () => void;
        signal?: AbortSignal;
      },
    ) => {
      options.beforeApply?.();
      return { id: 'generation-backup', createdAt: 1, resolution: 'accept-remote', files: [] };
    },
  );
  const listTree = vi.fn(async () => [
    { id: 'api', type: 'file', name: '阻塞接口', docType: 'api' },
    { id: 'page', type: 'file', name: '未显示的页面', docType: 'page' },
    { id: 'clean', type: 'file', name: '已保存页面', docType: 'page' },
  ]);
  const vfs = { ...f.vfs, listTree, recoverWorkspace };
  const working: Record<string, FileContent> = {
    api: { text: 'unsaved-editor' },
    page: '',
  };
  const onReload = vi.fn();
  return {
    ...f,
    vfs,
    working,
    onReload,
    props: {
      ...f.props,
      vfs: vfs as unknown as VirtualFileSystemAdapter,
      getWorkingContent: (id: string) => working[id],
      onReload,
    },
  };
}

async function expandBatchSelection() {
  const summary = await screen.findByText(/^批量选择文件（\d+）$/);
  const disclosure = summary.closest('details')!;
  if (!disclosure.open) fireEvent.click(summary);
  return disclosure;
}

it('shows missing and empty versions with honest update times and byte sizes', async () => {
  const f = fixture();
  f.vfs.inspectSyncRecovery.mockResolvedValue({
    ...(await f.vfs.inspectSyncRecovery('project', 'api')),
    localVersion: { available: false, updatedAt: 1000, reason: '本地没有缓存正文' },
    localContent: undefined,
    remoteVersion: { available: true, updatedAt: 2000 },
    remoteContent: '',
  } as never);
  render(<WorkspaceRecoveryPanel {...f.props} getWorkingContent={() => undefined} />);
  await screen.findByText('正文为空（0 字节）');
  expect(screen.getByText('UTF-8 序列化大小：0 B')).toBeInTheDocument();
  expect(screen.getByText('UTF-8 序列化大小：未知')).toBeInTheDocument();
  expect(screen.getByText('本地没有缓存正文')).toBeInTheDocument();
  expect(screen.getByText(`最后更新：${new Date(1000).toLocaleString()}`)).toBeInTheDocument();
  expect(f.vfs.readFile).not.toHaveBeenCalled();
  expect(screen.getByRole('button', { name: '保留本地并同步' })).toBeDisabled();
  expect(screen.getByRole('button', { name: '从远端恢复' })).toBeEnabled();
});

it('retains the local choice and explains unreadable remote content', async () => {
  const f = fixture();
  f.vfs.inspectSyncRecovery.mockResolvedValue({
    ...(await f.vfs.inspectSyncRecovery('project', 'api')),
    remoteContent: undefined,
    remoteVersion: { available: false, reason: '远端正文读取失败：HTTP 503' },
  } as never);
  render(<WorkspaceRecoveryPanel {...f.props} />);
  await screen.findByText('远端正文读取失败：HTTP 503');
  expect(screen.getByText('最后更新：未保存编辑，时间未知')).toBeInTheDocument();
  expect(screen.getByRole('button', { name: '接受远端' })).toBeDisabled();
  expect(screen.getByRole('button', { name: '保留本地并同步' })).toBeEnabled();
});

it('keeps batch file selection collapsed while individual selection and rebuild choices remain visible', async () => {
  const f = workspaceRebuildFixture();
  render(
    <WorkspaceRecoveryPanel
      {...f.props}
      onResolveBatch={vi.fn(async () => ({
        resolvedFileIds: [],
        skipped: [],
        failed: [],
      }))}
    />,
  );
  const summary = await screen.findByText('批量选择文件（3）');
  expect(summary.closest('details')).not.toHaveAttribute('open');
  await waitFor(() => expect(screen.getByRole('combobox').closest('.ant-select')).toBeVisible());
  expect(screen.getByRole('combobox').closest('details')).toBeNull();
  expect(screen.getByRole('button', { name: '采用当前远端重新载入' })).toBeVisible();
  expect(await screen.findByRole('button', { name: '以本地副本继续（1 项）' })).toBeVisible();
  const disclosure = await expandBatchSelection();
  expect(disclosure).toHaveAttribute('open');
  expect(screen.getByText('全选文件')).toBeVisible();
});

it('disables both batch choices for a mixed selection and explains each verified eligibility', async () => {
  const f = fixture();
  f.vfs.getSyncDetails.mockResolvedValue({
    ...(await f.vfs.getSyncDetails()),
    fileIssues: ['api', 'page'].map((fileId) => ({ fileId, localContentAvailable: false })),
  } as never);
  f.vfs.inspectSyncRecovery.mockImplementation(
    async (_projectId, id) =>
      ({
        fileId: id,
        affectedFileIds: [id],
        expectedLocalRevisions: { [id]: 1 },
        remoteRevisions: { [id]: { exists: id === 'api' } },
        unknownOperationIds: [],
        conflicts: [],
        restore: {
          allowed: id === 'api',
          reason: id === 'api' ? '正文可读' : '远端目录已无此文件',
        },
        deletion: {
          allowed: id === 'page',
          reason: id === 'page' ? '目录缺失已核验' : '仍在远端目录',
        },
      }) as never,
  );
  const onResolveBatch = vi.fn(async () => ({ resolvedFileIds: [], skipped: [], failed: [] }));
  render(
    <WorkspaceRecoveryPanel
      {...f.props}
      getWorkingContent={() => undefined}
      onResolveBatch={onResolveBatch}
    />,
  );
  await expandBatchSelection();
  fireEvent.click(await screen.findByRole('checkbox', { name: '全选文件' }));
  await screen.findByText(/可从远端恢复 1\/2 项/);
  expect(screen.getByText(/可清理残留 1\/2 项/)).toBeInTheDocument();
  expect(screen.getByRole('button', { name: '从远端恢复所选' })).toBeDisabled();
  expect(screen.getByRole('button', { name: '清理所选残留记录' })).toBeDisabled();
  expect(onResolveBatch).not.toHaveBeenCalled();
});

it('refuses remote recovery and cleanup while their eligibility is unknown', async () => {
  const f = fixture();
  const inspected = await f.vfs.inspectSyncRecovery('project', 'api');
  f.vfs.inspectSyncRecovery.mockResolvedValue({
    ...inspected,
    restore: undefined,
    deletion: undefined,
  } as never);
  const onResolveBatch = vi.fn(async () => ({ resolvedFileIds: [], skipped: [], failed: [] }));
  render(
    <WorkspaceRecoveryPanel
      {...f.props}
      getWorkingContent={() => undefined}
      onResolveBatch={onResolveBatch}
    />,
  );
  await screen.findByText(/尚未确认远端文件和正文可用/);
  expect(screen.getByRole('button', { name: '接受远端' })).toBeDisabled();
  await expandBatchSelection();
  fireEvent.click(screen.getByRole('checkbox', { name: '全选文件' }));
  expect(screen.getByRole('button', { name: '从远端恢复所选' })).toBeDisabled();
  expect(screen.getByRole('button', { name: '清理所选残留记录' })).toBeDisabled();
});

it('backs up all unsaved working copies including empty text before reloading a generation-blocked project', async () => {
  const f = workspaceRebuildFixture();
  render(<WorkspaceRecoveryPanel {...f.props} />);
  fireEvent.click(await screen.findByRole('button', { name: '采用当前远端重新载入' }));
  await waitFor(() => expect(f.onReload).toHaveBeenCalledOnce());
  expect(f.vfs.recoverWorkspace).toHaveBeenCalledOnce();
  const [projectId, options] = f.vfs.recoverWorkspace.mock.calls[0]!;
  expect(projectId).toBe('project');
  expect(options.source).toBe('remote');
  expect(options.fileIds).toBeUndefined();
  expect(options.localContents).toEqual({ api: { text: 'unsaved-editor' }, page: '' });
  expect(options.localContents!.api).not.toBe(f.working.api);
  expect(f.props.onResolve).not.toHaveBeenCalled();
  expect(f.props.onRetry).not.toHaveBeenCalled();
});

it('awaits the committed backup reload handoff and displays a host cleanup failure', async () => {
  const f = workspaceRebuildFixture();
  const onReload = vi.fn(async (backup: WorkspaceSyncRecoveryBackup) => {
    expect(backup.id).toBe('generation-backup');
    await Promise.resolve();
    throw new Error('working changed after backup');
  });
  render(<WorkspaceRecoveryPanel {...f.props} onReload={onReload} />);
  fireEvent.click(await screen.findByRole('button', { name: '采用当前远端重新载入' }));
  await screen.findByText('working changed after backup');
  expect(screen.getByText(/未完成步骤：恢复后重新载入编辑器/)).toBeInTheDocument();
  expect(screen.getByText(/备份和缓存替换已经完成/)).toBeInTheDocument();
  expect(onReload).toHaveBeenCalledOnce();
  expect(f.vfs.recoverWorkspace).toHaveBeenCalledOnce();
  expect(f.working).toEqual({ api: { text: 'unsaved-editor' }, page: '' });
});

it('keeps the applied recovery result when an older inspection fails after reload was rejected', async () => {
  const f = workspaceRebuildFixture();
  const ordinaryInspect = f.vfs.inspectSyncRecovery.getMockImplementation()!;
  let rejectInspection!: (cause: Error) => void;
  const waiting = new Promise<never>((_resolve, reject) => {
    rejectInspection = reject;
  });
  f.vfs.inspectSyncRecovery.mockImplementation((project, id, options) =>
    options?.localOnly ? ordinaryInspect(project, id, options) : waiting,
  );
  const onReload = vi.fn(async () => {
    throw new Error('reload retained a newer edit');
  });
  render(<WorkspaceRecoveryPanel {...f.props} onReload={onReload} />);
  await waitFor(() => expect(f.vfs.inspectSyncRecovery).toHaveBeenCalled());
  fireEvent.click(await screen.findByRole('button', { name: '采用当前远端重新载入' }));
  await screen.findByText('reload retained a newer edit');
  await act(async () => {
    rejectInspection(new Error('late inspection failed'));
    await waiting.catch(() => undefined);
  });
  expect(screen.getByText('reload retained a newer edit')).toBeInTheDocument();
  expect(screen.getByText(/备份和缓存替换已经完成/)).toBeInTheDocument();
  expect(screen.queryByText('late inspection failed')).not.toBeInTheDocument();
  expect(screen.queryByText('本次操作未修改工作区内容。')).not.toBeInTheDocument();
  expect(f.vfs.recoverWorkspace).toHaveBeenCalledOnce();
});

it('includes hidden dirty sessions in the complete fallback backup', async () => {
  const f = workspaceRebuildFixture();
  f.working.hidden = { text: 'inactive-session-without-a-tree-node' };
  render(<WorkspaceRecoveryPanel {...f.props} getWorkingFileIds={() => Object.keys(f.working)} />);
  fireEvent.click(await screen.findByRole('button', { name: '采用当前远端重新载入' }));
  await waitFor(() => expect(f.onReload).toHaveBeenCalledOnce());
  expect(f.vfs.recoverWorkspace).toHaveBeenCalledWith(
    'project',
    expect.objectContaining({
      source: 'remote',
      localContents: {
        api: { text: 'unsaved-editor' },
        page: '',
        hidden: { text: 'inactive-session-without-a-tree-node' },
      },
    }),
  );
});

it('refuses fallback when a new hidden dirty session appears after its working snapshots were captured', async () => {
  const f = workspaceRebuildFixture();
  f.vfs.recoverWorkspace.mockImplementation(async (_projectId, options) => {
    f.working.hidden = { text: 'new-hidden-editor' };
    options.beforeApply?.();
    return { id: 'unused', createdAt: 1, resolution: 'accept-remote', files: [] };
  });
  render(<WorkspaceRecoveryPanel {...f.props} getWorkingFileIds={() => Object.keys(f.working)} />);
  fireEvent.click(await screen.findByRole('button', { name: '采用当前远端重新载入' }));
  await screen.findByText('恢复期间未保存编辑发生变化，请重新检查后再恢复。');
  expect(f.onReload).not.toHaveBeenCalled();
  expect(f.working.hidden).toEqual({ text: 'new-hidden-editor' });
});

it('allows an explicit local fallback through a general sync gate while ordinary recovery is blocked', async () => {
  const f = workspaceRebuildFixture();
  f.vfs.getSyncDetails.mockResolvedValue({
    ...(await f.vfs.getSyncDetails()),
    summary: {
      ...(await f.vfs.getSyncDetails()).summary,
      blocked: { code: 'WORKSPACE_BOOTSTRAP_FAILED', message: '同步初始化受阻' },
    },
  } as never);
  f.vfs.inspectSyncRecovery.mockResolvedValue({
    ...(await f.vfs.inspectSyncRecovery('project', 'api')),
    unknownOperationIds: ['old-request'],
    restore: { allowed: false, reason: '普通同步入口受门禁保护' },
  } as never);
  render(<WorkspaceRecoveryPanel {...f.props} />);
  await screen.findByText('本次涉及：阻塞接口、业务页面');
  expect(screen.getByRole('button', { name: '保留本地并同步' })).toBeDisabled();
  expect(screen.getByRole('button', { name: '接受远端' })).toBeDisabled();
  fireEvent.click(screen.getByRole('button', { name: '以本地副本继续（1 项）' }));
  await waitFor(() => expect(f.onReload).toHaveBeenCalledOnce());
  expect(f.vfs.recoverWorkspace).toHaveBeenCalledWith(
    'project',
    expect.objectContaining({
      source: 'local',
      fileIds: ['api'],
      localContents: { api: { text: 'unsaved-editor' }, page: '' },
    }),
  );
});

it('keeps the remote fallback available without a readable local body or ordinary recovery eligibility', async () => {
  const f = workspaceRebuildFixture();
  f.vfs.inspectSyncRecovery.mockResolvedValue({
    ...(await f.vfs.inspectSyncRecovery('project', 'api')),
    localVersion: { available: false, reason: '没有本地正文' },
    remoteVersion: { available: false, reason: '远端正文尚未核验' },
    localContent: undefined,
    remoteContent: undefined,
    restore: { allowed: false, reason: '普通同步入口受门禁保护' },
  } as never);
  render(<WorkspaceRecoveryPanel {...f.props} getWorkingContent={() => undefined} />);
  await screen.findByText('没有本地正文');
  expect(screen.getByRole('button', { name: '以本地副本继续（0 项）' })).toBeDisabled();
  expect(screen.getByRole('button', { name: '从远端恢复' })).toBeDisabled();
  fireEvent.click(screen.getByRole('button', { name: '采用当前远端重新载入' }));
  await waitFor(() => expect(f.onReload).toHaveBeenCalledOnce());
  expect(f.vfs.recoverWorkspace).toHaveBeenCalledWith(
    'project',
    expect.objectContaining({
      source: 'remote',
      localContents: {},
    }),
  );
});

it('keeps displayed local content exportable if remote fallback verification fails', async () => {
  const f = workspaceRebuildFixture();
  f.vfs.recoverWorkspace.mockRejectedValue(new Error('远端目录暂不可达'));
  render(<WorkspaceRecoveryPanel {...f.props} />);
  await screen.findByText('本次涉及：阻塞接口、业务页面');
  fireEvent.click(screen.getByRole('button', { name: '采用当前远端重新载入' }));
  await screen.findByText('远端目录暂不可达');
  expect(screen.getByRole('button', { name: '导出本地副本' })).toBeEnabled();
  expect(f.onReload).not.toHaveBeenCalled();
});

it.each(['close', 'project-change', 'unmount'] as const)(
  'aborts the active workspace fallback on %s without reloading or losing working content',
  async (action) => {
    const f = workspaceRebuildFixture();
    let signal: AbortSignal | undefined;
    f.vfs.recoverWorkspace.mockImplementation(async (_projectId, options) => {
      signal = options.signal;
      return new Promise((_resolve, reject) => {
        signal?.addEventListener('abort', () => reject(signal!.reason), { once: true });
      });
    });
    const view = render(<WorkspaceRecoveryPanel {...f.props} />);
    fireEvent.click(await screen.findByRole('button', { name: '采用当前远端重新载入' }));
    await waitFor(() => expect(f.vfs.recoverWorkspace).toHaveBeenCalledOnce());
    if (action === 'close') {
      fireEvent.click(screen.getByRole('button', { name: 'Close' }));
      expect(f.props.onClose).toHaveBeenCalledOnce();
    } else if (action === 'project-change') {
      view.rerender(<WorkspaceRecoveryPanel {...f.props} projectId="another-project" />);
    } else view.unmount();
    await waitFor(() => expect(signal?.aborted).toBe(true));
    expect(f.onReload).not.toHaveBeenCalled();
    expect(f.working).toEqual({ api: { text: 'unsaved-editor' }, page: '' });
  },
);

it.each(['existing', 'previously-clean'] as const)(
  'preserves the editor and prevents reload when %s working content changes during recovery',
  async (changed) => {
    const f = workspaceRebuildFixture();
    f.vfs.recoverWorkspace.mockImplementation(async (_projectId, options) => {
      if (changed === 'existing') f.working.api = { text: 'newer-unsaved-edit' };
      else f.working.clean = { text: 'new-dirty-editor' };
      options.beforeApply?.();
      return { id: 'unused', createdAt: 1, resolution: 'accept-remote', files: [] };
    });
    render(<WorkspaceRecoveryPanel {...f.props} />);
    fireEvent.click(await screen.findByRole('button', { name: '采用当前远端重新载入' }));
    await screen.findByText('恢复期间未保存编辑发生变化，请重新检查后再恢复。');
    expect(f.onReload).not.toHaveBeenCalled();
    expect(f.working[changed === 'existing' ? 'api' : 'clean']).toEqual({
      text: changed === 'existing' ? 'newer-unsaved-edit' : 'new-dirty-editor',
    });
  },
);

it('keeps the project open when the generation recovery backup fails', async () => {
  const f = workspaceRebuildFixture();
  f.vfs.recoverWorkspace.mockRejectedValue(new Error('备份写入失败'));
  render(<WorkspaceRecoveryPanel {...f.props} />);
  fireEvent.click(await screen.findByRole('button', { name: '采用当前远端重新载入' }));
  await screen.findByText('备份写入失败');
  expect(f.onReload).not.toHaveBeenCalled();
  expect(f.working.api).toEqual({ text: 'unsaved-editor' });
});

it('offers both rebuild choices from a hidden working file when status fails and remote inspection is pending', async () => {
  const f = workspaceRebuildFixture();
  f.vfs.getSyncDetails.mockRejectedValue(new Error('同步状态读取失败'));
  f.vfs.listTree.mockResolvedValue([]);
  const preview = await f.vfs.inspectSyncRecovery('project', 'hidden');
  f.vfs.inspectSyncRecovery.mockImplementation(async (_project, id, options) => {
    if (!options?.localOnly) return new Promise<never>(() => {});
    return {
      ...preview,
      fileId: id,
      localContent: undefined,
      remoteContent: undefined,
      remoteVersion: undefined,
      restore: undefined,
      deletion: undefined,
    } as never;
  });
  const working = { text: 'hidden unsaved body' };
  render(
    <WorkspaceRecoveryPanel
      {...f.props}
      fileId={undefined}
      getWorkingFileIds={() => ['hidden']}
      getWorkingContent={(id) => (id === 'hidden' ? working : undefined)}
    />,
  );
  await screen.findByText('同步状态读取失败');
  const keepLocal = await screen.findByRole('button', { name: '以本地副本继续（1 项）' });
  expect(keepLocal).toBeEnabled();
  expect(screen.getByRole('button', { name: '采用当前远端重新载入' })).toBeEnabled();
  expect(screen.getByRole('button', { name: '接受远端' })).toBeDisabled();
  expect(screen.getByText(/hidden unsaved body/)).toBeInTheDocument();
  fireEvent.click(keepLocal);
  await waitFor(() => expect(f.onReload).toHaveBeenCalledOnce());
  expect(f.vfs.recoverWorkspace).toHaveBeenCalledWith(
    'project',
    expect.objectContaining({
      source: 'local',
      fileIds: ['hidden'],
      localContents: { hidden: working },
    }),
  );
});

it('excludes local dictionary files from workspace rebuild candidates using the shared file contract', async () => {
  const f = workspaceRebuildFixture();
  f.vfs.getSyncDetails.mockRejectedValue(new Error('同步状态读取失败'));
  f.vfs.listTree.mockResolvedValue([
    { id: 'dict', type: 'file', name: '仅本机字典', docType: 'dict' },
    { id: 'api', type: 'file', name: '阻塞接口', docType: 'api' },
  ]);
  render(<WorkspaceRecoveryPanel {...f.props} fileId={undefined} />);
  await screen.findByRole('button', { name: '以本地副本继续（1 项）' });
  expect(f.vfs.inspectSyncRecovery).toHaveBeenCalledWith('project', 'api', { localOnly: true });
  expect(f.vfs.inspectSyncRecovery.mock.calls.some(([, id]) => id === 'dict')).toBe(false);
});

it('excludes a hidden dirty dictionary from new draft candidates while archiving its working contents', async () => {
  const f = workspaceRebuildFixture();
  f.vfs.getSyncDetails.mockRejectedValue(new Error('同步状态读取失败'));
  f.vfs.listTree.mockResolvedValue([]);
  f.vfs.getNode.mockImplementation(
    async (_project, id) =>
      ({
        ...backupNode,
        id,
        name: id,
        docType: id === 'dict' ? 'dict' : 'api',
      }) as never,
  );
  const working: Record<string, FileContent> = { dict: '', hidden: { text: 'unsaved API' } };
  render(
    <WorkspaceRecoveryPanel
      {...f.props}
      fileId={undefined}
      getWorkingFileIds={() => Object.keys(working)}
      getWorkingContent={(id) => working[id]}
    />,
  );
  fireEvent.click(
    await screen.findByRole('button', { name: '以本地副本继续（1 项）' }, { timeout: 10000 }),
  );
  await waitFor(() => expect(f.onReload).toHaveBeenCalledOnce());
  expect(f.vfs.inspectSyncRecovery.mock.calls.some(([, id]) => id === 'dict')).toBe(false);
  expect(f.vfs.recoverWorkspace).toHaveBeenCalledWith(
    'project',
    expect.objectContaining({
      source: 'local',
      fileIds: ['hidden'],
      localContents: working,
    }),
  );
});

it.each([true, false])(
  'allows a React local rebuild only when current buffers complete its bundle (module present: %s)',
  async (modulePresent) => {
    const f = workspaceRebuildFixture();
    const backup = reactHistoryBackup();
    const nodes = backup.files.flatMap((file) => (file.node ? [file.node] : []));
    const owner = nodes[0]!;
    const module = nodes[2]!;
    f.vfs.listTree.mockResolvedValue(nodes as never);
    f.vfs.getNode.mockImplementation(
      async (_project, id) => nodes.find((node) => node.id === id) as never,
    );
    const original = await f.vfs.inspectSyncRecovery('project', owner.id);
    f.vfs.inspectSyncRecovery.mockImplementation(async (_project, id, options) => {
      if (!options?.localOnly) return new Promise<never>(() => {});
      return {
        ...original,
        fileId: id,
        ownerFileId: owner.id,
        affectedFileIds: nodes.map((node) => node.id),
        localContent: undefined,
        localContents: { [owner.id]: 'persisted entry' },
        localVersion: { available: false, reason: 'View body missing' },
        remoteContent: undefined,
        remoteVersion: undefined,
        restore: undefined,
        deletion: undefined,
      } as never;
    });
    const working: Record<string, FileContent> = { [owner.id]: 'unsaved entry' };
    if (modulePresent) working[module.id] = 'unsaved module';
    render(
      <WorkspaceRecoveryPanel
        {...f.props}
        fileId={owner.id}
        getWorkingFileIds={() => Object.keys(working)}
        getWorkingContent={(id) => working[id]}
      />,
    );
    if (modulePresent) {
      expect(await screen.findByRole('button', { name: '以本地副本继续（1 项）' })).toBeEnabled();
      expect(screen.getByText(/unsaved module/)).toHaveTextContent('unsaved entry');
    } else {
      await screen.findByText(/React 模块本地源码缺失/);
      expect(screen.getByRole('button', { name: '以本地副本继续（0 项）' })).toBeDisabled();
    }
    expect(screen.getByRole('button', { name: '采用当前远端重新载入' })).toBeEnabled();
    expect(f.vfs.recoverWorkspace).not.toHaveBeenCalled();
  },
);

it('shares the selected and checked inspections and passes their previews to batch recovery', async () => {
  const f = fixture();
  f.vfs.getSyncDetails.mockResolvedValue({
    ...(await f.vfs.getSyncDetails()),
    fileIssues: ['api', 'page'].map((fileId) => ({ fileId })),
  } as never);
  const preview = await f.vfs.inspectSyncRecovery('project', 'api');
  f.vfs.inspectSyncRecovery.mockClear();
  const inspectSyncRecoveries = vi.fn(async (_project: string, ids: string[]) =>
    ids.map((fileId) => ({ ...preview, fileId })),
  );
  const onResolveBatch = vi.fn(async () => ({ resolvedFileIds: [], skipped: [], failed: [] }));
  render(
    <WorkspaceRecoveryPanel
      {...f.props}
      vfs={{ ...f.vfs, inspectSyncRecoveries } as unknown as VirtualFileSystemAdapter}
      getWorkingContent={() => undefined}
      onResolveBatch={onResolveBatch}
    />,
  );
  await screen.findByText(/server-version/);
  await expandBatchSelection();
  fireEvent.click(screen.getByRole('checkbox', { name: '全选文件' }));
  await waitFor(() => expect(screen.getByRole('button', { name: '从远端恢复所选' })).toBeEnabled());
  expect(inspectSyncRecoveries).toHaveBeenCalledWith('project', ['api', 'page']);
  expect(f.vfs.inspectSyncRecovery).not.toHaveBeenCalled();
  expect(f.vfs.readFile).not.toHaveBeenCalled();
  expect(f.vfs.readRemoteFile).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole('button', { name: '从远端恢复所选' }));
  await waitFor(() =>
    expect(onResolveBatch).toHaveBeenCalledWith(['api', 'page'], 'accept-remote', [
      expect.objectContaining({ fileId: 'api' }),
      expect.objectContaining({ fileId: 'page' }),
    ]),
  );
});

it('offers separate recovery of unsaved and persisted versions from a generation backup', async () => {
  const f = fixture();
  f.vfs.listSyncRecoveryBackups.mockResolvedValue([
    {
      id: 'backup',
      createdAt: 1,
      resolution: 'accept-remote',
      reason: 'generation-recovery',
      files: [
        {
          fileId: 'api',
          node: backupNode,
          local: { text: 'persisted-before-recovery' },
          working: { text: 'unsaved-before-recovery' },
        },
      ],
    },
  ] as never);
  render(<WorkspaceRecoveryPanel {...f.props} />);
  fireEvent.click(await screen.findByText(/1970.*项目同步恢复/));
  expect(await screen.findByText(/unsaved-before-recovery/)).toBeInTheDocument();
  expect(screen.getByText(/persisted-before-recovery/)).toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: '作为新草稿恢复并同步（未保存编辑版本）' }));
  await waitFor(() =>
    expect(f.vfs.restoreSyncRecoveryBackup).toHaveBeenCalledWith(
      'project',
      'backup',
      'api',
      'working',
    ),
  );
});

it('offers explicit cleanup for deleted hidden database records and removes the resolved entry', async () => {
  const f = fixture();
  f.vfs.getNode.mockResolvedValue(undefined as never);
  const remoteRevisions = { api: { exists: false } };
  f.vfs.getSyncDetails.mockResolvedValue({
    summary: {
      mode: 'v2',
      revision: '2',
      failed: 0,
      pending: 0,
      syncing: 0,
      conflicts: 0,
      online: true,
      recoveryRequired: 1,
    },
    operations: [],
    conflicts: [],
    fileIssues: [
      {
        fileId: 'api',
        fileName: '已删除数据库',
        localContentAvailable: false,
        remoteIdentityKnown: true,
        code: 'missing',
        message: '旧记录缺正文',
      },
    ],
  } as never);
  f.vfs.inspectSyncRecovery.mockResolvedValue({
    fileId: 'api',
    affectedFileIds: ['api'],
    expectedLocalRevisions: { api: 1 },
    remoteRevisions,
    conflicts: [],
    unknownOperationIds: [],
    fileNames: { api: '已删除数据库' },
    deletion: { allowed: true, reason: '远端目录已无这些文件，可以清理本地残留记录。' },
  } as never);
  f.props.onResolve.mockImplementation(async () => {
    f.vfs.getSyncDetails.mockResolvedValue({
      summary: {
        mode: 'v2',
        revision: '2',
        failed: 0,
        pending: 0,
        syncing: 0,
        conflicts: 0,
        online: true,
        recoveryRequired: 0,
      },
      operations: [],
      conflicts: [],
      fileIssues: [],
    } as never);
    return true;
  });
  render(<WorkspaceRecoveryPanel {...f.props} getWorkingContent={() => undefined} />);
  await screen.findByText('本次涉及：已删除数据库');
  expect(f.vfs.readRemoteFile).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole('button', { name: '清理本地残留记录' }));
  await waitFor(() =>
    expect(f.props.onResolve).toHaveBeenCalledWith(
      'api',
      'accept-deletion',
      undefined,
      remoteRevisions,
      expect.objectContaining({ fileId: 'api' }),
    ),
  );
  await screen.findByText('没有待处理的同步问题');
  expect(screen.queryByText('旧记录缺正文')).not.toBeInTheDocument();
  expect(screen.queryByRole('button', { name: '清理本地残留记录' })).not.toBeInTheDocument();
});

it('batch cleanup sends the selected files through the same guarded recovery callback', async () => {
  const f = fixture();
  f.vfs.inspectSyncRecovery.mockResolvedValue({
    fileId: 'api',
    affectedFileIds: ['api'],
    expectedLocalRevisions: { api: 1 },
    remoteRevisions: { api: { exists: false } },
    conflicts: [],
    unknownOperationIds: [],
    restore: { allowed: false, reason: '远端文件已不存在' },
    deletion: { allowed: true, reason: '已核验远端目录无此文件' },
  } as never);
  const onResolveBatch = vi.fn(async () => ({ resolvedFileIds: ['api'], skipped: [], failed: [] }));
  render(
    <WorkspaceRecoveryPanel
      {...f.props}
      getWorkingContent={() => undefined}
      onResolveBatch={onResolveBatch}
    />,
  );
  await expandBatchSelection();
  fireEvent.click(await screen.findByRole('checkbox', { name: '全选文件' }));
  await waitFor(() =>
    expect(screen.getByRole('button', { name: '清理所选残留记录' })).toBeEnabled(),
  );
  fireEvent.click(screen.getByRole('button', { name: '清理所选残留记录' }));
  await waitFor(() =>
    expect(onResolveBatch).toHaveBeenCalledWith(['api'], 'accept-deletion', [
      expect.objectContaining({ fileId: 'api' }),
    ]),
  );
  await screen.findByText('已处理 1 · 跳过 0 · 失败 0');
});
it('keeps skipped unsaved files available for individual recovery even with an empty outbox', async () => {
  const f = fixture();
  f.vfs.getSyncDetails.mockResolvedValue({
    summary: {
      mode: 'v2',
      revision: '2',
      failed: 0,
      pending: 0,
      syncing: 0,
      conflicts: 0,
      online: true,
    },
    operations: [],
    conflicts: [],
  } as never);
  const onResolveBatch = vi.fn(async () => ({
    resolvedFileIds: [],
    skipped: [{ fileId: 'api', reason: '文件有未保存修改，请单独比较处理' }],
    failed: [],
  }));
  render(
    <WorkspaceRecoveryPanel
      {...f.props}
      getWorkingContent={() => undefined}
      onResolveBatch={onResolveBatch}
    />,
  );
  await screen.findByText('本次涉及：阻塞接口、业务页面');
  await expandBatchSelection();
  fireEvent.click(screen.getByRole('checkbox', { name: '全选文件' }));
  await waitFor(() => expect(screen.getByRole('button', { name: '从远端恢复所选' })).toBeEnabled());
  fireEvent.click(screen.getByRole('button', { name: '从远端恢复所选' }));
  await screen.findByText('已处理 0 · 跳过 1 · 失败 0');
  await waitFor(() => expect(screen.getByRole('button', { name: '接受远端' })).toBeEnabled());
  expect(screen.queryByText('没有待处理的同步问题')).not.toBeInTheDocument();
  expect(
    screen.queryByText('批量处理结束，请查看逐项结果；恢复草稿不会自动发布'),
  ).not.toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: '刷新状态和比较' }));
  await screen.findByText('本次涉及：阻塞接口、业务页面');
  fireEvent.click(screen.getByRole('button', { name: '接受远端' }));
  await screen.findByText('已接受远端，本地内容可在恢复副本中找回');
  expect(f.props.onResolve).toHaveBeenCalledWith(
    'api',
    'accept-remote',
    undefined,
    f.remoteRevisions,
    expect.objectContaining({ fileId: 'api' }),
  );
  await screen.findByText('没有待处理的同步问题');
});

it.each(['cancelled', 'failed'])(
  'retains an in-memory conflict when individual recovery is %s',
  async (outcome) => {
    const f = fixture();
    f.vfs.getSyncDetails.mockResolvedValue({
      summary: {
        mode: 'v2',
        revision: '2',
        failed: 0,
        pending: 0,
        syncing: 0,
        conflicts: 0,
        online: true,
      },
      operations: [],
      conflicts: [],
    } as never);
    if (outcome === 'failed')
      f.props.onResolve.mockRejectedValue(new Error('处理期间文件又有修改'));
    else f.props.onResolve.mockResolvedValue(false);
    render(<WorkspaceRecoveryPanel {...f.props} />);
    await screen.findByText('本次涉及：阻塞接口、业务页面');
    fireEvent.click(screen.getByRole('button', { name: '接受远端' }));
    await waitFor(() => expect(f.props.onResolve).toHaveBeenCalledTimes(1));
    await waitFor(() => expect(screen.getByRole('button', { name: '接受远端' })).toBeEnabled());
    expect(screen.queryByText('没有待处理的同步问题')).not.toBeInTheDocument();
    expect(await screen.findByText('本次涉及：阻塞接口、业务页面')).toBeInTheDocument();
  },
);
it('uses the displayed revision of the requested API for either resolution', async () => {
  const f = fixture();
  render(<WorkspaceRecoveryPanel {...f.props} />);
  await screen.findByText('本次涉及：阻塞接口、业务页面');
  expect(screen.getByText(/unsaved-editor/)).toBeInTheDocument();
  expect(f.vfs.readRemoteFile).not.toHaveBeenCalled();
  expect(f.vfs.readFile).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole('button', { name: '保留本地并同步' }));
  await waitFor(() =>
    expect(f.props.onResolve).toHaveBeenCalledWith(
      'api',
      'keep-local',
      undefined,
      f.remoteRevisions,
      expect.objectContaining({ fileId: 'api' }),
    ),
  );
  await screen.findByText('已保留本地并确认后台草稿');
  fireEvent.click(screen.getByRole('button', { name: '刷新状态和比较' }));
  await screen.findByText('本次涉及：阻塞接口、业务页面');
  fireEvent.click(screen.getByRole('button', { name: '接受远端' }));
  await waitFor(() =>
    expect(f.props.onResolve).toHaveBeenCalledWith(
      'api',
      'accept-remote',
      undefined,
      f.remoteRevisions,
      expect.objectContaining({ fileId: 'api' }),
    ),
  );
});

it('opens the file requested by publication details instead of the first unrelated global blocker', async () => {
  const f = fixture();
  render(<WorkspaceRecoveryPanel {...f.props} fileId="page" />);
  await screen.findByText(/server-version/);
  expect(f.vfs.inspectSyncRecovery).toHaveBeenCalledWith('project', 'page');
  expect(f.vfs.readRemoteFile).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole('button', { name: '接受远端' }));
  await waitFor(() =>
    expect(f.props.onResolve).toHaveBeenCalledWith(
      'page',
      'accept-remote',
      undefined,
      f.remoteRevisions,
      expect.objectContaining({ fileId: 'page' }),
    ),
  );
});
it('retains explicit failure details and never labels rejected recovery successful', async () => {
  const f = fixture();
  f.props.onResolve.mockRejectedValue(new Error('备份失败，未覆盖内容'));
  render(<WorkspaceRecoveryPanel {...f.props} />);
  await screen.findByText('本次涉及：阻塞接口、业务页面');
  fireEvent.click(screen.getByRole('button', { name: '接受远端' }));
  await screen.findByText('备份失败，未覆盖内容');
  expect(screen.queryByText('已接受远端，本地内容可在恢复副本中找回')).not.toBeInTheDocument();
});

it('keeps a structured failure reason and marks completion unknown when no outcome is reported', async () => {
  const f = fixture();
  f.props.onResolve.mockRejectedValue({ code: 'UNCONFIRMED', message: 'receipt is unavailable' });
  render(<WorkspaceRecoveryPanel {...f.props} />);
  await screen.findByText('本次涉及：阻塞接口、业务页面');
  fireEvent.click(screen.getByRole('button', { name: '接受远端' }));
  await screen.findByText('receipt is unavailable');
  expect(screen.getByText(/尚未确认操作是否已完成/)).toBeInTheDocument();
  expect(screen.queryByText('本次操作未修改工作区内容。')).not.toBeInTheDocument();
});
it.each(['page', 'api', 'flow', 'tableDesign', 'requirement', 'ontology'] as const)(
  'explains failed %s recovery without hiding the original cause or claiming a write',
  async (docType) => {
    const f = fixture();
    f.vfs.getNode.mockImplementation(async (_p, id) => ({
      ...backupNode,
      id,
      docType,
      name: '保留文件',
    }));
    f.props.onResolve.mockRejectedValue(
      Object.assign(new Error('current session was not archived'), {
        code: 'WORKSPACE_RECOVERY_BLOCKED',
        applied: false,
      }),
    );
    render(<WorkspaceRecoveryPanel {...f.props} />);
    await screen.findByText('本次涉及：保留文件、保留文件');
    fireEvent.click(screen.getByRole('button', { name: '接受远端' }));
    await screen.findByText('current session was not archived');
    expect(screen.getByText('未完成步骤：应用文件恢复选择')).toBeInTheDocument();
    expect(screen.getByText('涉及文件：保留文件')).toBeInTheDocument();
    expect(screen.getByText('本次操作未修改工作区内容。')).toBeInTheDocument();
    expect(screen.getByText(/请按具体原因处理后重新比较版本/)).toBeInTheDocument();
    expect(f.vfs.restoreSyncRecoveryBackup).not.toHaveBeenCalled();
  },
);

it('distinguishes an applied recovery from an unconfirmed failure', async () => {
  const f = fixture();
  f.props.onResolve.mockRejectedValue(
    Object.assign(new Error('remote synchronization is pending'), {
      applied: true,
    }),
  );
  render(<WorkspaceRecoveryPanel {...f.props} />);
  await screen.findByText('本次涉及：阻塞接口、业务页面');
  fireEvent.click(screen.getByRole('button', { name: '接受远端' }));
  await screen.findByText('remote synchronization is pending');
  expect(screen.getByText('本地更改已应用，远端同步结果仍需核对。')).toBeInTheDocument();
  expect(screen.queryByText('本次操作未修改工作区内容。')).not.toBeInTheDocument();
});

it('retains downloads and offers the occupied ontology target without restoring over it', async () => {
  const f = fixture();
  f.vfs.restoreSyncRecoveryBackup.mockRejectedValue(
    Object.assign(new Error('same group exists'), {
      code: 'ONTOLOGY_RESTORE_SCOPE_OCCUPIED',
      applied: false,
      existingFileId: 'existing-model',
    }),
  );
  const onOpenFile = vi.fn();
  render(<WorkspaceRecoveryPanel {...f.props} onOpenFile={onOpenFile} />);
  fireEvent.click(await screen.findByText(/1970.*api/));
  fireEvent.click(await screen.findByRole('button', { name: '作为新草稿恢复并同步（本地版本）' }));
  await screen.findByText('same group exists');
  expect(screen.getByText('未完成步骤：从本机备份恢复新草稿')).toBeInTheDocument();
  expect(screen.getByText('涉及文件：api')).toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: '打开已有本体' }));
  await waitFor(() => expect(onOpenFile).toHaveBeenCalledWith('existing-model'));
  expect(screen.getByRole('button', { name: '下载完整恢复副本' })).toBeEnabled();
  expect(f.props.onResolve).not.toHaveBeenCalled();
});

it('reports backup download preparation failures without touching drafts or claiming a saved file', async () => {
  const f = fixture();
  vi.stubGlobal(
    'URL',
    class extends URL {
      static createObjectURL(): string {
        throw new Error('downloads are blocked');
      }
      static revokeObjectURL = vi.fn();
    },
  );
  render(<WorkspaceRecoveryPanel {...f.props} />);
  fireEvent.click(await screen.findByText(/1970.*api/));
  fireEvent.click(screen.getByRole('button', { name: '下载完整恢复副本' }));
  await screen.findByText('downloads are blocked');
  expect(screen.getByText('未完成步骤：发起副本下载')).toBeInTheDocument();
  expect(screen.getByText('涉及文件：api')).toBeInTheDocument();
  expect(screen.getByText(/副本内容仍保留在浏览器中/)).toBeInTheDocument();
  expect(screen.queryByText(/已发起下载/)).not.toBeInTheDocument();
  expect(f.vfs.restoreSyncRecoveryBackup).not.toHaveBeenCalled();
  expect(f.props.onResolve).not.toHaveBeenCalled();
});

it('shows remaining synchronization work as a warning after a fulfilled retry', async () => {
  const f = fixture();
  render(<WorkspaceRecoveryPanel {...f.props} />);
  await screen.findByText('本次涉及：阻塞接口、业务页面');
  fireEvent.click(screen.getByRole('button', { name: '重试同步' }));
  const notice = await screen.findByText(/同步检查已完成，仍有待处理内容/);
  expect(notice.closest('.ant-alert')).toHaveClass('ant-alert-warning');
  expect(screen.queryByText('同步条件已重新检查；请查看下方状态')).not.toBeInTheDocument();
});
it('keeps durable copies visible and restores into a new working copy', async () => {
  const f = fixture();
  render(<WorkspaceRecoveryPanel {...f.props} />);
  fireEvent.click(await screen.findByText(/1970.*api/));
  fireEvent.click(await screen.findByRole('button', { name: '作为新草稿恢复并同步（本地版本）' }));
  await waitFor(() =>
    expect(f.vfs.restoreSyncRecoveryBackup).toHaveBeenCalledWith(
      'project',
      'backup',
      'api',
      'local',
    ),
  );
  expect(f.props.onResolve).not.toHaveBeenCalled();
});
it('keeps local backups downloadable when synchronization status cannot be read', async () => {
  const f = fixture();
  f.vfs.getSyncDetails.mockRejectedValue(new Error('同步状态读取失败'));
  const createObjectURL = vi.fn(() => 'blob:isolated-backup');
  vi.stubGlobal(
    'URL',
    class extends URL {
      static createObjectURL = createObjectURL;
      static revokeObjectURL = vi.fn();
    },
  );
  const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});
  render(<WorkspaceRecoveryPanel {...f.props} />);
  await screen.findByText('同步状态读取失败');
  await screen.findByRole('heading', { name: '本机备份（1）' });
  expect(f.vfs.listSyncRecoveryBackups).toHaveBeenCalledWith('project');
  fireEvent.click(await screen.findByText(/1970.*api/));
  fireEvent.click(await screen.findByRole('button', { name: '下载完整恢复副本' }));
  expect(createObjectURL).toHaveBeenCalledWith(expect.any(Blob));
  expect(click).toHaveBeenCalledOnce();
  expect(screen.getByRole('button', { name: '作为新草稿恢复并同步（本地版本）' })).toBeEnabled();
});

it('links the independent backup count to its storage explanation and history section', async () => {
  const f = fixture();
  render(<WorkspaceRecoveryPanel {...f.props} />);
  const heading = await screen.findByRole('heading', { name: '本机备份（1）' });
  const scrollIntoView = vi.fn();
  heading.parentElement!.scrollIntoView = scrollIntoView;
  fireEvent.click(screen.getByRole('button', { name: '查看本机备份（1）' }));
  expect(scrollIntoView).toHaveBeenCalledWith({ behavior: 'smooth', block: 'start' });
  expect(screen.getByText('需处理文件是同步异常，不是备份数量。')).toBeInTheDocument();
  expect(screen.getByText(/清除本站点数据会删除这些备份/)).toHaveTextContent(
    '备份不会自动保存到服务器或磁盘',
  );
});

it('shows untyped orphan content for download without a restore action that cannot succeed', async () => {
  const f = fixture();
  f.vfs.listSyncRecoveryBackups.mockResolvedValue([
    {
      id: 'orphan',
      createdAt: 1,
      resolution: 'accept-remote',
      files: [{ fileId: 'orphan-file', local: 'preserved orphan body' }],
    },
  ] as never);
  render(<WorkspaceRecoveryPanel {...f.props} />);
  fireEvent.click(await screen.findByText(/1970.*orphan-file/));
  expect(await screen.findByText('preserved orphan body')).toBeInTheDocument();
  expect(screen.getByRole('button', { name: '下载完整恢复副本' })).toBeEnabled();
  expect(screen.getByText('备份缺少可恢复的文件类型，仅供查看和下载。')).toBeInTheDocument();
  expect(screen.queryByRole('button', { name: /作为新草稿恢复并同步/ })).not.toBeInTheDocument();
});

function reactHistoryBackup(): WorkspaceSyncRecoveryBackup {
  const owner: FSNodeMetadata = {
    ...backupNode,
    id: 'react-page',
    name: 'ReactPage',
    docType: 'react-page',
    path: '/ReactPage.page.tsx',
  };
  const directory: FSNodeMetadata = {
    ...backupNode,
    id: 'react-page-module-dir:react-page:root',
    name: 'ReactPage.modules',
    type: 'directory',
    path: '/ReactPage.modules',
  };
  delete directory.docType;
  const module: FSNodeMetadata = {
    ...backupNode,
    id: 'react-page-module:react-page:./View.tsx',
    name: 'View',
    docType: 'react-page-module',
    parentId: directory.id,
    path: '/ReactPage.modules/View.tsx',
  };
  return {
    id: 'react-history',
    createdAt: 1,
    resolution: 'accept-remote',
    files: [
      {
        fileId: owner.id,
        node: owner,
        local: 'persisted entry',
        remote: {
          source: 'remote entry',
          entry: 'ReactPage.page.tsx',
          modules: { './View.tsx': 'remote module' },
        },
      },
      { fileId: directory.id, node: directory },
      { fileId: module.id, node: module, local: 'persisted module', working: 'unsaved module' },
    ],
  };
}

it('presents React owner bundles and restores a module-only working version through its owner', async () => {
  const f = fixture();
  f.vfs.listSyncRecoveryBackups.mockResolvedValue([reactHistoryBackup()] as never);
  render(<WorkspaceRecoveryPanel {...f.props} />);
  fireEvent.click(await screen.findByText(/1970.*ReactPage/));
  expect(await screen.findByText(/unsaved module/)).toHaveTextContent('persisted entry');
  expect(screen.getByText(/persisted module/)).toHaveTextContent('persisted entry');
  expect(screen.getByText(/remote module/)).toHaveTextContent('remote entry');
  expect(screen.getAllByRole('button', { name: /作为新草稿恢复并同步/ })).toHaveLength(3);
  fireEvent.click(screen.getByRole('button', { name: '作为新草稿恢复并同步（未保存编辑版本）' }));
  await waitFor(() =>
    expect(f.vfs.restoreSyncRecoveryBackup).toHaveBeenCalledWith(
      'project',
      'react-history',
      'react-page',
      'working',
    ),
  );
});

it('explains incomplete React backup versions while retaining complete remote recovery and JSON export', async () => {
  const f = fixture();
  const backup = reactHistoryBackup();
  delete backup.files[2]!.local;
  delete backup.files[2]!.working;
  f.vfs.listSyncRecoveryBackups.mockResolvedValue([backup] as never);
  render(<WorkspaceRecoveryPanel {...f.props} />);
  fireEvent.click(await screen.findByText(/1970.*ReactPage/));
  expect(await screen.findByText(/React 模块本地源码缺失/)).toHaveTextContent('View');
  expect(
    screen.queryByRole('button', { name: '作为新草稿恢复并同步（本地版本）' }),
  ).not.toBeInTheDocument();
  expect(screen.getByRole('button', { name: '作为新草稿恢复并同步（远端版本）' })).toBeEnabled();
  expect(screen.getByRole('button', { name: '下载完整恢复副本' })).toBeEnabled();
});

it('compares a pending local deletion and still allows accepting the existing remote draft', async () => {
  const f = fixture();
  f.vfs.getNode.mockResolvedValue(undefined as never);
  f.vfs.inspectSyncRecovery.mockResolvedValue({
    ...(await f.vfs.inspectSyncRecovery('project', 'api')),
    localContent: undefined,
    localVersion: { available: false },
  } as never);
  render(<WorkspaceRecoveryPanel {...f.props} getWorkingContent={() => undefined} />);
  await screen.findByText(/server-version/);
  expect(f.vfs.readFile).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole('button', { name: '从远端恢复' }));
  await waitFor(() =>
    expect(f.props.onResolve).toHaveBeenCalledWith(
      'api',
      'accept-remote',
      undefined,
      f.remoteRevisions,
      expect.objectContaining({ fileId: 'api' }),
    ),
  );
});

it('lists all orphan states with an empty outbox and disables nonexistent local copies', async () => {
  const f = fixture();
  const fileIssues = Array.from({ length: 10 }, (_, index) => ({
    fileId: `api-${index}`,
    code: 'local-content-missing',
    message: '缺少本地正文，请从远端恢复',
    localContentAvailable: false,
    remoteIdentityKnown: true,
  }));
  f.vfs.getSyncDetails.mockResolvedValue({
    summary: {
      mode: 'v2',
      revision: '1',
      failed: 0,
      pending: 0,
      syncing: 0,
      conflicts: 0,
      online: true,
      recoveryRequired: 10,
    },
    fileIssues,
    operations: [],
    conflicts: [],
  } as never);
  f.vfs.getNode.mockImplementation(async (_p, id) => ({ id, name: id }) as never);
  f.vfs.inspectSyncRecovery.mockImplementation(
    async (_project, fileId) =>
      ({
        fileId,
        affectedFileIds: [fileId],
        expectedLocalRevisions: { [fileId]: 1 },
        remoteRevisions: { [fileId]: { exists: true } },
        conflicts: [],
        unknownOperationIds: [],
        localVersion: { available: false },
        remoteContent: { text: 'server-version' },
        remoteVersion: { available: true },
        restore: { allowed: true, reason: 'verified' },
      }) as never,
  );
  const onResolveBatch = vi.fn(async () => ({
    resolvedFileIds: fileIssues.slice(0, 9).map((issue) => issue.fileId),
    skipped: [{ fileId: 'api-9', reason: '文件正在编辑，请单独处理' }],
    failed: [],
  }));
  render(
    <WorkspaceRecoveryPanel
      {...f.props}
      fileId={undefined}
      getWorkingContent={() => undefined}
      onResolveBatch={onResolveBatch}
    />,
  );
  await screen.findByText(/server-version/);
  expect(screen.getByText(/需处理文件 10/)).toBeInTheDocument();
  await expandBatchSelection();
  expect(screen.getAllByRole('checkbox')).toHaveLength(11);
  expect(f.vfs.readFile).not.toHaveBeenCalled();
  expect(screen.getByRole('button', { name: '保留本地并同步' })).toBeDisabled();
  expect(screen.getByRole('button', { name: '导出本地副本' })).toBeDisabled();
  expect(screen.getByRole('button', { name: '从远端恢复' })).toBeEnabled();
  fireEvent.click(screen.getByRole('checkbox', { name: '全选文件' }));
  await waitFor(() => expect(screen.getByRole('button', { name: '从远端恢复所选' })).toBeEnabled());
  fireEvent.click(screen.getByRole('button', { name: '从远端恢复所选' }));
  await waitFor(() =>
    expect(onResolveBatch).toHaveBeenCalledWith(
      fileIssues.map((issue) => issue.fileId),
      'accept-remote',
      expect.arrayContaining(
        fileIssues.map((issue) => expect.objectContaining({ fileId: issue.fileId })),
      ),
    ),
  );
  await screen.findByText('已处理 9 · 跳过 1 · 失败 0');
  expect(screen.getByText(/api-9：文件正在编辑/)).toBeInTheDocument();
});

it('does not permit accepting a missing remote draft or replaying an unknown request', async () => {
  const f = fixture();
  f.vfs.inspectSyncRecovery.mockResolvedValue({
    fileId: 'api',
    affectedFileIds: ['api'],
    expectedLocalRevisions: { api: 1 },
    remoteRevisions: { api: { exists: false } },
    conflicts: [],
    unknownOperationIds: ['sent'],
  } as never);
  render(<WorkspaceRecoveryPanel {...f.props} />);
  await screen.findByText(/远端草稿不存在/);
  expect(screen.getByRole('button', { name: '接受远端' })).toBeDisabled();
  expect(screen.getByRole('button', { name: '保留本地并同步' })).toBeDisabled();
  expect(f.vfs.readRemoteFile).not.toHaveBeenCalled();
});

it('refreshes remaining orphan files after a partially successful retry rejects as incomplete', async () => {
  const f = fixture();
  const state = (ids: string[]) => ({
    summary: {
      mode: 'v2',
      revision: '1',
      failed: 0,
      pending: 0,
      syncing: 0,
      conflicts: 0,
      online: true,
      recoveryRequired: ids.length,
    },
    fileIssues: ids.map((fileId) => ({
      fileId,
      code: 'local-content-missing',
      message: '缺少本地正文',
      localContentAvailable: false,
      remoteIdentityKnown: true,
    })),
    operations: [],
    conflicts: [],
  });
  f.vfs.getSyncDetails.mockResolvedValue(state(['api', 'page']) as never);
  f.props.onRetry.mockImplementation(async () => {
    f.vfs.getSyncDetails.mockResolvedValue(state(['page']) as never);
    throw Object.assign(new Error('仍有 1 个文件需要恢复'), { code: 'WORKSPACE_SYNC_INCOMPLETE' });
  });
  const onResolveBatch = vi.fn(async () => ({ resolvedFileIds: [], skipped: [], failed: [] }));
  render(
    <WorkspaceRecoveryPanel
      {...f.props}
      fileId={undefined}
      getWorkingContent={() => undefined}
      onResolveBatch={onResolveBatch}
    />,
  );
  await screen.findByText(/需处理文件 2/);
  fireEvent.click(screen.getByRole('button', { name: '重试同步' }));
  await screen.findByText('仍有 1 个文件需要恢复');
  await screen.findByText(/需处理文件 1/);
  await expandBatchSelection();
  expect(screen.getAllByRole('checkbox')).toHaveLength(2);
  expect(screen.queryByRole('checkbox', { name: '阻塞接口' })).not.toBeInTheDocument();
  expect(screen.getByRole('checkbox', { name: '业务页面' })).toBeInTheDocument();
  expect(screen.queryByText('同步条件已重新检查；请查看下方状态')).not.toBeInTheDocument();
});
it('refreshes durable copies when recovery was applied but remote confirmation is still blocked', async () => {
  const f = fixture();
  const copies = await f.vfs.listSyncRecoveryBackups();
  f.vfs.listSyncRecoveryBackups.mockResolvedValue([]);
  f.props.onResolve.mockImplementation(async () => {
    f.vfs.listSyncRecoveryBackups.mockResolvedValue(copies);
    throw Object.assign(new Error('本地已恢复，接口仍阻塞后台同步'), { applied: true });
  });
  render(<WorkspaceRecoveryPanel {...f.props} />);
  await screen.findByText('本次涉及：阻塞接口、业务页面');
  fireEvent.click(screen.getByRole('button', { name: '保留本地并同步' }));
  await screen.findByText('本地已恢复，接口仍阻塞后台同步');
  await screen.findByRole('heading', { name: '本机备份（1）' });
  expect(screen.queryByText('已保留本地并确认后台草稿')).not.toBeInTheDocument();
});
