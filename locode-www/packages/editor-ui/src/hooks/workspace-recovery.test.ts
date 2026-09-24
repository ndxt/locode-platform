import { describe, expect, it, vi } from 'vitest';
import type { DocumentSession, WorkspaceSyncRecoveryOptions } from '@shenbi/editor-core';
import { recoverWorkspaceFile } from './workspace-recovery';

function fixture() {
  const session = { revision: 8, workingContent: { text: 'unsaved' }, dirty: true };
  const editor = {
    sessions: { getSession: vi.fn(() => session as unknown as DocumentSession) },
    commands: { execute: vi.fn(async () => ({ reloaded: true })) },
  };
  const vfs = {
    readFile: vi.fn(async () => ({ text: 'persisted' })),
    getNode: vi.fn(async () => ({ id: 'file', name: '草稿' }) as never),
    inspectSyncRecovery: vi.fn(async () => ({
      fileId: 'file',
      affectedFileIds: ['file'],
      expectedLocalRevisions: { file: 3 },
      conflicts: [],
      unknownOperationIds: [],
    })),
    resolveFileConflict: vi.fn(
      async (
        _project: string,
        _file: string,
        _resolution: string,
        options?: WorkspaceSyncRecoveryOptions,
      ) => {
        options?.beforeApply?.();
      },
    ),
  };
  return {
    session,
    editor,
    vfs,
    options: {
      vfs,
      editor,
      projectId: 'project',
      fileId: 'file',
      resolution: 'keep-local' as const,
      assertScope: vi.fn(),
      confirm: vi.fn(async () => true),
    },
  };
}
describe('recoverWorkspaceFile', () => {
  it('batch consent replaces repeated prompts only for clean, explicitly selected files', async () => {
    const f = fixture();
    f.session.dirty = false;
    const assertSafe = vi.fn();
    await expect(
      recoverWorkspaceFile({ ...f.options, batch: { confirmedFileIds: ['file'], assertSafe } }),
    ).resolves.toBe(true);
    expect(f.options.confirm).not.toHaveBeenCalled();
    expect(assertSafe).toHaveBeenCalledTimes(3);
    expect(f.vfs.resolveFileConflict).toHaveBeenCalledTimes(1);
  });
  it('batch skips unsaved or unselected related files before writing', async () => {
    const f = fixture();
    const batch = { confirmedFileIds: ['file'], assertSafe: vi.fn() };
    await expect(recoverWorkspaceFile({ ...f.options, batch })).rejects.toThrow('未保存');
    f.session.dirty = false;
    await expect(
      recoverWorkspaceFile({ ...f.options, batch: { ...batch, confirmedFileIds: ['other'] } }),
    ).rejects.toThrow('未勾选');
    expect(f.vfs.resolveFileConflict).not.toHaveBeenCalled();
  });
  it('batch checks generating/saving protection again at the transaction boundary', async () => {
    const f = fixture();
    f.session.dirty = false;
    let checks = 0;
    const batch = {
      confirmedFileIds: ['file'],
      assertSafe: () => {
        if (++checks === 3) throw new Error('文件正在生成');
      },
    };
    await expect(recoverWorkspaceFile({ ...f.options, batch })).rejects.toThrow('正在生成');
    expect(f.editor.commands.execute).not.toHaveBeenCalled();
  });
  it('freezes unsaved working contents, awaits atomic recovery then reloads with a session guard', async () => {
    const f = fixture();
    await expect(recoverWorkspaceFile(f.options)).resolves.toBe(true);
    expect(f.vfs.resolveFileConflict).toHaveBeenCalledWith(
      'project',
      'file',
      'keep-local',
      expect.objectContaining({
        localContents: { file: { text: 'unsaved' } },
        expectedLocalRevisions: { file: 3 },
      }),
    );
    expect(f.editor.commands.execute).toHaveBeenCalledExactlyOnceWith(
      'tab.reloadFromVfs',
      expect.objectContaining({ fileId: 'file', expectedSessionRevision: 8 }),
    );
    expect(f.vfs.resolveFileConflict.mock.invocationCallOrder[0]).toBeLessThan(
      f.editor.commands.execute.mock.invocationCallOrder[0]!,
    );
  });
  it('does not replace current VFS contents with a clean but stale editor cache', async () => {
    const f = fixture();
    f.session.dirty = false;
    await recoverWorkspaceFile(f.options);
    expect(f.vfs.resolveFileConflict.mock.calls[0]?.[3]?.localContents).toEqual({});
  });
  it('cancelling leaves content and queues untouched', async () => {
    const f = fixture();
    f.options.confirm.mockResolvedValue(false);
    await expect(recoverWorkspaceFile(f.options)).resolves.toBe(false);
    expect(f.vfs.resolveFileConflict).not.toHaveBeenCalled();
    expect(f.editor.commands.execute).not.toHaveBeenCalled();
  });
  it('rejects renderer dirty signals even before its new schema increments the revision', async () => {
    const f = fixture();
    f.session.dirty = false;
    f.options.confirm.mockImplementation(async () => {
      f.session.dirty = true;
      return true;
    });
    await expect(recoverWorkspaceFile(f.options)).rejects.toThrow('又有修改');
    expect(f.vfs.resolveFileConflict).not.toHaveBeenCalled();
  });
  it('rejects edits made during confirmation before touching persisted recovery', async () => {
    const f = fixture();
    f.options.confirm.mockImplementation(async () => {
      f.session.revision++;
      return true;
    });
    await expect(recoverWorkspaceFile(f.options)).rejects.toThrow('又有修改');
    expect(f.vfs.resolveFileConflict).not.toHaveBeenCalled();
  });
  it('checks edits again at the transaction boundary and never reloads after backup failure', async () => {
    const f = fixture();
    f.vfs.resolveFileConflict.mockImplementation(async (_p, _f, _r, options) => {
      f.session.revision++;
      options?.beforeApply?.();
    });
    await expect(recoverWorkspaceFile(f.options)).rejects.toThrow('又有修改');
    expect(f.editor.commands.execute).not.toHaveBeenCalled();
    f.vfs.resolveFileConflict.mockRejectedValue(new Error('backup failed'));
    await expect(recoverWorkspaceFile(f.options)).rejects.toThrow('backup failed');
    expect(f.editor.commands.execute).not.toHaveBeenCalled();
  });
  it('preserves edits made after recovery and avoids forced stale reload', async () => {
    const f = fixture();
    f.vfs.resolveFileConflict.mockImplementation(async () => {
      f.session.revision++;
    });
    await expect(recoverWorkspaceFile(f.options)).rejects.toThrow('新编辑仍已保留');
    expect(f.editor.commands.execute).not.toHaveBeenCalled();
  });
  it('passes the version previously compared by the user to recovery', async () => {
    const f = fixture();
    const expectedRemoteRevisions = { file: { exists: true, contentRevision: 'seen' } };
    await recoverWorkspaceFile({ ...f.options, expectedRemoteRevisions });
    expect(f.vfs.resolveFileConflict.mock.calls[0]?.[3]?.expectedRemoteRevisions).toEqual(
      expectedRemoteRevisions,
    );
  });
  it('refreshes an applied recovery while still reporting unconfirmed synchronization', async () => {
    const f = fixture();
    const pending = Object.assign(new Error('接口仍阻塞同步'), {
      applied: true,
      code: 'WORKSPACE_RECOVERY_PENDING',
    });
    f.vfs.resolveFileConflict.mockRejectedValue(pending);
    await expect(recoverWorkspaceFile(f.options)).rejects.toBe(pending);
    expect(f.editor.commands.execute).toHaveBeenCalledExactlyOnceWith(
      'tab.reloadFromVfs',
      expect.objectContaining({ expectedSessionRevision: 8 }),
    );
  });
  it('applies a module transform to the latest unsaved content inside the guarded operation', async () => {
    const f = fixture();
    await recoverWorkspaceFile({
      ...f.options,
      localContent: (content) => ({ ...(content as object), meta: { moduleId: 'business' } }),
    });
    expect(f.vfs.resolveFileConflict.mock.calls[0]?.[3]?.localContents).toEqual({
      file: { text: 'unsaved', meta: { moduleId: 'business' } },
    });
  });
  it('freezes the reload guard before async metadata lookup', async () => {
    const f = fixture();
    f.vfs.getNode
      .mockImplementationOnce(async () => ({ id: 'file', name: '草稿' }) as never)
      .mockImplementationOnce(async () => {
        f.session.revision++;
        return { id: 'file', name: '草稿' } as never;
      });
    f.editor.commands.execute.mockResolvedValue({
      reloaded: false,
      reason: 'session-changed',
    } as never);
    await expect(recoverWorkspaceFile(f.options)).rejects.toThrow('新编辑仍已保留');
    expect(f.editor.commands.execute).toHaveBeenCalledWith(
      'tab.reloadFromVfs',
      expect.objectContaining({ expectedSessionRevision: 8 }),
    );
  });
  it('lists all affected files and refuses a scope switch', async () => {
    const f = fixture();
    f.vfs.inspectSyncRecovery.mockResolvedValue({
      fileId: 'file',
      affectedFileIds: ['file', 'second'],
      expectedLocalRevisions: { file: 3 },
      conflicts: [],
      unknownOperationIds: [],
    });
    f.options.confirm.mockImplementation(async () => {
      f.options.assertScope.mockImplementation(() => {
        throw new Error('scope switched');
      });
      return true;
    });
    await expect(recoverWorkspaceFile(f.options)).rejects.toThrow('scope switched');
    expect(f.options.confirm).toHaveBeenCalledWith(expect.stringContaining('草稿、草稿'));
    expect(f.vfs.resolveFileConflict).not.toHaveBeenCalled();
  });
});
