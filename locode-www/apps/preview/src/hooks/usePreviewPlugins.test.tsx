import React from 'react';
import {
  act,
  cleanup,
  fireEvent,
  render,
  renderHook,
  screen,
  waitFor,
} from '@testing-library/react';
import { AppShell } from '@shenbi/editor-ui';
import { TabManager } from '@shenbi/editor-core';
import {
  defineEditorPlugin,
  type CanvasRendererRenderContext,
  type EditorPluginManifest,
} from '@shenbi/editor-plugin-api';
import { changeLanguage, i18n, useTranslation } from '@shenbi/i18n';
import { afterEach } from 'vitest';
import { describe, expect, it, vi } from 'vitest';
import { useFileWorkspace } from '@shenbi/editor-plugin-files';
import { usePreviewPlugins } from './usePreviewPlugins';
import type {
  PreviewCanvasState,
  PreviewProjectState,
  PreviewWorkspaceState,
} from '../preview-types';

function createWorkspace(overrides?: Partial<PreviewWorkspaceState>): PreviewWorkspaceState {
  return {
    vfs: {} as never,
    tabManager: { getTabs: () => [], subscribe: () => () => {} } as never,
    vfsInitialized: true,
    vfsInitializationFailed: false,
    fsTree: [],
    fileExplorerExpandedIds: [],
    fileExplorerFocusedId: undefined,
    setFileExplorerExpandedIds: vi.fn(),
    setFileExplorerFocusedId: vi.fn(),
    handleExpandedIdsChange: vi.fn(),
    handleFocusedIdChange: vi.fn(),
    tabSnapshot: {
      tabs: [],
      activeTabId: 'page-1',
    },
    dirtyFileIds: new Set<string>(),
    savingFileIds: new Set<string>(),
    activeFileName: 'page-1',
    filesPrimaryPanelOptions: {
      files: [],
      activeFileId: 'page-1',
      status: 'saved',
      onOpenFile: vi.fn(),
      onSaveFile: vi.fn(),
      onSaveAsFile: vi.fn(),
      onRefresh: vi.fn(),
    },
    isDirty: false,
    canUndo: false,
    canRedo: false,
    fileExplorerStatusText: 'saved',
    shellGenerationLock: false,
    shellGenerationReason: '',
    notifyGenerationLock: vi.fn(() => false),
    filesystemService: undefined,
    handleSaveGuarded: vi.fn(),
    handleUndoGuarded: vi.fn(),
    handleRedoGuarded: vi.fn(),
    ensureCurrentShellTab: vi.fn(async () => undefined),
    refreshFsTree: vi.fn(),
    handleActivateTab: vi.fn(),
    handleCloseTab: vi.fn(),
    handleCloseOtherTabs: vi.fn(),
    handleCloseAllTabs: vi.fn(),
    handleCloseSavedTabs: vi.fn(),
    handleMoveTab: vi.fn(),
    handlePinTab: vi.fn(),
    handleRevealNodeInExplorer: vi.fn(),
    handleOpenFileFromTree: vi.fn(),
    handleCreateFile: vi.fn(),
    handleCreateDirectory: vi.fn(),
    handleDeleteNode: vi.fn(),
    handleRenameNode: vi.fn(),
    handleMoveNode: vi.fn(),
    ...overrides,
  } as PreviewWorkspaceState;
}

function createCanvas(): PreviewCanvasState {
  return {
    treeNodes: [],
    selectedNodeId: undefined,
    selectedNode: undefined,
    selectedContract: undefined,
    breadcrumbItems: [],
    breadcrumbHoveredSchemaId: null,
    canDeleteSelectedNode: false,
    canDuplicateSelectedNode: false,
    canMoveSelectedNodeUp: false,
    canMoveSelectedNodeDown: false,
    patchSelectedNode: {
      props: vi.fn(),
      columns: vi.fn(),
      style: vi.fn(),
      events: vi.fn(),
      eventMeta: vi.fn(),
      logic: vi.fn(),
    },
    selectTreeNode: vi.fn(),
    handleCanvasSelectNode: vi.fn(),
    handleCanvasDeselectNode: vi.fn(),
    handleBreadcrumbSelect: vi.fn(),
    handleBreadcrumbHover: vi.fn(),
    handleInsertComponent: vi.fn(),
    handleDeleteSelectedNode: vi.fn(),
    handleDuplicateSelectedNode: vi.fn(),
    moveSelectedNode: vi.fn(),
    handleCanvasInsertComponent: vi.fn(),
    handleCanvasMoveSelectedNode: vi.fn(),
    canCanvasDropInsideNode: vi.fn(() => false),
  } as unknown as PreviewCanvasState;
}

function createProject(): PreviewProjectState {
  return {
    activeProjectConfig: {
      id: 'demo',
      vfsProjectId: 'demo',
      projectName: 'demo',
      lastOpenedAt: Date.now(),
    },
    activeProjectId: 'demo',
    isFirstLaunch: false,
    handleSelectProject: vi.fn(),
  } as PreviewProjectState;
}

describe('usePreviewPlugins', () => {
  afterEach(async () => {
    cleanup();
    vi.unstubAllGlobals();
    await changeLanguage('zh-CN');
  });

  it('refreshes real bilingual shell text without recreating plugins or losing dirty editor state', async () => {
    vi.stubGlobal(
      'ResizeObserver',
      class {
        observe() {}
        unobserve() {}
        disconnect() {}
      },
    );
    window.localStorage.clear();
    await changeLanguage('zh-CN');
    const activate = vi.fn();
    const dispose = vi.fn();
    const mount = vi.fn();
    const unmount = vi.fn();
    const tabs = new TabManager();
    tabs.openTab('dirty-api', {
      fileName: '我的接口名称',
      filePath: '/mine.api.json',
      fileType: 'api',
      isDirty: false,
    });
    tabs.openWorkbenchTab(
      'settings',
      { fileName: '应用设置', isDirty: false },
      { activate: false, preview: false },
    );
    let documentContent = '原始用户正文';
    let firstPlugins: EditorPluginManifest[] | undefined;
    let latestPlugins: EditorPluginManifest[] = [];
    const base = {
      appMode: 'shell' as const,
      executeAppCommand: vi.fn(async () => undefined),
      vfs: {} as never,
      project: createProject(),
      workspace: createWorkspace({ tabManager: tabs }),
      canvas: createCanvas(),
    };
    const context = { commands: { execute: vi.fn() } };
    const persistenceAdapter = {
      getJSON: vi.fn().mockResolvedValue(undefined),
      setJSON: vi.fn().mockResolvedValue(undefined),
      remove: vi.fn().mockResolvedValue(undefined),
    };
    function DirtyRenderer({ renderer }: { renderer: CanvasRendererRenderContext }) {
      const [text, setText] = React.useState(() => String(renderer.content));
      React.useEffect(() => {
        mount();
        return () => {
          unmount();
        };
      }, []);
      return (
        <input
          aria-label="用户正文"
          value={text}
          onChange={(event) => {
            const next = event.target.value;
            renderer.document?.setHistorySnapshot?.({
              current: next,
              undoStack: [text],
              redoStack: [],
            });
            renderer.document?.replaceDocument?.(next);
            renderer.document?.markDirty(true);
            setText(next);
          }}
        />
      );
    }
    const fixture = defineEditorPlugin({
      id: 'i18n-lifecycle-fixture',
      name: 'Lifecycle Fixture',
      activate: () => {
        activate();
        return dispose;
      },
      contributes: {
        commands: [
          {
            id: 'fixture.save',
            get title() {
              return i18n.t('hostCommands.saveFile', { ns: 'editorUi' });
            },
            execute: vi.fn(),
          },
        ],
        canvasRenderers: [
          {
            id: 'fixture.api',
            fileTypes: ['api'],
            render: (renderer) => <DirtyRenderer renderer={renderer} />,
          },
        ],
      },
    });
    function PreviewShell() {
      // Real react-i18next changes its t reference on languageChanged, as Preview App does.
      useTranslation('preview');
      const previewPlugins = usePreviewPlugins(base);
      firstPlugins ??= previewPlugins;
      latestPlugins = previewPlugins;
      const plugins = React.useMemo(
        () => [
          ...previewPlugins.filter(
            (plugin) =>
              plugin.id === 'app-settings' || plugin.id === 'shenbi.plugin.files.commands',
          ),
          fixture,
        ],
        [previewPlugins],
      );
      const [snapshot, setSnapshot] = React.useState(() => tabs.getSnapshot());
      React.useEffect(() => tabs.subscribe(setSnapshot), []);
      return (
        <AppShell
          workspaceId="preview-i18n-lifecycle"
          plugins={plugins}
          pluginContext={context}
          persistenceAdapter={persistenceAdapter}
          tabs={snapshot.tabs}
          activeTabId={snapshot.activeTabId}
          getRendererContent={() => documentContent}
          onCanvasDocumentSchemaChange={(_id, content) => {
            documentContent = String(content);
          }}
          onCanvasDocumentDirtyChange={(id, dirty) => tabs.markDirty(id, dirty)}
          getRendererHistory={(id) =>
            tabs.getHistorySnapshot(id) as
              | { current: string; undoStack: string[]; redoStack: string[] }
              | undefined
          }
          setRendererHistory={(id, history) => tabs.saveHistorySnapshot(id, history)}
        >
          <div />
        </AppShell>
      );
    }
    const rendered = render(<PreviewShell />);
    await waitFor(() => expect(persistenceAdapter.setJSON).toHaveBeenCalled());
    expect(screen.getByRole('button', { name: '设置' })).toBeInTheDocument();
    const input = screen.getByRole('textbox', { name: '用户正文' });
    fireEvent.change(input, { target: { value: '未保存的用户内容' } });
    expect(tabs.getTabs().find((tab) => tab.fileId === 'dirty-api')?.isDirty).toBe(true);
    const before = tabs.getHistorySnapshot('dirty-api');
    expect(before?.undoStack).toEqual(['原始用户正文']);
    for (const locale of ['en-US', 'zh-CN', 'en-US'] as const) {
      await act(async () => {
        await changeLanguage(locale);
      });
      const translated = locale === 'en-US' ? 'Settings' : '设置';
      await waitFor(() =>
        expect(screen.getByRole('button', { name: translated })).toBeInTheDocument(),
      );
      expect(screen.getByText(translated)).toBeInTheDocument();
      expect(latestPlugins).toBe(firstPlugins);
      expect(screen.getByRole('textbox', { name: '用户正文' })).toBe(input);
      expect(input).toHaveValue('未保存的用户内容');
      expect(documentContent).toBe('未保存的用户内容');
      expect(tabs.getTabs().find((tab) => tab.fileId === 'dirty-api')?.fileName).toBe(
        '我的接口名称',
      );
      expect(tabs.getTabs().find((tab) => tab.fileId === 'dirty-api')?.isDirty).toBe(true);
      expect(tabs.getHistorySnapshot('dirty-api')).toEqual(before);
      expect(tabs.getTabs().find((tab) => tab.kind === 'workbench')?.fileName).toBe('应用设置');
      expect(activate).toHaveBeenCalledTimes(1);
      expect(dispose).not.toHaveBeenCalled();
      expect(mount).toHaveBeenCalledTimes(1);
      expect(unmount).not.toHaveBeenCalled();
    }
    rendered.unmount();
    expect(dispose).toHaveBeenCalledTimes(1);
    expect(unmount).toHaveBeenCalledTimes(1);
  });

  it('preserves the stats instance across registry rebuilds but isolates project and user changes', () => {
    const base = {
      appMode: 'shell' as const,
      executeAppCommand: vi.fn(async () => undefined),
      vfs: {} as never,
      project: createProject(),
      workspace: createWorkspace(),
      canvas: createCanvas(),
    };
    const { result, rerender } = renderHook(
      ({ applicationId, userCode, tenantRole }) =>
        usePreviewPlugins({
          ...base,
          locode: { applicationId, userCode, tenantRole, topUnit: 'tenant-1' },
        }),
      { initialProps: { applicationId: 'app-1', userCode: 'user-1', tenantRole: 'developer' } },
    );
    const stats = () =>
      result.current.find((plugin) => plugin.id === 'shenbi.plugin.project-stats');
    const first = stats();
    expect(first).toBeDefined();
    const version = result.current.find((plugin) => plugin.id === 'project-version');
    expect(version?.contributes?.workbenchViews?.map((view) => view.id)).toContain(
      'project-version',
    );
    expect(result.current.map((manifest) => manifest.id)).not.toContain(
      'shenbi.plugin.gitlab-sync',
    );
    rerender({ applicationId: 'app-1', userCode: 'user-1', tenantRole: 'tenantOwner' });
    expect(stats()).toBe(first);
    rerender({ applicationId: 'app-2', userCode: 'user-1', tenantRole: 'tenantOwner' });
    expect(stats()).not.toBe(first);
    const second = stats();
    rerender({ applicationId: 'app-2', userCode: 'user-2', tenantRole: 'tenantOwner' });
    expect(stats()).not.toBe(second);
  });

  it('keeps plugin manifests stable across workspace object churn in shell mode', () => {
    const project = createProject();
    const canvas = createCanvas();
    const executeAppCommand = vi.fn(async () => undefined);
    const vfs = {} as never;
    const initialWorkspace = createWorkspace();

    const { result, rerender } = renderHook(
      ({ workspace }) =>
        usePreviewPlugins({
          appMode: 'shell',
          executeAppCommand,
          vfs,
          project,
          workspace,
          canvas,
        }),
      {
        initialProps: {
          workspace: initialWorkspace,
        },
      },
    );

    const firstManifests = result.current;

    rerender({
      workspace: createWorkspace({
        tabSnapshot: {
          tabs: [],
          activeTabId: 'page-2',
        },
        filesPrimaryPanelOptions: {
          files: [],
          activeFileId: 'page-2',
          status: 'saved',
          onOpenFile: vi.fn(),
          onSaveFile: vi.fn(),
          onSaveAsFile: vi.fn(),
          onRefresh: vi.fn(),
        },
        fileExplorerStatusText: 'saved',
        activeFileName: 'page-2',
      }),
    });

    expect(result.current).toBe(firstManifests);
    expect(result.current.map((manifest) => manifest.id)).toContain('shenbi.plugin.files');
    expect(result.current.map((manifest) => manifest.id)).toContain('shenbi.plugin.files.commands');
  });

  it('keeps file editing without the old GitLab sync plugin for independent engineering projects', () => {
    const project = createProject();
    const canvas = createCanvas();
    const executeAppCommand = vi.fn(async () => undefined);
    const workspace = createWorkspace();
    const vfs = {} as never;

    const { result } = renderHook(() =>
      usePreviewPlugins({
        appMode: 'shell',
        executeAppCommand,
        vfs,
        project,
        workspace,
        canvas,
      }),
    );

    expect(result.current.map((manifest) => manifest.id)).toContain('shenbi.plugin.files');
    expect(result.current.map((manifest) => manifest.id)).toContain('shenbi.plugin.files.commands');
    expect(result.current.map((manifest) => manifest.id)).not.toContain(
      'shenbi.plugin.gitlab-sync',
    );
  });

  it('wires dictionary admin actions through the locode host command adapter', async () => {
    const project = createProject();
    const canvas = createCanvas();
    const executeAppCommand = vi.fn(async () => ({
      objList: [{ catalogCode: 'SYS_USER_STATUS', catalogName: '用户状态', catalogType: 'L' }],
      pageDesc: { totalRows: 1 },
    }));
    const workspace = createWorkspace();
    const vfs = {} as never;

    const { result } = renderHook(() =>
      usePreviewPlugins({
        appMode: 'shell',
        executeAppCommand,
        vfs,
        project,
        workspace,
        canvas,
        locode: {
          applicationId: 'app-1',
          topUnit: 'tenant-a',
          userCode: 'u001',
        },
      }),
    );

    const command = result.current
      .find((manifest) => manifest.id === 'admin')
      ?.contributes?.commands?.find((item) => item.id === 'admin.invoke');

    await expect(
      command?.execute(
        {},
        {
          viewId: 'admin.resource.dictionary',
          action: 'list',
          authorizationScope: 'admin',
          params: {
            query: {
              catalogCode: 'SYS',
              catalogType: 'L',
            },
          },
        },
      ),
    ).resolves.toMatchObject({
      ok: true,
      data: {
        hostNamespace: 'admin.resource.dictionary',
        mock: false,
        rows: [{ catalogCode: 'SYS_USER_STATUS', catalogType: 'L' }],
      },
    });

    expect(executeAppCommand).toHaveBeenCalledWith('locode.admin.dictionary.list', {
      topUnit: 'tenant-a',
      query: {
        catalogCode: 'SYS',
        catalogName: undefined,
        catalogType: 'L',
      },
      page: undefined,
    });
  });

  it('refreshes admin plugin permissions when locode tenantRole changes', async () => {
    const project = createProject();
    const canvas = createCanvas();
    const executeAppCommand = vi.fn(async () => undefined);
    const workspace = createWorkspace();
    const vfs = {} as never;
    const openViewExecute = vi.fn(async (_payload?: unknown) => undefined);
    const enterModeExecute = vi.fn(async (_payload?: unknown) => undefined);

    const { result, rerender } = renderHook(
      ({ tenantRole }) =>
        usePreviewPlugins({
          appMode: 'shell',
          executeAppCommand,
          vfs,
          project,
          workspace,
          canvas,
          locode: {
            applicationId: 'app-1',
            topUnit: 'tenant-a',
            userCode: 'u001',
            ...(tenantRole ? { tenantRole } : {}),
          },
        }),
      {
        initialProps: {
          tenantRole: undefined as string | undefined,
        },
      },
    );

    const unauthorizedCommand = result.current
      .find((manifest) => manifest.id === 'admin')
      ?.contributes?.commands?.find((item) => item.id === 'admin.openView');

    await expect(
      Promise.resolve(
        unauthorizedCommand?.execute(
          {
            commands: {
              execute: async (commandId: string, payload?: unknown) => {
                if (commandId === 'workbench.openView') {
                  return await openViewExecute(payload);
                }
                if (commandId === 'workbench.enterMode') {
                  return await enterModeExecute(payload);
                }
                return undefined;
              },
            },
            notifications: {
              warning: vi.fn(),
            },
          } as never,
          {
            viewId: 'admin.application.authorization',
          },
        ),
      ),
    ).resolves.toMatchObject({
      opened: false,
      reason: '该页面需要租户管理员或拥有者权限',
    });

    rerender({ tenantRole: 'tenantOwner' });

    const authorizedCommand = result.current
      .find((manifest) => manifest.id === 'admin')
      ?.contributes?.commands?.find((item) => item.id === 'admin.openView');

    await authorizedCommand?.execute(
      {
        commands: {
          execute: async (commandId: string, payload?: unknown) => {
            if (commandId === 'workbench.enterMode') {
              return await enterModeExecute(payload);
            }
            if (commandId === 'workbench.openView') {
              return await openViewExecute(payload);
            }
            return undefined;
          },
        },
        notifications: {
          warning: vi.fn(),
        },
      } as never,
      {
        viewId: 'admin.application.authorization',
      },
    );

    expect(enterModeExecute).toHaveBeenCalledWith({
      modeId: 'admin',
      viewId: 'admin.application.authorization',
      label: '授权管理',
    });
    expect(openViewExecute).not.toHaveBeenCalled();
  });
});

it('preserves explicit Files label accessors through both host adapter projections', async () => {
  await changeLanguage('zh-CN');
  const workspace = createWorkspace();
  const sourceOptions = workspace.filesPrimaryPanelOptions as Record<string, unknown>;
  Object.defineProperty(sourceOptions, 'label', {
    enumerable: true,
    configurable: true,
    get: () => i18n.t('title', { ns: 'pluginFiles' }),
  });
  const project = createProject();
  const canvas = createCanvas();
  const executeAppCommand = vi.fn(async () => undefined);
  const vfs = {} as never;
  const { result } = renderHook(() =>
    usePreviewPlugins({
      appMode: 'shell',
      executeAppCommand,
      vfs,
      project,
      workspace,
      canvas,
    }),
  );
  const manifests = result.current;
  const files = manifests.find((plugin) => plugin.id === 'shenbi.plugin.files')!;
  const activity = files.contributes!.activityBarItems![0]!;
  const primary = files.contributes!.primaryPanels![0]!;
  expect(activity.label).toBe('文件');
  await act(async () => {
    await changeLanguage('en-US');
  });
  expect(result.current).toBe(manifests);
  expect(activity.label).toBe('Files');
  expect(primary.label).toBe('Files');
  expect(Object.getOwnPropertyDescriptor(sourceOptions, 'label')?.get).toBeTypeOf('function');
});

it('keeps the real Files workspace default label live without repeating metadata loads or losing dirty state', async () => {
  await changeLanguage('zh-CN');
  const execute = vi.fn(async () => []);
  const commands = { execute };
  const snapshot = {
    currentFileId: 'page-1',
    schemaName: '用户页面',
    isDirty: true,
    canUndo: true,
    canRedo: false,
  };
  const project = createProject();
  const canvas = createCanvas();
  const vfs = {} as never;
  const executeAppCommand = vi.fn(async () => undefined);
  const dirtyFileIds = new Set(['page-1']);
  const { result } = renderHook(() => {
    const files = useFileWorkspace({ mode: 'shell', snapshot, commands });
    const workspace = createWorkspace({
      filesPrimaryPanelOptions: files.filesPrimaryPanelOptions,
      isDirty: files.isDirty,
      dirtyFileIds,
    });
    const plugins = usePreviewPlugins({
      appMode: 'shell',
      executeAppCommand,
      vfs,
      project,
      workspace,
      canvas,
    });
    return { files, plugins };
  });
  await waitFor(() => expect(execute).toHaveBeenCalledWith('file.listSchemas'));
  const calls = execute.mock.calls.length;
  const manifests = result.current.plugins;
  const activity = manifests.find((plugin) => plugin.id === 'shenbi.plugin.files')!.contributes!
    .activityBarItems![0]!;
  expect(activity.label).toBe('文件');
  await act(async () => {
    await changeLanguage('en-US');
  });
  expect(activity.label).toBe('Files');
  expect(result.current.plugins).toBe(manifests);
  expect(execute).toHaveBeenCalledTimes(calls);
  expect(result.current.files.isDirty).toBe(true);
  expect(result.current.files.canUndo).toBe(true);
  expect(snapshot.schemaName).toBe('用户页面');
  expect(dirtyFileIds).toEqual(new Set(['page-1']));
});
