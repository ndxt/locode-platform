import { describe, expect, it, vi } from 'vitest';
import { createEditor, TabManager } from '@shenbi/editor-core';
import type {
  DocType,
  DocumentSession,
  FileContent,
  VirtualFileSystemAdapter,
  WorkspaceSyncRecoveryOptions,
  WorkspaceSyncRecoveryPreview,
} from '@shenbi/editor-core';
import { recoverWorkspaceFile, recoverWorkspaceFiles } from './workspace-recovery';

function fixture() {
  const session = { revision: 8, workingContent: { text: 'unsaved' }, dirty: true };
  const editor = {
    sessions: { getSession: vi.fn(() => session as unknown as DocumentSession) },
    commands: { execute: vi.fn(async () => ({ reloaded: true })) },
  };
  const vfs = {
    readFile: vi.fn(async () => ({ text: 'persisted' })),
    getNode: vi.fn(async () => ({ id: 'file', name: '草稿' }) as never),
    inspectSyncRecovery: vi.fn<
      (projectId?: string, fileId?: string) => Promise<WorkspaceSyncRecoveryPreview>
    >(async () => ({
      fileId: 'file',
      affectedFileIds: ['file'],
      expectedLocalRevisions: { file: 3 },
      conflicts: [],
      unknownOperationIds: [],
      restore: { allowed: true, reason: 'verified' },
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
  it.each(
    (
      [
        'page',
        'mobile',
        'react-page',
        'react-page-module',
        'api',
        'flow',
        'ontology',
        'ontoCandidate',
        'tableDesign',
        'requirement',
        'plan',
      ] as const
    ).flatMap((docType) =>
      (['keep-local', 'accept-remote'] as const).map((resolution) => ({ docType, resolution })),
    ),
  )(
    'applies $resolution to the actual $docType editor and allows the next save',
    async ({ docType, resolution }) => {
      const body = (name: string): FileContent =>
        docType === 'requirement' ||
        docType === 'plan' ||
        docType === 'react-page' ||
        docType === 'react-page-module'
          ? name
          : {
              id: 'file',
              name,
              ...(docType === 'page' || docType === 'mobile' ? { body: [] } : {}),
              ...(docType === 'mobile' ? { surface: 'mobile' } : {}),
            };
      let persisted = body('server');
      const node = {
        id: 'file',
        name: 'document',
        type: 'file' as const,
        docType: docType as DocType,
        parentId: null,
        path: '/document',
        createdAt: 0,
        updatedAt: 0,
      };
      const vfs = {
        getNode: vi.fn(async () => node),
        readFile: vi.fn(async () => structuredClone(persisted)),
        writeFile: vi.fn(async (_project: string, _file: string, content: FileContent) => {
          persisted = structuredClone(content);
        }),
        inspectSyncRecovery: vi.fn(async () => ({
          fileId: 'file',
          affectedFileIds: ['file'],
          expectedLocalRevisions: { file: 1 },
          conflicts: [],
          unknownOperationIds: [],
        })),
        resolveFileConflict: vi.fn(
          async (
            _project: string,
            _file: string,
            choice: string,
            options?: WorkspaceSyncRecoveryOptions,
          ) => {
            options?.beforeApply?.();
            persisted =
              choice === 'keep-local'
                ? structuredClone(options!.localContents!.file!)
                : body('server');
            // Mirrors a renderer re-reporting the same body during synchronization,
            // while its dirty state and the tab's old dirty mirror temporarily disagree.
            editor.sessions.updateWorkingContent('file', structuredClone(body('local')), false);
          },
        ),
      };
      const tabs = new TabManager();
      const editor = createEditor({
        tabManager: tabs,
        projectId: 'project',
        vfs: vfs as unknown as VirtualFileSystemAdapter,
      });
      try {
        await editor.commands.execute('tab.open', { fileId: 'file' });
        await editor.commands.execute('tab.syncState', {
          fileId: 'file',
          schema: body('local'),
          isDirty: true,
        });
        await expect(
          recoverWorkspaceFile({
            vfs,
            editor,
            projectId: 'project',
            fileId: 'file',
            resolution,
            assertScope: () => {},
            confirm: async () => true,
          }),
        ).resolves.toBe(true);
        const chosen = body(resolution === 'keep-local' ? 'local' : 'server');
        expect(persisted).toEqual(chosen);
        expect(editor.sessions.getSession('file')).toMatchObject({
          persistedContent: chosen,
          workingContent: chosen,
          dirty: false,
        });
        expect(tabs.getTab('file')?.isDirty).toBe(false);
        await expect(
          editor.commands.execute('tab.saveFile', { fileId: 'file' }),
        ).resolves.toMatchObject({ saved: true });
        expect(persisted).toEqual(chosen);
      } finally {
        editor.destroy();
      }
    },
  );

  it('reuses the shown preview while retaining editor protection and final adapter checks', async () => {
    const f = fixture();
    const preview = await f.vfs.inspectSyncRecovery();
    f.vfs.inspectSyncRecovery.mockClear();
    await expect(recoverWorkspaceFile({ ...f.options, preview })).resolves.toBe(true);
    expect(f.vfs.inspectSyncRecovery).not.toHaveBeenCalled();
    expect(f.vfs.resolveFileConflict).toHaveBeenCalledWith(
      'project',
      'file',
      'keep-local',
      expect.objectContaining({
        expectedLocalRevisions: { file: 3 },
        localContents: { file: { text: 'unsaved' } },
        beforeApply: expect.any(Function),
      }),
    );
  });

  it('releases recovery ownership after failure and retains new edits made during the transaction', async () => {
    const f = fixture();
    const release = vi.fn();
    const beginRecovery = vi.fn(() => release);
    f.vfs.resolveFileConflict.mockImplementation(async (_project, _file, _resolution, options) => {
      options?.beforeApply?.();
      f.session.revision++;
      f.session.workingContent = { text: 'new edit' };
    });
    await expect(
      recoverWorkspaceFile({ ...f.options, beginRecovery, resolution: 'accept-remote' }),
    ).rejects.toThrow('新编辑仍已保留');
    expect(beginRecovery).toHaveBeenCalledWith(['file']);
    expect(release).toHaveBeenCalledTimes(1);
    expect(f.editor.commands.execute).not.toHaveBeenCalled();
    expect(f.session.workingContent).toEqual({ text: 'new edit' });
  });
  it('cleans a confirmed remote deletion with explicit consent and closes a clean stale tab', async () => {
    const f = fixture();
    f.session.dirty = false;
    f.vfs.inspectSyncRecovery.mockResolvedValue({
      fileId: 'file',
      affectedFileIds: ['file'],
      expectedLocalRevisions: { file: 3 },
      conflicts: [],
      unknownOperationIds: [],
      remoteRevisions: { file: { exists: false } },
      fileNames: { file: '已删除数据库' },
      deletion: { allowed: true, reason: '远端已移除' },
    } as never);
    f.vfs.getNode.mockResolvedValue(undefined as never);
    await expect(
      recoverWorkspaceFile({ ...f.options, resolution: 'accept-deletion' }),
    ).resolves.toBe(true);
    expect(f.options.confirm).toHaveBeenCalledWith(expect.stringContaining('清理已从远端目录移除'));
    expect(f.options.confirm).toHaveBeenCalledWith(expect.stringContaining('已删除数据库'));
    expect(f.vfs.resolveFileConflict).toHaveBeenCalledWith(
      'project',
      'file',
      'accept-deletion',
      expect.any(Object),
    );
    expect(f.editor.commands.execute).toHaveBeenCalledWith(
      'tab.close',
      expect.objectContaining({ fileId: 'file', expectedSessionContent: { text: 'unsaved' } }),
    );
  });

  it('keeps missing remote files out of ordinary batch restore but permits separately confirmed cleanup', async () => {
    const f = fixture();
    f.session.dirty = false;
    f.vfs.inspectSyncRecovery.mockResolvedValue({
      fileId: 'file',
      affectedFileIds: ['file'],
      expectedLocalRevisions: { file: 3 },
      conflicts: [],
      unknownOperationIds: [],
      remoteRevisions: { file: { exists: false } },
      deletion: { allowed: true, reason: '远端已移除' },
    } as never);
    const options = { ...f.options, fileIds: ['file'], assertSafe: vi.fn() };
    expect(
      (await recoverWorkspaceFiles({ ...options, resolution: 'accept-remote' })).skipped,
    ).toHaveLength(1);
    expect(f.vfs.resolveFileConflict).not.toHaveBeenCalled();
    expect(
      (await recoverWorkspaceFiles({ ...options, resolution: 'accept-deletion' })).resolvedFileIds,
    ).toEqual(['file']);
    f.session.dirty = true;
    expect(
      (await recoverWorkspaceFiles({ ...options, resolution: 'accept-deletion' })).skipped,
    ).toHaveLength(1);
    expect(f.vfs.resolveFileConflict).toHaveBeenCalledTimes(1);
  });

  it('rejects cleanup when remote deletion has not been verified or a request is uncertain', async () => {
    const f = fixture();
    await expect(
      recoverWorkspaceFile({ ...f.options, resolution: 'accept-deletion' }),
    ).rejects.toThrow('尚未核实');
    f.vfs.inspectSyncRecovery.mockResolvedValue({
      fileId: 'file',
      affectedFileIds: ['file'],
      expectedLocalRevisions: { file: 3 },
      conflicts: [],
      unknownOperationIds: ['operation'],
      deletion: { allowed: true, reason: '' },
    } as never);
    await expect(
      recoverWorkspaceFile({ ...f.options, resolution: 'accept-deletion' }),
    ).rejects.toThrow('结果尚未确认');
    expect(f.vfs.resolveFileConflict).not.toHaveBeenCalled();
  });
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
      expect.objectContaining({ fileId: 'file', expectedSessionContent: { text: 'unsaved' } }),
    );
    expect(f.vfs.resolveFileConflict.mock.invocationCallOrder[0]).toBeLessThan(
      f.editor.commands.execute.mock.invocationCallOrder[0]!,
    );
  });
  it('keeps the explicitly chosen local editor content even while its dirty mirror is false', async () => {
    const f = fixture();
    f.session.dirty = false;
    await recoverWorkspaceFile(f.options);
    expect(f.vfs.resolveFileConflict.mock.calls[0]?.[3]?.localContents).toEqual({
      file: { text: 'unsaved' },
    });
    await recoverWorkspaceFile({ ...f.options, resolution: 'accept-remote' });
    expect(f.vfs.resolveFileConflict.mock.calls[1]?.[3]?.localContents).toEqual({});
  });
  it('cancelling leaves content and queues untouched', async () => {
    const f = fixture();
    f.options.confirm.mockResolvedValue(false);
    await expect(recoverWorkspaceFile(f.options)).resolves.toBe(false);
    expect(f.vfs.resolveFileConflict).not.toHaveBeenCalled();
    expect(f.editor.commands.execute).not.toHaveBeenCalled();
  });
  it.each(['keep-local', 'accept-remote'] as const)(
    'completes %s when renderer echoes only change revision and dirty mirrors',
    async (resolution) => {
      const f = fixture();
      f.session.dirty = false;
      f.options.confirm.mockImplementation(async () => {
        f.session.dirty = true;
        f.session.revision++;
        f.session.workingContent = structuredClone(f.session.workingContent);
        return true;
      });
      f.vfs.resolveFileConflict.mockImplementation(async (_p, _f, _r, options) => {
        options?.beforeApply?.();
        f.session.revision++;
      });
      await expect(recoverWorkspaceFile({ ...f.options, resolution })).resolves.toBe(true);
      expect(f.editor.commands.execute).toHaveBeenCalledWith(
        'tab.reloadFromVfs',
        expect.objectContaining({ expectedSessionContent: { text: 'unsaved' } }),
      );
    },
  );
  it('rejects edits made during confirmation before touching persisted recovery', async () => {
    const f = fixture();
    f.options.confirm.mockImplementation(async () => {
      f.session.revision++;
      f.session.workingContent.text = 'new edit';
      return true;
    });
    await expect(recoverWorkspaceFile(f.options)).rejects.toThrow('又有修改');
    expect(f.vfs.resolveFileConflict).not.toHaveBeenCalled();
  });
  it('checks edits again at the transaction boundary and never reloads after backup failure', async () => {
    const f = fixture();
    f.vfs.resolveFileConflict.mockImplementation(async (_p, _f, _r, options) => {
      f.session.revision++;
      f.session.workingContent = { text: 'new edit' };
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
      f.session.workingContent = { text: 'new edit' };
    });
    await expect(recoverWorkspaceFile(f.options)).rejects.toMatchObject({
      message: expect.stringContaining('新编辑仍已保留'),
      applied: true,
      code: 'WORKSPACE_RECOVERY_LOCAL_EDIT_RETAINED',
    });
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
      expect.objectContaining({ expectedSessionContent: { text: 'unsaved' } }),
    );
  });
  it('reports pending synchronization when a genuine newer edit prevents editor adoption', async () => {
    const f = fixture();
    const pending = Object.assign(new Error('接口仍阻塞同步'), {
      applied: true,
      code: 'WORKSPACE_RECOVERY_PENDING',
    });
    f.vfs.resolveFileConflict.mockImplementation(async () => {
      f.session.workingContent = { text: 'new edit' };
      throw pending;
    });
    await expect(recoverWorkspaceFile(f.options)).rejects.toBe(pending);
    expect(f.editor.commands.execute).not.toHaveBeenCalled();
    expect(f.session.workingContent).toEqual({ text: 'new edit' });
  });
  it('adopts the selected content if a background refresh already echoed it into the editor', async () => {
    const f = fixture();
    f.vfs.resolveFileConflict.mockImplementation(async () => {
      f.session.workingContent = { text: 'persisted' };
      f.session.revision++;
    });
    await expect(recoverWorkspaceFile({ ...f.options, resolution: 'accept-remote' })).resolves.toBe(
      true,
    );
    expect(f.editor.commands.execute).toHaveBeenCalledWith(
      'tab.reloadFromVfs',
      expect.objectContaining({
        content: { text: 'persisted' },
        expectedSessionContent: { text: 'persisted' },
      }),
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
  it('preserves new content received during async metadata lookup', async () => {
    const f = fixture();
    f.vfs.getNode
      .mockImplementationOnce(async () => ({ id: 'file', name: '草稿' }) as never)
      .mockImplementationOnce(async () => {
        f.session.revision++;
        f.session.workingContent = { text: 'new edit' };
        return { id: 'file', name: '草稿' } as never;
      });
    f.editor.commands.execute.mockResolvedValue({
      reloaded: false,
      reason: 'session-changed',
    } as never);
    await expect(recoverWorkspaceFile(f.options)).rejects.toThrow('新编辑仍已保留');
    expect(f.editor.commands.execute).not.toHaveBeenCalled();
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
    expect(f.options.confirm).toHaveBeenCalledWith(expect.stringContaining('草稿, 草稿'));
    expect(f.vfs.resolveFileConflict).not.toHaveBeenCalled();
  });
});

describe('recoverWorkspaceFiles', () => {
  it('reuses the batch previews for consent and execution without repeated complete inspections', async () => {
    const f = fixture();
    f.session.dirty = false;
    const preview = await f.vfs.inspectSyncRecovery();
    f.vfs.inspectSyncRecovery.mockClear();
    const result = await recoverWorkspaceFiles({
      ...f.options,
      resolution: 'accept-remote',
      fileIds: ['file'],
      previews: [preview],
      assertSafe: vi.fn(),
    });
    expect(result.resolvedFileIds).toEqual(['file']);
    expect(f.vfs.inspectSyncRecovery).not.toHaveBeenCalled();
    expect(f.vfs.resolveFileConflict).toHaveBeenCalledOnce();
    expect(f.vfs.resolveFileConflict.mock.calls[0]?.[3]?.expectedLocalRevisions).toEqual({
      file: 3,
    });
  });

  it.each(['file', 'related'])(
    'does not treat absent remote %s as an instruction to delete the local atomic scope',
    async (missingId) => {
      const f = fixture();
      f.session.dirty = false;
      f.vfs.inspectSyncRecovery.mockImplementation(async (_project?: string, id = 'file') => ({
        fileId: id,
        affectedFileIds: ['file', 'related'],
        expectedLocalRevisions: { file: 3, related: 1 },
        conflicts: [],
        unknownOperationIds: [],
        remoteRevisions: {
          file: { exists: missingId !== 'file' },
          related: { exists: missingId !== 'related' },
        },
      }));
      const result = await recoverWorkspaceFiles({
        ...f.options,
        resolution: 'accept-remote',
        fileIds: ['file'],
        assertSafe: vi.fn(),
      });
      expect(result.skipped).toEqual([
        { fileId: 'file', reason: expect.stringContaining('远端草稿不存在') },
      ]);
      expect(result.resolvedFileIds).toEqual([]);
      expect(f.vfs.resolveFileConflict).not.toHaveBeenCalled();
      expect(f.editor.commands.execute).not.toHaveBeenCalled();
    },
  );

  it('allows an absent React sidecar only when its inspected remote bundle owner exists', async () => {
    const f = fixture();
    f.session.dirty = false;
    f.vfs.inspectSyncRecovery.mockImplementation(async (_project?: string, id = 'file') => ({
      fileId: id,
      ownerFileId: 'file',
      affectedFileIds: ['file', 'sidecar'],
      expectedLocalRevisions: { file: 3, sidecar: 1 },
      conflicts: [],
      unknownOperationIds: [],
      remoteRevisions: { file: { exists: true }, sidecar: { exists: false } },
      restore: { allowed: true, reason: 'complete remote React owner bundle verified' },
    }));
    const result = await recoverWorkspaceFiles({
      ...f.options,
      resolution: 'accept-remote',
      fileIds: ['sidecar'],
      assertSafe: vi.fn(),
    });
    expect(result.resolvedFileIds).toEqual(['file', 'sidecar']);
    expect(f.vfs.resolveFileConflict).toHaveBeenCalledTimes(1);
  });

  it('allows an absent alias only when its verified canonical remote identity exists', async () => {
    const f = fixture();
    f.session.dirty = false;
    f.vfs.inspectSyncRecovery.mockResolvedValue({
      fileId: 'file',
      affectedFileIds: ['file', 'canonical'],
      expectedLocalRevisions: { file: 3, canonical: 1 },
      conflicts: [{ fileId: 'file', remoteFileId: 'canonical' }],
      unknownOperationIds: [],
      remoteRevisions: { file: { exists: false }, canonical: { exists: true } },
      restore: { allowed: true, reason: 'canonical remote body verified' },
    } as never);
    const result = await recoverWorkspaceFiles({
      ...f.options,
      resolution: 'accept-remote',
      fileIds: ['file'],
      assertSafe: vi.fn(),
    });
    expect(result.resolvedFileIds).toEqual(['file', 'canonical']);
    expect(f.vfs.resolveFileConflict).toHaveBeenCalledTimes(1);
  });
  it('confirms the full atomic scope once and recovers overlapping selections only once', async () => {
    const f = fixture();
    f.session.dirty = false;
    f.vfs.inspectSyncRecovery.mockImplementation(async (_project?: string, fileId?: string) => ({
      fileId: fileId ?? 'file',
      affectedFileIds: ['file', 'second'],
      expectedLocalRevisions: { file: 3, second: 4 },
      remoteRevisions: { file: { exists: true, contentRevision: 'remote-seen' } },
      conflicts: [],
      unknownOperationIds: [],
    }));
    const result = await recoverWorkspaceFiles({
      ...f.options,
      fileIds: ['file', 'second'],
      assertSafe: vi.fn(),
    });
    expect(result.resolvedFileIds).toEqual(['file', 'second']);
    expect(f.options.confirm).toHaveBeenCalledExactlyOnceWith(expect.stringContaining('2 个文件'));
    expect(f.vfs.resolveFileConflict).toHaveBeenCalledTimes(1);
    expect(f.vfs.resolveFileConflict.mock.calls[0]?.[3]?.expectedRemoteRevisions).toEqual({
      file: { exists: true, contentRevision: 'remote-seen' },
    });
  });

  it('reports the final adapter CAS rejection without re-reading a newer decision', async () => {
    const f = fixture();
    f.session.dirty = false;
    f.vfs.resolveFileConflict.mockRejectedValue(
      Object.assign(new Error('本地版本已变化'), {
        code: 'WORKSPACE_RECOVERY_LOCAL_CHANGED',
      }),
    );
    const result = await recoverWorkspaceFiles({
      ...f.options,
      fileIds: ['file'],
      assertSafe: vi.fn(),
    });
    expect(result.skipped).toEqual([
      { fileId: 'file', reason: expect.stringContaining('版本已变化') },
    ]);
    expect(f.vfs.resolveFileConflict).toHaveBeenCalledOnce();
    expect(f.vfs.inspectSyncRecovery).toHaveBeenCalledOnce();
  });

  it('protects edits made while the impact confirmation is open', async () => {
    const f = fixture();
    f.session.dirty = false;
    f.options.confirm.mockImplementation(async () => {
      f.session.revision++;
      f.session.workingContent = { text: 'new edit' };
      return true;
    });
    const result = await recoverWorkspaceFiles({
      ...f.options,
      fileIds: ['file'],
      assertSafe: vi.fn(),
    });
    expect(result.skipped[0]?.reason).toContain('编辑器内容已变化');
    expect(f.vfs.resolveFileConflict).not.toHaveBeenCalled();
  });

  it('does not replay operations with an unknown submission result', async () => {
    const f = fixture();
    f.session.dirty = false;
    f.vfs.inspectSyncRecovery.mockResolvedValue({
      fileId: 'file',
      affectedFileIds: ['file'],
      expectedLocalRevisions: { file: 3 },
      conflicts: [],
      unknownOperationIds: ['sent-operation'],
    } as never);
    const result = await recoverWorkspaceFiles({
      ...f.options,
      fileIds: ['file'],
      assertSafe: vi.fn(),
    });
    expect(result.skipped[0]?.reason).toContain('原请求结果');
    expect(f.vfs.resolveFileConflict).not.toHaveBeenCalled();
  });

  it('reports failed backups and continues independent files without reporting them successful', async () => {
    const f = fixture();
    f.session.dirty = false;
    f.vfs.inspectSyncRecovery.mockImplementation(async (_project?: string, id = 'file') => ({
      fileId: id,
      affectedFileIds: [id],
      expectedLocalRevisions: { [id]: 3 },
      conflicts: [],
      unknownOperationIds: [],
    }));
    f.vfs.resolveFileConflict.mockRejectedValueOnce(new Error('备份失败'));
    const result = await recoverWorkspaceFiles({
      ...f.options,
      fileIds: ['file', 'second'],
      assertSafe: vi.fn(),
    });
    expect(result.failed).toEqual([{ fileId: 'file', reason: '备份失败' }]);
    expect(result.resolvedFileIds).toEqual(['second']);
  });

  it('reports remote version changes as skipped and never retries against the newer version', async () => {
    const f = fixture();
    f.session.dirty = false;
    f.vfs.resolveFileConflict.mockRejectedValue(
      Object.assign(new Error('远端已变化，请重新比较'), {
        code: 'WORKSPACE_RECOVERY_REMOTE_CHANGED',
      }),
    );
    const result = await recoverWorkspaceFiles({
      ...f.options,
      fileIds: ['file'],
      assertSafe: vi.fn(),
    });
    expect(result.skipped).toEqual([{ fileId: 'file', reason: '远端已变化，请重新比较' }]);
    expect(result.failed).toEqual([]);
    expect(f.vfs.resolveFileConflict).toHaveBeenCalledTimes(1);
  });
});
