import { renderHook } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { usePreviewPlugins } from './usePreviewPlugins';
import type {
  PreviewCanvasState,
  PreviewProjectState,
  PreviewServiceContainer,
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
    handleImportJSONFile: vi.fn(async () => undefined),
    handleExportProjectZip: vi.fn(async () => undefined),
    handleImportProjectZip: vi.fn(async () => undefined),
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
      branch: 'main',
      lastOpenedAt: Date.now(),
    },
    activeProjectId: 'demo',
    isFirstLaunch: false,
    gitlabUser: null,
    gitlabBranches: [],
    consumePendingMigration: vi.fn(() => null),
    handleBranchChange: vi.fn(),
    handleLogout: vi.fn(),
    handleSelectProject: vi.fn(),
    handleSelectGitLabProject: vi.fn(),
    handleDeleteProject: vi.fn(),
    handleUnbindProject: vi.fn(),
  } as PreviewProjectState;
}

function createServices(): PreviewServiceContainer {
  return {
    gitlab: {
      getAuthStatus: vi.fn(async () => ({ authenticated: false })),
      logout: vi.fn(async () => undefined),
      listBranches: vi.fn(async () => []),
      listGroupProjects: vi.fn(async () => []),
      selectProjectMetadata: vi.fn((project) => ({
        id: String(project.id),
        gitlabProjectId: project.id,
        vfsProjectId: String(project.id),
        projectName: project.name,
        branch: project.default_branch,
        lastOpenedAt: Date.now(),
        gitlabUrl: project.web_url,
      })),
    },
  };
}

describe('usePreviewPlugins', () => {
  it('preserves the stats instance across registry rebuilds but isolates project and user changes', () => {
    const base = {
      appMode: 'shell' as const,
      previewT: (key: string) => key,
      filesT: (key: string) => key,
      executeAppCommand: vi.fn(async () => undefined),
      vfs: {} as never,
      services: createServices(),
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
    const services = createServices();
    const project = createProject();
    const canvas = createCanvas();
    const executeAppCommand = vi.fn(async () => undefined);
    const previewT = vi.fn((key: string) => key);
    const filesT = vi.fn((key: string) => key);
    const vfs = {} as never;
    const initialWorkspace = createWorkspace();

    const { result, rerender } = renderHook(
      ({ workspace }) =>
        usePreviewPlugins({
          appMode: 'shell',
          previewT,
          filesT,
          executeAppCommand,
          vfs,
          services,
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

  it('retains the GitLab sync plugin for independent engineering projects in shell mode', () => {
    const services = createServices();
    const project = createProject();
    const canvas = createCanvas();
    const executeAppCommand = vi.fn(async () => undefined);
    const previewT = vi.fn((key: string) => key);
    const filesT = vi.fn((key: string) => key);
    const workspace = createWorkspace();
    const vfs = {
      listTree: vi.fn(async () => []),
      readFile: vi.fn(async () => undefined),
      getNodeByPath: vi.fn(async () => null),
      writeFile: vi.fn(async () => undefined),
      createDirectory: vi.fn(async () => ({ id: 'dir-1' })),
      createFile: vi.fn(async () => ({ id: 'file-1' })),
      deleteFile: vi.fn(async () => undefined),
    } as never;

    const { result } = renderHook(() =>
      usePreviewPlugins({
        appMode: 'shell',
        previewT,
        filesT,
        executeAppCommand,
        vfs,
        services,
        project,
        workspace,
        canvas,
      }),
    );

    expect(result.current.map((manifest) => manifest.id)).toContain('shenbi.plugin.gitlab-sync');
  });

  it('wires dictionary admin actions through the locode host command adapter', async () => {
    const services = createServices();
    const project = createProject();
    const canvas = createCanvas();
    const executeAppCommand = vi.fn(async () => ({
      objList: [{ catalogCode: 'SYS_USER_STATUS', catalogName: '用户状态', catalogType: 'L' }],
      pageDesc: { totalRows: 1 },
    }));
    const previewT = vi.fn((key: string) => key);
    const filesT = vi.fn((key: string) => key);
    const workspace = createWorkspace();
    const vfs = {} as never;

    const { result } = renderHook(() =>
      usePreviewPlugins({
        appMode: 'shell',
        previewT,
        filesT,
        executeAppCommand,
        vfs,
        services,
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
        rows: [{ catalogCode: 'SYS_USER_STATUS', catalogType: '列表' }],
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
    const services = createServices();
    const project = createProject();
    const canvas = createCanvas();
    const executeAppCommand = vi.fn(async () => undefined);
    const previewT = vi.fn((key: string) => key);
    const filesT = vi.fn((key: string) => key);
    const workspace = createWorkspace();
    const vfs = {} as never;
    const openViewExecute = vi.fn(async (_payload?: unknown) => undefined);
    const enterModeExecute = vi.fn(async (_payload?: unknown) => undefined);

    const { result, rerender } = renderHook(
      ({ tenantRole }) =>
        usePreviewPlugins({
          appMode: 'shell',
          previewT,
          filesT,
          executeAppCommand,
          vfs,
          services,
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
