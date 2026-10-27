import React from 'react';
import { act, fireEvent, render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  createFilesHostCommandsPlugin,
  createFilesHostPlugin,
  createWorkspaceFilesHostAdapter,
} from './files-host-adapter';

function createWorkspace() {
  return {
    fsTree: [],
    vfsInitialized: true,
    vfsInitializationFailed: false,
    tabSnapshot: {
      tabs: [
        {
          kind: 'file' as const,
          fileId: 'page-1',
          filePath: '/page-1.page.json',
          fileType: 'page' as const,
          fileName: 'Page 1',
          isDirty: true,
        },
      ],
      activeTabId: 'page-1',
    },
    dirtyFileIds: new Set(['page-1']),
    savingFileIds: new Set<string>(),
    recycleBinFiles: [],
    recycleBinLoading: false,
    recycleBinError: undefined,
    recycleBinSupported: false,
    fileExplorerStatusText: 'Unsaved',
    fileExplorerExpandedIds: ['root'],
    fileExplorerFocusedId: 'page-1',
    handleExpandedIdsChange: vi.fn(),
    handleFocusedIdChange: vi.fn(),
    handleSaveGuarded: vi.fn(),
    handleCloseTab: vi.fn(),
    handleOpenFileFromTree: vi.fn(),
    handleCreateFile: vi.fn(),
    handleCreateDirectory: vi.fn(),
    handleDeleteNode: vi.fn(),
    handleRefreshRecycleBin: vi.fn(),
    handleRestoreRecycleFiles: vi.fn(),
    handleDeleteRecycleFiles: vi.fn(),
    handleClearRecycleBin: vi.fn(),
    handleRenameNode: vi.fn(),
    refreshFsTree: vi.fn(),
    handleMoveNode: vi.fn(),
    handleCopyNode: vi.fn(),
  };
}

describe('files-host-adapter', () => {
  beforeEach(() => {
    Element.prototype.scrollIntoView = vi.fn();
  });

  it('creates host adapter explorer props from workspace state', () => {
    const workspace = createWorkspace();
    const adapter = createWorkspaceFilesHostAdapter(workspace as never);

    expect(adapter.activeFileId).toBe('page-1');
    expect(adapter.explorerProps.activeFileId).toBe('page-1');
    expect(adapter.explorerProps.treeLoadState).toBe('ready');
    expect(adapter.explorerProps.savingFileIds).toBe(workspace.savingFileIds);
    expect(adapter.explorerProps.statusText).toBe('Unsaved');
    expect(adapter.explorerProps.canSaveActiveFile).toBe(true);
    expect(adapter.explorerProps.recycleBin).toBeUndefined();
    adapter.closeActiveFile();
    expect(workspace.handleCloseTab).toHaveBeenCalledWith('page-1');
  });

  it('maps workspace initialization failure to the file tree load state', () => {
    const workspace = {
      ...createWorkspace(),
      vfsInitialized: false,
      vfsInitializationFailed: true,
    };

    const adapter = createWorkspaceFilesHostAdapter(workspace as never);

    expect(adapter.explorerProps.treeLoadState).toBe('error');
  });

  it('显式桥接找回与冲突副本能力，并传递工作区标识隔离异步面板', () => {
    const workspace = {
      ...createWorkspace(),
      sharedFileTreeSyncSupported: true,
      fileRecoveryWorkspaceId: 'project-1',
      fileRecoveryApplicationName: '审批系统',
      handleInspectRemoteFiles: vi.fn(),
      handleRecoverRemoteFiles: vi.fn(),
      handleReadLocalConflictFile: vi.fn(),
    };
    const { explorerProps } = createWorkspaceFilesHostAdapter(workspace as never);
    expect(explorerProps.recoveryWorkspaceId).toBe('project-1');
    expect(explorerProps.recoveryApplicationName).toBe('审批系统');
    expect(explorerProps.onInspectRemoteFiles).toBe(workspace.handleInspectRemoteFiles);
    expect(explorerProps.onRecoverRemoteFiles).toBe(workspace.handleRecoverRemoteFiles);
    expect(explorerProps.onReadLocalConflictFile).toBe(workspace.handleReadLocalConflictFile);
  });

  it('uses the current application backend for model creation and discards creation on application switch', async () => {
    const workspace = createWorkspace();
    const plugin = createFilesHostPlugin({
      hostAdapter: createWorkspaceFilesHostAdapter(workspace as never),
      files: [],
      activeFileId: undefined,
      status: 'idle',
      onOpenFile: vi.fn(),
      onSaveFile: vi.fn(),
      onSaveAsFile: vi.fn(),
      onRefresh: vi.fn(),
    });
    const panel = plugin.contributes?.primaryPanels?.[0];
    let finishOldRequest: (value: unknown) => void = () => undefined;
    const oldBackend = {
      applicationId: 'old-app',
      request: vi.fn(
        () =>
          new Promise((resolve) => {
            finishOldRequest = resolve;
          }),
      ),
    };
    const newBackend = {
      applicationId: 'new-app',
      request: vi.fn().mockResolvedValue([
        {
          applicationId: 'new-app',
          moduleId: 'new-app_common',
          moduleName: '新应用通用模块',
          moduleType: 'C',
        },
      ]),
    };
    const renderPanel = (backend: typeof newBackend | typeof oldBackend) => (
      <>{panel?.render({ environment: { pluginContext: { backend } } } as never)}</>
    );
    const view = render(renderPanel(oldBackend));
    fireEvent.click(screen.getByRole('button', { name: '新建文件' }));
    fireEvent.click(await screen.findByText('模型'));
    expect(oldBackend.request).toHaveBeenCalledExactlyOnceWith('/app/module/list/old-app');
    view.rerender(renderPanel(newBackend));
    await act(async () => {
      finishOldRequest([
        {
          applicationId: 'old-app',
          moduleId: 'old-app_common',
          moduleName: '旧模块',
          moduleType: 'C',
        },
      ]);
    });
    expect(screen.queryByLabelText('模型作用域模块')).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: '新建文件' }));
    fireEvent.click(await screen.findByText('模型'));
    await screen.findByRole('option', { name: '新应用通用模块' });
    expect(screen.queryByRole('option', { name: '旧模块' })).not.toBeInTheDocument();
    expect(newBackend.request).toHaveBeenCalledExactlyOnceWith('/app/module/list/new-app');
    fireEvent.change(screen.getByRole('textbox'), { target: { value: '订单模型' } });
    fireEvent.click(screen.getByRole('button', { name: '创建模型' }));
    expect(workspace.handleCreateFile).toHaveBeenCalledExactlyOnceWith(
      null,
      '订单模型',
      'ontology',
      { scope: { moduleId: 'new-app_common' } },
    );
  });

  it('renders a swagger badge for api files with generated swagger metadata', () => {
    const workspace = {
      ...createWorkspace(),
      fsTree: [
        {
          id: 'api-1',
          name: '保存接口',
          type: 'file' as const,
          fileType: 'api' as const,
          path: '/保存接口.api.json',
          hasSwaggerDoc: true,
        },
        {
          id: 'api-2',
          name: '普通接口',
          type: 'file' as const,
          fileType: 'api' as const,
          path: '/普通接口.api.json',
        },
      ],
      dirtyFileIds: new Set<string>(),
      tabSnapshot: { tabs: [], activeTabId: undefined },
    };
    const adapter = createWorkspaceFilesHostAdapter(workspace as never);
    const plugin = createFilesHostPlugin({
      hostAdapter: adapter,
      files: [],
      activeFileId: undefined,
      status: 'idle',
      onOpenFile: vi.fn(),
      onSaveFile: vi.fn(),
      onSaveAsFile: vi.fn(),
      onRefresh: vi.fn(),
    });

    const panel = plugin.contributes?.primaryPanels?.[0];
    render(<>{panel?.render()}</>);

    expect(screen.getByText('保存接口')).toBeInTheDocument();
    expect(screen.getByTitle('已生成 Swagger 文档')).toBeInTheDocument();
    expect(screen.getAllByTitle('已生成 Swagger 文档')).toHaveLength(1);
  });

  it('renders persistent file tree badges for workspace sync states', () => {
    const syncStates = [
      ['clean', '已同步到后台'],
      ['metadata-only', '内容将在首次打开时下载'],
      ['local-only', '本地修改等待同步'],
      ['pending', '本地修改等待同步'],
      ['syncing', '正在同步到后台'],
      ['conflict', '存在同步冲突'],
      ['error', '同步失败，可稍后重试'],
      ['recovery', '待恢复文件'],
    ] as const;
    const workspace = {
      ...createWorkspace(),
      fsTree: syncStates.map(([syncStatus], index) => ({
        id: `page-${index}`,
        name: `页面 ${index}`,
        type: 'file' as const,
        fileType: 'page' as const,
        path: `/页面-${index}.page.json`,
        syncStatus,
      })),
      dirtyFileIds: new Set<string>(),
      tabSnapshot: { tabs: [], activeTabId: undefined },
    };
    const adapter = createWorkspaceFilesHostAdapter(workspace as never);
    const plugin = createFilesHostPlugin({
      hostAdapter: adapter,
      files: [],
      activeFileId: undefined,
      status: 'idle',
      onOpenFile: vi.fn(),
      onSaveFile: vi.fn(),
      onSaveAsFile: vi.fn(),
      onRefresh: vi.fn(),
    });

    const panel = plugin.contributes?.primaryPanels?.[0];
    render(<>{panel?.render()}</>);

    expect(screen.getByTitle('已同步到后台')).toHaveStyle({ color: '#16a34a' });
    expect(screen.getByTitle('已同步到后台').querySelector('svg')).toHaveClass('lucide-cloud');
    expect(screen.getByTitle('内容将在首次打开时下载')).toHaveStyle({ color: '#64748b' });
    expect(screen.getAllByTitle('本地修改等待同步')).toHaveLength(2);
    for (const badge of screen.getAllByTitle('本地修改等待同步')) {
      expect(badge).toHaveStyle({ color: '#d97706' });
    }
    expect(screen.getByTitle('正在同步到后台')).toHaveStyle({ color: '#2563eb' });
    expect(screen.getByTitle('正在同步到后台').querySelector('svg')).toHaveClass('animate-spin');
    expect(screen.getByTitle('存在同步冲突')).toHaveStyle({ color: '#dc2626' });
    expect(screen.getByTitle('同步失败，可稍后重试')).toHaveStyle({ color: '#dc2626' });
    expect(screen.getByTitle('待恢复文件')).toHaveStyle({ color: '#d97706' });
  });

  it('passes custom node meta renderer through the workspace files host adapter', () => {
    const renderNodeMeta = vi.fn(() => <span data-testid="custom-meta">M</span>);
    const workspace = {
      ...createWorkspace(),
      renderFileNodeMeta: renderNodeMeta,
    };
    const adapter = createWorkspaceFilesHostAdapter(workspace as never);

    expect(adapter.explorerProps.renderNodeMeta).toBe(renderNodeMeta);
  });

  it('aggregates descendant synchronization problems into folder dots without clean indicators', () => {
    const adapter = createWorkspaceFilesHostAdapter(createWorkspace() as never);
    const file = (id: string, syncStatus: 'clean' | 'error' | 'pending') => ({
      id,
      name: id,
      type: 'file' as const,
      path: `/${id}`,
      syncStatus,
    });
    const node = {
      id: 'folder',
      name: 'folder',
      type: 'directory' as const,
      path: '/folder',
      children: [
        file('clean', 'clean'),
        file('pending', 'pending'),
        {
          id: 'nested',
          name: 'nested',
          type: 'directory' as const,
          path: '/folder/nested',
          children: [file('failed', 'error'), file('also-pending', 'pending')],
        },
      ],
    };
    render(<>{adapter.explorerProps.renderNodeMeta?.(node)}</>);
    expect(screen.getAllByTitle('本地修改等待同步')).toHaveLength(1);
    expect(screen.getByTitle('同步失败，可稍后重试')).toHaveStyle({ color: '#dc2626' });
    expect(screen.getByTitle('同步失败，可稍后重试').querySelector('svg')).toBeNull();
    expect(screen.queryByTitle('已同步到后台')).not.toBeInTheDocument();
  });

  it('passes recycle bin props when the workspace supports recycle operations', () => {
    const workspace = {
      ...createWorkspace(),
      recycleBinSupported: true,
      recycleBinFiles: [
        {
          id: 'page-1',
          name: 'Deleted Page',
          fileType: 'page' as const,
        },
      ],
    };
    const adapter = createWorkspaceFilesHostAdapter(workspace as never);

    expect(adapter.explorerProps.recycleBin?.files).toBe(workspace.recycleBinFiles);
    expect(adapter.explorerProps.recycleBin?.onRefresh).toBe(workspace.handleRefreshRecycleBin);
    expect(adapter.explorerProps.recycleBin?.onRestore).toBe(workspace.handleRestoreRecycleFiles);
    expect(adapter.explorerProps.recycleBin?.onDelete).toBe(workspace.handleDeleteRecycleFiles);
    expect(adapter.explorerProps.recycleBin?.onClear).toBe(workspace.handleClearRecycleBin);
  });

  it('renders a files primary panel from the host adapter', () => {
    const workspace = createWorkspace();
    const adapter = createWorkspaceFilesHostAdapter(workspace as never);
    const plugin = createFilesHostPlugin({
      hostAdapter: adapter,
      files: [],
      activeFileId: undefined,
      status: 'idle',
      onOpenFile: vi.fn(),
      onSaveFile: vi.fn(),
      onSaveAsFile: vi.fn(),
      onRefresh: vi.fn(),
    });

    const panel = plugin.contributes?.primaryPanels?.[0];
    expect(panel).toBeDefined();
    render(<>{panel?.render()}</>);
    expect(screen.getByText('暂无文件，点击上方按钮创建')).toBeInTheDocument();
  });

  it('reads the latest explorer props from hostAdapterRef without recreating the plugin', () => {
    const firstAdapter = {
      explorerProps: {
        tree: [
          {
            id: 'dir-1',
            name: 'pages',
            type: 'directory' as const,
            path: '/pages',
            children: [
              {
                id: 'page-1',
                name: 'First File',
                type: 'file' as const,
                fileType: 'page' as const,
                path: '/pages/first.page.json',
              },
            ],
          },
        ],
        activeFileId: 'page-1',
        dirtyFileIds: new Set(['page-1']),
        savingFileIds: new Set<string>(),
        statusText: 'First status',
        canSaveActiveFile: true,
        onSaveActiveFile: vi.fn(),
        initialExpandedIds: [],
        initialFocusedId: 'page-1',
        onExpandedIdsChange: vi.fn(),
        onFocusedIdChange: vi.fn(),
        onOpenFile: vi.fn(),
        onCreateFile: vi.fn(),
        onCreateDirectory: vi.fn(),
        onDeleteNode: vi.fn(),
        onRenameNode: vi.fn(),
        onRefresh: vi.fn(),
        onMoveNode: vi.fn(),
      },
      activeFileId: 'page-1',
      closeActiveFile: vi.fn(),
    };
    const hostAdapterRef = { current: firstAdapter };
    const plugin = createFilesHostPlugin({
      hostAdapter: firstAdapter,
      hostAdapterRef,
      files: [],
      activeFileId: undefined,
      status: 'idle',
      onOpenFile: vi.fn(),
      onSaveFile: vi.fn(),
      onSaveAsFile: vi.fn(),
      onRefresh: vi.fn(),
    });

    hostAdapterRef.current = {
      ...firstAdapter,
      explorerProps: {
        ...firstAdapter.explorerProps,
        tree: [
          {
            id: 'dir-1',
            name: 'pages',
            type: 'directory' as const,
            path: '/pages',
            children: [
              {
                id: 'page-2',
                name: 'Second File',
                type: 'file' as const,
                fileType: 'page' as const,
                path: '/pages/second.page.json',
              },
            ],
          },
        ],
        activeFileId: 'page-2',
        initialFocusedId: 'page-2',
      },
    };

    const panel = plugin.contributes?.primaryPanels?.[0];
    render(<>{panel?.render()}</>);

    expect(screen.getByText('Second File')).toBeInTheDocument();
  });

  it('creates close-tab commands from the host adapter', async () => {
    const workspace = createWorkspace();
    const adapter = createWorkspaceFilesHostAdapter(workspace as never);
    const plugin = createFilesHostCommandsPlugin({
      hostAdapter: adapter,
      title: 'Close Active Tab',
      category: 'Files',
    });

    const command = plugin.contributes?.commands?.[0];
    expect(command?.id).toBe('files.closeActiveTab');
    await command?.execute();
    expect(workspace.handleCloseTab).toHaveBeenCalledWith('page-1');
  });

  it('reads the latest close-tab action from hostAdapterRef', async () => {
    const firstCloseActiveFile = vi.fn();
    const secondCloseActiveFile = vi.fn();
    const hostAdapterRef = {
      current: {
        explorerProps: {
          tree: [],
          activeFileId: 'page-1',
          dirtyFileIds: new Set<string>(),
          savingFileIds: new Set<string>(),
          statusText: 'idle',
          canSaveActiveFile: false,
          onSaveActiveFile: vi.fn(),
          initialExpandedIds: [],
          initialFocusedId: undefined,
          onExpandedIdsChange: vi.fn(),
          onFocusedIdChange: vi.fn(),
          onOpenFile: vi.fn(),
          onCreateFile: vi.fn(),
          onCreateDirectory: vi.fn(),
          onDeleteNode: vi.fn(),
          onRenameNode: vi.fn(),
          onRefresh: vi.fn(),
          onMoveNode: vi.fn(),
        },
        activeFileId: 'page-1',
        closeActiveFile: firstCloseActiveFile,
      },
    };
    const plugin = createFilesHostCommandsPlugin({
      hostAdapter: hostAdapterRef.current,
      hostAdapterRef,
      title: 'Close Active Tab',
      category: 'Files',
    });
    const command = plugin.contributes?.commands?.[0];

    hostAdapterRef.current = {
      ...hostAdapterRef.current,
      activeFileId: 'page-2',
      closeActiveFile: secondCloseActiveFile,
    };

    await command?.execute();

    expect(firstCloseActiveFile).not.toHaveBeenCalled();
    expect(secondCloseActiveFile).toHaveBeenCalledTimes(1);
  });
});
