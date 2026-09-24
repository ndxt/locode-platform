import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import type { VirtualFileSystemAdapter } from '@shenbi/editor-core';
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
    fileId: 'page',
    vfs: vfs as unknown as VirtualFileSystemAdapter,
    getWorkingContent: () => ({ text: 'unsaved-editor' }),
    onResolve: vi.fn(async () => true),
    onRetry: vi.fn(async () => {}),
    onClose: vi.fn(),
    onChanged: vi.fn(),
  };
  return { vfs, props, remoteRevisions };
}
it('prioritizes the blocking API and uses its displayed revision for either resolution', async () => {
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
