/** @vitest-environment jsdom */
import React, { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi, type MockInstance } from 'vitest';
import {
  createEditor,
  TabManager,
  type EditorInstance,
  type FileContent,
  type FSNodeMetadata,
  type VirtualFileSystemAdapter,
  type WorkspaceChangeNotification,
  type WorkspaceSyncDetails,
} from '@shenbi/editor-core';
import type {
  PluginBackendService,
  PluginContext,
  PluginFileSystemService,
} from '@shenbi/editor-plugin-api';
import { changeLanguage, i18n } from '@shenbi/i18n/core';
import type { PageSchema } from '@shenbi/schema';
import {
  useWorkspaceHost,
  type WorkspaceHostState,
} from '../../../../packages/editor-ui/src/hooks/useWorkspaceHost';
import { usePluginContext } from '../../../../packages/editor-ui/src/plugins/use-plugin-context';
import { AppShell } from '../../../../packages/editor-ui/src/ui/AppShell';
import {
  createTestCenterPlugin,
  TEST_CENTER_WORKBENCH_VIEW_ID,
} from '../../../../packages/editor-plugins/test-center/src/plugin';
import type { TestCenterStore } from '../../../../packages/editor-plugins/test-center/src/test-center-store';
import type {
  TestCaseDraft,
  TestTargetFile,
} from '../../../../packages/editor-plugins/test-center/src/types';

const useFileWorkspaceMock = vi.hoisted(() => vi.fn());

vi.mock('@shenbi/editor-plugin-files', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@shenbi/editor-plugin-files')>()),
  useFileWorkspace: (...args: unknown[]) => useFileWorkspaceMock(...args),
}));

vi.mock('@shenbi/monaco-tools', async () => {
  const ReactModule = await import('react');
  return {
    MonacoContent: ({ value = '', readOnly }: { value?: string; readOnly?: boolean }) =>
      ReactModule.createElement('textarea', { value, readOnly: readOnly ?? true }),
  };
});

const roots: Root[] = [];
const editors: EditorInstance[] = [];

beforeEach(async () => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  vi.stubGlobal('indexedDB', {});
  vi.stubGlobal(
    'ResizeObserver',
    class {
      observe() {}
      unobserve() {}
      disconnect() {}
    },
  );
  vi.stubGlobal('matchMedia', (query: string) => ({
    matches: false,
    media: query,
    onchange: null,
    addEventListener: () => undefined,
    removeEventListener: () => undefined,
    addListener: () => undefined,
    removeListener: () => undefined,
    dispatchEvent: () => false,
  }));
  // Drive the host's actual debounce queue explicitly, without elapsed-time sleeps.
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
  window.localStorage.clear();
  Element.prototype.scrollIntoView = vi.fn();
  await changeLanguage('zh-CN');
  useFileWorkspaceMock.mockReturnValue({
    activeFileId: undefined,
    activeFileName: undefined,
    activeFileType: undefined,
    isDirty: false,
    canUndo: false,
    canRedo: false,
    fileStatus: '已保存',
    showPageContextPanel: false,
    filesPrimaryPanel: undefined,
    filesPrimaryPanelOptions: undefined,
    filesSidebarTab: undefined,
    filesSidebarTabOptions: undefined,
    handleSave: vi.fn(),
    handleUndo: vi.fn(),
    handleRedo: vi.fn(),
    refreshFiles: vi.fn(),
  });
});

afterEach(() => {
  act(() => {
    for (const root of roots.splice(0)) root.unmount();
  });
  for (const editor of editors.splice(0)) editor.destroy();
  document.body.innerHTML = '';
  vi.restoreAllMocks();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

async function settleHostQueue() {
  // A loop regression remains bounded and visible in the reload count; it cannot hang the suite.
  for (let turn = 0; turn < 12; turn += 1) {
    await act(async () => {
      await Promise.resolve();
    });
    if (vi.getTimerCount()) {
      await act(async () => {
        await vi.runOnlyPendingTimersAsync();
      });
    }
  }
  expect(vi.getTimerCount()).toBe(0);
}

async function createMountedHost(
  fileType: 'api' | 'page',
  options: {
    strictMode?: boolean;
    holdNativeRead?: boolean;
    holdNativeBootstrap?: boolean;
  } = {},
) {
  const projectId = `native-refresh-${fileType}`;
  const target: TestTargetFile = {
    id: `${fileType}-node`,
    name: 'Native target',
    fileType,
    path: fileType === 'api' ? '/Native target.api.json' : '/Native target.page.json',
  };
  const nativeCases: TestCaseDraft[] = Array.from(
    { length: fileType === 'api' ? 2 : 1 },
    (_unused, index) => ({
      caseId: `native-${fileType}-${index}`,
      targetFileId: target.id,
      targetFileType: fileType,
      name: `Native case ${index + 1}`,
      enabled: true,
      source: 'manual',
      tags: [],
      content:
        fileType === 'api'
          ? { kind: 'api-static', checks: ['graph'] }
          : { kind: 'page', steps: [] },
      lastRun: { status: 'passed', duration: 1, logs: [], assertionResults: [], requestLogs: [] },
    }),
  );
  const emptyPage: PageSchema = { id: 'shell', name: 'Shell', body: [] };
  const cachedBody: FileContent =
    fileType === 'api'
      ? {
          id: 'native-api',
          name: target.name,
          type: 'api-gateway',
          nodes: [],
          edges: [],
          tests: [],
        }
      : {
          id: target.id,
          name: target.name,
          tests: [],
          body: [{ id: 'cached-label', component: 'Text', props: { children: 'Cached preview' } }],
        };
  const nativeBody: FileContent =
    fileType === 'api'
      ? { ...(cachedBody as Record<string, unknown>), tests: nativeCases }
      : {
          id: target.id,
          name: target.name,
          tests: nativeCases,
          body: [
            { id: 'native-label', component: 'Text', props: { children: 'Native preview proof' } },
          ],
        };
  let body = cachedBody;
  let node: FSNodeMetadata = {
    id: target.id,
    name: target.name,
    type: 'file',
    fileType,
    parentId: null,
    path: target.path!,
    createdAt: 1,
    updatedAt: 1,
  };
  const listeners = new Set<(notification?: WorkspaceChangeNotification) => void>();
  const emit = () => {
    for (const listener of listeners) listener({ changedFileIds: [target.id] });
  };
  const writeFile = vi.fn(async () => {
    throw new Error('Refresh must not save a document');
  });
  const executeFile = vi.fn(async () => {
    throw new Error('Refresh must not execute a target');
  });
  const backendRequest = vi.fn(async (path: string, options?: { method?: string }) => {
    if (path === `/app/document/${projectId}/testStats` && !options?.method) {
      return { statsByTargetId: {} };
    }
    throw new Error(`Refresh must not mutate backend data: ${path}`);
  });
  let completeNativeRead: () => void = () => undefined;
  let nativeReady = !options.holdNativeBootstrap;
  let nativeBootstrapError: string | undefined;
  let completeNativeBootstrap: () => void = () => undefined;
  let failNativeBootstrap: (error: Error) => void = () => undefined;
  const nativeBootstrapGate = options.holdNativeBootstrap
    ? new Promise<void>((resolve) => {
        completeNativeBootstrap = () => {
          nativeReady = true;
          resolve();
          emit();
        };
        failNativeBootstrap = (error) => {
          nativeBootstrapError = error.message;
          resolve();
        };
      })
    : Promise.resolve();
  const nativeReadGate = options.holdNativeRead
    ? new Promise<void>((resolve) => {
        completeNativeRead = resolve;
      })
    : Promise.resolve();
  const reloadRemoteFile = vi.fn(
    async (
      observedProject: string,
      observedFile: string,
      options?: { beforeApply?: () => void },
    ) => {
      expect(observedProject).toBe(projectId);
      expect(observedFile).toBe(target.id);
      expect(options?.beforeApply).toBeTypeOf('function');
      if (!nativeReady) throw new Error('Native workspace bootstrap has not completed.');
      // Bound a production context feedback loop instead of letting the suite hang.
      if (reloadRemoteFile.mock.calls.length > 5) throw new Error('Native reload loop detected');
      await nativeReadGate;
      options!.beforeApply!();
      body = nativeBody;
      node = { ...node, updatedAt: node.updatedAt + 1 };
      // This is the production adapter's synchronous notification timing, before its promise returns.
      emit();
      return nativeBody;
    },
  );
  const details: WorkspaceSyncDetails = {
    summary: {
      mode: 'v2',
      revision: '1',
      pending: 0,
      syncing: 0,
      conflicts: 0,
      failed: 0,
      online: true,
    },
    operations: [],
    conflicts: [],
    fileIssues: [],
  };
  const vfs = {
    initialize: vi.fn(async () => undefined),
    listTree: vi.fn(async () => (nativeReady ? [{ ...node }] : [])),
    getNode: vi.fn(async (_project: string, id: string) =>
      id === target.id ? { ...node } : undefined,
    ),
    getNodeByPath: vi.fn(async () => undefined),
    readFile: vi.fn(async () => body),
    reloadRemoteFile,
    writeFile,
    executeFile,
    createFile: vi.fn(async () => {
      throw new Error('Refresh must not create a document');
    }),
    deleteFile: vi.fn(async () => {
      throw new Error('Refresh must not delete a document');
    }),
    createDirectory: vi.fn(async () => {
      throw new Error('Refresh must not create a directory');
    }),
    getSyncDetails: vi.fn(async () => {
      await nativeBootstrapGate;
      return {
        ...details,
        summary: {
          ...details.summary,
          ...(nativeBootstrapError
            ? {
                lastError: nativeBootstrapError,
                blocked: { code: 'WORKSPACE_BOOTSTRAP_FAILED', message: nativeBootstrapError },
              }
            : {}),
        },
      };
    }),
    subscribeWorkspace: vi.fn(
      (_project: string, listener: (notification?: WorkspaceChangeNotification) => void) => {
        listeners.add(listener);
        return () => {
          listeners.delete(listener);
        };
      },
    ),
  };
  const tabs = new TabManager();
  const editor = createEditor({
    tabManager: tabs,
    vfs: vfs as unknown as VirtualFileSystemAdapter,
    projectId,
  });
  editors.push(editor);
  await editor.commands.execute('tab.open', { fileId: target.id, preview: false });
  expect(editor.sessions.getSession(target.id)?.workingContent).toEqual(cachedBody);
  const executeCommand = vi.spyOn(editor.commands, 'execute');
  const initialWorkbenchView = {
    viewId: TEST_CENTER_WORKBENCH_VIEW_ID,
    label: `${target.name} · 用例`,
    instanceId: target.id,
    preview: false,
    params: {
      targetFileId: target.id,
      targetFileType: fileType,
      targetName: target.name,
      targetPath: target.path,
    },
  };
  const contexts = new Set<PluginContext>();
  const resolvedContexts = new Set<PluginContext>();
  const filesystems = new Set<PluginFileSystemService>();
  const publicReloadSpies = new Map<
    PluginFileSystemService,
    MockInstance<NonNullable<PluginFileSystemService['reloadFile']>>
  >();
  let store: TestCenterStore | undefined;
  const testCenter = createTestCenterPlugin();
  const testView = testCenter.contributes!.workbenchViews![0]!;
  const originalRender = testView.render;
  // Observe the real contribution's context and store without replacing its render behavior.
  testView.render = (context, tab) => {
    resolvedContexts.add(context);
    const element = originalRender(context, tab);
    if (React.isValidElement<{ store: TestCenterStore }>(element)) store = element.props.store;
    return element;
  };
  const plugins = [testCenter];
  let currentHost: WorkspaceHostState | undefined;
  const messages = {
    promptEnterFileName: '输入文件名',
    promptConfirmClose: '确定关闭？',
    toolbarUntitled: '未命名',
    generationLockReasonFallback: '只读',
    statusNoActiveFile: '无活动文件',
    statusUnsavedShort: '未保存',
    statusSavingShort: '保存中',
    statusAutoSaved: '已自动保存',
    statusSavedShort: '已保存',
  };
  const notifications = { warning: vi.fn(), error: vi.fn(), success: vi.fn() };
  const shellSnapshot = {
    schema: emptyPage,
    currentFileId: target.id,
    isDirty: false,
    canUndo: false,
    canRedo: false,
  };
  const captureProjectGeneration = vi.fn(() => '0');
  let updateBackendMetadata: (mode: 'service-object' | 'capture-capability') => void = () =>
    undefined;
  function Host() {
    const [backendMetadata, setBackendMetadata] = React.useState({
      serviceVersion: 0,
      captureAvailable: false,
    });
    updateBackendMetadata = (mode) => {
      setBackendMetadata((current) => ({
        serviceVersion: current.serviceVersion + 1,
        captureAvailable: current.captureAvailable || mode === 'capture-capability',
      }));
    };
    const currentBackendRequest = React.useMemo(
      () =>
        (...args: Parameters<typeof backendRequest>) =>
          backendRequest(...args),
      [backendMetadata.serviceVersion],
    );
    const host = useWorkspaceHost({
      appMode: 'shell',
      activeProjectId: projectId,
      activeScenarioSnapshot: shellSnapshot,
      fileEditor: editor,
      shellSnapshot,
      tabManager: tabs,
      vfs,
      createEmptySchema: () => emptyPage,
      messages,
      notifications,
    });
    currentHost = host;
    if (host.filesystemService?.reloadFile && !publicReloadSpies.has(host.filesystemService)) {
      publicReloadSpies.set(host.filesystemService, vi.spyOn(host.filesystemService, 'reloadFile'));
    }
    const context = usePluginContext({
      schema: emptyPage,
      selectedNode: undefined,
      selectedNodeId: undefined,
      replaceSchema: () => undefined,
      patchSelectedNode: {},
      executeCommand: editor.commands.execute.bind(editor.commands),
      ...(host.filesystemService ? { filesystem: host.filesystemService } : {}),
      backend: {
        applicationId: projectId,
        userCode: 'native-refresh-user',
        request: currentBackendRequest as PluginBackendService['request'],
        ...(backendMetadata.captureAvailable ? { captureProjectGeneration } : {}),
      },
    });
    if (host.vfsInitialized && host.filesystemService) {
      contexts.add(context);
      filesystems.add(host.filesystemService);
    }
    return host.vfsInitialized && host.filesystemService ? (
      <AppShell
        workspaceId={projectId}
        plugins={plugins}
        pluginContext={context}
        initialWorkbenchView={initialWorkbenchView}
        tabs={host.tabSnapshot.tabs}
        activeTabId={host.tabSnapshot.activeTabId}
        searchFiles={host.fsTree}
        onActivateTab={host.handleActivateTab}
        onCloseTab={host.handleCloseTab}
        onRevealNodeInExplorer={host.handleRevealNodeInExplorer}
        rendererContentVersion={host.rendererContentVersion}
      >
        <div />
      </AppShell>
    ) : (
      <span>Initializing</span>
    );
  }
  const container = document.createElement('div');
  document.body.appendChild(container);
  const root = createRoot(container);
  roots.push(root);
  await act(async () => {
    root.render(
      options.strictMode ? (
        <React.StrictMode>
          <Host />
        </React.StrictMode>
      ) : (
        <Host />
      ),
    );
    await Promise.resolve();
  });
  await settleHostQueue();
  expect(store).toBeDefined();
  return {
    container,
    projectId,
    target,
    nativeCases,
    nativeBody,
    cachedBody,
    body: () => body,
    editor,
    executeCommand,
    store: store!,
    vfs,
    backendRequest,
    contexts,
    resolvedContexts,
    publicReloadCalls: () => [...publicReloadSpies.values()].flatMap((spy) => spy.mock.calls),
    filesystems,
    currentHost: () => currentHost!,
    emit,
    completeNativeRead,
    completeNativeBootstrap,
    failNativeBootstrap,
    unmount: () => {
      roots.splice(roots.indexOf(root), 1);
      root.unmount();
    },
    updateBackendMetadata: (mode: 'service-object' | 'capture-capability') =>
      updateBackendMetadata(mode),
    captureProjectGeneration,
  };
}

describe('test center through the production workspace host', () => {
  it.each([
    ['api', false],
    ['page', false],
    ['api', true],
  ] as const)(
    'restores the active Test Center after delayed native %s bootstrap (StrictMode %s) without manual refresh or zero-stat writes',
    async (fileType, strictMode) => {
      const f = await createMountedHost(fileType, { holdNativeBootstrap: true, strictMode });
      // The production host has opened its filesystem after local initialization,
      // while the native bootstrap still owns a separate shared in-flight promise.
      expect(f.currentHost().vfsInitialized).toBe(true);
      expect(f.store.getState().caseLoadStateByTarget[f.target.id]).toBe('loading');
      expect(f.store.getState().loadingTargets).toBe(true);
      expect(f.vfs.reloadRemoteFile).not.toHaveBeenCalled();
      expect(f.container.textContent).not.toContain('加载用例失败');
      await act(async () => {
        f.completeNativeBootstrap();
        await Promise.resolve();
      });
      await settleHostQueue();
      expect(f.store.getState().caseLoadStateByTarget[f.target.id]).toBe('loaded');
      expect(f.store.getState().targets.map((target) => target.id)).toEqual([f.target.id]);
      expect(
        f.store.getState().casesByTarget[f.target.id]?.map((testCase) => testCase.caseId),
      ).toEqual(f.nativeCases.map((testCase) => testCase.caseId));
      expect(f.container.textContent).toContain('Native case 1');
      expect(f.container.textContent).not.toContain('没有可测试的页面或接口文件');
      expect(f.vfs.reloadRemoteFile).toHaveBeenCalledTimes(1);
      expect(f.publicReloadCalls()).toEqual(
        Array.from({ length: strictMode ? 2 : 1 }, () => [f.target.id]),
      );
      expect(f.contexts.size).toBe(1);
      expect(f.resolvedContexts.size).toBe(1);
      await settleHostQueue();
      expect(f.vfs.reloadRemoteFile).toHaveBeenCalledTimes(1);
      expect(f.backendRequest).toHaveBeenCalledTimes(strictMode ? 2 : 1);
      expect(f.backendRequest.mock.calls.every(([, options]) => !options?.method)).toBe(true);
      expect(f.vfs.writeFile).not.toHaveBeenCalled();
      expect(f.vfs.executeFile).not.toHaveBeenCalled();
      expect(f.vfs.createFile).not.toHaveBeenCalled();
      expect(f.vfs.deleteFile).not.toHaveBeenCalled();
      expect(f.executeCommand.mock.calls.some(([command]) => command === 'tab.save')).toBe(false);
    },
  );

  it('retains the native bootstrap failure diagnosis without reading stale cases or writing statistics', async () => {
    const f = await createMountedHost('api', { holdNativeBootstrap: true });
    await act(async () => {
      f.failNativeBootstrap(new Error('Native bootstrap denied by the server.'));
      await Promise.resolve();
    });
    await settleHostQueue();
    expect(f.store.getState().caseLoadStateByTarget[f.target.id]).toBe('failed');
    expect(f.container.textContent).toContain('Native bootstrap denied by the server.');
    expect(f.vfs.reloadRemoteFile).not.toHaveBeenCalled();
    expect(f.body()).toEqual(f.cachedBody);
    expect(f.backendRequest.mock.calls.every(([, options]) => !options?.method)).toBe(true);
    expect(f.vfs.writeFile).not.toHaveBeenCalled();
    expect(f.vfs.executeFile).not.toHaveBeenCalled();
  });

  it('does not dispatch a delayed native read after the real host unmounts', async () => {
    const f = await createMountedHost('api', { holdNativeBootstrap: true });
    await act(async () => {
      f.unmount();
      f.completeNativeBootstrap();
      await Promise.resolve();
    });
    await settleHostQueue();
    expect(f.vfs.reloadRemoteFile).not.toHaveBeenCalled();
    expect(f.body()).toEqual(f.cachedBody);
    expect(f.vfs.writeFile).not.toHaveBeenCalled();
    expect(f.vfs.executeFile).not.toHaveBeenCalled();
  });

  it.each([
    ['api', 'service-object'],
    ['page', 'service-object'],
    ['api', 'capture-capability'],
    ['page', 'capture-capability'],
  ] as const)(
    'finishes the first %s read after real backend %s input initialization without duplicate native reads',
    async (fileType, metadataMode) => {
      const f = await createMountedHost(fileType, { holdNativeRead: true });
      expect(f.store.getState().caseLoadStateByTarget[f.target.id]).toBe('loading');
      expect(f.publicReloadCalls()).toEqual([[f.target.id]]);
      expect(f.vfs.reloadRemoteFile).toHaveBeenCalledTimes(1);
      expect(f.body()).toEqual(f.cachedBody);
      await act(async () => {
        f.updateBackendMetadata(metadataMode);
        await Promise.resolve();
      });
      await settleHostQueue();
      // Replacing a backend service/request object alone does not change the production context.
      // Adding its optional generation capability is a real public contract shape transition.
      // Preview App currently provides that function from the outset, so this does not assert
      // that its field initialization follows this optional-capability path.
      const expectedContexts = metadataMode === 'capture-capability' ? 2 : 1;
      expect(f.contexts.size).toBe(expectedContexts);
      expect(f.resolvedContexts.size).toBe(expectedContexts);
      expect(f.publicReloadCalls()).toHaveLength(expectedContexts);
      expect(f.vfs.reloadRemoteFile).toHaveBeenCalledTimes(1);
      await act(async () => {
        f.completeNativeRead();
        await Promise.resolve();
      });
      await settleHostQueue();
      expect(f.store.getState().caseLoadStateByTarget[f.target.id]).toBe('loaded');
      expect(
        f.store.getState().casesByTarget[f.target.id]?.map((testCase) => testCase.caseId),
      ).toEqual(f.nativeCases.map((testCase) => testCase.caseId));
      expect(f.container.textContent).toContain('Native case 1');
      if (fileType === 'api') expect(f.container.textContent).toContain('Native case 2');
      if (fileType === 'page') {
        expect(f.container.querySelector('[data-shenbi-node-id="native-label"]')?.textContent).toBe(
          'Native preview proof',
        );
        expect(f.container.querySelector('[data-shenbi-node-id="cached-label"]')).toBeNull();
      }
      expect(f.body()).toEqual(f.nativeBody);
      expect(f.editor.sessions.getSession(f.target.id)?.dirty).toBe(false);
      expect(f.captureProjectGeneration).not.toHaveBeenCalled();
      await settleHostQueue();
      expect(f.publicReloadCalls()).toHaveLength(expectedContexts);
      expect(f.vfs.reloadRemoteFile).toHaveBeenCalledTimes(1);
      expect(f.backendRequest).toHaveBeenCalledTimes(expectedContexts);
      expect(
        f.backendRequest.mock.calls.every(([, requestOptions]) => !requestOptions?.method),
      ).toBe(true);
      expect(f.vfs.writeFile).not.toHaveBeenCalled();
      expect(f.vfs.executeFile).not.toHaveBeenCalled();
      expect(f.vfs.createFile).not.toHaveBeenCalled();
      expect(f.vfs.deleteFile).not.toHaveBeenCalled();
      expect(f.executeCommand.mock.calls.some(([command]) => command === 'tab.save')).toBe(false);
    },
  );

  it.each(['api', 'page'] as const)(
    'loads clean %s cases on first StrictMode entry without manual refresh or repeated native reads',
    async (fileType) => {
      const f = await createMountedHost(fileType, { strictMode: true });
      const counts = {
        publicReloads: f.publicReloadCalls().length,
        nativeReads: f.vfs.reloadRemoteFile.mock.calls.length,
        statsGets: f.backendRequest.mock.calls.length,
      };
      expect(
        f.store.getState().caseLoadStateByTarget[f.target.id],
        `StrictMode first entry counts: ${JSON.stringify(counts)}`,
      ).toBe('loaded');
      expect(f.publicReloadCalls()).toEqual([[f.target.id], [f.target.id]]);
      expect(f.vfs.reloadRemoteFile).toHaveBeenCalledTimes(1);
      expect(
        f.store.getState().casesByTarget[f.target.id]?.map((testCase) => testCase.caseId),
      ).toEqual(f.nativeCases.map((testCase) => testCase.caseId));
      expect(f.container.textContent).toContain('Native case 1');
      if (fileType === 'api') expect(f.container.textContent).toContain('Native case 2');
      if (fileType === 'page') {
        expect(f.container.querySelector('[data-shenbi-node-id="native-label"]')?.textContent).toBe(
          'Native preview proof',
        );
        expect(f.container.querySelector('[data-shenbi-node-id="cached-label"]')).toBeNull();
      }
      expect(f.editor.sessions.getSession(f.target.id)?.dirty).toBe(false);
      expect(f.body()).toEqual(f.nativeBody);
      await settleHostQueue();
      expect(f.publicReloadCalls()).toHaveLength(counts.publicReloads);
      expect(f.vfs.reloadRemoteFile).toHaveBeenCalledTimes(counts.nativeReads);
      expect(f.backendRequest).toHaveBeenCalledTimes(counts.statsGets);
      expect(
        f.backendRequest.mock.calls.every(([, requestOptions]) => !requestOptions?.method),
      ).toBe(true);
      expect(f.vfs.writeFile).not.toHaveBeenCalled();
      expect(f.vfs.executeFile).not.toHaveBeenCalled();
      expect(f.vfs.createFile).not.toHaveBeenCalled();
      expect(f.vfs.deleteFile).not.toHaveBeenCalled();
      expect(f.executeCommand.mock.calls.some(([command]) => command === 'tab.save')).toBe(false);
    },
  );

  it.each(['api', 'page'] as const)(
    'opens and refreshes %s cases once per user action despite real host notifications and tree rebuilds',
    async (fileType) => {
      const f = await createMountedHost(fileType);
      const expectedCaseIds = f.nativeCases.map((testCase) => testCase.caseId);
      expect(f.vfs.reloadRemoteFile).toHaveBeenCalledTimes(1);
      expect(f.backendRequest).toHaveBeenCalledTimes(1);
      expect(
        f.store.getState().casesByTarget[f.target.id]?.map((testCase) => testCase.caseId),
      ).toEqual(expectedCaseIds);
      expect(f.store.getState().caseStatsByTarget[f.target.id]?.total).toBe(expectedCaseIds.length);
      expect(f.editor.sessions.getSession(f.target.id)?.persistedContent).toEqual(f.nativeBody);
      expect(f.editor.sessions.getSession(f.target.id)?.dirty).toBe(false);
      expect(f.container.textContent).toContain('Native case 1');
      if (fileType === 'api') expect(f.container.textContent).toContain('Native case 2');
      if (fileType === 'page') {
        expect(f.container.querySelector('[data-shenbi-node-id="native-label"]')?.textContent).toBe(
          'Native preview proof',
        );
        expect(f.container.querySelector('[data-shenbi-node-id="cached-label"]')).toBeNull();
      }
      expect(f.currentHost().fsTree).toHaveLength(1);
      expect(f.filesystems.size).toBeGreaterThan(1);
      expect(f.contexts.size).toBe(1);
      expect(f.resolvedContexts.size).toBe(1);
      const firstTree = f.currentHost().fsTree;
      // A later workspace notification also passes through the actual host subscription and core tab reload.
      await act(async () => {
        f.emit();
        await Promise.resolve();
      });
      await settleHostQueue();
      expect(f.currentHost().fsTree).not.toBe(firstTree);
      expect(f.vfs.reloadRemoteFile).toHaveBeenCalledTimes(1);
      expect(f.backendRequest).toHaveBeenCalledTimes(1);
      expect(f.contexts.size).toBe(1);
      expect(f.resolvedContexts.size).toBe(1);

      const refresh = f.container.querySelector<HTMLButtonElement>(
        `button[aria-label="${i18n.t('actions.refreshCases', { ns: 'pluginTestCenter' })}"]`,
      );
      expect(refresh).toBeTruthy();
      await act(async () => {
        refresh!.dispatchEvent(new MouseEvent('click', { bubbles: true }));
      });
      await settleHostQueue();
      expect(f.vfs.reloadRemoteFile.mock.calls.map(([project, file]) => [project, file])).toEqual([
        [f.projectId, f.target.id],
        [f.projectId, f.target.id],
      ]);
      expect(f.store.getState().caseLoadStateByTarget[f.target.id]).toBe('loaded');
      expect(
        f.store.getState().casesByTarget[f.target.id]?.map((testCase) => testCase.caseId),
      ).toEqual(expectedCaseIds);
      expect(f.contexts.size).toBe(1);
      expect(f.resolvedContexts.size).toBe(1);
      expect(f.body()).toEqual(f.nativeBody);
      expect(f.vfs.getSyncDetails).toHaveBeenCalled();
      expect(f.backendRequest).toHaveBeenCalledTimes(1);
      expect(f.backendRequest.mock.calls.every(([, options]) => !options?.method)).toBe(true);
      expect(f.vfs.writeFile).not.toHaveBeenCalled();
      expect(f.vfs.executeFile).not.toHaveBeenCalled();
      expect(f.vfs.createFile).not.toHaveBeenCalled();
      expect(f.vfs.deleteFile).not.toHaveBeenCalled();
      expect(f.executeCommand.mock.calls.some(([command]) => command === 'tab.save')).toBe(false);
      expect(
        f.executeCommand.mock.calls.filter(([command]) => command === 'tab.reloadFromVfs').length,
      ).toBeGreaterThanOrEqual(2);
    },
  );
});
