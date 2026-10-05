import { act, renderHook, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  DocumentSessionManager,
  exportPageApiProjectZip,
  TabManager,
  type EditorStateSnapshot,
  type WorkspaceSyncDetails,
} from '@shenbi/editor-core';
import type { PageSchema } from '@shenbi/schema';
import { useWorkspaceHost, WorkspaceHostImportValidationError } from './useWorkspaceHost';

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
    importInvalidJSON: 'JSON 无效',
    importMissingBody: '缺少 body',
    importSuccess: '导入成功',
    importReadError: '读取失败',
    projectExportSuccess: '工程已导出',
    projectExportFailed: '导出失败: {{message}}',
    projectImportOverwriteConfirm: '覆盖 {{count}} 个文件？',
    projectImportSuccess: '导入成功，新建 {{created}} 个，覆盖 {{updated}} 个',
    projectImportFailed: '导入失败: {{message}}',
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
    activeFileType: 'page',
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
    fileType: 'page',
    isDirty: false,
  });
  const history = { current: 'saved body', undoStack: ['old body'], redoStack: [] };
  tabManager.saveHistorySnapshot('page-1', history);
  const sessions = new DocumentSessionManager();
  sessions.ensureSession({
    fileId: 'inactive',
    fileType: 'md',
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
    consumePendingMigration: () => null,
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
  afterEach(() => {
    vi.useRealTimers();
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
      fileType: 'page',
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
      fileType: 'md',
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
      consumePendingMigration: () => null,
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
        fileType: 'flow',
        fileName: fileId,
        isDirty: true,
      });
      sessions.ensureSession({
        fileId,
        fileType: 'flow',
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
      consumePendingMigration: () => null,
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
      expect.objectContaining({ fileId: 'flow', force: true, expectedSessionDirty: true }),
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
    await waitFor(() => expect(notifications.warning).toHaveBeenCalledWith('文件有未保存修改'));
  });

  it('batch recovery checks host generation locks and reports skipped files after one impact confirmation', async () => {
    Object.defineProperty(globalThis, 'indexedDB', { configurable: true, value: {} });
    useFileWorkspaceMock.mockReturnValue(createWorkspaceFileState());
    const tabManager = new TabManager();
    tabManager.openTab('locked', {
      filePath: '/locked.page.json',
      fileType: 'page',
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
      })),
      resolveFileConflict: vi.fn(async () => undefined),
    };
    const confirmClose = vi.fn(async () => true);
    const { result } = renderWorkspaceHost({
      appMode: 'shell',
      activeProjectId: 'project-1',
      activeScenarioSnapshot: createSnapshot('scenario'),
      consumePendingMigration: () => null,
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
      consumePendingMigration: () => null,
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
    expect(warning).toHaveBeenCalledWith('已保留本地编辑，请比较版本');
  });

  it('increments renderer content version for agent and external file reload saves', async () => {
    Object.defineProperty(globalThis, 'indexedDB', {
      configurable: true,
      value: {},
    });
    useFileWorkspaceMock.mockReturnValue(
      createWorkspaceFileState({
        activeFileId: 'db-1',
        activeFileType: 'db',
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
      consumePendingMigration: () => null,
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
        fileType: 'page',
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
      consumePendingMigration: () => null,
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
      fileType: 'page',
      fileName: 'Page 1',
      isDirty: false,
    });

    const { result } = renderWorkspaceHost({
      appMode: 'shell',
      activeProjectId: 'project-1',
      activeScenarioSnapshot: createSnapshot('scenario'),
      consumePendingMigration: () => null,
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
      fileType: 'page',
      fileName: 'Page 1',
      isDirty: false,
    });
    const confirmClose = vi.fn(async () => true);
    const execute = vi.fn(async () => undefined);

    const { result } = renderWorkspaceHost({
      appMode: 'shell',
      activeProjectId: 'project-1',
      activeScenarioSnapshot: createSnapshot('scenario'),
      consumePendingMigration: () => null,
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
        fileType: 'page',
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
      fileType: 'page',
      fileName: 'Page 1',
      isDirty: false,
    });
    tabManager.openTab('page-2', {
      filePath: '/page-2.page.json',
      fileType: 'page',
      fileName: 'Page 2',
      isDirty: true,
    });
    const confirmClose = vi.fn(async () => true);
    const execute = vi.fn(async () => undefined);

    const { result } = renderWorkspaceHost({
      appMode: 'shell',
      activeProjectId: 'project-1',
      activeScenarioSnapshot: createSnapshot('scenario'),
      consumePendingMigration: () => null,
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
        fileType: 'page',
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
        fileType: 'page',
        fileName: 'Page 1',
        isDirty: false,
      });
      tabManager.pinTab('page-1');
      tabManager.openTab('page-2', {
        filePath: '/page-2.page.json',
        fileType: 'page',
        fileName: 'Page 2',
        isDirty: true,
      });
      tabManager.pinTab('page-2');
      tabManager.openTab('page-3', {
        filePath: '/page-3.page.json',
        fileType: 'page',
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
        consumePendingMigration: () => null,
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
          fileType: 'page',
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
      fileType: 'page',
      fileName: 'Page 1',
      isDirty: false,
    });
    const execute = vi.fn(async () => undefined);

    renderWorkspaceHost({
      appMode: 'shell',
      activeProjectId: 'project-1',
      activeScenarioSnapshot: createSnapshot('scenario'),
      consumePendingMigration: () => null,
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
        fileType: 'page',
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
      fileType: 'page',
      fileName: 'Page 1',
      isDirty: true,
    });
    const execute = vi.fn(async () => undefined);

    renderWorkspaceHost({
      appMode: 'shell',
      activeProjectId: 'project-1',
      activeScenarioSnapshot: createSnapshot('scenario'),
      consumePendingMigration: () => null,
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
        fileType: 'page',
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

  it('imports a valid page json into the active page tab', async () => {
    Object.defineProperty(globalThis, 'indexedDB', {
      configurable: true,
      value: {},
    });
    useFileWorkspaceMock.mockReturnValue(createWorkspaceFileState());

    const tabManager = new TabManager();
    tabManager.openTab('page-1', {
      filePath: '/page-1.page.json',
      fileType: 'page',
      fileName: 'Page 1',
      isDirty: false,
    });
    const execute = vi.fn(async () => undefined);
    const notifications = {
      warning: vi.fn(),
      error: vi.fn(),
      success: vi.fn(),
    };

    const { result } = renderWorkspaceHost({
      appMode: 'shell',
      activeProjectId: 'project-1',
      activeScenarioSnapshot: createSnapshot('scenario'),
      consumePendingMigration: () => null,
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
      notifications,
      activeDocument: {
        fileId: 'page-1',
        fileType: 'page',
        state: { isDirty: false, canUndo: false, canRedo: false },
        actions: {
          save: vi.fn(),
          undo: vi.fn(),
          redo: vi.fn(),
        },
      },
    });

    const event = {
      target: {
        files: [
          {
            text: vi.fn(async () => JSON.stringify(createSchema('imported-page'))),
          },
        ],
        value: 'C:\\fakepath\\page.json',
      },
    };

    await result.current.handleImportJSONFile(event as never);

    expect(execute).toHaveBeenCalledWith('editor.restoreSnapshot', {
      snapshot: {
        schema: createSchema('imported-page'),
        isDirty: true,
        currentFileId: 'page-1',
      },
    });
    expect(notifications.success).toHaveBeenCalledWith('导入成功');
    expect(notifications.error).not.toHaveBeenCalledWith('读取失败');
    expect(event.target.value).toBe('');
  });

  it('imports a valid api json into the active api tab via renderer import handlers', async () => {
    Object.defineProperty(globalThis, 'indexedDB', {
      configurable: true,
      value: {},
    });
    useFileWorkspaceMock.mockReturnValue(
      createWorkspaceFileState({
        activeFileId: 'api-1',
        activeFileType: 'api',
        activeFileName: 'API 1',
      }),
    );

    const tabManager = new TabManager();
    tabManager.openTab('api-1', {
      filePath: '/api-1.api.json',
      fileType: 'api',
      fileName: 'API 1',
      isDirty: false,
    });
    const execute = vi.fn(async () => undefined);
    const notifications = {
      warning: vi.fn(),
      error: vi.fn(),
      success: vi.fn(),
    };
    const apiSchema = {
      id: 'api-1',
      name: 'API 1',
      type: 'api-gateway',
      nodes: [],
      edges: [],
    };
    const apiImportHandler = vi.fn(() => apiSchema);

    const { result } = renderWorkspaceHost({
      appMode: 'shell',
      activeProjectId: 'project-1',
      activeScenarioSnapshot: createSnapshot('scenario'),
      consumePendingMigration: () => null,
      fileEditor: {
        commands: { execute },
        eventBus: { on: vi.fn(() => () => undefined) },
      },
      shellSnapshot: {
        schema: createSchema('shell'),
        currentFileId: 'api-1',
        isDirty: false,
        canUndo: false,
        canRedo: false,
      },
      tabManager,
      vfs: createVfs(),
      createEmptySchema: () => createSchema('empty'),
      messages: createMessages(),
      notifications,
      jsonImportHandlers: {
        api: apiImportHandler,
      },
      activeDocument: {
        fileId: 'api-1',
        fileType: 'api',
        state: { isDirty: false, canUndo: false, canRedo: false },
        actions: {
          save: vi.fn(),
          undo: vi.fn(),
          redo: vi.fn(),
        },
      },
    });

    const event = {
      target: {
        files: [
          {
            text: vi.fn(async () => JSON.stringify(apiSchema)),
          },
        ],
        value: 'C:\\fakepath\\api.json',
      },
    };

    await result.current.handleImportJSONFile(event as never);

    expect(apiImportHandler).toHaveBeenCalledWith({
      parsedContent: apiSchema,
      fileId: 'api-1',
      fileType: 'api',
    });
    expect(execute).toHaveBeenCalledWith('tab.syncState', {
      fileId: 'api-1',
      schema: apiSchema,
      isDirty: true,
    });
    expect(notifications.success).toHaveBeenCalledWith('导入成功');
    expect(notifications.error).not.toHaveBeenCalled();
  });

  it('imports a valid db json into the active db tab via renderer import handlers', async () => {
    Object.defineProperty(globalThis, 'indexedDB', {
      configurable: true,
      value: {},
    });
    useFileWorkspaceMock.mockReturnValue(
      createWorkspaceFileState({
        activeFileId: 'db-1',
        activeFileType: 'db',
        activeFileName: 'DB 1',
      }),
    );

    const tabManager = new TabManager();
    tabManager.openTab('db-1', {
      filePath: '/db-1.db.json',
      fileType: 'db',
      fileName: 'DB 1',
      isDirty: false,
    });
    const execute = vi.fn(async () => undefined);
    const notifications = {
      warning: vi.fn(),
      error: vi.fn(),
      success: vi.fn(),
    };
    const dbSchema = {
      id: 'db-1',
      name: 'DB 1',
      nodes: [],
      edges: [],
      groups: [],
      viewport: { x: 0, y: 0, zoom: 1 },
    };
    const dbImportHandler = vi.fn(() => dbSchema);

    const { result } = renderWorkspaceHost({
      appMode: 'shell',
      activeProjectId: 'project-1',
      activeScenarioSnapshot: createSnapshot('scenario'),
      consumePendingMigration: () => null,
      fileEditor: {
        commands: { execute },
        eventBus: { on: vi.fn(() => () => undefined) },
      },
      shellSnapshot: {
        schema: createSchema('shell'),
        currentFileId: 'db-1',
        isDirty: false,
        canUndo: false,
        canRedo: false,
      },
      tabManager,
      vfs: createVfs(),
      createEmptySchema: () => createSchema('empty'),
      messages: createMessages(),
      notifications,
      jsonImportHandlers: {
        db: dbImportHandler,
      },
      activeDocument: {
        fileId: 'db-1',
        fileType: 'db',
        state: { isDirty: false, canUndo: false, canRedo: false },
        actions: {
          save: vi.fn(),
          undo: vi.fn(),
          redo: vi.fn(),
        },
      },
    });

    const event = {
      target: {
        files: [
          {
            text: vi.fn(async () => JSON.stringify(dbSchema)),
          },
        ],
        value: 'C:\\fakepath\\db.json',
      },
    };

    await result.current.handleImportJSONFile(event as never);

    expect(dbImportHandler).toHaveBeenCalledWith({
      parsedContent: dbSchema,
      fileId: 'db-1',
      fileType: 'db',
    });
    expect(execute).toHaveBeenCalledWith('tab.syncState', {
      fileId: 'db-1',
      schema: dbSchema,
      isDirty: true,
    });
    expect(notifications.success).toHaveBeenCalledWith('导入成功');
    expect(notifications.error).not.toHaveBeenCalled();
  });

  it('exports page/api/md project zip after saving dirty page, api and md tabs', async () => {
    Object.defineProperty(globalThis, 'indexedDB', {
      configurable: true,
      value: {},
    });
    const createObjectURL = vi.fn(() => 'blob:project');
    const revokeObjectURL = vi.fn();
    Object.defineProperty(globalThis.URL, 'createObjectURL', {
      configurable: true,
      value: createObjectURL,
    });
    Object.defineProperty(globalThis.URL, 'revokeObjectURL', {
      configurable: true,
      value: revokeObjectURL,
    });
    const anchorClick = vi
      .spyOn(HTMLAnchorElement.prototype, 'click')
      .mockImplementation(() => undefined);
    useFileWorkspaceMock.mockReturnValue(createWorkspaceFileState());

    const tabManager = new TabManager();
    tabManager.openTab('page-1', {
      filePath: '/page-1.page.json',
      fileType: 'page',
      fileName: 'Page 1',
      isDirty: true,
    });
    tabManager.openTab(
      'api-1',
      {
        filePath: '/api-1.api.json',
        fileType: 'api',
        fileName: 'API 1',
        isDirty: true,
      },
      { activate: false },
    );
    tabManager.openTab(
      'flow-1',
      {
        filePath: '/flow-1.flow.json',
        fileType: 'flow',
        fileName: 'Flow 1',
        isDirty: true,
      },
      { activate: false },
    );
    tabManager.openTab(
      'doc-1',
      {
        filePath: '/PLAN.md',
        fileType: 'md',
        fileName: 'PLAN',
        isDirty: true,
      },
      { activate: false },
    );

    const execute = vi.fn(async () => undefined);
    const vfs = createVfs();
    vfs.listTree.mockResolvedValue([
      {
        id: 'page-1',
        name: 'Page 1',
        type: 'file',
        fileType: 'page',
        parentId: null,
        path: '/page-1.page.json',
        createdAt: 1,
        updatedAt: 1,
      },
      {
        id: 'api-1',
        name: 'API 1',
        type: 'file',
        fileType: 'api',
        parentId: null,
        path: '/api-1.api.json',
        createdAt: 1,
        updatedAt: 1,
      },
      {
        id: 'doc-1',
        name: 'PLAN',
        type: 'file',
        fileType: 'md',
        parentId: null,
        path: '/PLAN.md',
        createdAt: 1,
        updatedAt: 1,
      },
    ]);
    vfs.readFile.mockImplementation(async (_projectId, fileId) =>
      fileId === 'doc-1' ? '# PLAN' : { id: fileId },
    );
    const notifications = {
      warning: vi.fn(),
      error: vi.fn(),
      success: vi.fn(),
    };

    const { result } = renderWorkspaceHost({
      appMode: 'shell',
      activeProjectId: 'project-1',
      activeProjectName: '库存管理系统',
      activeScenarioSnapshot: createSnapshot('scenario'),
      consumePendingMigration: () => null,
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
      vfs,
      createEmptySchema: () => createSchema('empty'),
      messages: createMessages(),
      notifications,
    });

    await result.current.handleExportProjectZip();

    expect(execute).toHaveBeenCalledWith('tab.saveFile', {
      fileId: 'page-1',
      source: 'manual',
    });
    expect(execute).toHaveBeenCalledWith('tab.saveFile', {
      fileId: 'api-1',
      source: 'manual',
    });
    expect(execute).toHaveBeenCalledWith('tab.saveFile', {
      fileId: 'doc-1',
      source: 'manual',
    });
    expect(execute).not.toHaveBeenCalledWith('tab.saveFile', {
      fileId: 'flow-1',
      source: 'manual',
    });
    expect(createObjectURL).toHaveBeenCalled();
    expect(anchorClick).toHaveBeenCalled();
    expect((anchorClick.mock.contexts[0] as HTMLAnchorElement).download).toMatch(
      /^库存管理系统-\d{8}-\d{6}\.zip$/,
    );
    expect(revokeObjectURL).toHaveBeenCalledWith('blob:project');
    expect(notifications.success).toHaveBeenCalledWith('工程已导出');
    anchorClick.mockRestore();
  });

  it('confirms and imports a page/api project zip, then reloads overwritten open tabs', async () => {
    Object.defineProperty(globalThis, 'indexedDB', {
      configurable: true,
      value: {},
    });
    useFileWorkspaceMock.mockReturnValue(createWorkspaceFileState());
    const sourceVfs = createVfs();
    sourceVfs.listTree.mockResolvedValue([
      {
        id: 'source-page',
        name: 'home',
        type: 'file',
        fileType: 'page',
        parentId: null,
        path: '/home.page.json',
        createdAt: 1,
        updatedAt: 1,
      },
    ]);
    sourceVfs.readFile.mockResolvedValue(createSchema('home-imported'));
    const zipBytes = await exportPageApiProjectZip(sourceVfs, 'source-project');
    const zipBuffer = zipBytes.buffer.slice(
      zipBytes.byteOffset,
      zipBytes.byteOffset + zipBytes.byteLength,
    );
    const existingNode = {
      id: 'page-1',
      name: 'home',
      type: 'file' as const,
      fileType: 'page' as const,
      parentId: null,
      path: '/home.page.json',
      createdAt: 1,
      updatedAt: 1,
    };
    const vfs = createVfs();
    vfs.getNodeByPath.mockResolvedValue(existingNode);
    const tabManager = new TabManager();
    tabManager.openTab('page-1', {
      filePath: '/home.page.json',
      fileType: 'page',
      fileName: 'home',
      isDirty: false,
    });
    const execute = vi.fn(async () => undefined);
    const confirmClose = vi.fn(async () => true);
    const notifications = {
      warning: vi.fn(),
      error: vi.fn(),
      success: vi.fn(),
    };

    const { result } = renderWorkspaceHost({
      appMode: 'shell',
      activeProjectId: 'project-1',
      activeScenarioSnapshot: createSnapshot('scenario'),
      consumePendingMigration: () => null,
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
      vfs,
      createEmptySchema: () => createSchema('empty'),
      messages: createMessages(),
      dialogs: { confirmClose },
      notifications,
    });

    const event = {
      target: {
        files: [
          {
            arrayBuffer: vi.fn(async () => zipBuffer),
          },
        ],
        value: 'C:\\fakepath\\project.zip',
      },
    };

    await result.current.handleImportProjectZip(event as never);

    expect(confirmClose).toHaveBeenCalledWith('覆盖 1 个文件？');
    expect(vfs.writeFile).toHaveBeenCalledWith(
      'project-1',
      'page-1',
      expect.objectContaining({ name: 'home-imported' }),
    );
    expect(execute).toHaveBeenCalledWith('tab.reloadFromVfs', {
      fileId: 'page-1',
      force: true,
      source: 'external',
    });
    expect(notifications.success).toHaveBeenCalledWith('导入成功，新建 0 个，覆盖 1 个');
    expect(event.target.value).toBe('');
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
      consumePendingMigration: () => null,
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
        fileType: 'page',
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
      fileType: 'page' as const,
      parentId: null,
      path: '/Page 1.page.json',
      createdAt: 1,
      updatedAt: 1,
    };
    const otherPageNode = {
      id: 'page-2',
      name: 'Page 2',
      type: 'file' as const,
      fileType: 'page' as const,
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
      consumePendingMigration: () => null,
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
        fileType: 'page',
        parentId: null,
        path: '/普通页面.page.json',
        createdAt: 1,
        updatedAt: 1,
      },
      {
        id: 'mobile-1',
        name: '移动页面',
        type: 'file',
        fileType: 'mobile',
        parentId: null,
        path: '/移动页面.mobile.json',
        createdAt: 2,
        updatedAt: 2,
      },
      {
        id: 'react-page-1',
        name: '收入试算',
        type: 'file',
        fileType: 'react-page',
        parentId: null,
        path: '/收入试算.page.tsx',
        createdAt: 3,
        updatedAt: 3,
      },
      {
        id: 'react-page-module-1',
        name: '收入试算辅助模块',
        type: 'file',
        fileType: 'react-page-module',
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
      consumePendingMigration: () => null,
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
        fileType: 'page',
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
        fileType: 'react-page',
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
      consumePendingMigration: () => null,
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
      consumePendingMigration: () => null,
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
      consumePendingMigration: () => null,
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
      consumePendingMigration: () => null,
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
      consumePendingMigration: () => null,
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
        { filePath: '/old-copy.md', fileType: 'md', fileName: '旧副本', isDirty },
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
        consumePendingMigration: () => null,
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
      consumePendingMigration: () => null,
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
      consumePendingMigration: () => null,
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
      consumePendingMigration: () => null,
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
      consumePendingMigration: () => null,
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
      await result.current.filesystemService!.createFile('__hidden', 'db', {}, undefined, {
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
      fileType: 'db' as const,
      parentId: 'agent-plans',
      path: '/.agent-runtime/plans/session_1.md',
      createdAt: 1,
      updatedAt: 1,
    };

    const { result } = renderWorkspaceHost({
      appMode: 'shell',
      activeProjectId: 'project-1',
      activeScenarioSnapshot: createSnapshot('scenario'),
      consumePendingMigration: () => null,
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
      await result.current.filesystemService!.createFile('session_1', 'db', {});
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
        fileType: 'md',
        parentId: 'agent-root',
        path: '/.agent-runtime/plans/session_1.md',
        createdAt: 1,
        updatedAt: 1,
      },
      {
        id: 'visible-plan',
        name: '空白证管理模块开发计划',
        type: 'file',
        fileType: 'md',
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
      consumePendingMigration: () => null,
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
    const recycleFiles = ['page', 'api', 'flow', 'md', 'db', 'ontology', 'document'].map(
      (fileType) => ({
        id: `${fileType}-1`,
        name: `Deleted ${fileType}`,
        fileType,
        path: `/recycle/${fileType}-1`,
        moduleId: 'test-module',
        createdAt: 1,
        updatedAt: 2,
      }),
    );
    const execute = vi.fn(async (commandId: string) =>
      commandId === 'fs.listRecycleFiles'
        ? [...recycleFiles, { id: 'unsupported', name: 'Unknown', fileType: 'unknown' }]
        : undefined,
    );

    const { result } = renderWorkspaceHost({
      appMode: 'shell',
      activeProjectId: 'project-1',
      activeScenarioSnapshot: createSnapshot('scenario'),
      consumePendingMigration: () => null,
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
    const consumePendingMigration = () => null;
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
          consumePendingMigration,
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
    resolveNew([{ id: 'new-page', name: 'New Page', fileType: 'page' }]);
    await waitFor(() => {
      expect(result.current.recycleBinFiles).toEqual([
        { id: 'new-page', name: 'New Page', fileType: 'page' },
      ]);
    });
    resolveOld([{ id: 'old-page', name: 'Old Page', fileType: 'page' }]);
    await oldResponse;

    expect(result.current.recycleBinFiles).toEqual([
      { id: 'new-page', name: 'New Page', fileType: 'page' },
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
      consumePendingMigration: () => null,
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
      { id: 'page-1', fileType: 'page' as const },
      { id: 'db-1', fileType: 'db' as const },
      { id: 'md-1', fileType: 'md' as const },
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
      fileType: 'md',
      content: 'unsaved',
      dirty: true,
    });
    tabManager.openTab(
      'generating-resource',
      {
        fileName: '生成中',
        filePath: '/a.md',
        fileType: 'md',
        isDirty: false,
        isGenerating: true,
        openedFromFileId: 'tree-node',
      },
      { preview: false },
    );
    tabManager.openTab(
      'active',
      { fileName: '当前', filePath: '/b.md', fileType: 'md', isDirty: false },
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
      consumePendingMigration: () => null,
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
      fileType: 'page' as const,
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
        fileType: 'page',
        content: createSchema(fileId),
        dirty: isDirty,
      });
      tabManager.openTab(
        fileId,
        {
          filePath: `/${fileId}.page.json`,
          fileType: 'page',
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
      consumePendingMigration: () => null,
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
        expectedSessionRevision: 0,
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

  it('reports invalid json during import without falling through to read errors', async () => {
    Object.defineProperty(globalThis, 'indexedDB', {
      configurable: true,
      value: {},
    });
    useFileWorkspaceMock.mockReturnValue(createWorkspaceFileState());

    const tabManager = new TabManager();
    tabManager.openTab('page-1', {
      filePath: '/page-1.page.json',
      fileType: 'page',
      fileName: 'Page 1',
      isDirty: false,
    });
    const execute = vi.fn(async () => undefined);
    const notifications = {
      warning: vi.fn(),
      error: vi.fn(),
      success: vi.fn(),
    };

    const { result } = renderWorkspaceHost({
      appMode: 'shell',
      activeProjectId: 'project-1',
      activeScenarioSnapshot: createSnapshot('scenario'),
      consumePendingMigration: () => null,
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
      notifications,
      activeDocument: {
        fileId: 'page-1',
        fileType: 'page',
        state: { isDirty: false, canUndo: false, canRedo: false },
        actions: {
          save: vi.fn(),
          undo: vi.fn(),
          redo: vi.fn(),
        },
      },
    });

    const event = {
      target: {
        files: [
          {
            text: vi.fn(async () => '{invalid json'),
          },
        ],
        value: 'C:\\fakepath\\page.json',
      },
    };

    await result.current.handleImportJSONFile(event as never);

    expect(notifications.error).toHaveBeenCalledWith('JSON 无效');
    expect(notifications.error).not.toHaveBeenCalledWith('读取失败');
    expect(execute).not.toHaveBeenCalledWith('editor.restoreSnapshot', expect.anything());
  });

  it('reports missing page body during import without treating it as a read failure', async () => {
    Object.defineProperty(globalThis, 'indexedDB', {
      configurable: true,
      value: {},
    });
    useFileWorkspaceMock.mockReturnValue(createWorkspaceFileState());

    const tabManager = new TabManager();
    tabManager.openTab('page-1', {
      filePath: '/page-1.page.json',
      fileType: 'page',
      fileName: 'Page 1',
      isDirty: false,
    });
    const execute = vi.fn(async () => undefined);
    const notifications = {
      warning: vi.fn(),
      error: vi.fn(),
      success: vi.fn(),
    };

    const { result } = renderWorkspaceHost({
      appMode: 'shell',
      activeProjectId: 'project-1',
      activeScenarioSnapshot: createSnapshot('scenario'),
      consumePendingMigration: () => null,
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
      notifications,
      activeDocument: {
        fileId: 'page-1',
        fileType: 'page',
        state: { isDirty: false, canUndo: false, canRedo: false },
        actions: {
          save: vi.fn(),
          undo: vi.fn(),
          redo: vi.fn(),
        },
      },
    });

    const event = {
      target: {
        files: [
          {
            text: vi.fn(async () => JSON.stringify({ id: 'missing-body', name: 'Missing Body' })),
          },
        ],
        value: 'C:\\fakepath\\page.json',
      },
    };

    await result.current.handleImportJSONFile(event as never);

    expect(notifications.error).toHaveBeenCalledWith('缺少 body');
    expect(notifications.error).not.toHaveBeenCalledWith('读取失败');
    expect(execute).not.toHaveBeenCalledWith('editor.restoreSnapshot', expect.anything());
  });

  it('reports renderer validation errors without falling through to read errors', async () => {
    Object.defineProperty(globalThis, 'indexedDB', {
      configurable: true,
      value: {},
    });
    useFileWorkspaceMock.mockReturnValue(
      createWorkspaceFileState({
        activeFileId: 'db-1',
        activeFileType: 'db',
        activeFileName: 'DB 1',
      }),
    );

    const tabManager = new TabManager();
    tabManager.openTab('db-1', {
      filePath: '/db-1.db.json',
      fileType: 'db',
      fileName: 'DB 1',
      isDirty: false,
    });
    const execute = vi.fn(async () => undefined);
    const notifications = {
      warning: vi.fn(),
      error: vi.fn(),
      success: vi.fn(),
    };

    const { result } = renderWorkspaceHost({
      appMode: 'shell',
      activeProjectId: 'project-1',
      activeScenarioSnapshot: createSnapshot('scenario'),
      consumePendingMigration: () => null,
      fileEditor: {
        commands: { execute },
        eventBus: { on: vi.fn(() => () => undefined) },
      },
      shellSnapshot: {
        schema: createSchema('shell'),
        currentFileId: 'db-1',
        isDirty: false,
        canUndo: false,
        canRedo: false,
      },
      tabManager,
      vfs: createVfs(),
      createEmptySchema: () => createSchema('empty'),
      messages: createMessages(),
      notifications,
      jsonImportHandlers: {
        db: () => {
          throw new WorkspaceHostImportValidationError('DB 文档无效');
        },
      },
      activeDocument: {
        fileId: 'db-1',
        fileType: 'db',
        state: { isDirty: false, canUndo: false, canRedo: false },
        actions: {
          save: vi.fn(),
          undo: vi.fn(),
          redo: vi.fn(),
        },
      },
    });

    const event = {
      target: {
        files: [
          {
            text: vi.fn(async () => JSON.stringify({ id: 'invalid-db', nodes: [] })),
          },
        ],
        value: 'C:\\fakepath\\db.json',
      },
    };

    await result.current.handleImportJSONFile(event as never);

    expect(notifications.error).toHaveBeenCalledWith('DB 文档无效');
    expect(notifications.error).not.toHaveBeenCalledWith('读取失败');
    expect(execute).not.toHaveBeenCalledWith('tab.syncState', expect.anything());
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
        consumePendingMigration: () => null,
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
        result.current.handleOpenFileFromTree('db-1', { fileId: 'db-1', fileType: 'db' });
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
        result.current.handleOpenFileFromTree('db-1', { fileId: 'db-1', fileType: 'db' });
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
          fileType: 'db',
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
        result.current.handleOpenFileFromTree('db-1', { fileId: 'db-1', fileType: 'db' });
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
        result.current.handleOpenFileFromTree('db-1', { fileId: 'db-1', fileType: 'db' });
      });

      await waitFor(() => {
        expect(executeMock).toHaveBeenCalledWith(
          'tab.open',
          expect.objectContaining({ fileId: 'db-1', fileType: 'db' }),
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
        result.current.handleOpenFileFromTree('db-1', { fileId: 'db-1', fileType: 'db' });
      });

      await waitFor(() => {
        expect(executeMock).toHaveBeenCalledWith(
          'tab.open',
          expect.objectContaining({ fileId: 'db-1', fileType: 'db' }),
        );
      });
      expect(notifications.error).toHaveBeenCalledWith('boom');
      expect(executeMock.mock.calls.filter(([id]) => id === 'tab.open')).toHaveLength(1);
    });

    it('routes non-tableDesign db docTypes to the generic tab.open', async () => {
      const { result, executeMock } = renderDbHost({
        registryIds: ['locode.database.openTableDesignNode'],
      });

      act(() => {
        result.current.handleOpenFileFromTree('db-1', {
          fileId: 'db-1',
          fileType: 'db',
          docType: 'other',
        });
      });

      await waitFor(() => {
        expect(executeMock).toHaveBeenCalledWith(
          'tab.open',
          expect.objectContaining({ fileId: 'db-1', fileType: 'db' }),
        );
      });
      expect(executeMock).not.toHaveBeenCalledWith(
        'locode.database.openTableDesignNode',
        expect.anything(),
      );
    });

    it('opens page files generically even when db commands exist', async () => {
      const { result, executeMock } = renderDbHost({
        registryIds: ['locode.database.openTableDesignNode'],
      });

      act(() => {
        result.current.handleOpenFileFromTree('page-1', { fileId: 'page-1', fileType: 'page' });
      });

      await waitFor(() => {
        expect(executeMock).toHaveBeenCalledWith('tab.open', {
          fileId: 'page-1',
          fileType: 'page',
        });
      });
    });

    it('creates db files via locode.database.openResourceEditor before other fallbacks', async () => {
      const { result, executeMock } = renderDbHost({
        registryIds: ['locode.database.createTableDesignDocument'],
        appCommandIds: ['locode.database.openResourceEditor'],
        execute: async (commandId: string) => {
          if (commandId === 'locode.database.openResourceEditor') {
            return { saved: true };
          }
          return undefined;
        },
      });

      act(() => {
        result.current.handleCreateFile(null, '订单库', 'db');
      });

      await waitFor(() => {
        expect(executeMock).toHaveBeenCalledWith('locode.database.openResourceEditor', {
          mode: 'create',
          initialName: '订单库',
        });
      });
      await waitFor(() => {
        expect(executeMock).toHaveBeenCalledWith('fs.refreshTree');
      });
      expect(executeMock).not.toHaveBeenCalledWith(
        'locode.database.createTableDesignDocument',
        expect.anything(),
      );
      expect(executeMock).not.toHaveBeenCalledWith('fs.createFile', expect.anything());
      expect(executeMock).not.toHaveBeenCalledWith('tab.open', expect.anything());
    });

    it('falls back to createTableDesignDocument when openResourceEditor is absent', async () => {
      const { result, executeMock } = renderDbHost({
        registryIds: ['locode.database.createTableDesignDocument'],
      });

      act(() => {
        result.current.handleCreateFile(null, '订单库', 'db');
      });

      await waitFor(() => {
        expect(executeMock).toHaveBeenCalledWith('locode.database.createTableDesignDocument', {
          docName: '订单库',
        });
      });
      // openResourceEditor was attempted first and rejected with
      // "Command not found", then the dedicated creation flow ran.
      expect(executeMock).toHaveBeenCalledWith('locode.database.openResourceEditor', {
        mode: 'create',
        initialName: '订单库',
      });
      expect(executeMock).not.toHaveBeenCalledWith('fs.createFile', expect.anything());
    });

    it('falls back to fs.createFile for db files in local mode', async () => {
      const { result, executeMock } = renderDbHost();

      act(() => {
        result.current.handleCreateFile(null, '订单库', 'db');
      });

      await waitFor(() => {
        expect(executeMock).toHaveBeenCalledWith(
          'fs.createFile',
          expect.objectContaining({ name: '订单库', fileType: 'db' }),
        );
      });
      await waitFor(() => {
        expect(executeMock).toHaveBeenCalledWith('tab.open', { fileId: 'new-file' });
      });
      expect(executeMock).not.toHaveBeenCalledWith(
        'locode.database.createTableDesignDocument',
        expect.anything(),
      );
    });
  });
});
