import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import type { FileContent, VirtualFileSystemAdapter } from '@shenbi/editor-core';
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
function fixture() {
  const remoteRevisions = { api: { exists: true, nodeRevision: 'n1', contentRevision: 'r1' } };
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
      id,
      name: id === 'api' ? '阻塞接口' : '业务页面',
    })),
    inspectSyncRecovery: vi.fn(async () => ({
      fileId: 'api',
      affectedFileIds: ['api', 'page'],
      expectedLocalRevisions: { api: 1, page: 2 },
      remoteRevisions,
      conflicts: [],
      unknownOperationIds: [],
    })),
    readFile: vi.fn(async () => ({ text: 'persisted-local' })),
    readRemoteFile: vi.fn(async () => ({ text: 'server-version' })),
    listSyncRecoveryBackups: vi.fn(async () => [
      {
        id: 'backup',
        createdAt: 1,
        resolution: 'accept-remote',
        files: [
          { fileId: 'api', local: { text: 'backup-local' }, remote: { text: 'backup-remote' } },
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

function generationFixture() {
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
  const recoverWorkspaceGeneration = vi.fn(
    async (
      _projectId: string,
      options: {
        localContents?: Record<string, FileContent>;
        beforeApply?: () => void;
      },
    ) => {
      options.beforeApply?.();
      return { id: 'generation-backup', createdAt: 1, resolution: 'accept-remote', files: [] };
    },
  );
  const listTree = vi.fn(async () => [
    { id: 'api', type: 'file', name: '阻塞接口', fileType: 'api' },
    { id: 'page', type: 'file', name: '未显示的页面', fileType: 'page' },
    { id: 'clean', type: 'file', name: '已保存页面', fileType: 'page' },
  ]);
  const vfs = { ...f.vfs, listTree, recoverWorkspaceGeneration };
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

it('backs up all unsaved working copies including empty text before reloading a generation-blocked project', async () => {
  const f = generationFixture();
  render(<WorkspaceRecoveryPanel {...f.props} />);
  fireEvent.click(await screen.findByRole('button', { name: '保留本地内容并重新载入' }));
  await waitFor(() => expect(f.onReload).toHaveBeenCalledOnce());
  expect(f.vfs.recoverWorkspaceGeneration).toHaveBeenCalledOnce();
  const [projectId, options] = f.vfs.recoverWorkspaceGeneration.mock.calls[0]!;
  expect(projectId).toBe('project');
  expect(options.localContents).toEqual({ api: { text: 'unsaved-editor' }, page: '' });
  expect(options.localContents!.api).not.toBe(f.working.api);
  expect(f.props.onResolve).not.toHaveBeenCalled();
  expect(f.props.onRetry).not.toHaveBeenCalled();
});

it.each(['existing', 'previously-clean'] as const)(
  'preserves the editor and prevents reload when %s working content changes during recovery',
  async (changed) => {
    const f = generationFixture();
    f.vfs.recoverWorkspaceGeneration.mockImplementation(async (_projectId, options) => {
      if (changed === 'existing') f.working.api = { text: 'newer-unsaved-edit' };
      else f.working.clean = { text: 'new-dirty-editor' };
      options.beforeApply?.();
      return { id: 'unused', createdAt: 1, resolution: 'accept-remote', files: [] };
    });
    render(<WorkspaceRecoveryPanel {...f.props} />);
    fireEvent.click(await screen.findByRole('button', { name: '保留本地内容并重新载入' }));
    await screen.findByText('恢复期间未保存编辑发生变化，请重新检查后再恢复。');
    expect(f.onReload).not.toHaveBeenCalled();
    expect(f.working[changed === 'existing' ? 'api' : 'clean']).toEqual({
      text: changed === 'existing' ? 'newer-unsaved-edit' : 'new-dirty-editor',
    });
  },
);

it('keeps the project open when the generation recovery backup fails', async () => {
  const f = generationFixture();
  f.vfs.recoverWorkspaceGeneration.mockRejectedValue(new Error('备份写入失败'));
  render(<WorkspaceRecoveryPanel {...f.props} />);
  fireEvent.click(await screen.findByRole('button', { name: '保留本地内容并重新载入' }));
  await screen.findByText('备份写入失败');
  expect(f.onReload).not.toHaveBeenCalled();
  expect(f.working.api).toEqual({ text: 'unsaved-editor' });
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
  fireEvent.click(screen.getByRole('button', { name: '恢复未保存编辑为工作副本' }));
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
    ),
  );
  await screen.findByText('没有待处理的同步问题');
  expect(screen.queryByText('旧记录缺正文')).not.toBeInTheDocument();
  expect(screen.queryByRole('button', { name: '清理本地残留记录' })).not.toBeInTheDocument();
});

it('batch cleanup sends the selected files through the same guarded recovery callback', async () => {
  const f = fixture();
  const onResolveBatch = vi.fn(async () => ({ resolvedFileIds: ['api'], skipped: [], failed: [] }));
  render(<WorkspaceRecoveryPanel {...f.props} onResolveBatch={onResolveBatch} />);
  fireEvent.click(await screen.findByRole('checkbox', { name: '全选待处理文件' }));
  fireEvent.click(screen.getByRole('button', { name: '清理所选残留记录' }));
  await waitFor(() => expect(onResolveBatch).toHaveBeenCalledWith(['api'], 'accept-deletion'));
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
  render(<WorkspaceRecoveryPanel {...f.props} onResolveBatch={onResolveBatch} />);
  await screen.findByText('本次涉及：阻塞接口、业务页面');
  fireEvent.click(screen.getByRole('checkbox', { name: '全选待处理文件' }));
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
    expect(screen.getByText('本次涉及：阻塞接口、业务页面')).toBeInTheDocument();
  },
);
it('uses the displayed revision of the requested API for either resolution', async () => {
  const f = fixture();
  render(<WorkspaceRecoveryPanel {...f.props} />);
  await screen.findByText('本次涉及：阻塞接口、业务页面');
  expect(screen.getByText(/unsaved-editor/)).toBeInTheDocument();
  expect(f.vfs.readRemoteFile).toHaveBeenCalledWith('project', 'api', {
    expectedNodeRevision: 'n1',
    expectedContentRevision: 'r1',
    includeProject: true,
  });
  fireEvent.click(screen.getByRole('button', { name: '保留本地并同步' }));
  await waitFor(() =>
    expect(f.props.onResolve).toHaveBeenCalledWith(
      'api',
      'keep-local',
      undefined,
      f.remoteRevisions,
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
    ),
  );
});

it('opens the file requested by publication details instead of the first unrelated global blocker', async () => {
  const f = fixture();
  render(<WorkspaceRecoveryPanel {...f.props} fileId="page" />);
  await screen.findByText(/server-version/);
  expect(f.vfs.readRemoteFile).toHaveBeenCalledWith('project', 'page', { includeProject: true });
  fireEvent.click(screen.getByRole('button', { name: '接受远端' }));
  await waitFor(() =>
    expect(f.props.onResolve).toHaveBeenCalledWith(
      'page',
      'accept-remote',
      undefined,
      f.remoteRevisions,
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
it('keeps durable copies visible and restores into a new working copy', async () => {
  const f = fixture();
  render(<WorkspaceRecoveryPanel {...f.props} />);
  fireEvent.click(await screen.findByText(/1970.*api/));
  fireEvent.click(await screen.findByRole('button', { name: '恢复本地为工作副本' }));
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
it('compares a pending local deletion and still allows accepting the existing remote draft', async () => {
  const f = fixture();
  f.vfs.getNode.mockResolvedValue(undefined as never);
  f.vfs.readFile.mockRejectedValue(new Error('File content not found'));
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
  f.vfs.getNode.mockImplementation(async (_p, id) => ({ id, name: id }));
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
  expect(screen.getByText(/待恢复 10/)).toBeInTheDocument();
  expect(screen.getAllByRole('checkbox')).toHaveLength(11);
  expect(f.vfs.readFile).not.toHaveBeenCalled();
  expect(screen.getByRole('button', { name: '保留本地并同步' })).toBeDisabled();
  expect(screen.getByRole('button', { name: '导出本地副本' })).toBeDisabled();
  expect(screen.getByRole('button', { name: '从远端恢复' })).toBeEnabled();
  fireEvent.click(screen.getByRole('checkbox', { name: '全选待处理文件' }));
  fireEvent.click(screen.getByRole('button', { name: '从远端恢复所选' }));
  await waitFor(() =>
    expect(onResolveBatch).toHaveBeenCalledWith(
      fileIssues.map((issue) => issue.fileId),
      'accept-remote',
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
  await screen.findByText(/待恢复 2/);
  fireEvent.click(screen.getByRole('button', { name: '重试同步' }));
  await screen.findByText('仍有 1 个文件需要恢复');
  await screen.findByText(/待恢复 1/);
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
  await screen.findByRole('heading', { name: '恢复副本（1）' });
  expect(screen.queryByText('已保留本地并确认后台草稿')).not.toBeInTheDocument();
});
