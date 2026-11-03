import { act, renderHook, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  DocumentSessionManager,
  createEditor,
  createEditorCoreDisplayError,
  getEditorCoreDisplayMessage,
  TabManager,
  type EditorStateSnapshot,
  type WorkspaceSyncDetails,
  type VirtualFileSystemAdapter,
  type FileContent,
  type FSNodeMetadata,
} from '@shenbi/editor-core';
import { i18n } from '@shenbi/i18n/core';
import type { PageSchema } from '@shenbi/schema';
import { useWorkspaceHost } from './useWorkspaceHost';

const useFileWorkspaceMock = vi.fn();

vi.mock('@shenbi/editor-plugin-files', () => ({
  useFileWorkspace: (...args: unknown[]) => useFileWorkspaceMock(...args),
}));

function createSchema(name: string): PageSchema {
  return {
    id: name,
    name,
    body: [],
  };
}

function createSnapshot(name: string): EditorStateSnapshot {
  return {
    schema: createSchema(name),
    isDirty: false,
    canUndo: false,
    canRedo: false,
  };
}

function createVfs() {
  return {
    initialize: vi.fn(async () => undefined),
    listTree: vi.fn(async () => []),
    createFile: vi.fn(async () => ({ id: 'new-file' })),
    readFile: vi.fn(async () => createSchema('read-file')),
    writeFile: vi.fn(async () => undefined),
    deleteFile: vi.fn(async () => undefined),
    createDirectory: vi.fn(async () => undefined),
    getNode: vi.fn(async () => undefined),
    getNodeByPath: vi.fn(async () => undefined),
  };
}

function createMessages() {
  return {
    promptEnterFileName: '输入文件名',
    promptConfirmClose: '文件未保存，确定关闭？',
    toolbarUntitled: '未命名',
    generationLockReasonFallback: '只读',
    statusNoActiveFile: '无活动文件',
    statusUnsavedShort: '未保存',
    statusSavingShort: '保存中...',
    statusAutoSaved: '已自动保存',
    statusSavedShort: '已保存',
  };
}

function createWorkspaceFileState(overrides: Record<string, unknown> = {}) {
  return {
    activeFileId: 'page-1',
    activeFileName: 'Page 1',
    activeDocType: 'page',
    isDirty: false,
    canUndo: false,
    canRedo: false,
    fileStatus: '已保存',
    showPageContextPanel: true,
    filesPrimaryPanel: undefined,
    filesPrimaryPanelOptions: undefined,
    filesSidebarTab: undefined,
    filesSidebarTabOptions: undefined,
    handleSave: vi.fn(),
    handleUndo: vi.fn(),
    handleRedo: vi.fn(),
    refreshFiles: vi.fn(),
    ...overrides,
  };
}

function renderWorkspaceHost(options: Parameters<typeof useWorkspaceHost>[0]) {
  return renderHook(() => useWorkspaceHost(options));
}

async function renderNativeReloadHost(
  getSyncDetails?: (projectId: string) => Promise<WorkspaceSyncDetails>,
) {
  Object.defineProperty(globalThis, 'indexedDB', { configurable: true, value: {} });
  useFileWorkspaceMock.mockReturnValue(createWorkspaceFileState());
  const fileId = 'native-api-node';
  const node: FSNodeMetadata = {
    id: fileId,
    name: 'Native API',
    type: 'file',
    docType: 'api',
    parentId: null,
    path: '/Native API.api.json',
    createdAt: 1,
    updatedAt: 1,
  };
  const oldBody = {
    id: 'native-artifact',
    name: 'Native API',
    type: 'api-gateway',
    nodes: [],
    edges: [],
    notes: [],
  };
  const freshBody = { ...oldBody, notes: [{ id: 'native-1' }, { id: 'native-2' }] };
  let body: FileContent = oldBody;
  const reloadRemoteFile = vi.fn(
    async (_project: string, _file: string, options?: { beforeApply?: () => void }) => {
      options?.beforeApply?.();
      body = freshBody;
      return freshBody;
    },
  );
  const vfs = {
    ...createVfs(),
    ...(getSyncDetails ? { getSyncDetails } : {}),
    getNode: vi.fn(async () => node),
    listTree: vi.fn(async () => [node]),
    readFile: vi.fn(async () => body),
    reloadRemoteFile,
  };
  const tabManager = new TabManager();
  const editor = createEditor({
    tabManager,
    vfs: vfs as unknown as VirtualFileSystemAdapter,
    projectId: 'project-1',
  });
  await editor.commands.execute('tab.open', { fileId, preview: false });
  const actualExecute = editor.commands.execute.bind(editor.commands);
  const execute = vi.spyOn(editor.commands, 'execute');
  const options: Parameters<typeof useWorkspaceHost>[0] = {
    appMode: 'shell',
    activeProjectId: 'project-1',
    activeScenarioSnapshot: createSnapshot('scenario'),
    fileEditor: editor,
    shellSnapshot: {
      schema: createSchema('shell'),
      currentFileId: fileId,
      isDirty: false,
      canUndo: false,
      canRedo: false,
    },
    tabManager,
    vfs,
    createEmptySchema: () => createSchema('empty'),
    messages: createMessages(),
    notifications: { warning: vi.fn(), error: vi.fn(), success: vi.fn() },
  };
  const hook = renderHook(({ options }) => useWorkspaceHost(options), {
    initialProps: { options },
  });
  await waitFor(() => expect(hook.result.current.filesystemService?.reloadFile).toBeDefined());
  return {
    ...hook,
    options,
    editor,
    actualExecute,
    execute,
    tabManager,
    vfs,
    fileId,
    oldBody,
    freshBody,
    readBody: () => body,
  };
}

describe('native single-file reload bridge', () => {
  it('an explicit conflict choice reuses the inspected CAS and preserves the working copy for backup without a second confirmation', async () => {
    const host = await renderNativeReloadHost();
    const preview = {
      fileId: host.fileId,
      affectedFileIds: [host.fileId],
      expectedLocalRevisions: { [host.fileId]: 7 },
      remoteRevisions: {
        [host.fileId]: { exists: true, nodeRevision: 'n7', contentRevision: 'r7' },
      },
      conflicts: [],
      unknownOperationIds: [],
      restore: { allowed: true, reason: 'verified' },
    };
    const resolveFileConflict = vi.fn(async () => undefined);
    Object.assign(host.vfs, {
      inspectSyncRecovery: vi.fn(async () => preview),
      resolveFileConflict,
    });
    const working = { ...host.oldBody, notes: [{ id: 'unsaved' }] };
    act(() => {
      host.editor.sessions!.updateWorkingContent(host.fileId, working, true);
      host.editor.eventBus.emit('file:saveConflict', { fileId: host.fileId, message: '正文冲突' });
    });
    const confirm = vi.spyOn(window, 'confirm').mockReturnValue(false);
    await act(async () => {
      await host.result.current.handleResolveFileConflict(
        host.fileId,
        'accept-remote',
        undefined,
        preview.remoteRevisions,
        preview,
      );
    });
    expect(confirm).not.toHaveBeenCalled();
    expect(resolveFileConflict).toHaveBeenCalledExactlyOnceWith(
      'project-1',
      host.fileId,
      'accept-remote',
      expect.objectContaining({
        expectedLocalRevisions: preview.expectedLocalRevisions,
        expectedRemoteRevisions: preview.remoteRevisions,
        localContents: { [host.fileId]: working },
      }),
    );
  });

  it('queues only confirmed asynchronous version conflicts with an outstanding write and does not reopen dismissed ones', async () => {
    const details: WorkspaceSyncDetails = {
      summary: {
        mode: 'v2',
        revision: '1',
        pending: 0,
        syncing: 0,
        failed: 0,
        conflicts: 1,
        online: true,
        blocked: {
          code: 'WORKSPACE_VERSION_CONFLICT',
          message: '服务器正文变化',
          operationId: 'operation-1',
        },
      },
      operations: [
        {
          id: 'operation-1',
          aggregateIds: ['native-api-node'],
          state: 'conflict',
          attempts: 1,
          nextAttemptAt: 0,
          createdAt: 1,
          updatedAt: 2,
        },
      ],
      conflicts: [
        {
          id: 'conflict:operation-1',
          projectId: 'project-1',
          fileId: 'native-api-node',
          operationId: 'operation-1',
          reason: '服务器正文变化',
          createdAt: 1,
        },
      ],
    };
    const getSyncDetails = vi.fn(async (_project: string) => details);
    const host = await renderNativeReloadHost(getSyncDetails);
    await waitFor(() => expect(host.result.current.syncRecoveryMode).toBe('save-conflict'));
    expect(host.result.current.syncRecoveryFileId).toBe(host.fileId);
    act(() => host.result.current.handleCloseSyncRecovery());
    await act(async () => {
      await host.result.current.handleRefreshWorkspaceSync();
    });
    expect(host.result.current.syncRecoveryOpen).toBe(false);
    getSyncDetails.mockImplementation(async (project) =>
      project === 'project-1'
        ? details
        : {
            ...details,
            operations: [],
            conflicts: [],
            summary: { ...details.summary, conflicts: 0 },
          },
    );
    host.rerender({ options: { ...host.options, activeProjectId: 'new-project' } });
    expect(host.result.current.syncRecoveryOpen).toBe(false);
    await act(async () => {
      await host.result.current.handleRefreshWorkspaceSync();
    });
    expect(host.result.current.syncRecoveryOpen).toBe(false);
    host.unmount();

    const clean = await renderNativeReloadHost(async () => ({ ...details, operations: [] }));
    await act(async () => {
      await clean.result.current.handleRefreshWorkspaceSync();
    });
    expect(clean.result.current.syncRecoveryOpen).toBe(false);
    clean.unmount();

    const other = await renderNativeReloadHost(async () => ({
      ...details,
      summary: {
        ...details.summary,
        blocked: {
          code: 'WORKSPACE_PATH_CONFLICT',
          message: '同名文件',
          operationId: 'operation-1',
        },
      },
    }));
    await act(async () => {
      await other.result.current.handleRefreshWorkspaceSync();
    });
    expect(other.result.current.syncRecoveryOpen).toBe(false);
    other.unmount();
  });

  it('save-conflict events do not cross workspace scope or retain queued files after a project switch', async () => {
    const host = await renderNativeReloadHost();
    act(() => {
      host.editor.eventBus.emit('file:saveConflict', { fileId: host.fileId, message: '正文冲突' });
      host.editor.eventBus.emit('file:saveConflict', { fileId: 'other-file', message: '正文冲突' });
    });
    expect(host.result.current.syncRecoveryOpen).toBe(true);
    host.rerender({ options: { ...host.options, activeProjectId: 'new-project' } });
    expect(host.result.current.syncRecoveryOpen).toBe(false);
    act(() => host.result.current.handleCloseSyncRecovery());
    expect(host.result.current.syncRecoveryOpen).toBe(false);
    expect(host.result.current.syncRecoveryFileId).toBeUndefined();
  });

  it('uses the production host and core reload command to update a clean tab without force or save', async () => {
    const host = await renderNativeReloadHost();
    const beforeContent = structuredClone(
      host.editor.sessions!.getSession(host.fileId)!.workingContent,
    );
    let content: unknown;
    await act(async () => {
      content = await host.result.current.filesystemService!.reloadFile!(host.fileId);
    });
    expect(content).toEqual(host.freshBody);
    expect(host.vfs.reloadRemoteFile).toHaveBeenCalledExactlyOnceWith('project-1', host.fileId, {
      beforeApply: expect.any(Function),
    });
    expect(host.execute).toHaveBeenCalledWith('tab.reloadFromVfs', {
      fileId: host.fileId,
      content: host.freshBody,
      source: 'external',
      expectedSessionContent: beforeContent,
    });
    expect(host.editor.sessions!.getSession(host.fileId)?.workingContent).toEqual(host.freshBody);
    expect(host.tabManager.getTab(host.fileId)?.isDirty).toBe(false);
    expect(host.vfs.writeFile).not.toHaveBeenCalled();
    expect(host.execute.mock.calls.some(([name]) => name.includes('save'))).toBe(false);
    host.unmount();
    host.editor.destroy();
  });

  it('rejects an already dirty native session without calling reload or overwriting its working body', async () => {
    const host = await renderNativeReloadHost();
    const edited = { ...host.oldBody, name: 'Unsaved user edit' };
    act(() => {
      host.editor.sessions!.updateWorkingContent(host.fileId, edited, true);
    });
    await expect(host.result.current.filesystemService!.reloadFile!(host.fileId)).rejects.toThrow();
    expect(host.vfs.reloadRemoteFile).not.toHaveBeenCalled();
    expect(host.editor.sessions!.getSession(host.fileId)?.workingContent).toEqual(edited);
    expect(host.readBody()).toEqual(host.oldBody);
    expect(host.vfs.writeFile).not.toHaveBeenCalled();
    host.unmount();
    host.editor.destroy();
  });

  it('rechecks the real session revision immediately before native cache adoption', async () => {
    const host = await renderNativeReloadHost();
    let entered!: () => void;
    let finish!: () => void;
    const waiting = new Promise<void>((resolve) => {
      entered = resolve;
    });
    const release = new Promise<void>((resolve) => {
      finish = resolve;
    });
    host.vfs.reloadRemoteFile.mockImplementationOnce(async (_project, _file, options) => {
      entered();
      await release;
      options?.beforeApply?.();
      return host.freshBody;
    });
    const pending = host.result.current.filesystemService!.reloadFile!(host.fileId);
    const rejected = expect(pending).rejects.toThrow();
    await waiting;
    const edited = { ...host.oldBody, name: 'Typing during native read' };
    act(() => {
      host.editor.sessions!.updateWorkingContent(host.fileId, edited, true);
    });
    finish();
    await rejected;
    expect(host.execute.mock.calls.some(([name]) => name === 'tab.reloadFromVfs')).toBe(false);
    expect(host.editor.sessions!.getSession(host.fileId)?.workingContent).toEqual(edited);
    expect(host.readBody()).toEqual(host.oldBody);
    expect(host.vfs.writeFile).not.toHaveBeenCalled();
    host.unmount();
    host.editor.destroy();
  });

  it('shares a pending native read and core adoption, then makes a new read after settlement', async () => {
    const host = await renderNativeReloadHost();
    let entered!: () => void;
    let finish!: () => void;
    const waiting = new Promise<void>((resolve) => (entered = resolve));
    const release = new Promise<void>((resolve) => (finish = resolve));
    host.vfs.reloadRemoteFile.mockImplementationOnce(async (_project, _file, options) => {
      entered();
      await release;
      options?.beforeApply?.();
      return host.freshBody;
    });
    const reload = host.result.current.filesystemService!.reloadFile!;
    const first = reload(host.fileId);
    const second = reload(host.fileId);
    await waiting;
    await act(async () => {
      finish();
      expect(await Promise.all([first, second])).toEqual([host.freshBody, host.freshBody]);
    });
    expect(host.vfs.reloadRemoteFile).toHaveBeenCalledTimes(1);
    expect(host.execute.mock.calls.filter(([name]) => name === 'tab.reloadFromVfs')).toHaveLength(
      1,
    );
    await act(async () => {
      expect(await reload(host.fileId)).toEqual(host.freshBody);
    });
    expect(host.vfs.reloadRemoteFile).toHaveBeenCalledTimes(2);
    expect(host.vfs.writeFile).not.toHaveBeenCalled();
    host.unmount();
    host.editor.destroy();
  });

  it('rejects all shared readers when the session becomes dirty before adoption', async () => {
    const host = await renderNativeReloadHost();
    let entered!: () => void;
    let finish!: () => void;
    const waiting = new Promise<void>((resolve) => (entered = resolve));
    const release = new Promise<void>((resolve) => (finish = resolve));
    host.vfs.reloadRemoteFile.mockImplementationOnce(async (_project, _file, options) => {
      entered();
      await release;
      options?.beforeApply?.();
      return host.freshBody;
    });
    const reload = host.result.current.filesystemService!.reloadFile!;
    const rejected = Promise.all([
      expect(reload(host.fileId)).rejects.toThrow(),
      expect(reload(host.fileId)).rejects.toThrow(),
    ]);
    await waiting;
    const edited = { ...host.oldBody, name: 'Edit while both readers wait' };
    act(() => host.editor.sessions!.updateWorkingContent(host.fileId, edited, true));
    await act(async () => {
      finish();
      await rejected;
    });
    expect(host.vfs.reloadRemoteFile).toHaveBeenCalledTimes(1);
    expect(host.execute.mock.calls.some(([name]) => name === 'tab.reloadFromVfs')).toBe(false);
    expect(host.editor.sessions!.getSession(host.fileId)?.workingContent).toEqual(edited);
    expect(host.readBody()).toEqual(host.oldBody);
    expect(host.vfs.writeFile).not.toHaveBeenCalled();
    host.unmount();
    host.editor.destroy();
  });

  it('shares the result during core adoption instead of treating its own revision advance as a local edit', async () => {
    const host = await renderNativeReloadHost();
    let applied!: () => void;
    let finish!: () => void;
    const waiting = new Promise<void>((resolve) => (applied = resolve));
    const release = new Promise<void>((resolve) => (finish = resolve));
    host.execute.mockImplementation(async (command, args) => {
      const result = await host.actualExecute(command, args);
      if (command === 'tab.reloadFromVfs') {
        applied();
        await release;
      }
      return result;
    });
    const reload = host.result.current.filesystemService!.reloadFile!;
    let first!: ReturnType<typeof reload>;
    await act(async () => {
      first = reload(host.fileId);
      await waiting;
    });
    expect(host.editor.sessions!.getSession(host.fileId)?.workingContent).toEqual(host.freshBody);
    const second = reload(host.fileId);
    await act(async () => {
      // Let the new reader finish resolving its identity while core is still pending.
      await Promise.resolve();
      await Promise.resolve();
      finish();
      expect(await Promise.all([first, second])).toEqual([host.freshBody, host.freshBody]);
    });
    expect(host.vfs.reloadRemoteFile).toHaveBeenCalledTimes(1);
    expect(host.execute.mock.calls.filter(([name]) => name === 'tab.reloadFromVfs')).toHaveLength(
      1,
    );
    expect(host.vfs.writeFile).not.toHaveBeenCalled();
    host.unmount();
    host.editor.destroy();
  });

  it('preserves a new dirty edit and rejects the pending result after core adoption', async () => {
    const host = await renderNativeReloadHost();
    let applied!: () => void;
    let finish!: () => void;
    const waiting = new Promise<void>((resolve) => (applied = resolve));
    const release = new Promise<void>((resolve) => (finish = resolve));
    host.execute.mockImplementation(async (command, args) => {
      const result = await host.actualExecute(command, args);
      if (command === 'tab.reloadFromVfs') {
        applied();
        await release;
      }
      return result;
    });
    let rejected!: Promise<void>;
    await act(async () => {
      rejected = expect(
        host.result.current.filesystemService!.reloadFile!(host.fileId),
      ).rejects.toThrow();
      await waiting;
    });
    const edited = { ...host.freshBody, name: 'Edit after the clean baseline was adopted' };
    act(() => host.editor.sessions!.updateWorkingContent(host.fileId, edited, true));
    await expect(host.result.current.filesystemService!.reloadFile!(host.fileId)).rejects.toThrow();
    await act(async () => {
      finish();
      await rejected;
    });
    expect(host.vfs.reloadRemoteFile).toHaveBeenCalledTimes(1);
    expect(host.editor.sessions!.getSession(host.fileId)?.workingContent).toEqual(edited);
    expect(host.editor.sessions!.getSession(host.fileId)?.dirty).toBe(true);
    expect(host.vfs.writeFile).not.toHaveBeenCalled();
    host.unmount();
    host.editor.destroy();
  });

  it('shares a failed read without retrying it and releases the gate for a later explicit read', async () => {
    const host = await renderNativeReloadHost();
    const failure = new Error('Native transport unavailable');
    host.vfs.reloadRemoteFile.mockRejectedValueOnce(failure);
    const reload = host.result.current.filesystemService!.reloadFile!;
    await act(async () => {
      const results = await Promise.allSettled([reload(host.fileId), reload(host.fileId)]);
      expect(results).toEqual([
        { status: 'rejected', reason: failure },
        { status: 'rejected', reason: failure },
      ]);
    });
    expect(host.vfs.reloadRemoteFile).toHaveBeenCalledTimes(1);
    expect(host.execute.mock.calls.some(([name]) => name === 'tab.reloadFromVfs')).toBe(false);
    expect(host.readBody()).toEqual(host.oldBody);
    await act(async () => {
      expect(await reload(host.fileId)).toEqual(host.freshBody);
    });
    expect(host.vfs.reloadRemoteFile).toHaveBeenCalledTimes(2);
    expect(host.vfs.writeFile).not.toHaveBeenCalled();
    host.unmount();
    host.editor.destroy();
  });

  it.each(['unmount', 'application', 'vfs'] as const)(
    'rejects pending readers after actual %s replacement without adopting content',
    async (change) => {
      const host = await renderNativeReloadHost();
      let entered!: () => void;
      let finish!: () => void;
      const waiting = new Promise<void>((resolve) => (entered = resolve));
      const release = new Promise<void>((resolve) => (finish = resolve));
      host.vfs.reloadRemoteFile.mockImplementationOnce(async (_project, _file, options) => {
        entered();
        await release;
        options?.beforeApply?.();
        return host.freshBody;
      });
      const rejected = Promise.all([
        expect(host.result.current.filesystemService!.reloadFile!(host.fileId)).rejects.toThrow(),
        expect(host.result.current.filesystemService!.reloadFile!(host.fileId)).rejects.toThrow(),
      ]);
      await waiting;
      if (change === 'unmount') host.unmount();
      else
        host.rerender({
          options: {
            ...host.options,
            ...(change === 'application'
              ? { activeProjectId: 'project-2' }
              : { vfs: { ...host.vfs } }),
          },
        });
      await act(async () => {
        finish();
        await rejected;
      });
      expect(host.vfs.reloadRemoteFile).toHaveBeenCalledTimes(1);
      expect(host.execute.mock.calls.some(([name]) => name === 'tab.reloadFromVfs')).toBe(false);
      expect(host.editor.sessions!.getSession(host.fileId)?.workingContent).toEqual(host.oldBody);
      expect(host.readBody()).toEqual(host.oldBody);
      expect(host.vfs.writeFile).not.toHaveBeenCalled();
      if (change !== 'unmount') host.unmount();
      host.editor.destroy();
    },
  );

  it.each(['success', 'failure'] as const)(
    'waits for the new application bootstrap when the previous application finishes with %s',
    async (previousResult) => {
      let finishA!: (details: WorkspaceSyncDetails) => void;
      let failA!: (error: Error) => void;
      let finishB!: (details: WorkspaceSyncDetails) => void;
      const bootstrapA = new Promise<WorkspaceSyncDetails>((resolve, reject) => {
        finishA = resolve;
        failA = reject;
      });
      const bootstrapB = new Promise<WorkspaceSyncDetails>((resolve) => (finishB = resolve));
      const getSyncDetails = vi.fn((projectId: string) =>
        projectId === 'project-1' ? bootstrapA : bootstrapB,
      );
      const host = await renderNativeReloadHost(getSyncDetails);
      const oldReads = Promise.allSettled([
        host.result.current.filesystemService!.listTree(),
        host.result.current.filesystemService!.reloadFile!(host.fileId),
      ]);
      const fileIdB = 'native-api-node-b';
      const nodeB: FSNodeMetadata = {
        id: fileIdB,
        name: 'Native B',
        type: 'file',
        docType: 'api',
        parentId: null,
        path: '/Native B.api.json',
        createdAt: 1,
        updatedAt: 1,
      };
      const bodyB = { ...host.freshBody, id: 'native-artifact-b' };
      let readyB = false;
      host.vfs.getNode.mockImplementation(async () => nodeB);
      host.vfs.listTree.mockImplementation(async () => (readyB ? [nodeB] : []));
      host.vfs.reloadRemoteFile.mockImplementation(async (projectId, fileId, options) => {
        expect(projectId).toBe('project-2');
        expect(fileId).toBe(fileIdB);
        if (!readyB) throw new Error('The new application bootstrap is still pending.');
        options?.beforeApply?.();
        return bodyB;
      });
      host.rerender({ options: { ...host.options, activeProjectId: 'project-2' } });
      await waitFor(() => expect(host.vfs.initialize).toHaveBeenCalledWith('project-2'));
      await waitFor(() => expect(host.result.current.vfsInitialized).toBe(true));
      let newReadsSettled = false;
      const newReads = Promise.allSettled([
        host.result.current.filesystemService!.listTree(),
        host.result.current.filesystemService!.reloadFile!(fileIdB),
      ]).then((results) => {
        newReadsSettled = true;
        return results;
      });
      await act(async () => {
        if (previousResult === 'success') finishA(cleanSyncDetails());
        else failA(new Error('Previous application bootstrap failed.'));
        expect((await oldReads).every((result) => result.status === 'rejected')).toBe(true);
      });
      expect(newReadsSettled).toBe(false);
      expect(host.vfs.reloadRemoteFile).not.toHaveBeenCalled();
      expect(getSyncDetails).toHaveBeenCalledWith('project-2');
      await act(async () => {
        readyB = true;
        finishB(cleanSyncDetails());
        const results = await newReads;
        expect(results[0]).toMatchObject({ status: 'fulfilled', value: [{ id: fileIdB }] });
        expect(results[1]).toEqual({ status: 'fulfilled', value: bodyB });
      });
      expect(host.vfs.reloadRemoteFile).toHaveBeenCalledTimes(1);
      expect(host.vfs.writeFile).not.toHaveBeenCalled();
      expect(host.execute.mock.calls.some(([name]) => name === 'tab.save')).toBe(false);
      expect(host.editor.sessions!.getSession(host.fileId)?.workingContent).toEqual(host.oldBody);
      host.unmount();
      host.editor.destroy();
    },
  );

  it('does not join or bypass an in-flight explicit conflict recovery', async () => {
    const host = await renderNativeReloadHost();
    let entered!: () => void;
    let finish!: () => void;
    const waiting = new Promise<void>((resolve) => (entered = resolve));
    const release = new Promise<void>((resolve) => (finish = resolve));
    Object.assign(host.vfs, {
      inspectSyncRecovery: vi.fn(async () => ({
        fileId: host.fileId,
        affectedFileIds: [host.fileId],
        expectedLocalRevisions: { [host.fileId]: 1 },
        conflicts: [],
        unknownOperationIds: [],
      })),
      resolveFileConflict: vi.fn(async () => {
        entered();
        await release;
      }),
    });
    host.rerender({
      options: { ...host.options, dialogs: { confirmClose: vi.fn(async () => true) } },
    });
    const recovery = host.result.current.handleResolveFileConflict(host.fileId, 'accept-remote');
    await waiting;
    await expect(host.result.current.filesystemService!.reloadFile!(host.fileId)).rejects.toThrow();
    expect(host.vfs.reloadRemoteFile).not.toHaveBeenCalled();
    await act(async () => {
      finish();
      expect(await recovery).toBe(true);
    });
    expect(host.vfs.writeFile).not.toHaveBeenCalled();
    host.unmount();
    host.editor.destroy();
  });
});

function cleanSyncDetails(): WorkspaceSyncDetails {
  return {
    summary: {
      mode: 'v2',
      revision: '1',
      pending: 0,
      syncing: 0,
      failed: 0,
      conflicts: 0,
      recoveryRequired: 0,
      online: true,
    },
    operations: [],
    conflicts: [],
    fileIssues: [],
  };
}

function renderWorkspaceReload(getSyncDetails = vi.fn(async () => cleanSyncDetails())) {
  Object.defineProperty(globalThis, 'indexedDB', { configurable: true, value: {} });
  const workspaceFiles = createWorkspaceFileState();
  useFileWorkspaceMock.mockReturnValue(workspaceFiles);
  const tabManager = new TabManager();
  tabManager.openTab('page-1', {
    fileName: 'Page 1',
    filePath: '/page-1.page',
    docType: 'page',
    isDirty: false,
  });
  const history = { current: 'saved body', undoStack: ['old body'], redoStack: [] };
  tabManager.saveHistorySnapshot('page-1', history);
  const sessions = new DocumentSessionManager();
  sessions.ensureSession({
    fileId: 'inactive',
    docType: 'requirement',
    content: 'saved note',
    dirty: false,
  });
  const execute = vi.fn();
  const vfs = {
    ...createVfs(),
    getSyncDetails,
    captureProjectGeneration: vi.fn(() => {
      throw new Error('PROJECT_GENERATION_CHANGED');
    }),
    flushPendingChanges: vi.fn(),
  };
  const options: Parameters<typeof useWorkspaceHost>[0] = {
    appMode: 'shell',
    activeProjectId: 'project-1',
    activeScenarioSnapshot: createSnapshot('scenario'),
    fileEditor: { commands: { execute }, sessions },
    shellSnapshot: { ...createSnapshot('shell'), currentFileId: 'page-1' },
    tabManager,
    vfs,
    createEmptySchema: () => createSchema('empty'),
    messages: createMessages(),
    notifications: { warning: vi.fn(), error: vi.fn(), success: vi.fn() },
  };
  const view = renderHook(({ options }) => useWorkspaceHost(options), {
    initialProps: { options },
  });
  return { ...view, options, vfs, tabManager, sessions, history, execute, workspaceFiles };
}

describe('useWorkspaceHost', () => {
  afterEach(async () => {
    vi.useRealTimers();
    await i18n.changeLanguage('zh-CN');
  });

  it('refreshes a retained sync inspection error without inspecting again or losing editor state', async () => {
    await i18n.changeLanguage('zh-CN');
    const failure = createEditorCoreDisplayError('Node not found: 用户节点', 'fs.nodeNotFound', {
      nodeId: '用户节点',
    });
    const details = vi.fn(async () => cleanSyncDetails());
    const view = renderWorkspaceReload(details);
    await waitFor(() => expect(view.result.current.vfsInitialized).toBe(true));
    details.mockRejectedValueOnce(failure);
    await act(async () => {
      await expect(view.result.current.handleRefreshWorkspaceSync()).rejects.toBe(failure);
    });
    expect(view.result.current.workspaceSyncError).toContain(getEditorCoreDisplayMessage(failure));
    expect(view.result.current.workspaceSyncError).toContain('读取同步状态');
    expect(view.result.current.workspaceSyncError).toContain('涉及文件：当前工作区');
    const count = details.mock.calls.length;
    const session = view.sessions.getSession('inactive');
    await act(async () => {
      await i18n.changeLanguage('en-US');
    });
    expect(view.result.current.workspaceSyncError).toContain(
      'File or directory not found: 用户节点',
    );
    expect(view.result.current.workspaceSyncError).toContain('Read synchronization status');
    expect(details).toHaveBeenCalledTimes(count);
    expect(view.sessions.getSession('inactive')).toBe(session);
    expect(view.tabManager.getHistorySnapshot('page-1')).toBe(view.history);
    expect(failure.message).toBe('Node not found: 用户节点');
  });

  it('retains the original synchronization cause when the follow-up status refresh also fails', async () => {
    const view = renderWorkspaceReload();
    await waitFor(() => expect(view.result.current.vfsInitialized).toBe(true));
    const failure = Object.assign(new Error('revision was rejected'), {
      code: 'WORKSPACE_SYNC_REJECTED',
      fileId: 'page-1',
    });
    Object.assign(view.vfs, {
      retryWorkspaceSync: vi.fn(async () => {
        throw failure;
      }),
    });
    view.vfs.getSyncDetails.mockRejectedValueOnce(new Error('status is unavailable'));
    const before = view.sessions.getSession('inactive');
    await act(async () => {
      await expect(view.result.current.handleRetryWorkspaceSync()).rejects.toBe(failure);
    });
    expect(view.options.notifications?.error).toHaveBeenCalledWith(
      expect.stringContaining('revision was rejected'),
    );
    expect(view.options.notifications?.error).toHaveBeenCalledWith(
      expect.stringContaining('/page-1.page'),
    );
    expect(view.sessions.getSession('inactive')).toBe(before);
    expect(view.vfs.writeFile).not.toHaveBeenCalled();
    view.unmount();
  });

  it('does not report a fulfilled retry with remaining rejected files as complete', async () => {
    const view = renderWorkspaceReload();
    await waitFor(() => expect(view.result.current.vfsInitialized).toBe(true));
    const summary = {
      ...cleanSyncDetails().summary,
      failed: 1,
      blocked: { code: 'FORBIDDEN', message: 'file is not writable', fileIds: ['page-1'] },
    };
    Object.assign(view.vfs, { retryWorkspaceSync: vi.fn(async () => summary) });
    await act(async () => {
      await expect(view.result.current.handleRetryWorkspaceSync()).rejects.toMatchObject({
        code: 'WORKSPACE_SYNC_INCOMPLETE',
        fileIds: ['page-1'],
      });
    });
    expect(view.options.notifications?.error).toHaveBeenCalledWith(
      expect.stringContaining('file is not writable'),
    );
    expect(view.options.notifications?.success).not.toHaveBeenCalled();
    expect(view.vfs.writeFile).not.toHaveBeenCalled();
    view.unmount();
  });

  it('uses inspected failed file identities when the retry summary has no blocked list', async () => {
    const details = cleanSyncDetails();
    const view = renderWorkspaceReload(vi.fn(async () => details));
    await waitFor(() => expect(view.result.current.vfsInitialized).toBe(true));
    details.fileIssues = [
      {
        fileId: 'page-1',
        code: 'REJECTED',
        message: 'permission denied',
        localContentAvailable: true,
        remoteIdentityKnown: true,
      },
    ];
    Object.assign(view.vfs, {
      retryWorkspaceSync: vi.fn(async () => ({
        ...details.summary,
        failed: 1,
        lastError: 'permission denied',
      })),
    });
    await act(async () => {
      await expect(view.result.current.handleRetryWorkspaceSync()).rejects.toMatchObject({
        code: 'WORKSPACE_SYNC_INCOMPLETE',
        fileIds: ['page-1'],
      });
    });
    expect(view.options.notifications?.error).toHaveBeenCalledWith(
      expect.stringContaining('/page-1.page'),
    );
    expect(view.vfs.writeFile).not.toHaveBeenCalled();
    view.unmount();
  });

  it('awaits the reviewed server proof before reloading and rechecks edits made while proof was pending', async () => {
    const view = renderWorkspaceReload();
    await waitFor(() => expect(view.result.current.vfsInitialized).toBe(true));
    let finish!: () => void;
    const proof = new Promise<void>((resolve) => {
      finish = resolve;
    });
    const before = vi.fn(async () => {
      await proof;
    });
    const reload = vi.fn();
    let task!: Promise<void>;
    act(() => {
      task = view.result.current.reloadWorkspace(reload, before);
    });
    await waitFor(() => expect(before).toHaveBeenCalledTimes(1));
    expect(reload).not.toHaveBeenCalled();
    view.sessions.updateWorkingContent('inactive', 'late local edit', true);
    await act(async () => {
      finish();
      await expect(task).rejects.toThrow('未保存');
    });
    expect(reload).not.toHaveBeenCalled();
    expect(view.sessions.getSession('inactive')?.workingContent).toBe('late local edit');
    expect(view.result.current.shellGenerationLock).toBe(false);
  });

  it('does not reload when the asynchronous reviewed server proof fails', async () => {
    const view = renderWorkspaceReload();
    await waitFor(() => expect(view.result.current.vfsInitialized).toBe(true));
    const reload = vi.fn();
    await act(async () => {
      await expect(
        view.result.current.reloadWorkspace(reload, async () => {
          throw new Error('proof unavailable');
        }),
      ).rejects.toThrow('proof unavailable');
    });
    expect(reload).not.toHaveBeenCalled();
    expect(view.result.current.shellGenerationLock).toBe(false);
  });

  it('reloads a clean generation-blocked workspace after the version guard without mutating local content', async () => {
    const details = cleanSyncDetails();
    details.summary.blocked = { code: 'PROJECT_GENERATION_CHANGED', message: '项目版本变化' };
    const view = renderWorkspaceReload(vi.fn(async () => details));
    await waitFor(() => expect(view.result.current.vfsInitialized).toBe(true));
    view.vfs.getSyncDetails.mockClear();
    const calls: string[] = [];
    const beforeReload = vi.fn(() => calls.push('version guard'));
    const reload = vi.fn(() => calls.push('reload'));

    await act(async () => {
      await view.result.current.reloadWorkspace(reload, beforeReload);
    });

    expect(calls).toEqual(['version guard', 'reload']);
    expect(view.vfs.getSyncDetails).toHaveBeenCalledExactlyOnceWith('project-1');
    expect(view.vfs.captureProjectGeneration).not.toHaveBeenCalled();
    expect(view.vfs.flushPendingChanges).not.toHaveBeenCalled();
    expect(view.vfs.writeFile).not.toHaveBeenCalled();
    expect(view.workspaceFiles.handleSave).not.toHaveBeenCalled();
    expect(view.execute).not.toHaveBeenCalledWith('tab.close', expect.anything());
    expect(view.tabManager.getHistorySnapshot('page-1')).toBe(view.history);
    expect(view.sessions.getSession('inactive')?.workingContent).toBe('saved note');
  });

  it('keeps an inactive unsaved session intact and refuses reload before checking the remote state', async () => {
    const view = renderWorkspaceReload();
    await waitFor(() => expect(view.result.current.vfsInitialized).toBe(true));
    view.vfs.getSyncDetails.mockClear();
    view.sessions.updateWorkingContent('inactive', 'unsaved note', true);
    const reload = vi.fn();

    await expect(view.result.current.reloadWorkspace(reload)).rejects.toThrow('未保存');

    expect(view.vfs.getSyncDetails).not.toHaveBeenCalled();
    expect(reload).not.toHaveBeenCalled();
    expect(view.sessions.getSession('inactive')).toMatchObject({
      dirty: true,
      persistedContent: 'saved note',
      workingContent: 'unsaved note',
    });
    expect(view.tabManager.getHistorySnapshot('page-1')).toBe(view.history);
  });

  it.each(['pending', 'syncing', 'failed', 'conflicts', 'recoveryRequired'] as const)(
    'refuses reload when the saved workspace still has %s content',
    async (status) => {
      const details = cleanSyncDetails();
      details.summary[status] = 1;
      const view = renderWorkspaceReload(vi.fn(async () => details));
      await waitFor(() => expect(view.result.current.vfsInitialized).toBe(true));
      const reload = vi.fn();
      const beforeReload = vi.fn();

      await act(async () => {
        await expect(view.result.current.reloadWorkspace(reload, beforeReload)).rejects.toThrow(
          '待同步、冲突或待恢复',
        );
      });

      expect(reload).not.toHaveBeenCalled();
      expect(beforeReload).not.toHaveBeenCalled();
      expect(view.vfs.flushPendingChanges).not.toHaveBeenCalled();
      expect(view.tabManager.getHistorySnapshot('page-1')).toBe(view.history);
    },
  );

  it.each(['operation', 'conflict', 'recovery issue'])(
    'refuses reload for an uncategorized %s even when summary counters are zero',
    async (kind) => {
      const details = cleanSyncDetails();
      if (kind === 'operation') {
        details.operations.push({
          id: 'unknown-result',
          aggregateIds: ['page-1'],
          state: 'sending',
          attempts: 1,
          nextAttemptAt: 0,
          createdAt: 1,
          updatedAt: 1,
        });
      } else if (kind === 'conflict') {
        details.conflicts.push({
          id: 'conflict-1',
          projectId: 'project-1',
          fileId: 'page-1',
          operationId: '',
          reason: '内容冲突',
          createdAt: 1,
        });
      } else {
        details.fileIssues!.push({
          fileId: 'page-1',
          code: 'LOCAL_CONTENT_RECOVERY',
          message: '需要保留本地内容',
          localContentAvailable: true,
          remoteIdentityKnown: true,
        });
      }
      const view = renderWorkspaceReload(vi.fn(async () => details));
      await waitFor(() => expect(view.result.current.vfsInitialized).toBe(true));
      const reload = vi.fn();

      await act(async () => {
        await expect(view.result.current.reloadWorkspace(reload)).rejects.toThrow('待恢复');
      });

      expect(reload).not.toHaveBeenCalled();
      expect(view.vfs.flushPendingChanges).not.toHaveBeenCalled();
      expect(view.sessions.getSession('inactive')?.workingContent).toBe('saved note');
    },
  );

  it.each(['project switched', 'new unsaved edit'])(
    'rejects a late clean synchronization result after %s',
    async (change) => {
      let resolveDetails!: (details: WorkspaceSyncDetails) => void;
      const response = new Promise<WorkspaceSyncDetails>((resolve) => {
        resolveDetails = resolve;
      });
      const view = renderWorkspaceReload();
      await waitFor(() => expect(view.result.current.vfsInitialized).toBe(true));
      view.vfs.getSyncDetails.mockImplementationOnce(() => response);
      const reload = vi.fn();
      const beforeReload = vi.fn();
      let task!: Promise<void>;
      act(() => {
        task = view.result.current.reloadWorkspace(reload, beforeReload);
      });
      await waitFor(() => expect(view.vfs.getSyncDetails).toHaveBeenCalled());
      if (change === 'project switched') {
        view.rerender({ options: { ...view.options, activeProjectId: 'project-2' } });
      } else {
        view.sessions.updateWorkingContent('inactive', 'late local edit', true);
      }

      await act(async () => {
        resolveDetails(cleanSyncDetails());
        await expect(task).rejects.toThrow(change === 'project switched' ? '已切换' : '未保存');
      });

      expect(reload).not.toHaveBeenCalled();
      expect(beforeReload).not.toHaveBeenCalled();
      if (change === 'new unsaved edit') {
        expect(view.sessions.getSession('inactive')?.workingContent).toBe('late local edit');
      }
    },
  );

  it('keeps the workspace usable after synchronization inspection fails without attempting reload', async () => {
    const error = new Error('同步状态读取失败');
    const getSyncDetails = vi.fn(async () => cleanSyncDetails());
    const view = renderWorkspaceReload(getSyncDetails);
    await waitFor(() => expect(view.result.current.vfsInitialized).toBe(true));
    getSyncDetails.mockRejectedValueOnce(error);
    const reload = vi.fn();
    const beforeReload = vi.fn();

    await act(async () => {
      await expect(view.result.current.reloadWorkspace(reload, beforeReload)).rejects.toBe(error);
    });

    expect(reload).not.toHaveBeenCalled();
    expect(beforeReload).not.toHaveBeenCalled();
    expect(view.tabManager.getHistorySnapshot('page-1')).toBe(view.history);
    await act(async () => {
      await view.result.current.reloadWorkspace(reload, beforeReload);
    });
    expect(reload).toHaveBeenCalledOnce();
  });

  it('lets a version operation with an unverified result prevent reload and preserves its guard error', async () => {
    const view = renderWorkspaceReload();
    await waitFor(() => expect(view.result.current.vfsInitialized).toBe(true));
    const error = new Error('版本操作结果尚未核对');
    const beforeReload = vi.fn(() => {
      throw error;
    });
    const reload = vi.fn();

    await act(async () => {
      await expect(view.result.current.reloadWorkspace(reload, beforeReload)).rejects.toBe(error);
    });

    expect(beforeReload).toHaveBeenCalledOnce();
    expect(reload).not.toHaveBeenCalled();
    expect(view.sessions.getSession('inactive')?.workingContent).toBe('saved note');
    expect(view.tabManager.getHistorySnapshot('page-1')).toBe(view.history);
  });

  it('refuses inactive dirty sessions before the replacement action and closes clean file tabs after adoption', async () => {
    Object.defineProperty(globalThis, 'indexedDB', { configurable: true, value: {} });
    useFileWorkspaceMock.mockReturnValue(createWorkspaceFileState());
    const tabs = new TabManager();
    tabs.openTab('page', {
      fileName: '申请',
      filePath: '/申请.page',
      docType: 'page',
      isDirty: false,
    });
    tabs.openWorkbenchTab('version', {
      viewId: 'project.version',
      title: '项目版本',
      isDirty: false,
    });
    const sessions = new DocumentSessionManager();
    sessions.ensureSession({
      fileId: 'inactive',
      docType: 'requirement',
      content: 'local work',
      dirty: true,
    });
    const action = vi.fn(async () => ({ state: 'SUCCEEDED', dbApplied: true, generation: '1' }));
    const execute = vi.fn(async (id: string, payload?: unknown) => {
      if (id === 'tab.close') {
        const { fileId } = payload as { fileId: string };
        tabs.closeTab(fileId);
        sessions.removeSession(fileId);
      }
    });
    const replace = vi.fn(
      async (
        _project: string,
        generation: string,
        work: typeof action,
        close: () => Promise<void>,
      ) => {
        expect(generation).toBe('0');
        const receipt = await work();
        await close();
        return receipt;
      },
    );
    const vfs = { ...createVfs(), withProjectReplacement: replace };
    const { result } = renderWorkspaceHost({
      appMode: 'shell',
      activeProjectId: 'project',
      activeScenarioSnapshot: createSnapshot('scenario'),
      fileEditor: { commands: { execute }, sessions },
      shellSnapshot: createSnapshot('shell'),
      tabManager: tabs,
      vfs,
      createEmptySchema: () => createSchema('empty'),
      messages: createMessages(),
      notifications: { warning: vi.fn(), error: vi.fn(), success: vi.fn() },
    });
    await waitFor(() => expect(result.current.vfsInitialized).toBe(true));
    await expect(result.current.withProjectReplacement('0', action)).rejects.toThrow('未保存');
    expect(action).not.toHaveBeenCalled();
    expect(replace).not.toHaveBeenCalled();
    sessions.removeSession('inactive');
    await act(async () => {
      await result.current.withProjectReplacement('0', action);
    });
    expect(tabs.getTabs().map((tab) => tab.fileId)).toEqual(['workbench:version']);
    expect(execute).toHaveBeenCalledWith('editor.restoreSnapshot', {
      snapshot: { schema: createSchema('empty'), isDirty: false },
    });
  });

  it('lets confirmed recovery own related VFS notifications until sessions are reloaded', async () => {
    Object.defineProperty(globalThis, 'indexedDB', { configurable: true, value: {} });
    useFileWorkspaceMock.mockReturnValue(createWorkspaceFileState());
    const tabManager = new TabManager();
    const sessions = new DocumentSessionManager();
    for (const fileId of ['flow', 'related']) {
      tabManager.openTab(fileId, {
        filePath: `/${fileId}.flow`,
        docType: 'flow',
        fileName: fileId,
        isDirty: true,
      });
      sessions.ensureSession({
        fileId,
        docType: 'flow',
        content: { text: 'unsaved' },
        dirty: true,
      });
    }
    let notify!: (notification: { changedFileIds: string[] }) => void;
    const handlers = new Map<string, (payload: unknown) => void>();
    const execute = vi.fn(async (command: string, payload: unknown) => {
      if (command !== 'tab.reloadFromVfs') return;
      const { fileId, force } = payload as { fileId: string; force?: boolean };
      if (!force) {
        handlers.get('file:externalConflict')?.({ fileId, message: '文件有未保存修改' });
        return { reloaded: false, reason: 'dirty' };
      }
      sessions.replacePersistedContent(fileId, { text: 'remote' });
      tabManager.updateTab(fileId, { isDirty: false });
      return { reloaded: true };
    });
    const vfs = {
      ...createVfs(),
      getNode: vi.fn(async (_project: string, id: string) => ({ id, name: id }) as never),
      subscribeWorkspace: vi.fn((_project: string, listener: typeof notify) => {
        notify = listener;
        return () => {};
      }),
      inspectSyncRecovery: vi.fn(async () => ({
        fileId: 'flow',
        affectedFileIds: ['flow', 'related'],
        expectedLocalRevisions: { flow: 1, related: 1 },
        conflicts: [],
        unknownOperationIds: [],
      })),
      resolveFileConflict: vi.fn(
        async (
          _project: string,
          _id: string,
          _resolution: string,
          options: { beforeApply?(): void },
        ) => {
          options.beforeApply?.();
          notify({ changedFileIds: ['flow', 'related'] });
        },
      ),
    };
    const notifications = { warning: vi.fn(), error: vi.fn(), success: vi.fn() };
    const { result } = renderWorkspaceHost({
      appMode: 'shell',
      activeProjectId: 'project-1',
      activeScenarioSnapshot: createSnapshot('scenario'),
      fileEditor: {
        commands: { execute },
        sessions,
        eventBus: {
          on: vi.fn((name: string, handler: (payload: unknown) => void) => {
            handlers.set(name, handler);
            return () => {
              handlers.delete(name);
            };
          }),
        },
      },
      shellSnapshot: createSnapshot('shell'),
      tabManager,
      vfs,
      createEmptySchema: () => createSchema('empty'),
      messages: createMessages(),
      dialogs: { confirmClose: vi.fn(async () => true) },
      notifications,
    });
    await waitFor(() => expect(vfs.subscribeWorkspace).toHaveBeenCalled());
    await act(async () => {
      expect(await result.current.handleResolveFileConflict('flow', 'accept-remote')).toBe(true);
    });
    expect(execute.mock.calls.filter(([command]) => command === 'tab.reloadFromVfs')).toHaveLength(
      2,
    );
    expect(execute).toHaveBeenCalledWith(
      'tab.reloadFromVfs',
      expect.objectContaining({
        fileId: 'flow',
        force: true,
        expectedSessionContent: { text: 'unsaved' },
      }),
    );
    expect(sessions.getSession('flow')).toMatchObject({
      dirty: false,
      workingContent: { text: 'remote' },
    });
    expect(result.current.syncRecoveryOpen).toBe(false);
    expect(notifications.warning).not.toHaveBeenCalled();
    // Protection is released after recovery: a later independent conflict remains visible.
    await act(async () => {
      notify({ changedFileIds: ['flow'] });
    });
    await waitFor(() => expect(result.current.syncRecoveryFileId).toBe('flow'));
    expect(result.current.syncRecoveryMode).toBe('save-conflict');
    expect(result.current.syncRecoveryOpen).toBe(true);
    expect(notifications.warning).not.toHaveBeenCalled();
  });

  it('batch recovery checks host generation locks and reports skipped files after one impact confirmation', async () => {
    Object.defineProperty(globalThis, 'indexedDB', { configurable: true, value: {} });
    useFileWorkspaceMock.mockReturnValue(createWorkspaceFileState());
    const tabManager = new TabManager();
    tabManager.openTab('locked', {
      filePath: '/locked.page.json',
      docType: 'page',
      fileName: '生成中页面',
      isGenerating: true,
    });
    const vfs = {
      ...createVfs(),
      inspectSyncRecovery: vi.fn(async (_project: string, id: string) => ({
        fileId: id,
        affectedFileIds: [id],
        expectedLocalRevisions: { [id]: 1 },
        conflicts: [],
        unknownOperationIds: [],
        restore: { allowed: true, reason: 'remote bodies verified' },
      })),
      resolveFileConflict: vi.fn(async () => undefined),
    };
    const confirmClose = vi.fn(async () => true);
    const { result } = renderWorkspaceHost({
      appMode: 'shell',
      activeProjectId: 'project-1',
      activeScenarioSnapshot: createSnapshot('scenario'),
      fileEditor: { commands: { execute: vi.fn(async () => undefined) } },
      shellSnapshot: createSnapshot('shell'),
      tabManager,
      vfs,
      createEmptySchema: () => createSchema('empty'),
      messages: createMessages(),
      dialogs: { confirmClose },
      notifications: { warning: vi.fn(), error: vi.fn(), success: vi.fn() },
    });
    await waitFor(() => expect(result.current.vfsInitialized).toBe(true));
    let recoveryResult:
      | Awaited<ReturnType<typeof result.current.handleResolveFileConflicts>>
      | undefined;
    await act(async () => {
      recoveryResult = await result.current.handleResolveFileConflicts(
        ['locked', 'safe'],
        'accept-remote',
      );
    });
    expect(confirmClose).toHaveBeenCalledExactlyOnceWith(expect.stringContaining('2 个文件'));
    expect(recoveryResult?.resolvedFileIds).toEqual(['safe']);
    expect(recoveryResult?.skipped).toEqual([
      { fileId: 'locked', reason: expect.stringContaining('正在编辑、生成或保存') },
    ]);
    expect(vfs.resolveFileConflict).toHaveBeenCalledExactlyOnceWith(
      'project-1',
      'safe',
      'accept-remote',
      expect.anything(),
    );
  });

  it('opens the selected recovery entry for a stale editing session even without a persisted VFS conflict', async () => {
    useFileWorkspaceMock.mockReturnValue(createWorkspaceFileState());
    const handlers = new Map<string, (payload: unknown) => void>();
    const warning = vi.fn();
    const { result } = renderWorkspaceHost({
      appMode: 'shell',
      activeProjectId: 'project-1',
      activeScenarioSnapshot: createSnapshot('scenario'),
      fileEditor: {
        commands: { execute: vi.fn(async () => undefined) },
        eventBus: {
          on: vi.fn((name: string, handler: (payload: unknown) => void) => {
            handlers.set(name, handler);
            return () => {
              handlers.delete(name);
            };
          }),
        },
      },
      shellSnapshot: createSnapshot('shell'),
      tabManager: new TabManager(),
      vfs: createVfs(),
      createEmptySchema: () => createSchema('empty'),
      messages: createMessages(),
      notifications: { warning, error: vi.fn(), success: vi.fn() },
    });
    act(() =>
      handlers.get('file:externalConflict')?.({
        fileId: 'dirty-page',
        message: '已保留本地编辑，请比较版本',
      }),
    );
    expect(result.current.syncRecoveryOpen).toBe(true);
    expect(result.current.syncRecoveryFileId).toBe('dirty-page');
    expect(result.current.syncRecoveryMode).toBe('save-conflict');
    expect(warning).not.toHaveBeenCalled();
    act(() => {
      handlers.get('file:externalConflict')?.({
        fileId: 'dirty-page',
        message: '已保留本地编辑，请比较版本',
      });
      handlers.get('file:externalConflict')?.({
        fileId: 'dirty-page',
        message: '已保留本地编辑，请比较版本',
      });
    });
    expect(warning).not.toHaveBeenCalled();
    act(() => {
      handlers.get('file:saveConflict')?.({ fileId: 'dirty-db', message: '表结构文件正文冲突' });
      handlers.get('file:saveConflict')?.({ fileId: 'dirty-db', message: '表结构文件正文冲突' });
    });
    expect(result.current.syncRecoveryFileId).toBe('dirty-page');
    act(() => result.current.handleCloseSyncRecovery());
    expect(result.current.syncRecoveryOpen).toBe(true);
    expect(result.current.syncRecoveryFileId).toBe('dirty-db');
    act(() => result.current.handleCloseSyncRecovery());
    expect(result.current.syncRecoveryOpen).toBe(false);
    act(() =>
      handlers.get('file:externalConflict')?.({ fileId: 'dirty-page', message: '仍有未处理修改' }),
    );
    expect(warning).not.toHaveBeenCalled();
    expect(result.current.syncRecoveryOpen).toBe(true);
  });

  it('increments renderer content version for agent and external file reload saves', async () => {
    Object.defineProperty(globalThis, 'indexedDB', {
      configurable: true,
      value: {},
    });
    useFileWorkspaceMock.mockReturnValue(
      createWorkspaceFileState({
        activeFileId: 'db-1',
        activeDocType: 'tableDesign',
        activeFileName: 'DB 1',
      }),
    );
    const eventHandlers = new Map<string, (payload: unknown) => void>();
    const eventBus = {
      on: vi.fn((event: string, handler: (payload: unknown) => void) => {
        eventHandlers.set(event, handler);
        return () => eventHandlers.delete(event);
      }),
    };

    const { result } = renderWorkspaceHost({
      appMode: 'shell',
      activeProjectId: 'project-1',
      activeScenarioSnapshot: createSnapshot('scenario'),
      fileEditor: {
        commands: { execute: vi.fn(async () => undefined) },
        eventBus,
      },
      shellSnapshot: {
        schema: createSchema('shell'),
        currentFileId: 'db-1',
        isDirty: false,
        canUndo: false,
        canRedo: false,
      },
      tabManager: new TabManager(),
      vfs: createVfs(),
      createEmptySchema: () => createSchema('empty'),
      messages: createMessages(),
      notifications: {
        warning: vi.fn(),
        error: vi.fn(),
        success: vi.fn(),
      },
    });

    await waitFor(() => {
      expect(eventBus.on).toHaveBeenCalledWith('file:saved', expect.any(Function));
    });

    expect(result.current.rendererContentVersion).toBe(0);

    act(() => {
      eventHandlers.get('file:saved')?.({ fileId: 'db-1', source: 'manual' });
    });
    expect(result.current.rendererContentVersion).toBe(0);

    act(() => {
      eventHandlers.get('file:saved')?.({ fileId: 'db-1', source: 'agent' });
    });
    expect(result.current.rendererContentVersion).toBe(1);

    act(() => {
      eventHandlers.get('file:saved')?.({ fileId: 'db-1', source: 'external' });
    });
    expect(result.current.rendererContentVersion).toBe(2);

    act(() => {
      eventHandlers.get('file:saved')?.({ fileId: 'db-1', source: 'auto' });
    });
    expect(result.current.rendererContentVersion).toBe(2);
  });

  it('reveals a file by expanding ancestors and focusing it in the explorer', async () => {
    Object.defineProperty(globalThis, 'indexedDB', {
      configurable: true,
      value: {},
    });
    useFileWorkspaceMock.mockReturnValue(createWorkspaceFileState());
    const vfs = createVfs();
    vfs.listTree.mockResolvedValue([
      {
        id: 'dir-1',
        name: '考勤管理',
        type: 'directory',
        parentId: null,
        path: '/考勤管理',
        createdAt: 1,
        updatedAt: 1,
      },
      {
        id: 'dir-2',
        name: '考勤记录',
        type: 'directory',
        parentId: 'dir-1',
        path: '/考勤管理/考勤记录',
        createdAt: 1,
        updatedAt: 1,
      },
      {
        id: 'file-1',
        name: '考勤列表',
        type: 'file',
        docType: 'page',
        parentId: 'dir-2',
        path: '/考勤管理/考勤记录/考勤列表.page.json',
        createdAt: 1,
        updatedAt: 1,
      },
    ]);
    const tabManager = new TabManager();

    const { result } = renderWorkspaceHost({
      appMode: 'shell',
      activeProjectId: 'project-1',
      activeScenarioSnapshot: createSnapshot('scenario'),
      fileEditor: {
        commands: { execute: vi.fn(async () => undefined) },
        eventBus: { on: vi.fn(() => () => undefined) },
      },
      shellSnapshot: {
        schema: createSchema('shell'),
        currentFileId: undefined,
        isDirty: false,
        canUndo: false,
        canRedo: false,
      },
      tabManager,
      vfs,
      createEmptySchema: () => createSchema('empty'),
      messages: createMessages(),
      notifications: {
        warning: vi.fn(),
        error: vi.fn(),
        success: vi.fn(),
      },
    });

    await waitFor(() => {
      expect(result.current.fsTree.length).toBe(1);
    });

    act(() => {
      result.current.handleRevealNodeInExplorer('file-1');
    });

    expect(result.current.fileExplorerFocusedId).toBe('file-1');
    expect(result.current.fileExplorerExpandedIds).toEqual(['dir-1', 'dir-2']);
  });

  it('tracks pending saves for the active file and shows saving status', async () => {
    vi.useFakeTimers();
    Object.defineProperty(globalThis, 'indexedDB', {
      configurable: true,
      value: {},
    });

    let resolveSave!: () => void;
    const savePromise = new Promise<void>((resolve) => {
      resolveSave = resolve;
    });
    const handleSave = vi.fn(() => savePromise);
    useFileWorkspaceMock.mockReturnValue(createWorkspaceFileState({ handleSave }));

    const tabManager = new TabManager();
    tabManager.openTab('page-1', {
      filePath: '/page-1.page.json',
      docType: 'page',
      fileName: 'Page 1',
      isDirty: false,
    });

    const { result } = renderWorkspaceHost({
      appMode: 'shell',
      activeProjectId: 'project-1',
      activeScenarioSnapshot: createSnapshot('scenario'),
      fileEditor: {
        commands: { execute: vi.fn(async () => undefined) },
        eventBus: { on: vi.fn(() => () => undefined) },
      },
      shellSnapshot: {
        schema: createSchema('shell'),
        currentFileId: 'page-1',
        isDirty: false,
        canUndo: false,
        canRedo: false,
      },
      tabManager,
      vfs: createVfs(),
      createEmptySchema: () => createSchema('empty'),
      messages: createMessages(),
      notifications: {
        warning: vi.fn(),
        error: vi.fn(),
        success: vi.fn(),
      },
    });

    let saveTask!: Promise<void>;
    act(() => {
      saveTask = result.current.handleSaveGuarded();
    });

    expect(handleSave).toHaveBeenCalledTimes(1);
    expect(result.current.savingFileIds.has('page-1')).toBe(true);
    expect(result.current.fileExplorerStatusText).toBe('保存中...');

    await act(async () => {
      resolveSave();
      await Promise.resolve();
    });

    expect(result.current.savingFileIds.has('page-1')).toBe(true);

    await act(async () => {
      await vi.advanceTimersByTimeAsync(300);
      await saveTask;
    });

    expect(result.current.savingFileIds.has('page-1')).toBe(false);
  });

  it('closing a clean tab does not fall back to shell dirty state', async () => {
    Object.defineProperty(globalThis, 'indexedDB', {
      configurable: true,
      value: {},
    });
    useFileWorkspaceMock.mockReturnValue(createWorkspaceFileState());

    const tabManager = new TabManager();
    tabManager.openTab('page-1', {
      filePath: '/page-1.page.json',
      docType: 'page',
      fileName: 'Page 1',
      isDirty: false,
    });
    const confirmClose = vi.fn(async () => true);
    const execute = vi.fn(async () => undefined);

    const { result } = renderWorkspaceHost({
      appMode: 'shell',
      activeProjectId: 'project-1',
      activeScenarioSnapshot: createSnapshot('scenario'),
      fileEditor: {
        commands: { execute },
        eventBus: { on: vi.fn(() => () => undefined) },
      },
      shellSnapshot: {
        schema: createSchema('shell'),
        currentFileId: 'page-1',
        isDirty: true,
        canUndo: false,
        canRedo: false,
      },
      tabManager,
      vfs: createVfs(),
      createEmptySchema: () => createSchema('empty'),
      messages: createMessages(),
      dialogs: { confirmClose },
      notifications: {
        warning: vi.fn(),
        error: vi.fn(),
        success: vi.fn(),
      },
      activeDocument: {
        fileId: 'page-1',
        docType: 'page',
        state: { isDirty: false, canUndo: false, canRedo: false },
        actions: {
          save: vi.fn(),
          undo: vi.fn(),
          redo: vi.fn(),
        },
      },
    });

    await (result.current.handleCloseTab as unknown as (fileId: string) => Promise<void>)('page-1');

    expect(confirmClose).not.toHaveBeenCalled();
    expect(execute).toHaveBeenCalledWith('tab.close', { fileId: 'page-1' });
  });

  it('prompts before closing other tabs when any of them are dirty', async () => {
    Object.defineProperty(globalThis, 'indexedDB', {
      configurable: true,
      value: {},
    });
    useFileWorkspaceMock.mockReturnValue(createWorkspaceFileState());

    const tabManager = new TabManager();
    tabManager.openTab('page-1', {
      filePath: '/page-1.page.json',
      docType: 'page',
      fileName: 'Page 1',
      isDirty: false,
    });
    tabManager.openTab('page-2', {
      filePath: '/page-2.page.json',
      docType: 'page',
      fileName: 'Page 2',
      isDirty: true,
    });
    const confirmClose = vi.fn(async () => true);
    const execute = vi.fn(async () => undefined);

    const { result } = renderWorkspaceHost({
      appMode: 'shell',
      activeProjectId: 'project-1',
      activeScenarioSnapshot: createSnapshot('scenario'),
      fileEditor: {
        commands: { execute },
        eventBus: { on: vi.fn(() => () => undefined) },
      },
      shellSnapshot: {
        schema: createSchema('shell'),
        currentFileId: 'page-1',
        isDirty: false,
        canUndo: false,
        canRedo: false,
      },
      tabManager,
      vfs: createVfs(),
      createEmptySchema: () => createSchema('empty'),
      messages: createMessages(),
      dialogs: { confirmClose },
      notifications: {
        warning: vi.fn(),
        error: vi.fn(),
        success: vi.fn(),
      },
      activeDocument: {
        fileId: 'page-1',
        docType: 'page',
        state: { isDirty: false, canUndo: false, canRedo: false },
        actions: {
          save: vi.fn(),
          undo: vi.fn(),
          redo: vi.fn(),
        },
      },
    });

    await (result.current.handleCloseOtherTabs as unknown as (fileId: string) => Promise<void>)(
      'page-1',
    );

    expect(confirmClose).toHaveBeenCalledWith('文件未保存，确定关闭？');
    expect(execute).toHaveBeenCalledWith('tab.closeOthers', { fileId: 'page-1' });
  });

  it.each([true, false])(
    'closes only tabs to the right after dirty confirmation (%s)',
    async (confirmed) => {
      Object.defineProperty(globalThis, 'indexedDB', {
        configurable: true,
        value: {},
      });
      useFileWorkspaceMock.mockReturnValue(createWorkspaceFileState());

      const tabManager = new TabManager();
      tabManager.openTab('page-1', {
        filePath: '/page-1.page.json',
        docType: 'page',
        fileName: 'Page 1',
        isDirty: false,
      });
      tabManager.pinTab('page-1');
      tabManager.openTab('page-2', {
        filePath: '/page-2.page.json',
        docType: 'page',
        fileName: 'Page 2',
        isDirty: true,
      });
      tabManager.pinTab('page-2');
      tabManager.openTab('page-3', {
        filePath: '/page-3.page.json',
        docType: 'page',
        fileName: 'Page 3',
        isDirty: false,
      });
      tabManager.moveTab(2, 0);
      const confirmClose = vi.fn(async () => confirmed);
      const execute = vi.fn(async () => undefined);

      const { result } = renderWorkspaceHost({
        appMode: 'shell',
        activeProjectId: 'project-1',
        activeScenarioSnapshot: createSnapshot('scenario'),
        fileEditor: {
          commands: { execute },
          eventBus: { on: vi.fn(() => () => undefined) },
        },
        shellSnapshot: {
          schema: createSchema('shell'),
          currentFileId: 'page-1',
          isDirty: false,
          canUndo: false,
          canRedo: false,
        },
        tabManager,
        vfs: createVfs(),
        createEmptySchema: () => createSchema('empty'),
        messages: createMessages(),
        dialogs: { confirmClose },
        notifications: {
          warning: vi.fn(),
          error: vi.fn(),
          success: vi.fn(),
        },
        activeDocument: {
          fileId: 'page-1',
          docType: 'page',
          state: { isDirty: false, canUndo: false, canRedo: false },
          actions: {
            save: vi.fn(),
            undo: vi.fn(),
            redo: vi.fn(),
          },
        },
      });

      await (result.current.handleCloseRightTabs as unknown as (fileId: string) => Promise<void>)(
        'page-1',
      );

      expect(confirmClose).toHaveBeenCalledWith('文件未保存，确定关闭？');
      if (confirmed) {
        expect(execute).toHaveBeenCalledExactlyOnceWith('tab.close', { fileId: 'page-2' });
      } else {
        expect(execute).not.toHaveBeenCalled();
      }
      execute.mockClear();
      confirmClose.mockClear();
      await result.current.handleCloseRightTabs('missing');
      await result.current.handleCloseRightTabs('page-2');
      expect(execute).not.toHaveBeenCalled();
      expect(confirmClose).not.toHaveBeenCalled();
    },
  );

  it('syncs the active document dirty state back into the active tab when they diverge', () => {
    Object.defineProperty(globalThis, 'indexedDB', {
      configurable: true,
      value: {},
    });
    useFileWorkspaceMock.mockReturnValue(
      createWorkspaceFileState({
        isDirty: true,
        canUndo: true,
        fileStatus: '未保存',
      }),
    );

    const tabManager = new TabManager();
    tabManager.openTab('page-1', {
      filePath: '/page-1.page.json',
      docType: 'page',
      fileName: 'Page 1',
      isDirty: false,
    });
    const execute = vi.fn(async () => undefined);

    renderWorkspaceHost({
      appMode: 'shell',
      activeProjectId: 'project-1',
      activeScenarioSnapshot: createSnapshot('scenario'),
      fileEditor: {
        commands: { execute },
        eventBus: { on: vi.fn(() => () => undefined) },
      },
      shellSnapshot: {
        schema: createSchema('shell'),
        currentFileId: 'page-1',
        isDirty: true,
        canUndo: true,
        canRedo: false,
      },
      tabManager,
      vfs: createVfs(),
      createEmptySchema: () => createSchema('empty'),
      messages: createMessages(),
      notifications: {
        warning: vi.fn(),
        error: vi.fn(),
        success: vi.fn(),
      },
      activeDocument: {
        fileId: 'page-1',
        docType: 'page',
        state: { isDirty: true, canUndo: true, canRedo: false },
        actions: {
          save: vi.fn(),
          undo: vi.fn(),
          redo: vi.fn(),
        },
      },
    });

    expect(execute).toHaveBeenCalledWith('tab.syncState', {
      fileId: 'page-1',
      isDirty: true,
    });
  });

  it('does not clear the old page tab dirty state during tab switch while editor state already points to another file', () => {
    Object.defineProperty(globalThis, 'indexedDB', {
      configurable: true,
      value: {},
    });
    useFileWorkspaceMock.mockReturnValue(
      createWorkspaceFileState({
        isDirty: false,
        canUndo: false,
        fileStatus: '已保存',
      }),
    );

    const tabManager = new TabManager();
    tabManager.openTab('page-1', {
      filePath: '/page-1.page.json',
      docType: 'page',
      fileName: 'Page 1',
      isDirty: true,
    });
    const execute = vi.fn(async () => undefined);

    renderWorkspaceHost({
      appMode: 'shell',
      activeProjectId: 'project-1',
      activeScenarioSnapshot: createSnapshot('scenario'),
      fileEditor: {
        commands: { execute },
        eventBus: { on: vi.fn(() => () => undefined) },
      },
      shellSnapshot: {
        schema: createSchema('gateway-shell'),
        currentFileId: 'api-1',
        isDirty: false,
        canUndo: false,
        canRedo: false,
      },
      tabManager,
      vfs: createVfs(),
      createEmptySchema: () => createSchema('empty'),
      messages: createMessages(),
      notifications: {
        warning: vi.fn(),
        error: vi.fn(),
        success: vi.fn(),
      },
      activeDocument: {
        fileId: 'page-1',
        docType: 'page',
        state: { isDirty: false, canUndo: false, canRedo: false },
        actions: {
          save: vi.fn(),
          undo: vi.fn(),
          redo: vi.fn(),
        },
      },
    });

    expect(execute).not.toHaveBeenCalledWith('tab.syncState', {
      fileId: 'page-1',
      isDirty: false,
    });
  });

  it('routes filesystem deleteFile through the core batch command', async () => {
    Object.defineProperty(globalThis, 'indexedDB', {
      configurable: true,
      value: {},
    });
    useFileWorkspaceMock.mockReturnValue(createWorkspaceFileState());
    const vfs = createVfs();
    const execute = vi.fn(async (commandId: string) =>
      commandId === 'fs.deleteNodes' ? { deletedNodeIds: ['page-1'], failures: [] } : undefined,
    );

    const { result } = renderWorkspaceHost({
      appMode: 'shell',
      activeProjectId: 'project-1',
      activeScenarioSnapshot: createSnapshot('scenario'),
      fileEditor: {
        commands: { execute },
        eventBus: { on: vi.fn(() => () => undefined) },
      },
      shellSnapshot: {
        schema: createSchema('shell'),
        currentFileId: 'page-1',
        isDirty: false,
        canUndo: false,
        canRedo: false,
      },
      tabManager: new TabManager(),
      vfs,
      createEmptySchema: () => createSchema('empty'),
      messages: createMessages(),
      notifications: {
        warning: vi.fn(),
        error: vi.fn(),
        success: vi.fn(),
      },
      activeDocument: {
        fileId: 'page-1',
        docType: 'page',
        state: { isDirty: false, canUndo: false, canRedo: false },
        actions: {
          save: vi.fn(),
          undo: vi.fn(),
          redo: vi.fn(),
        },
      },
    });

    await waitFor(() => {
      expect(result.current.filesystemService).toBeDefined();
    });

    await result.current.filesystemService!.deleteFile('page-1');

    expect(execute).toHaveBeenCalledWith('fs.deleteNodes', {
      nodeIds: ['page-1'],
    });
    expect(vfs.deleteFile).not.toHaveBeenCalled();
  });

  it('preserves document types while copying another file into the tree', async () => {
    Object.defineProperty(globalThis, 'indexedDB', { configurable: true, value: {} });
    useFileWorkspaceMock.mockReturnValue(createWorkspaceFileState());
    const plan: FSNodeMetadata = {
      id: 'plan',
      name: '研发计划',
      type: 'file',
      docType: 'plan',
      parentId: null,
      path: '/研发计划.md',
      createdAt: 1,
      updatedAt: 1,
    };
    const vfs = { ...createVfs(), listTree: vi.fn(async () => [plan]) };
    const tabManager = new TabManager();
    const editor = createEditor({
      vfs: vfs as unknown as VirtualFileSystemAdapter,
      tabManager,
      projectId: 'project-1',
    });
    const { result } = renderWorkspaceHost({
      appMode: 'shell',
      activeProjectId: 'project-1',
      activeScenarioSnapshot: createSnapshot('scenario'),
      fileEditor: editor,
      shellSnapshot: createSnapshot('shell'),
      tabManager,
      vfs,
      createEmptySchema: () => createSchema('empty'),
      messages: createMessages(),
      notifications: { warning: vi.fn(), error: vi.fn(), success: vi.fn() },
    });

    await waitFor(() => expect(result.current.fsTree[0]?.docType).toBe('plan'));
    act(() => {
      editor.eventBus.emit('fs:nodeCopied', {
        nodes: [
          {
            ...plan,
            id: 'requirement-copy',
            name: '需求副本',
            docType: 'requirement',
            path: '/需求副本.md',
          },
        ],
      });
    });

    expect(result.current.fsTree.find((node) => node.id === 'plan')?.docType).toBe('plan');
    expect(result.current.fsTree.find((node) => node.id === 'requirement-copy')?.docType).toBe(
      'requirement',
    );
    expect(vfs.listTree).toHaveBeenCalledTimes(1);
  });

  it('removes deleted files from filesystem query options immediately', async () => {
    Object.defineProperty(globalThis, 'indexedDB', {
      configurable: true,
      value: {},
    });
    useFileWorkspaceMock.mockReturnValue(createWorkspaceFileState());
    const vfs = createVfs();
    const pageNode = {
      id: 'page-1',
      name: 'Page 1',
      type: 'file' as const,
      docType: 'page' as const,
      parentId: null,
      path: '/Page 1.page.json',
      createdAt: 1,
      updatedAt: 1,
    };
    const otherPageNode = {
      id: 'page-2',
      name: 'Page 2',
      type: 'file' as const,
      docType: 'page' as const,
      parentId: null,
      path: '/Page 2.page.json',
      createdAt: 2,
      updatedAt: 2,
    };
    vfs.listTree.mockResolvedValue([pageNode, otherPageNode]);
    vfs.getNode.mockResolvedValue(pageNode as never);
    const execute = vi.fn(async (commandId: string) =>
      commandId === 'fs.deleteNodes' ? { deletedNodeIds: ['page-1'], failures: [] } : undefined,
    );

    const { result } = renderWorkspaceHost({
      appMode: 'shell',
      activeProjectId: 'project-1',
      activeScenarioSnapshot: createSnapshot('scenario'),
      fileEditor: {
        commands: { execute },
        eventBus: { on: vi.fn(() => () => undefined) },
      },
      shellSnapshot: {
        schema: createSchema('shell'),
        currentFileId: undefined,
        isDirty: false,
        canUndo: false,
        canRedo: false,
      },
      tabManager: new TabManager(),
      vfs,
      createEmptySchema: () => createSchema('empty'),
      messages: createMessages(),
      notifications: {
        warning: vi.fn(),
        error: vi.fn(),
        success: vi.fn(),
      },
    });

    await waitFor(() => {
      expect(result.current.fsTree).toHaveLength(2);
    });
    const service = result.current.filesystemService!;
    expect(service.queryFileOptions?.('page').map((option) => option.rawValue)).toContain('page-1');

    await act(async () => {
      await service.deleteFile('page-1');
    });

    expect(execute).toHaveBeenCalledWith('fs.deleteNodes', { nodeIds: ['page-1'] });
    expect(service.queryFileOptions?.('page').map((option) => option.rawValue)).toEqual(['page-2']);
    expect(result.current.filesystemService).not.toBe(service);
  });

  it('queries React pages separately from PageSchema and helper modules', async () => {
    Object.defineProperty(globalThis, 'indexedDB', {
      configurable: true,
      value: {},
    });
    useFileWorkspaceMock.mockReturnValue(createWorkspaceFileState());
    const vfs = createVfs();
    vfs.listTree.mockResolvedValue([
      {
        id: 'page-1',
        remoteId: 'artifact-page-1',
        name: '普通页面',
        type: 'file',
        docType: 'page',
        parentId: null,
        path: '/普通页面.page.json',
        createdAt: 1,
        updatedAt: 1,
      },
      {
        id: 'mobile-1',
        name: '移动页面',
        type: 'file',
        docType: 'mobile',
        parentId: null,
        path: '/移动页面.mobile.json',
        createdAt: 2,
        updatedAt: 2,
      },
      {
        id: 'react-page-1',
        name: '收入试算',
        type: 'file',
        docType: 'react-page',
        parentId: null,
        path: '/收入试算.page.tsx',
        createdAt: 3,
        updatedAt: 3,
      },
      {
        id: 'react-page-module-1',
        name: '收入试算辅助模块',
        type: 'file',
        docType: 'react-page-module',
        parentId: null,
        path: '/收入试算.modules/helper.tsx',
        createdAt: 4,
        updatedAt: 4,
      },
    ]);

    const { result } = renderWorkspaceHost({
      appMode: 'shell',
      activeProjectId: 'project-1',
      activeScenarioSnapshot: createSnapshot('scenario'),
      fileEditor: {
        commands: { execute: vi.fn(async () => undefined) },
        eventBus: { on: vi.fn(() => () => undefined) },
      },
      shellSnapshot: {
        schema: createSchema('shell'),
        currentFileId: undefined,
        isDirty: false,
        canUndo: false,
        canRedo: false,
      },
      tabManager: new TabManager(),
      vfs,
      createEmptySchema: () => createSchema('empty'),
      messages: createMessages(),
      notifications: {
        warning: vi.fn(),
        error: vi.fn(),
        success: vi.fn(),
      },
    });

    await waitFor(() => {
      expect(result.current.fsTree).toHaveLength(4);
    });

    expect(result.current.filesystemService?.queryFileOptions?.('page')).toEqual([
      expect.objectContaining({
        rawValue: 'page-1',
        remoteId: 'artifact-page-1',
        runtimeId: 'artifact-page-1',
        label: '普通页面',
        docType: 'page',
      }),
    ]);
    expect(result.current.filesystemService?.queryFileOptions?.('mobile')).toEqual([
      expect.objectContaining({ rawValue: 'mobile-1', category: 'page', runtimeId: undefined }),
    ]);
    expect(result.current.filesystemService?.queryFileOptions?.('react-page')).toEqual([
      expect.objectContaining({
        rawValue: 'react-page-1',
        runtimeId: undefined,
        label: '收入试算',
        docType: 'react-page',
        category: 'page',
      }),
    ]);
  });

  it('returns awaitable promises from file tree mutation handlers', async () => {
    Object.defineProperty(globalThis, 'indexedDB', {
      configurable: true,
      value: {},
    });
    useFileWorkspaceMock.mockReturnValue(createWorkspaceFileState());
    const execute = vi.fn(async () => undefined);

    const { result } = renderWorkspaceHost({
      appMode: 'shell',
      activeProjectId: 'project-1',
      activeScenarioSnapshot: createSnapshot('scenario'),
      fileEditor: {
        commands: { execute },
        eventBus: { on: vi.fn(() => () => undefined) },
      },
      shellSnapshot: {
        schema: createSchema('shell'),
        currentFileId: undefined,
        isDirty: false,
        canUndo: false,
        canRedo: false,
      },
      tabManager: new TabManager(),
      vfs: createVfs(),
      createEmptySchema: () => createSchema('empty'),
      messages: createMessages(),
      notifications: {
        warning: vi.fn(),
        error: vi.fn(),
        success: vi.fn(),
      },
    });

    await expect(result.current.handleDeleteNode('page-1')).resolves.toBeUndefined();
    await expect(result.current.handleDeleteNodes(['page-1', 'page-2'])).resolves.toBeUndefined();
    await expect(result.current.handleMoveNode('page-1', 'dir-1', null)).resolves.toBeUndefined();
    await expect(result.current.handleCopyNode('page-1', null)).resolves.toBeUndefined();

    expect(execute).toHaveBeenCalledWith('fs.deleteNode', { nodeId: 'page-1' });
    expect(execute).toHaveBeenCalledWith('fs.deleteNodes', {
      nodeIds: ['page-1', 'page-2'],
    });
    expect(execute).toHaveBeenCalledWith('fs.move', {
      nodeId: 'page-1',
      newParentId: 'dir-1',
      afterNodeId: null,
    });
    expect(execute).toHaveBeenCalledWith('fs.copy', { nodeId: 'page-1', targetParentId: null });
  });

  it.each([
    undefined,
    { pending: 3, syncing: 0, failed: 0, conflicts: 2 },
    { pending: 0, syncing: 0, failed: 0, conflicts: 0, reason: '权限检查失败' },
  ])('refreshes shared tree and reports remaining state %j honestly', async (remaining) => {
    Object.defineProperty(globalThis, 'indexedDB', {
      configurable: true,
      value: {},
    });
    useFileWorkspaceMock.mockReturnValue(createWorkspaceFileState());
    const syncResult = {
      ...(remaining ? { remaining } : {}),
      localChanged: true,
      manifestChanged: true,
      changedFileIds: ['page-1'],
      skippedFileIds: ['page-local-draft'],
    };
    const inspectionResult = {
      localNodeCount: 1,
      manifestNodeCount: 1,
      localOnly: [],
      manifestOnly: [],
      metadataDifferent: [],
      skippedLocal: [],
      tombstones: [],
      inspectedAt: '2026-06-26T00:00:00.000Z',
      manifestUpdatedAt: '2026-06-25T00:00:00.000Z',
    };
    const execute = vi.fn(async (commandId: string) =>
      commandId === 'fs.syncSharedFileTree' ? syncResult : undefined,
    );
    const notifications = {
      warning: vi.fn(),
      error: vi.fn(),
      success: vi.fn(),
    };
    const vfs = {
      ...createVfs(),
      syncSharedFileTree: vi.fn(async () => syncResult),
      inspectSharedFileTree: vi.fn(async () => inspectionResult),
    };

    const { result } = renderWorkspaceHost({
      appMode: 'shell',
      activeProjectId: 'project-1',
      activeScenarioSnapshot: createSnapshot('scenario'),
      fileEditor: {
        commands: { execute },
        eventBus: { on: vi.fn(() => () => undefined) },
      },
      shellSnapshot: {
        schema: createSchema('shell'),
        currentFileId: undefined,
        isDirty: false,
        canUndo: false,
        canRedo: false,
      },
      tabManager: new TabManager(),
      vfs,
      createEmptySchema: () => createSchema('empty'),
      messages: createMessages(),
      notifications,
    });

    await waitFor(() => {
      expect(result.current.sharedFileTreeSyncSupported).toBe(true);
    });

    await act(async () => {
      await result.current.handleInspectSharedFileTree();
    });

    expect(vfs.inspectSharedFileTree).toHaveBeenCalledWith('project-1');
    expect(result.current.sharedFileTreeInspection).toEqual(inspectionResult);
    expect(result.current.sharedFileTreeInspectionError).toBeUndefined();
    vfs.listTree.mockClear();
    vfs.inspectSharedFileTree.mockClear();

    await act(async () => {
      await result.current.handleSyncSharedFileTree('merge');
    });

    expect(execute).toHaveBeenCalledWith('fs.syncSharedFileTree', { mode: 'merge' });
    await waitFor(() => {
      expect(vfs.listTree).toHaveBeenCalled();
    });
    await waitFor(() => {
      expect(vfs.inspectSharedFileTree).toHaveBeenCalledWith('project-1');
    });
    if (remaining) {
      expect(notifications.success).not.toHaveBeenCalled();
      expect(notifications.error).toHaveBeenCalledWith(expect.stringContaining('尚未全部完成'));
    } else
      expect(notifications.success).toHaveBeenCalledWith(
        '合并同步完成：本地更新 1 项，Manifest 已更新，跳过 1 项',
      );
  });

  it('检查后台文件后通过目录命令补回，不保存工作副本或清空同步队列', async () => {
    Object.defineProperty(globalThis, 'indexedDB', { configurable: true, value: {} });
    const workspaceFileState = createWorkspaceFileState({ isDirty: true });
    useFileWorkspaceMock.mockReturnValue(workspaceFileState);
    const preview = {
      applicationId: 'project-1',
      revision: '7',
      parentId: null,
      directories: [],
      items: [],
    };
    const recovered = {
      revision: '8',
      items: [{ identity: 'doc:1', status: 'recovered' }],
      changedFileIds: ['doc1'],
    };
    const request = {
      previewRevision: '7',
      parentId: null,
      targets: [{ identity: 'doc:1', fingerprint: 'f1' }],
      idempotencyKey: 'request1',
    };
    const execute = vi.fn(async () => recovered);
    const vfs = {
      ...createVfs(),
      inspectRemoteFileRecovery: vi.fn(async () => preview),
      recoverRemoteFiles: vi.fn(),
      flushPendingChanges: vi.fn(),
    };
    const { result } = renderWorkspaceHost({
      appMode: 'shell',
      activeProjectId: 'project-1',
      activeProjectName: '当前应用',
      activeScenarioSnapshot: createSnapshot('scenario'),
      fileEditor: { commands: { execute }, eventBus: { on: vi.fn(() => () => undefined) } },
      shellSnapshot: {
        schema: createSchema('shell'),
        currentFileId: undefined,
        isDirty: true,
        canUndo: true,
        canRedo: false,
      },
      tabManager: new TabManager(),
      vfs,
      createEmptySchema: () => createSchema('empty'),
      messages: createMessages(),
      notifications: { warning: vi.fn(), error: vi.fn(), success: vi.fn() },
    });
    await waitFor(() => expect(result.current.vfsInitialized).toBe(true));
    expect(result.current.fileRecoveryWorkspaceId).toBe('project-1');
    expect(result.current.fileRecoveryApplicationName).toBe('当前应用');
    await expect(result.current.handleInspectRemoteFiles(null)).resolves.toEqual(preview);
    expect(vfs.inspectRemoteFileRecovery).toHaveBeenCalledWith('project-1', {
      parentId: null,
      scope: 'consistency',
    });
    await act(async () => {
      expect(await result.current.handleRecoverRemoteFiles(request)).toEqual(recovered);
    });
    expect(execute).toHaveBeenCalledWith('fs.recoverRemoteFiles', {
      projectId: 'project-1',
      ...request,
    });
    expect(workspaceFileState.handleSave).not.toHaveBeenCalled();
    expect(vfs.writeFile).not.toHaveBeenCalled();
    expect(vfs.flushPendingChanges).not.toHaveBeenCalled();
  });

  it('已切换应用时旧补回回调拒绝提交；不支持检查时明确失败', async () => {
    Object.defineProperty(globalThis, 'indexedDB', { configurable: true, value: {} });
    useFileWorkspaceMock.mockReturnValue(createWorkspaceFileState());
    const execute = vi.fn();
    const vfs = { ...createVfs(), recoverRemoteFiles: vi.fn() };
    const options = {
      appMode: 'shell' as const,
      activeScenarioSnapshot: createSnapshot('scenario'),
      fileEditor: { commands: { execute }, eventBus: { on: vi.fn(() => () => undefined) } },
      shellSnapshot: {
        schema: createSchema('shell'),
        currentFileId: undefined,
        isDirty: false,
        canUndo: false,
        canRedo: false,
      },
      tabManager: new TabManager(),
      vfs,
      createEmptySchema: () => createSchema('empty'),
      messages: createMessages(),
      notifications: { warning: vi.fn(), error: vi.fn(), success: vi.fn() },
    };
    const view = renderHook(
      ({ projectId }) => useWorkspaceHost({ ...options, activeProjectId: projectId }),
      { initialProps: { projectId: 'project-1' } },
    );
    await waitFor(() => expect(view.result.current.vfsInitialized).toBe(true));
    await expect(view.result.current.handleInspectRemoteFiles(null)).rejects.toThrow(
      '暂不支持找回后台文件',
    );
    const oldRecover = view.result.current.handleRecoverRemoteFiles;
    view.rerender({ projectId: 'project-2' });
    await expect(
      oldRecover({
        previewRevision: '1',
        parentId: null,
        targets: [{ identity: 'doc:1', fingerprint: 'f1' }],
        idempotencyKey: 'r1',
      }),
    ).rejects.toThrow('工作区已切换');
    expect(execute).not.toHaveBeenCalledWith('fs.recoverRemoteFiles', expect.anything());
  });

  it('本地alias副本只在用户查看时读取，缺失正文时不会请求文件', async () => {
    Object.defineProperty(globalThis, 'indexedDB', { configurable: true, value: {} });
    useFileWorkspaceMock.mockReturnValue(createWorkspaceFileState());
    const details = {
      summary: { pending: 0, syncing: 0, failed: 0, conflicts: 1, online: true },
      operations: [],
      files: [],
      conflicts: [
        {
          id: 'metadata-alias:local',
          fileId: 'local',
          projectId: 'project-1',
          operationId: '',
          reason: '别名冲突',
          createdAt: 1,
          localContentMissing: false,
        },
      ],
    };
    const vfs = { ...createVfs(), getSyncDetails: vi.fn(async () => details) };
    const { result } = renderWorkspaceHost({
      appMode: 'shell',
      activeProjectId: 'project-1',
      activeScenarioSnapshot: createSnapshot('scenario'),
      fileEditor: {
        commands: { execute: vi.fn() },
        eventBus: { on: vi.fn(() => () => undefined) },
      },
      shellSnapshot: {
        schema: createSchema('shell'),
        currentFileId: undefined,
        isDirty: false,
        canUndo: false,
        canRedo: false,
      },
      tabManager: new TabManager(),
      vfs: vfs as never,
      createEmptySchema: () => createSchema('empty'),
      messages: createMessages(),
      notifications: { warning: vi.fn(), error: vi.fn(), success: vi.fn() },
    });
    await waitFor(() => expect(result.current.vfsInitialized).toBe(true));
    expect(vfs.readFile).not.toHaveBeenCalled();
    await expect(
      result.current.handleReadLocalConflictFile('metadata-alias:local'),
    ).resolves.toEqual(createSchema('read-file'));
    expect(vfs.readFile).toHaveBeenCalledExactlyOnceWith('project-1', 'local');
    details.conflicts[0]!.localContentMissing = true;
    await expect(
      result.current.handleReadLocalConflictFile('metadata-alias:local'),
    ).rejects.toThrow('本地副本内容已丢失');
    expect(vfs.readFile).toHaveBeenCalledTimes(1);
  });

  it.each([false, true])(
    '清理空alias提示前拦截仍打开的旧标签（dirty=%s），不保存或关闭会话',
    async (isDirty) => {
      Object.defineProperty(globalThis, 'indexedDB', { configurable: true, value: {} });
      const workspaceFileState = createWorkspaceFileState();
      useFileWorkspaceMock.mockReturnValue(workspaceFileState);
      const details = {
        summary: { pending: 0, syncing: 0, failed: 0, conflicts: 1, online: true },
        operations: [],
        files: [],
        conflicts: [
          {
            id: 'metadata-alias:old-copy',
            fileId: 'old-copy',
            projectId: 'project-1',
            operationId: '',
            reason: '空旧副本',
            createdAt: 1,
            localContentMissing: true,
          },
        ],
      };
      const vfs = {
        ...createVfs(),
        getSyncDetails: vi.fn(async () => details),
        resolveConflict: vi.fn(async () => undefined),
      };
      const tabManager = new TabManager();
      tabManager.openTab(
        'old-copy',
        { filePath: '/old-copy.md', docType: 'requirement', fileName: '旧副本', isDirty },
        { preview: false },
      );
      const history = { current: '未保存内容', undoStack: ['原始内容'], redoStack: [] };
      tabManager.saveHistorySnapshot('old-copy', history);
      const execute = vi.fn();
      const notifications = { warning: vi.fn(), error: vi.fn(), success: vi.fn() };
      const { result } = renderWorkspaceHost({
        appMode: 'shell',
        activeProjectId: 'project-1',
        activeScenarioSnapshot: createSnapshot('scenario'),
        fileEditor: { commands: { execute }, eventBus: { on: vi.fn(() => () => undefined) } },
        shellSnapshot: {
          schema: createSchema('shell'),
          currentFileId: undefined,
          isDirty: false,
          canUndo: false,
          canRedo: false,
        },
        tabManager,
        vfs: vfs as never,
        createEmptySchema: () => createSchema('empty'),
        messages: createMessages(),
        notifications,
      });
      await waitFor(() => expect(result.current.vfsInitialized).toBe(true));
      await expect(
        result.current.handleResolveWorkspaceConflict('metadata-alias:old-copy', 'accept-remote'),
      ).rejects.toThrow('请先关闭对应标签页');
      expect(vfs.resolveConflict).not.toHaveBeenCalled();
      expect(vfs.writeFile).not.toHaveBeenCalled();
      expect(workspaceFileState.handleSave).not.toHaveBeenCalled();
      expect(execute).not.toHaveBeenCalledWith('tab.close', expect.anything());
      expect(tabManager.getTab('old-copy')).toBeDefined();
      expect(tabManager.getHistorySnapshot('old-copy')).toBe(history);
      expect(notifications.error).toHaveBeenCalledWith(
        expect.stringContaining('请先关闭对应标签页'),
      );
      act(() => tabManager.closeTab('old-copy'));
      await act(async () => {
        await result.current.handleResolveWorkspaceConflict(
          'metadata-alias:old-copy',
          'accept-remote',
        );
      });
      expect(vfs.resolveConflict).toHaveBeenCalledExactlyOnceWith(
        'project-1',
        'metadata-alias:old-copy',
        'accept-remote',
      );
    },
  );

  it('清理前重查空alias状态，正文已出现时拒绝归档提示', async () => {
    Object.defineProperty(globalThis, 'indexedDB', { configurable: true, value: {} });
    useFileWorkspaceMock.mockReturnValue(createWorkspaceFileState());
    const details = {
      summary: { pending: 0, syncing: 0, failed: 0, conflicts: 1, online: true },
      operations: [],
      files: [],
      conflicts: [
        {
          id: 'metadata-alias:old-copy',
          fileId: 'old-copy',
          projectId: 'project-1',
          operationId: '',
          reason: '副本',
          createdAt: 1,
          localContentMissing: false,
        },
      ],
    };
    const vfs = {
      ...createVfs(),
      getSyncDetails: vi.fn(async () => details),
      resolveConflict: vi.fn(async () => undefined),
    };
    const { result } = renderWorkspaceHost({
      appMode: 'shell',
      activeProjectId: 'project-1',
      activeScenarioSnapshot: createSnapshot('scenario'),
      fileEditor: {
        commands: { execute: vi.fn() },
        eventBus: { on: vi.fn(() => () => undefined) },
      },
      shellSnapshot: {
        schema: createSchema('shell'),
        currentFileId: undefined,
        isDirty: false,
        canUndo: false,
        canRedo: false,
      },
      tabManager: new TabManager(),
      vfs: vfs as never,
      createEmptySchema: () => createSchema('empty'),
      messages: createMessages(),
      notifications: { warning: vi.fn(), error: vi.fn(), success: vi.fn() },
    });
    await waitFor(() => expect(result.current.vfsInitialized).toBe(true));
    await expect(
      result.current.handleResolveWorkspaceConflict('metadata-alias:old-copy', 'accept-remote'),
    ).rejects.toThrow('本地副本状态已变化');
    expect(vfs.resolveConflict).not.toHaveBeenCalled();
  });

  it('does not expose shared file tree sync when the VFS does not support it', async () => {
    Object.defineProperty(globalThis, 'indexedDB', {
      configurable: true,
      value: {},
    });
    useFileWorkspaceMock.mockReturnValue(createWorkspaceFileState());

    const { result } = renderWorkspaceHost({
      appMode: 'shell',
      activeProjectId: 'project-1',
      activeScenarioSnapshot: createSnapshot('scenario'),
      fileEditor: {
        commands: { execute: vi.fn(async () => undefined) },
        eventBus: { on: vi.fn(() => () => undefined) },
      },
      shellSnapshot: {
        schema: createSchema('shell'),
        currentFileId: undefined,
        isDirty: false,
        canUndo: false,
        canRedo: false,
      },
      tabManager: new TabManager(),
      vfs: createVfs(),
      createEmptySchema: () => createSchema('empty'),
      messages: createMessages(),
      notifications: {
        warning: vi.fn(),
        error: vi.fn(),
        success: vi.fn(),
      },
    });

    await waitFor(() => {
      expect(result.current.vfsInitialized).toBe(true);
    });
    expect(result.current.sharedFileTreeSyncSupported).toBe(false);
  });

  it('coalesces overlapping filesystem tree refresh requests', async () => {
    Object.defineProperty(globalThis, 'indexedDB', {
      configurable: true,
      value: {},
    });
    useFileWorkspaceMock.mockReturnValue(createWorkspaceFileState());
    const vfs = createVfs();

    const { result } = renderWorkspaceHost({
      appMode: 'shell',
      activeProjectId: 'project-1',
      activeScenarioSnapshot: createSnapshot('scenario'),
      fileEditor: {
        commands: { execute: vi.fn(async () => undefined) },
        eventBus: { on: vi.fn(() => () => undefined) },
      },
      shellSnapshot: {
        schema: createSchema('shell'),
        currentFileId: 'page-1',
        isDirty: false,
        canUndo: false,
        canRedo: false,
      },
      tabManager: new TabManager(),
      vfs,
      createEmptySchema: () => createSchema('empty'),
      messages: createMessages(),
      notifications: {
        warning: vi.fn(),
        error: vi.fn(),
        success: vi.fn(),
      },
    });

    await waitFor(() => {
      expect(result.current.filesystemService).toBeDefined();
    });
    await waitFor(() => {
      expect(vfs.listTree).toHaveBeenCalled();
    });
    await act(async () => {
      await Promise.resolve();
      await Promise.resolve();
    });

    let resolveFirstRefresh!: (nodes: []) => void;
    vfs.listTree.mockClear();
    vfs.listTree
      .mockImplementationOnce(
        () =>
          new Promise<[]>((resolve) => {
            resolveFirstRefresh = resolve;
          }),
      )
      .mockImplementationOnce(async () => []);

    act(() => {
      result.current.refreshFsTree();
      result.current.refreshFsTree();
      result.current.refreshFsTree();
    });

    expect(vfs.listTree).not.toHaveBeenCalled();
    await waitFor(() => {
      expect(vfs.listTree).toHaveBeenCalledTimes(1);
    });

    act(() => {
      result.current.refreshFsTree();
      result.current.refreshFsTree();
      result.current.refreshFsTree();
    });

    expect(vfs.listTree).toHaveBeenCalledTimes(1);

    await act(async () => {
      resolveFirstRefresh([]);
      await Promise.resolve();
    });

    await waitFor(() => {
      expect(vfs.listTree).toHaveBeenCalledTimes(2);
    });
  });

  it('allows plugin filesystem callers to suppress visible tree refreshes', async () => {
    Object.defineProperty(globalThis, 'indexedDB', {
      configurable: true,
      value: {},
    });
    useFileWorkspaceMock.mockReturnValue(createWorkspaceFileState());
    const vfs = createVfs();

    const { result } = renderWorkspaceHost({
      appMode: 'shell',
      activeProjectId: 'project-1',
      activeScenarioSnapshot: createSnapshot('scenario'),
      fileEditor: {
        commands: { execute: vi.fn(async () => undefined) },
        eventBus: { on: vi.fn(() => () => undefined) },
      },
      shellSnapshot: {
        schema: createSchema('shell'),
        currentFileId: 'page-1',
        isDirty: false,
        canUndo: false,
        canRedo: false,
      },
      tabManager: new TabManager(),
      vfs,
      createEmptySchema: () => createSchema('empty'),
      messages: createMessages(),
      notifications: {
        warning: vi.fn(),
        error: vi.fn(),
        success: vi.fn(),
      },
    });

    await waitFor(() => {
      expect(result.current.filesystemService).toBeDefined();
    });
    await waitFor(() => {
      expect(vfs.listTree).toHaveBeenCalled();
    });
    await act(async () => {
      await Promise.resolve();
      await Promise.resolve();
    });

    vfs.listTree.mockClear();
    await act(async () => {
      await result.current.filesystemService!.createFile('__hidden', 'tableDesign', {}, undefined, {
        suppressFileTreeRefresh: true,
      });
      await result.current.filesystemService!.deleteFile('__hidden', {
        suppressFileTreeRefresh: true,
      });
    });

    expect(vfs.listTree).not.toHaveBeenCalled();

    await act(async () => {
      await result.current.filesystemService!.createFile('Visible Page', 'page', {});
    });
    await waitFor(() => {
      expect(vfs.listTree).toHaveBeenCalledTimes(1);
    });
  });

  it('suppresses agent runtime file tree refreshes by default', async () => {
    Object.defineProperty(globalThis, 'indexedDB', {
      configurable: true,
      value: {},
    });
    useFileWorkspaceMock.mockReturnValue(createWorkspaceFileState());
    const vfs = createVfs();
    const agentNode = {
      id: 'agent-session-1',
      name: 'session_1.md',
      type: 'file' as const,
      docType: 'tableDesign' as const,
      parentId: 'agent-plans',
      path: '/.agent-runtime/plans/session_1.md',
      createdAt: 1,
      updatedAt: 1,
    };

    const { result } = renderWorkspaceHost({
      appMode: 'shell',
      activeProjectId: 'project-1',
      activeScenarioSnapshot: createSnapshot('scenario'),
      fileEditor: {
        commands: { execute: vi.fn(async () => undefined) },
        eventBus: { on: vi.fn(() => () => undefined) },
      },
      shellSnapshot: {
        schema: createSchema('shell'),
        currentFileId: 'page-1',
        isDirty: false,
        canUndo: false,
        canRedo: false,
      },
      tabManager: new TabManager(),
      vfs,
      createEmptySchema: () => createSchema('empty'),
      messages: createMessages(),
      notifications: {
        warning: vi.fn(),
        error: vi.fn(),
        success: vi.fn(),
      },
    });

    await waitFor(() => {
      expect(result.current.filesystemService).toBeDefined();
    });
    await waitFor(() => {
      expect(vfs.listTree).toHaveBeenCalled();
    });

    vfs.listTree.mockClear();
    vfs.createFile.mockResolvedValueOnce(agentNode);
    vfs.getNode.mockResolvedValueOnce(agentNode as never);

    await act(async () => {
      await result.current.filesystemService!.createFile('session_1', 'tableDesign', {});
      await result.current.filesystemService!.deleteFile('agent-session-1');
    });
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 200));
    });

    expect(vfs.listTree).not.toHaveBeenCalled();
  });

  it('filters agent runtime nodes out of the visible file tree', async () => {
    Object.defineProperty(globalThis, 'indexedDB', {
      configurable: true,
      value: {},
    });
    useFileWorkspaceMock.mockReturnValue(createWorkspaceFileState());
    const vfs = createVfs();
    vfs.listTree.mockResolvedValue([
      {
        id: 'agent-root',
        name: '.agent-runtime',
        type: 'directory',
        parentId: null,
        path: '/.agent-runtime',
        createdAt: 1,
        updatedAt: 1,
      },
      {
        id: 'agent-session-1',
        name: 'session_1',
        type: 'file',
        docType: 'requirement',
        parentId: 'agent-root',
        path: '/.agent-runtime/plans/session_1.md',
        createdAt: 1,
        updatedAt: 1,
      },
      {
        id: 'visible-plan',
        name: '空白证管理模块开发计划',
        type: 'file',
        docType: 'requirement',
        parentId: null,
        path: '/空白证管理模块开发计划.md',
        createdAt: 1,
        updatedAt: 1,
      },
    ]);

    const { result } = renderWorkspaceHost({
      appMode: 'shell',
      activeProjectId: 'project-1',
      activeScenarioSnapshot: createSnapshot('scenario'),
      fileEditor: {
        commands: { execute: vi.fn(async () => undefined) },
        eventBus: { on: vi.fn(() => () => undefined) },
      },
      shellSnapshot: {
        schema: createSchema('shell'),
        currentFileId: 'page-1',
        isDirty: false,
        canUndo: false,
        canRedo: false,
      },
      tabManager: new TabManager(),
      vfs,
      createEmptySchema: () => createSchema('empty'),
      messages: createMessages(),
      notifications: {
        warning: vi.fn(),
        error: vi.fn(),
        success: vi.fn(),
      },
    });

    await waitFor(() => {
      expect(result.current.fsTree).toEqual([
        expect.objectContaining({
          id: 'visible-plan',
          name: '空白证管理模块开发计划',
        }),
      ]);
    });
    expect(JSON.stringify(result.current.fsTree)).not.toContain('.agent-runtime');
  });

  it('loads recycle bin files when the workspace VFS supports recycle operations', async () => {
    Object.defineProperty(globalThis, 'indexedDB', {
      configurable: true,
      value: {},
    });
    useFileWorkspaceMock.mockReturnValue(createWorkspaceFileState());
    const vfs = {
      ...createVfs(),
      listRecycleFiles: vi.fn(async () => []),
      restoreRecycleFiles: vi.fn(async () => undefined),
      deleteRecycleFiles: vi.fn(async () => undefined),
      clearRecycleBin: vi.fn(async () => undefined),
    };
    const recycleFiles = [
      'page',
      'api',
      'flow',
      'requirement',
      'tableDesign',
      'ontology',
      'plan',
    ].map((docType) => ({
      id: `${docType}-1`,
      name: `Deleted ${docType}`,
      docType,
      path: `/recycle/${docType}-1`,
      moduleId: 'test-module',
      createdAt: 1,
      updatedAt: 2,
    }));
    const execute = vi.fn(async (commandId: string) =>
      commandId === 'fs.listRecycleFiles'
        ? [...recycleFiles, { id: 'unsupported', name: 'Unknown', docType: 'unknown' }]
        : undefined,
    );

    const { result } = renderWorkspaceHost({
      appMode: 'shell',
      activeProjectId: 'project-1',
      activeScenarioSnapshot: createSnapshot('scenario'),
      fileEditor: {
        commands: { execute },
        eventBus: { on: vi.fn(() => () => undefined) },
      },
      shellSnapshot: {
        schema: createSchema('shell'),
        currentFileId: 'page-1',
        isDirty: false,
        canUndo: false,
        canRedo: false,
      },
      tabManager: new TabManager(),
      vfs,
      createEmptySchema: () => createSchema('empty'),
      messages: createMessages(),
      notifications: {
        warning: vi.fn(),
        error: vi.fn(),
        success: vi.fn(),
      },
    });

    await waitFor(() => {
      expect(result.current.vfsInitialized).toBe(true);
    });
    await waitFor(() => {
      expect(result.current.recycleBinSupported).toBe(true);
      expect(result.current.recycleBinFiles).toEqual(recycleFiles);
    });
    expect(execute).toHaveBeenCalledTimes(1);
  });

  it('ignores a recycle response from the previous project when it arrives late', async () => {
    Object.defineProperty(globalThis, 'indexedDB', {
      configurable: true,
      value: {},
    });
    useFileWorkspaceMock.mockReturnValue(createWorkspaceFileState());
    const vfs = {
      ...createVfs(),
      listRecycleFiles: vi.fn(async () => []),
    };
    let resolveOld!: (value: unknown) => void;
    let resolveNew!: (value: unknown) => void;
    const oldResponse = new Promise<unknown>((resolve) => {
      resolveOld = resolve;
    });
    const newResponse = new Promise<unknown>((resolve) => {
      resolveNew = resolve;
    });
    let recycleRequestCount = 0;
    const execute = vi.fn(async (commandId: string) => {
      if (commandId !== 'fs.listRecycleFiles') {
        return undefined;
      }
      recycleRequestCount += 1;
      return await (recycleRequestCount === 1 ? oldResponse : newResponse);
    });
    const eventBus = { on: vi.fn(() => () => undefined) };
    const tabManager = new TabManager();
    const messages = createMessages();
    const notifications = {
      warning: vi.fn(),
      error: vi.fn(),
      success: vi.fn(),
    };
    const activeScenarioSnapshot = createSnapshot('scenario');
    const shellSnapshot = {
      schema: createSchema('shell'),
      currentFileId: 'page-1',
      isDirty: false,
      canUndo: false,
      canRedo: false,
    };
    const { result, rerender } = renderHook(
      ({ projectId }) =>
        useWorkspaceHost({
          appMode: 'shell',
          activeProjectId: projectId,
          activeScenarioSnapshot,
          fileEditor: { commands: { execute }, eventBus },
          shellSnapshot,
          tabManager,
          vfs,
          createEmptySchema: () => createSchema('empty'),
          messages,
          notifications,
        }),
      { initialProps: { projectId: 'project-old' } },
    );

    await waitFor(() => {
      expect(result.current.vfsInitialized).toBe(true);
    });
    await waitFor(() => {
      expect(recycleRequestCount).toBe(1);
    });
    rerender({ projectId: 'project-new' });
    await waitFor(() => {
      expect(result.current.vfsInitialized).toBe(true);
    });
    await waitFor(() => {
      expect(recycleRequestCount).toBe(2);
    });
    resolveNew([{ id: 'new-page', name: 'New Page', docType: 'page' }]);
    await waitFor(() => {
      expect(result.current.recycleBinFiles).toEqual([
        { id: 'new-page', name: 'New Page', docType: 'page' },
      ]);
    });
    resolveOld([{ id: 'old-page', name: 'Old Page', docType: 'page' }]);
    await oldResponse;

    expect(result.current.recycleBinFiles).toEqual([
      { id: 'new-page', name: 'New Page', docType: 'page' },
    ]);
  });

  it('dispatches recycle bin operation callbacks through core commands', async () => {
    Object.defineProperty(globalThis, 'indexedDB', {
      configurable: true,
      value: {},
    });
    useFileWorkspaceMock.mockReturnValue(createWorkspaceFileState());
    const vfs = {
      ...createVfs(),
      listRecycleFiles: vi.fn(async () => []),
      restoreRecycleFiles: vi.fn(async () => undefined),
      deleteRecycleFiles: vi.fn(async () => undefined),
      clearRecycleBin: vi.fn(async () => undefined),
    };
    const execute = vi.fn(async (commandId: string) =>
      commandId === 'fs.listRecycleFiles' ? [] : undefined,
    );

    const { result } = renderWorkspaceHost({
      appMode: 'shell',
      activeProjectId: 'project-1',
      activeScenarioSnapshot: createSnapshot('scenario'),
      fileEditor: {
        commands: { execute },
        eventBus: { on: vi.fn(() => () => undefined) },
      },
      shellSnapshot: {
        schema: createSchema('shell'),
        currentFileId: 'page-1',
        isDirty: false,
        canUndo: false,
        canRedo: false,
      },
      tabManager: new TabManager(),
      vfs,
      createEmptySchema: () => createSchema('empty'),
      messages: createMessages(),
      notifications: {
        warning: vi.fn(),
        error: vi.fn(),
        success: vi.fn(),
      },
    });
    const targets = [
      { id: 'page-1', docType: 'page' as const },
      { id: 'db-1', docType: 'tableDesign' as const },
      { id: 'md-1', docType: 'requirement' as const },
    ];

    await waitFor(() => {
      expect(result.current.recycleBinSupported).toBe(true);
    });
    act(() => {
      result.current.handleRestoreRecycleFiles(targets);
      result.current.handleDeleteRecycleFiles(targets);
      result.current.handleClearRecycleBin();
    });

    await waitFor(() => {
      expect(execute).toHaveBeenCalledWith('fs.restoreRecycleFiles', { targets });
      expect(execute).toHaveBeenCalledWith('fs.deleteRecycleFiles', { targets });
      expect(execute).toHaveBeenCalledWith('fs.clearRecycleBin');
    });
  });

  it('一致性检查保护非活动生成标签和未绑定标签的脏会话，并在退出时释放', async () => {
    Object.defineProperty(globalThis, 'indexedDB', { configurable: true, value: {} });
    useFileWorkspaceMock.mockReturnValue(createWorkspaceFileState());
    const tabManager = new TabManager();
    const sessions = new DocumentSessionManager();
    sessions.ensureSession({
      fileId: 'orphan-session',
      docType: 'requirement',
      content: 'unsaved',
      dirty: true,
    });
    tabManager.openTab(
      'generating-resource',
      {
        fileName: '生成中',
        filePath: '/a.md',
        docType: 'requirement',
        isDirty: false,
        isGenerating: true,
        openedFromFileId: 'tree-node',
      },
      { preview: false },
    );
    tabManager.openTab(
      'active',
      { fileName: '当前', filePath: '/b.md', docType: 'requirement', isDirty: false },
      { preview: false },
    );
    let readProtection!: () => Record<string, string>;
    const refresh = vi.fn();
    const dispose = vi.fn();
    const assertWritable = vi.fn();
    const register = vi.fn((_project: string, read: () => Record<string, string>) => {
      readProtection = read;
      return { refresh, dispose, assertWritable };
    });
    const vfs = { ...createVfs(), registerReconciliationProtection: register };
    const { unmount } = renderWorkspaceHost({
      appMode: 'shell',
      activeProjectId: 'project-1',
      activeScenarioSnapshot: createSnapshot('scenario'),
      fileEditor: {
        commands: { execute: vi.fn() },
        sessions,
        eventBus: { on: vi.fn(() => () => undefined) },
      },
      shellSnapshot: createSnapshot('shell'),
      tabManager,
      vfs: vfs as never,
      createEmptySchema: () => createSchema('empty'),
      messages: createMessages(),
      notifications: { warning: vi.fn(), error: vi.fn(), success: vi.fn() },
    });
    await waitFor(() => expect(register).toHaveBeenCalled());
    expect(readProtection()).toMatchObject({
      'generating-resource': expect.stringContaining('生成'),
      'tree-node': expect.stringContaining('生成'),
      'orphan-session': expect.stringContaining('未保存'),
    });
    expect(readProtection()).not.toHaveProperty('active');
    act(() => sessions.markDirty('orphan-session', false));
    expect(refresh).toHaveBeenCalled();
    expect(readProtection()).not.toHaveProperty('orphan-session');
    unmount();
    expect(dispose).toHaveBeenCalled();
  });

  it('找回后的目录快照刷新干净标签，保留未保存标签及撤销历史', async () => {
    Object.defineProperty(globalThis, 'indexedDB', {
      configurable: true,
      value: {},
    });
    useFileWorkspaceMock.mockReturnValue(createWorkspaceFileState());
    let workspaceListener:
      | ((notification?: { changedFileIds?: string[]; recycleChanged?: boolean }) => void)
      | undefined;
    const existingNode = {
      id: 'clean-page',
      name: 'Clean Page',
      type: 'file' as const,
      docType: 'page' as const,
      parentId: null,
      path: '/clean-page.page.json',
      createdAt: 1,
      updatedAt: 2,
    };
    const vfs = {
      ...createVfs(),
      recoverRemoteFiles: vi.fn(),
      getNode: vi.fn(async (_projectId: string, fileId: string) =>
        fileId === 'removed-page' ? undefined : { ...existingNode, id: fileId },
      ),
      subscribeWorkspace: vi.fn(
        (
          _projectId: string,
          listener: (notification?: {
            changedFileIds?: string[];
            recycleChanged?: boolean;
          }) => void,
        ) => {
          workspaceListener = listener;
          return () => {
            workspaceListener = undefined;
          };
        },
      ),
    };
    const tabManager = new TabManager();
    const sessions = new DocumentSessionManager();
    for (const [fileId, isDirty] of [
      ['clean-page', false],
      ['dirty-page', true],
      ['removed-page', false],
    ] as const) {
      sessions.ensureSession({
        fileId,
        docType: 'page',
        content: createSchema(fileId),
        dirty: isDirty,
      });
      tabManager.openTab(
        fileId,
        {
          filePath: `/${fileId}.page.json`,
          docType: 'page',
          fileName: fileId,
          isDirty,
        },
        { preview: false },
      );
    }
    const history = {
      current: createSchema('未保存修改'),
      undoStack: [createSchema('旧草稿')],
      redoStack: [createSchema('重做内容')],
    };
    tabManager.saveHistorySnapshot('dirty-page', history);
    const execute = vi.fn(async (commandId: string) => {
      if (commandId !== 'fs.recoverRemoteFiles') return undefined;
      workspaceListener?.({ changedFileIds: ['clean-page', 'dirty-page', 'removed-page'] });
      return {
        revision: '9',
        items: [],
        changedFileIds: ['clean-page', 'dirty-page', 'removed-page'],
      };
    });

    const { result } = renderWorkspaceHost({
      appMode: 'shell',
      activeProjectId: 'project-1',
      activeScenarioSnapshot: createSnapshot('scenario'),
      fileEditor: {
        sessions,
        commands: { execute },
        eventBus: { on: vi.fn(() => () => undefined) },
      },
      shellSnapshot: {
        schema: createSchema('shell'),
        currentFileId: 'clean-page',
        isDirty: false,
        canUndo: false,
        canRedo: false,
      },
      tabManager,
      vfs,
      createEmptySchema: () => createSchema('empty'),
      messages: createMessages(),
      notifications: {
        warning: vi.fn(),
        error: vi.fn(),
        success: vi.fn(),
      },
    });

    await waitFor(() => expect(vfs.subscribeWorkspace).toHaveBeenCalled());
    await act(async () => {
      await result.current.handleRecoverRemoteFiles({
        previewRevision: '8',
        parentId: null,
        targets: [{ identity: 'page:new', fingerprint: 'f-new' }],
        idempotencyKey: 'recover-full-snapshot',
      });
    });

    await waitFor(() => {
      expect(execute).toHaveBeenCalledWith('tab.reloadFromVfs', {
        fileId: 'clean-page',
        source: 'external',
        expectedSessionContent: createSchema('clean-page'),
      });
      expect(execute).not.toHaveBeenCalledWith(
        'tab.close',
        expect.objectContaining({ fileId: 'removed-page' }),
      );
      expect(tabManager.getTab('removed-page')).toMatchObject({
        loadState: 'error',
        readOnlyReason: expect.stringContaining('资源已不存在'),
      });
    });
    expect(execute).toHaveBeenCalledWith(
      'tab.reloadFromVfs',
      expect.objectContaining({ fileId: 'dirty-page' }),
    );
    expect(vfs.getNode).not.toHaveBeenCalledWith('project-1', 'dirty-page');
    expect(tabManager.getTab('dirty-page')?.isDirty).toBe(true);
    expect(tabManager.getHistorySnapshot('dirty-page')).toBe(history);
    expect(vfs.writeFile).not.toHaveBeenCalled();
  });

  describe('db tree routing', () => {
    // Commands that editor-core always registers (visible to has + execute).
    const BASE_REGISTRY = ['tab.open', 'fs.createFile', 'fs.refreshTree'];

    function renderDbHost({
      registryIds = [],
      appCommandIds = [],
      execute,
      vfs,
      hostCommands,
    }: {
      /** editor-core registry commands (commands.has returns true). */
      registryIds?: string[];
      /** app-wide plugin commands (executable but invisible to commands.has). */
      appCommandIds?: string[];
      execute?: (commandId: string, payload?: unknown) => Promise<unknown>;
      vfs?: Record<string, unknown>;
      /** App-level command channel (mirrors App.tsx workspaceHostCommands). */
      hostCommands?: {
        execute: (commandId: string, payload?: unknown) => Promise<unknown>;
        has?: (commandId: string) => boolean;
      };
    } = {}) {
      Object.defineProperty(globalThis, 'indexedDB', {
        configurable: true,
        value: {},
      });
      useFileWorkspaceMock.mockReturnValue(createWorkspaceFileState());
      const registry = [...BASE_REGISTRY, ...registryIds];
      const dispatchable = [...registry, ...appCommandIds];
      const defaultExecute = async (commandId: string, _payload?: unknown): Promise<unknown> => {
        if (!dispatchable.includes(commandId)) {
          throw new Error(`Command not found: ${commandId}`);
        }
        if (commandId === 'fs.createFile') {
          return { id: 'new-file' };
        }
        if (commandId === 'locode.database.openTableDesignNode')
          return { fileId: 'db-1', document: { tables: [] } };
        return undefined;
      };
      const executeMock = vi.fn(async (commandId: string, payload?: unknown): Promise<unknown> => {
        const args = payload as { resolveFile?: () => Promise<unknown> } | undefined;
        if (commandId === 'tab.open' && args?.resolveFile) return args.resolveFile();
        return (execute ?? defaultExecute)(commandId, payload);
      });
      const notifications = {
        warning: vi.fn(),
        error: vi.fn(),
        success: vi.fn(),
      };
      const rendered = renderWorkspaceHost({
        appMode: 'shell',
        activeProjectId: 'project-1',
        activeScenarioSnapshot: createSnapshot('scenario'),
        fileEditor: {
          commands: {
            execute: executeMock,
            has: (commandId: string) => registry.includes(commandId),
          },
          eventBus: { on: vi.fn(() => () => undefined) },
        },
        shellSnapshot: {
          schema: createSchema('shell'),
          currentFileId: undefined,
          isDirty: false,
          canUndo: false,
          canRedo: false,
        },
        tabManager: new TabManager(),
        vfs: { ...createVfs(), ...vfs } as never,
        createEmptySchema: () => createSchema('empty'),
        messages: createMessages(),
        notifications,
        ...(hostCommands ? { hostCommands } : {}),
      });
      return { ...rendered, executeMock, notifications };
    }

    it('routes db node open through the app-level host command channel when provided', async () => {
      // Real-world wiring: locode.* commands live in the app dispatcher, so the
      // editor-core registry has() must NOT see them; hostCommands carries them.
      const hostExecute = vi.fn(async (): Promise<unknown> => ({ fileId: 'db-1' }));
      const { result, executeMock } = renderDbHost({
        hostCommands: {
          execute: hostExecute,
          has: (commandId: string) => commandId === 'locode.database.openTableDesignNode',
        },
      });

      act(() => {
        result.current.handleOpenFileFromTree('db-1', { fileId: 'db-1', docType: 'tableDesign' });
      });

      await waitFor(() => {
        expect(hostExecute).toHaveBeenCalledWith('locode.database.openTableDesignNode', {
          docId: 'db-1',
          fileId: 'db-1',
          openTab: false,
        });
      });
      expect(executeMock).toHaveBeenCalledWith(
        'tab.open',
        expect.objectContaining({ fileId: 'db-1', resolveFile: expect.any(Function) }),
      );
    });

    it('intercepts db node open via locode.database.openTableDesignNode', async () => {
      const { result, executeMock } = renderDbHost({
        registryIds: ['locode.database.openTableDesignNode'],
      });

      act(() => {
        result.current.handleOpenFileFromTree('db-1', { fileId: 'db-1', docType: 'tableDesign' });
      });

      await waitFor(() => {
        expect(executeMock).toHaveBeenCalledWith('locode.database.openTableDesignNode', {
          docId: 'db-1',
          fileId: 'db-1',
          openTab: false,
        });
      });
      expect(executeMock).toHaveBeenCalledWith(
        'tab.open',
        expect.objectContaining({ fileId: 'db-1', resolveFile: expect.any(Function) }),
      );
    });

    it('prefers the node remoteId as the tableDesign docId', async () => {
      const { result, executeMock } = renderDbHost({
        registryIds: ['locode.database.openTableDesignNode'],
      });

      act(() => {
        result.current.handleOpenFileFromTree('db-1', {
          fileId: 'db-1',
          docType: 'tableDesign',
          remoteId: 'doc-9',
        });
      });

      await waitFor(() => {
        expect(executeMock).toHaveBeenCalledWith('locode.database.openTableDesignNode', {
          docId: 'doc-9',
          fileId: 'db-1',
          openTab: false,
        });
      });
      expect(executeMock).toHaveBeenCalledWith(
        'tab.open',
        expect.objectContaining({ fileId: 'db-1', resolveFile: expect.any(Function) }),
      );
    });

    it('resolves docId via vfs.getFileSyncState when the node carries no remoteId', async () => {
      const { result, executeMock } = renderDbHost({
        registryIds: ['locode.database.openTableDesignNode'],
        vfs: {
          getFileSyncState: vi.fn(async () => ({ remoteId: 'doc-remote-1' })),
        },
      });

      act(() => {
        result.current.handleOpenFileFromTree('db-1', { fileId: 'db-1', docType: 'tableDesign' });
      });

      await waitFor(() => {
        expect(executeMock).toHaveBeenCalledWith('locode.database.openTableDesignNode', {
          docId: 'doc-remote-1',
          fileId: 'db-1',
          openTab: false,
        });
      });
      expect(executeMock).toHaveBeenCalledWith(
        'tab.open',
        expect.objectContaining({ fileId: 'db-1', resolveFile: expect.any(Function) }),
      );
    });

    it('falls back to tab.open for db nodes when the command is unavailable', async () => {
      const { result, executeMock } = renderDbHost();

      act(() => {
        result.current.handleOpenFileFromTree('db-1', { fileId: 'db-1', docType: 'tableDesign' });
      });

      await waitFor(() => {
        expect(executeMock).toHaveBeenCalledWith(
          'tab.open',
          expect.objectContaining({ fileId: 'db-1', docType: 'tableDesign' }),
        );
      });
      expect(executeMock).not.toHaveBeenCalledWith(
        'locode.database.openTableDesignNode',
        expect.anything(),
      );
    });

    it('surfaces a failed database resolver instead of opening its raw JSON', async () => {
      const { result, executeMock, notifications } = renderDbHost({
        registryIds: ['locode.database.openTableDesignNode'],
        execute: async (commandId: string) => {
          if (commandId === 'locode.database.openTableDesignNode') {
            throw new Error('boom');
          }
          return undefined;
        },
      });

      act(() => {
        result.current.handleOpenFileFromTree('db-1', { fileId: 'db-1', docType: 'tableDesign' });
      });

      await waitFor(() => {
        expect(executeMock).toHaveBeenCalledWith(
          'tab.open',
          expect.objectContaining({ fileId: 'db-1', docType: 'tableDesign' }),
        );
      });
      expect(notifications.error).toHaveBeenCalledWith('boom');
      expect(executeMock.mock.calls.filter(([id]) => id === 'tab.open')).toHaveLength(1);
    });

    it.each([
      { fileId: 'page-1', docType: 'page' },
      { fileId: 'plan-1', docType: 'plan' },
    ])('opens $docType files generically and forwards document display metadata', async (node) => {
      const { result, executeMock } = renderDbHost({
        registryIds: ['locode.database.openTableDesignNode'],
      });

      act(() => {
        result.current.handleOpenFileFromTree(node.fileId, node);
      });

      await waitFor(() => {
        expect(executeMock).toHaveBeenCalledWith('tab.open', node);
      });
    });

    it('creates an empty design in the requested directory without creating a database resource', async () => {
      const { result, executeMock } = renderDbHost({
        registryIds: ['locode.database.createTableDesignDocument'],
        appCommandIds: ['locode.database.openResourceEditor'],
      });

      act(() => {
        result.current.handleCreateFile('design-folder', '订单设计.db.json', 'tableDesign');
      });

      await waitFor(() => {
        expect(executeMock).toHaveBeenCalledWith('locode.database.createTableDesignDocument', {
          docName: '订单设计.db.json',
          parentId: 'design-folder',
        });
      });
      expect(executeMock).not.toHaveBeenCalledWith(
        'locode.database.openResourceEditor',
        expect.anything(),
      );
      expect(executeMock).not.toHaveBeenCalledWith(
        'locode.database.createResource',
        expect.anything(),
      );
      expect(executeMock).not.toHaveBeenCalledWith(
        'locode.database.openResourceDraft',
        expect.anything(),
      );
      expect(executeMock).not.toHaveBeenCalledWith('fs.createFile', expect.anything());
      expect(executeMock).not.toHaveBeenCalledWith('tab.open', expect.anything());
    });

    it('routes empty design creation through the app-level command channel', async () => {
      const hostExecute = vi.fn(async (): Promise<unknown> => ({ fileId: 'empty-design' }));
      const { result, executeMock } = renderDbHost({
        hostCommands: {
          execute: hostExecute,
          has: (commandId) => commandId === 'locode.database.createTableDesignDocument',
        },
      });

      act(() => {
        result.current.handleCreateFile(null, '订单库', 'tableDesign');
      });

      await waitFor(() => {
        expect(hostExecute).toHaveBeenCalledWith('locode.database.createTableDesignDocument', {
          docName: '订单库',
          parentId: null,
        });
      });
      expect(hostExecute).toHaveBeenCalledTimes(1);
      expect(executeMock).not.toHaveBeenCalledWith('fs.createFile', expect.anything());
    });

    it('reports design creation errors without attempting a different creation flow', async () => {
      const { result, executeMock, notifications } = renderDbHost({
        registryIds: ['locode.database.createTableDesignDocument'],
        execute: async (commandId) => {
          if (commandId === 'locode.database.createTableDesignDocument') {
            throw new Error('目录只读，不能创建文件');
          }
          return undefined;
        },
      });

      act(() => result.current.handleCreateFile('protected-folder', '订单库', 'tableDesign'));
      await waitFor(() =>
        expect(notifications.error).toHaveBeenCalledWith('目录只读，不能创建文件'),
      );
      expect(executeMock).not.toHaveBeenCalledWith('fs.createFile', expect.anything());
      expect(executeMock).not.toHaveBeenCalledWith(
        'locode.database.openResourceEditor',
        expect.anything(),
      );
      expect(executeMock).not.toHaveBeenCalledWith('tab.open', expect.anything());
    });

    it('creates db files with the native file command in local mode and opens the new file', async () => {
      const { result, executeMock } = renderDbHost();

      act(() => {
        result.current.handleCreateFile('local-folder', '订单库', 'tableDesign');
      });

      await waitFor(() => {
        expect(executeMock).toHaveBeenCalledWith('fs.createFile', {
          parentId: 'local-folder',
          name: '订单库',
          docType: 'tableDesign',
        });
      });
      await waitFor(() => {
        expect(executeMock).toHaveBeenCalledWith('tab.open', { fileId: 'new-file' });
      });
      expect(executeMock).not.toHaveBeenCalledWith(
        'locode.database.createTableDesignDocument',
        expect.anything(),
      );
      expect(executeMock).not.toHaveBeenCalledWith(
        'locode.database.openResourceEditor',
        expect.anything(),
      );
    });
  });
});
