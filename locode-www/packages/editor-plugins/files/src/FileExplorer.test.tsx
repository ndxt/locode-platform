import type { FSTreeNode, SharedFileTreeInspectionResult } from '@shenbi/editor-core';
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { FileExplorer } from './FileExplorer';

const tree: FSTreeNode[] = [
  {
    id: 'dir-1',
    name: 'pages',
    type: 'directory',
    path: '/pages',
    children: [
      {
        id: 'file-1',
        name: 'home',
        type: 'file',
        docType: 'page',
        path: '/pages/home.page.json',
      },
    ],
  },
];

const treeWithDb: FSTreeNode[] = [
  ...tree,
  {
    id: 'db-1',
    name: '本地 PostgreSQL',
    type: 'file',
    docType: 'tableDesign',
    path: '/本地 PostgreSQL.db.json',
  },
];

const treeWithDirectoryOnlyDb: FSTreeNode[] = [
  {
    id: 'dir-db',
    name: '事项管理',
    type: 'directory',
    path: '/事项管理',
    children: [
      {
        id: 'db-1',
        name: '事项管理元数据',
        type: 'file',
        docType: 'tableDesign',
        path: '/事项管理/事项管理元数据.db.json',
      },
    ],
  },
];

const mdDocTypeTree: FSTreeNode[] = [
  {
    id: 'md-req',
    name: '需求文档',
    type: 'file',
    docType: 'requirement',
    path: '/需求文档.md',
  },
  {
    id: 'md-legacy',
    name: '遗留文档',
    type: 'file',
    docType: 'requirement',
    path: '/遗留文档.md',
  },
  {
    id: 'md-plan',
    name: '计划文档',
    type: 'file',
    docType: 'plan',
    path: '/计划文档.md',
  },
  {
    id: 'page-x',
    name: '某页面',
    type: 'file',
    docType: 'page',
    path: '/某页面.page.json',
  },
];

const mixedTree: FSTreeNode[] = [
  {
    id: 'dir-1',
    name: '业务目录',
    type: 'directory',
    path: '/业务目录',
    children: [
      {
        id: 'page-1',
        name: '页面',
        type: 'file',
        docType: 'page',
        path: '/业务目录/页面.page.json',
      },
      {
        id: 'api-1',
        name: '接口',
        type: 'file',
        docType: 'api',
        path: '/业务目录/接口.api.json',
      },
      {
        id: 'flow-1',
        name: '流程',
        type: 'file',
        docType: 'flow',
        path: '/业务目录/流程.flow.json',
      },
    ],
  },
  {
    id: 'flow-only',
    name: '只有流程',
    type: 'directory',
    path: '/只有流程',
    children: [
      {
        id: 'flow-2',
        name: '审批流程',
        type: 'file',
        docType: 'flow',
        path: '/只有流程/审批流程.flow.json',
      },
    ],
  },
];

const multiSelectTree: FSTreeNode[] = [
  {
    id: 'dir-1',
    name: 'pages',
    type: 'directory',
    path: '/pages',
    children: [
      {
        id: 'file-1',
        name: 'home',
        type: 'file',
        docType: 'page',
        path: '/pages/home.page.json',
      },
      {
        id: 'file-2',
        name: 'settings',
        type: 'file',
        docType: 'page',
        path: '/pages/settings.page.json',
      },
    ],
  },
  {
    id: 'file-3',
    name: 'about',
    type: 'file',
    docType: 'page',
    path: '/about.page.json',
  },
];

const sharedFileTreeInspection: SharedFileTreeInspectionResult = {
  localNodeCount: 3,
  manifestNodeCount: 3,
  localOnly: [
    {
      id: 'local-page',
      name: '本地页面',
      type: 'file',
      source: 'local',
      reason: 'localOnly',
      docType: 'page',
      parentId: null,
    },
  ],
  manifestOnly: [
    {
      id: 'manifest-page',
      name: '远端页面',
      type: 'file',
      source: 'manifest',
      reason: 'manifestOnly',
      docType: 'page',
      parentId: null,
    },
  ],
  metadataDifferent: [
    {
      id: 'renamed-page',
      name: '本地改名',
      type: 'file',
      source: 'both',
      reason: 'metadataDifferent',
      docType: 'page',
      parentId: null,
      detail: '名称: VFS 本地改名 / Manifest 远端改名',
    },
  ],
  skippedLocal: [
    {
      id: 'draft-page',
      name: '本地草稿',
      type: 'file',
      source: 'local',
      reason: 'skippedLocal',
      docType: 'page',
      parentId: null,
    },
  ],
  tombstones: [
    {
      id: 'deleted-page',
      name: 'page:deleted-page',
      type: 'unknown',
      source: 'manifest',
      reason: 'manifestTombstone',
      docType: 'page',
    },
  ],
  inspectedAt: '2026-06-26T00:00:00.000Z',
  manifestUpdatedAt: '2026-06-25T00:00:00.000Z',
};

const nestedMultiSelectTree: FSTreeNode[] = [
  {
    id: 'dir-1',
    name: 'pages',
    type: 'directory',
    path: '/pages',
    children: [
      {
        id: 'dir-child',
        name: 'nested',
        type: 'directory',
        path: '/pages/nested',
        children: [
          {
            id: 'file-1',
            name: 'home',
            type: 'file',
            docType: 'page',
            path: '/pages/nested/home.page.json',
          },
        ],
      },
    ],
  },
  {
    id: 'dir-2',
    name: 'archive',
    type: 'directory',
    path: '/archive',
  },
];

describe('FileExplorer', () => {
  beforeEach(() => {
    Element.prototype.scrollIntoView = vi.fn();
  });

  function getNodeRow(nodeId: string): HTMLElement {
    const row = document.querySelector(`[data-node-id="${nodeId}"]`);
    expect(row).not.toBeNull();
    return row as HTMLElement;
  }

  function expectSelected(nodeId: string, selected = true) {
    expect(getNodeRow(nodeId).getAttribute('data-selected')).toBe(selected ? 'true' : null);
  }

  it('distinguishes API methods and task triggers in equal-width icon slots', () => {
    const codes = ['G', 'P', 'U', 'D', 'T', 'S', 'M', 'unknown'];
    renderExplorer({
      tree: codes.map((code) => ({
        id: code,
        name: `API ${code}`,
        type: 'file',
        docType: 'api',
        apiTaskType: code,
        path: `/${code}.api.json`,
      })),
    });
    for (const label of [
      'GET',
      'POST',
      'PUT',
      'DELETE',
      '定时任务',
      '子模块任务',
      '消息触发任务',
      '接口（类型未知）',
    ]) {
      const badge = screen.getByRole('img', { name: label });
      expect(badge.getAttribute('title')).toBe(label);
      expect(badge.style.width).toBe('32px');
      expect(badge.style.height).toBe('18px');
      expect(badge.querySelector('svg.lucide-plug')).not.toBeNull();
    }
  });

  function renderExplorer(overrides: Partial<React.ComponentProps<typeof FileExplorer>> = {}) {
    const onOpenFile = vi.fn();
    const onCreateFile = vi.fn();
    const onCreateDirectory = vi.fn();
    const onDeleteNode = vi.fn();
    const onRenameNode = vi.fn();
    const onRefresh = vi.fn();
    const onSelectFile = vi.fn();

    render(
      <FileExplorer
        modelBackend={overrides.modelBackend}
        tree={overrides.tree ?? tree}
        treeLoadState={overrides.treeLoadState}
        activeFileId={overrides.activeFileId ?? 'file-1'}
        readOnly={overrides.readOnly}
        visibleDocTypes={overrides.visibleDocTypes}
        emptyText={overrides.emptyText}
        renderNodeMeta={overrides.renderNodeMeta}
        fileOpenTrigger={overrides.fileOpenTrigger}
        recycleBin={overrides.recycleBin}
        dirtyFileIds={overrides.dirtyFileIds ?? new Set(['file-1'])}
        savingFileIds={overrides.savingFileIds}
        problemCountByFileId={overrides.problemCountByFileId}
        initialExpandedIds={overrides.initialExpandedIds}
        initialFocusedId={overrides.initialFocusedId}
        onFocusedIdChange={overrides.onFocusedIdChange}
        onExpandedIdsChange={overrides.onExpandedIdsChange}
        onSelectFile={overrides.onSelectFile ?? onSelectFile}
        onOpenFile={overrides.onOpenFile ?? onOpenFile}
        onCreateFile={onCreateFile}
        onCreateDirectory={onCreateDirectory}
        onDeleteNode={overrides.onDeleteNode ?? onDeleteNode}
        onDeleteNodes={overrides.onDeleteNodes}
        onRenameNode={overrides.onRenameNode ?? onRenameNode}
        onRefresh={overrides.onRefresh ?? onRefresh}
        onMoveNode={overrides.onMoveNode}
        onCopyNode={overrides.onCopyNode}
        onLocateReferences={overrides.onLocateReferences}
        onLocateApiReferences={overrides.onLocateApiReferences}
        onLocatePageReferences={overrides.onLocatePageReferences}
        onLocateFlowReferences={overrides.onLocateFlowReferences}
        sharedFileTreeInspection={overrides.sharedFileTreeInspection}
        sharedFileTreeInspectionLoading={overrides.sharedFileTreeInspectionLoading}
        sharedFileTreeInspectionError={overrides.sharedFileTreeInspectionError}
        onInspectSharedFileTree={overrides.onInspectSharedFileTree}
        onSyncSharedFileTree={overrides.onSyncSharedFileTree}
        recoveryWorkspaceId={overrides.recoveryWorkspaceId}
        onInspectRemoteFiles={overrides.onInspectRemoteFiles}
        onRecoverRemoteFiles={overrides.onRecoverRemoteFiles}
        onReadLocalConflictFile={overrides.onReadLocalConflictFile}
        workspaceSyncDetails={overrides.workspaceSyncDetails}
        onRefreshWorkspaceSync={overrides.onRefreshWorkspaceSync}
        onRetrySyncOperation={overrides.onRetrySyncOperation}
        onDiscardSyncOperation={overrides.onDiscardSyncOperation}
        onResolveWorkspaceConflict={overrides.onResolveWorkspaceConflict}
        onOpenSyncRecovery={overrides.onOpenSyncRecovery}
        confirmDelete={overrides.confirmDelete}
      />,
    );

    return {
      onOpenFile,
      onSelectFile,
      onCreateFile,
      onCreateDirectory,
      onDeleteNode,
      onRenameNode,
      onRefresh,
    };
  }

  it('preserves expansion when the host echoes equivalent expanded ids', async () => {
    function EchoingHost() {
      const [expandedIds, setExpandedIds] = React.useState<string[]>(['dir-1']);
      return (
        <FileExplorer
          tree={tree}
          activeFileId="file-1"
          initialExpandedIds={[...expandedIds]}
          onExpandedIdsChange={setExpandedIds}
          onOpenFile={vi.fn()}
          onCreateFile={vi.fn()}
          onCreateDirectory={vi.fn()}
          onDeleteNode={vi.fn()}
          onRenameNode={vi.fn()}
          onRefresh={vi.fn()}
        />
      );
    }

    render(<EchoingHost />);
    expect(await screen.findByText('home')).toBeInTheDocument();
    fireEvent.click(screen.getByText('pages'));
    await waitFor(() => expect(screen.queryByText('home')).not.toBeInTheDocument());
  });

  it('shows an explicit loaded-empty state inside an expanded directory', async () => {
    renderExplorer({
      tree: nestedMultiSelectTree,
      initialExpandedIds: ['dir-2'],
    });

    const emptyState = await screen.findByTestId('file-explorer-empty-directory');
    expect(emptyState).toHaveTextContent('目录已加载，当前视图无文件');
    expect(emptyState).toHaveAttribute('data-parent-id', 'dir-2');

    fireEvent.click(screen.getByText('archive'));
    expect(screen.queryByTestId('file-explorer-empty-directory')).not.toBeInTheDocument();
  });

  it('distinguishes a loading root tree from a genuinely empty tree', () => {
    renderExplorer({
      tree: [],
      treeLoadState: 'loading',
      recycleBin: { files: [] },
    });

    expect(screen.getByText('文件树加载中...')).toBeInTheDocument();
    expect(screen.getByText('回收站')).toBeInTheDocument();
    expect(screen.queryByText('暂无文件，点击上方按钮创建')).not.toBeInTheDocument();
  });

  it('shows an actionable root tree load failure', () => {
    renderExplorer({ tree: [], treeLoadState: 'error' });

    expect(screen.getByText('文件树加载失败，请点击刷新重试')).toBeInTheDocument();
  });

  it('shows db files in the explorer tree', async () => {
    render(
      <FileExplorer
        tree={treeWithDb}
        activeFileId="file-1"
        dirtyFileIds={new Set(['file-1'])}
        onOpenFile={vi.fn()}
        onCreateFile={vi.fn()}
        onCreateDirectory={vi.fn()}
        onDeleteNode={vi.fn()}
        onRenameNode={vi.fn()}
        onRefresh={vi.fn()}
      />,
    );

    await waitFor(() => {
      expect(screen.getByText('home')).toBeInTheDocument();
    });
    expect(screen.getByText('本地 PostgreSQL')).toBeInTheDocument();
  });

  it('shows db files inside their directories', async () => {
    renderExplorer({
      tree: treeWithDirectoryOnlyDb,
      activeFileId: undefined,
      dirtyFileIds: new Set(),
      initialExpandedIds: ['dir-db'],
    });

    await waitFor(() => {
      expect(screen.getByText('事项管理')).toBeInTheDocument();
    });
    expect(screen.getByText('事项管理元数据')).toBeInTheDocument();
  });

  it('passes db node metadata through onOpenFile', async () => {
    const { onOpenFile } = renderExplorer({
      tree: treeWithDb,
      activeFileId: undefined,
      dirtyFileIds: new Set(),
    });

    fireEvent.click(await screen.findByText('本地 PostgreSQL'));

    expect(onOpenFile).toHaveBeenCalledWith(
      'db-1',
      expect.objectContaining({ fileId: 'db-1', docType: 'tableDesign' }),
    );
  });

  it('offers normal file actions for database design documents', async () => {
    render(
      <FileExplorer
        tree={treeWithDb}
        activeFileId={undefined}
        dirtyFileIds={new Set()}
        onOpenFile={vi.fn()}
        onCreateFile={vi.fn()}
        onCreateDirectory={vi.fn()}
        onDeleteNode={vi.fn()}
        onRenameNode={vi.fn()}
        onRefresh={vi.fn()}
      />,
    );

    fireEvent.contextMenu(getNodeRow('db-1'));

    // 设计文件操作只作用于文件；数据库连接在独立入口管理。
    expect(screen.getByText('新建文件夹')).toBeInTheDocument();
    expect(screen.getByText('重命名')).toBeInTheDocument();
    expect(screen.getByText('删除')).toBeInTheDocument();
    expect(screen.queryByText('编辑连接信息')).not.toBeInTheDocument();
  });

  it('deletes and moves database design files through the ordinary file lifecycle', async () => {
    const onDeleteNode = vi.fn();
    const onDeleteNodes = vi.fn();
    const confirmDelete = vi.fn(() => true);
    render(
      <FileExplorer
        tree={treeWithDb}
        activeFileId={undefined}
        dirtyFileIds={new Set()}
        initialExpandedIds={['dir-1']}
        onOpenFile={vi.fn()}
        onCreateFile={vi.fn()}
        onCreateDirectory={vi.fn()}
        onDeleteNode={onDeleteNode}
        onDeleteNodes={onDeleteNodes}
        onRenameNode={vi.fn()}
        onRefresh={vi.fn()}
        onMoveNode={vi.fn()}
        confirmDelete={confirmDelete}
      />,
    );
    const treeContainer = (await screen.findByText('本地 PostgreSQL')).closest('[tabindex="0"]');
    expect(treeContainer).not.toBeNull();

    // 数据库设计文档和其他文件一样支持移动。
    expect(getNodeRow('file-1').getAttribute('draggable')).toBe('true');
    expect(getNodeRow('db-1').getAttribute('draggable')).toBe('true');

    fireEvent.click(screen.getByText('本地 PostgreSQL'));
    await waitFor(() => {
      expectSelected('db-1');
    });
    fireEvent.keyDown(treeContainer as Element, { key: 'Delete' });

    await waitFor(() => {
      expect(getNodeRow('db-1')).toBeInTheDocument();
    });
    expect(confirmDelete).toHaveBeenCalled();
    expect(onDeleteNodes).toHaveBeenCalledWith(['db-1']);
  });

  it('does not show project package import and export actions in the file tree toolbar', async () => {
    renderExplorer();

    await waitFor(() => {
      expect(screen.getByText('home')).toBeInTheDocument();
    });
    expect(screen.queryByLabelText('导入项目包')).not.toBeInTheDocument();
    expect(screen.queryByLabelText('导出项目包')).not.toBeInTheDocument();
    expect(document.querySelector('input[accept=".zip,application/zip"]')).toBeNull();
  });

  it('auto-expands ancestors for the active file', async () => {
    render(
      <FileExplorer
        tree={tree}
        activeFileId="file-1"
        dirtyFileIds={new Set(['file-1'])}
        onOpenFile={vi.fn()}
        onCreateFile={vi.fn()}
        onCreateDirectory={vi.fn()}
        onDeleteNode={vi.fn()}
        onRenameNode={vi.fn()}
        onRefresh={vi.fn()}
      />,
    );

    await waitFor(() => {
      expect(screen.getByText('home')).toBeInTheDocument();
    });
  });

  it('scrolls the focused file into view even when it is not active', async () => {
    render(
      <FileExplorer
        tree={tree}
        activeFileId={undefined}
        dirtyFileIds={new Set()}
        initialExpandedIds={['dir-1']}
        initialFocusedId="file-1"
        onOpenFile={vi.fn()}
        onCreateFile={vi.fn()}
        onCreateDirectory={vi.fn()}
        onDeleteNode={vi.fn()}
        onRenameNode={vi.fn()}
        onRefresh={vi.fn()}
      />,
    );

    await waitFor(() => {
      expect(Element.prototype.scrollIntoView).toHaveBeenCalledWith({ block: 'nearest' });
    });
  });

  it('reports focused node changes', async () => {
    const onFocusedIdChange = vi.fn();

    render(
      <FileExplorer
        tree={tree}
        activeFileId="file-1"
        dirtyFileIds={new Set(['file-1'])}
        statusText="未保存"
        onFocusedIdChange={onFocusedIdChange}
        onOpenFile={vi.fn()}
        onCreateFile={vi.fn()}
        onCreateDirectory={vi.fn()}
        onDeleteNode={vi.fn()}
        onRenameNode={vi.fn()}
        onRefresh={vi.fn()}
      />,
    );

    fireEvent.click(await screen.findByText('home'));
    await waitFor(() => {
      expect(onFocusedIdChange).toHaveBeenLastCalledWith('file-1');
    });
  });

  it('renders saving files with a pending indicator instead of the dirty dot', async () => {
    render(
      <FileExplorer
        tree={tree}
        activeFileId="file-1"
        dirtyFileIds={new Set(['file-1'])}
        savingFileIds={new Set(['file-1'])}
        onOpenFile={vi.fn()}
        onCreateFile={vi.fn()}
        onCreateDirectory={vi.fn()}
        onDeleteNode={vi.fn()}
        onRenameNode={vi.fn()}
        onRefresh={vi.fn()}
      />,
    );

    expect(await screen.findByTestId('file-explorer-saving-indicator')).toBeInTheDocument();
    expect(screen.queryByTitle('未保存')).not.toBeInTheDocument();
  });

  it('keeps descendant dirty and host status indicators on a collapsed folder', async () => {
    renderExplorer({
      dirtyFileIds: new Set(['file-1']),
      renderNodeMeta: (node) =>
        node.type === 'directory' ? <span title="待发布更新">●</span> : null,
    });
    const folder = screen.getByText('pages').closest('[data-node-id]')!;
    expect(await within(folder as HTMLElement).findByTitle('未保存')).toBeInTheDocument();
    expect(within(folder as HTMLElement).getByTitle('待发布更新')).toBeInTheDocument();
    fireEvent.click(screen.getByText('pages'));
    await waitFor(() => expect(screen.queryByText('home')).not.toBeInTheDocument());
    expect(within(folder as HTMLElement).getByTitle('未保存')).toBeInTheDocument();
    expect(within(folder as HTMLElement).getByTitle('待发布更新')).toBeInTheDocument();
  });

  it('opens the new-file type dropdown from the toolbar', async () => {
    renderExplorer();

    fireEvent.click(screen.getByRole('button', { name: '新建文件' }));

    await waitFor(() => {
      expect(screen.getByText('页面')).toBeInTheDocument();
      expect(screen.getByText('API')).toBeInTheDocument();
      expect(screen.getByText('流程')).toBeInTheDocument();
    });
    expect(screen.getByText('React 页面')).toBeInTheDocument();
    expect(screen.getByText('React 模块')).toBeInTheDocument();
    expect(screen.getByText('移动页面')).toBeInTheDocument();
    expect(screen.getByText('模型')).toBeInTheDocument();
    expect(screen.getByText('表结构')).toBeInTheDocument();
    expect(screen.getByText('需求')).toBeInTheDocument();
    expect(screen.getByText('计划')).toBeInTheDocument();
    expect(screen.queryByText('字典')).not.toBeInTheDocument();
    expect(screen.queryByText('数据表')).not.toBeInTheDocument();
    expect(screen.queryByText('文档')).not.toBeInTheDocument();
  });

  it('shows only a tooltip on manifest sync hover or focus and loads the menu on click', async () => {
    const onInspectSharedFileTree = vi.fn(async () => sharedFileTreeInspection);
    const onRefreshWorkspaceSync = vi.fn(async () => undefined);
    const onSyncSharedFileTree = vi.fn(async () => undefined);
    renderExplorer({
      onInspectSharedFileTree,
      onRefreshWorkspaceSync,
      onSyncSharedFileTree,
    });
    const trigger = screen.getByRole('button', { name: '同步 Manifest' });

    fireEvent.mouseEnter(trigger);
    expect(screen.getByRole('tooltip')).toHaveTextContent('同步 Manifest');
    expect(screen.queryByText('合并同步')).not.toBeInTheDocument();
    expect(onInspectSharedFileTree).not.toHaveBeenCalled();
    expect(onRefreshWorkspaceSync).not.toHaveBeenCalled();

    fireEvent.mouseLeave(trigger);
    fireEvent.focus(trigger);
    expect(screen.getByRole('tooltip')).toHaveTextContent('同步 Manifest');
    expect(screen.queryByText('合并同步')).not.toBeInTheDocument();
    expect(onInspectSharedFileTree).not.toHaveBeenCalled();
    expect(onRefreshWorkspaceSync).not.toHaveBeenCalled();

    fireEvent.click(trigger);
    expect(await screen.findByText('合并同步')).toBeInTheDocument();
    expect(onInspectSharedFileTree).toHaveBeenCalledTimes(1);
    expect(onRefreshWorkspaceSync).toHaveBeenCalledTimes(1);
    expect(onSyncSharedFileTree).not.toHaveBeenCalled();
  });

  it('keeps the manifest sync menu open on pointer leave and toggles it closed on trigger click', async () => {
    const onRefreshWorkspaceSync = vi.fn(async () => undefined);
    renderExplorer({
      onRefreshWorkspaceSync,
      onSyncSharedFileTree: vi.fn(async () => undefined),
    });
    const trigger = screen.getByRole('button', { name: '同步 Manifest' });

    fireEvent.click(trigger);
    const mergeItem = await screen.findByText('合并同步');
    const menu = mergeItem.closest('button')!.parentElement!;
    fireEvent.mouseLeave(trigger);
    fireEvent.mouseEnter(menu);
    fireEvent.mouseLeave(menu);
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 250));
    });
    expect(screen.getByText('合并同步')).toBeInTheDocument();

    // Browser clicks send mousedown before click. The outside-click handler must
    // not close the menu first and let the trigger click reopen it.
    fireEvent.mouseDown(trigger);
    fireEvent.mouseUp(trigger);
    fireEvent.click(trigger);
    expect(screen.queryByText('合并同步')).not.toBeInTheDocument();
    expect(onRefreshWorkspaceSync).toHaveBeenCalledTimes(1);

    fireEvent.click(trigger);
    expect(await screen.findByText('合并同步')).toBeInTheDocument();
    expect(onRefreshWorkspaceSync).toHaveBeenCalledTimes(2);
  });

  it('closes the manifest sync menu on outside click or Escape without syncing', async () => {
    const onSyncSharedFileTree = vi.fn(async () => undefined);
    renderExplorer({ onSyncSharedFileTree });
    const trigger = screen.getByRole('button', { name: '同步 Manifest' });

    fireEvent.click(trigger);
    await screen.findByText('合并同步');
    await act(async () => {
      await new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));
    });
    fireEvent.mouseDown(document.body);
    expect(screen.queryByText('合并同步')).not.toBeInTheDocument();

    fireEvent.click(trigger);
    await screen.findByText('合并同步');
    fireEvent.keyDown(trigger, { key: 'Escape' });
    expect(screen.queryByText('合并同步')).not.toBeInTheDocument();
    expect(onSyncSharedFileTree).not.toHaveBeenCalled();
  });

  it('opens manifest sync dropdown on click and calls the selected mode', async () => {
    const onSyncSharedFileTree = vi.fn(async () => undefined);
    const onInspectSharedFileTree = vi.fn(async () => sharedFileTreeInspection);
    renderExplorer({ onInspectSharedFileTree, onSyncSharedFileTree });

    fireEvent.click(screen.getByRole('button', { name: '同步 Manifest' }));
    fireEvent.click(await screen.findByText('合并同步'));

    await waitFor(() => {
      expect(onInspectSharedFileTree).toHaveBeenCalledTimes(1);
      expect(onSyncSharedFileTree).toHaveBeenCalledWith('merge');
    });
    await waitFor(() => {
      expect(screen.getByRole('button', { name: '同步 Manifest' })).not.toBeDisabled();
    });

    fireEvent.click(screen.getByRole('button', { name: '同步 Manifest' }));
    fireEvent.click(await screen.findByText('从 Manifest 同步'));
    await waitFor(() => {
      expect(onSyncSharedFileTree).toHaveBeenNthCalledWith(2, 'pullManifest');
      expect(screen.getByRole('button', { name: '同步 Manifest' })).not.toBeDisabled();
    });
    fireEvent.click(screen.getByRole('button', { name: '同步 Manifest' }));
    fireEvent.click(await screen.findByText('同步到 Manifest'));

    await waitFor(() => {
      expect(onSyncSharedFileTree).toHaveBeenNthCalledWith(3, 'pushLocal');
    });
  });

  it('shows VFS and Manifest differences in the sync dropdown', async () => {
    const onInspectSharedFileTree = vi.fn(async () => sharedFileTreeInspection);
    renderExplorer({
      sharedFileTreeInspection,
      onInspectSharedFileTree,
      onSyncSharedFileTree: vi.fn(async () => undefined),
    });

    fireEvent.click(screen.getByRole('button', { name: '同步 Manifest' }));

    expect(await screen.findByText('VFS / Manifest 差异')).toBeInTheDocument();
    expect(screen.getByText('共 5 项')).toBeInTheDocument();
    expect(screen.getByText('VFS 独有')).toBeInTheDocument();
    expect(screen.getByText('Manifest 独有')).toBeInTheDocument();
    expect(screen.getByText('元数据不同')).toBeInTheDocument();
    expect(screen.getByText('跳过本地草稿')).toBeInTheDocument();
    expect(screen.getByText('删除记录')).toBeInTheDocument();
    expect(screen.getByText('本地页面')).toBeInTheDocument();
    expect(screen.getByText('远端页面')).toBeInTheDocument();
    expect(screen.getByText('本地改名')).toBeInTheDocument();
    expect(onInspectSharedFileTree).toHaveBeenCalledTimes(1);
  });

  it('does not show manifest sync action when unsupported', async () => {
    renderExplorer();

    await waitFor(() => {
      expect(screen.getByText('home')).toBeInTheDocument();
    });
    expect(screen.queryByRole('button', { name: '同步 Manifest' })).not.toBeInTheDocument();
  });

  it('从云齿轮打开找回面板，检查失败不影响现有同步菜单', async () => {
    const inspect = vi.fn().mockRejectedValue(new Error('后台版本不支持'));
    renderExplorer({
      recoveryWorkspaceId: 'app',
      onSyncSharedFileTree: vi.fn(),
      onInspectRemoteFiles: inspect,
    });
    fireEvent.click(screen.getByRole('button', { name: '同步 Manifest' }));
    fireEvent.click(await screen.findByText('检查目录与后台一致性'));
    expect(await screen.findByRole('dialog', { name: '检查目录与后台一致性' })).toBeInTheDocument();
    await waitFor(() => expect(screen.getByRole('alert')).toHaveTextContent('后台版本不支持'));
    fireEvent.click(screen.getByRole('button', { name: '关闭一致性检查' }));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: '同步 Manifest' }));
    expect(await screen.findByText('合并同步')).toBeInTheDocument();
  });

  it.each([
    ['op-1', 1],
    ['another-operation', 2],
  ] as const)(
    'shows a failed-operation error once without hiding independent blockers: %s',
    async (blockedId, count) => {
      const retry = vi.fn(async () => undefined);
      const error = '表结构目录的文档类型缺失';
      renderExplorer({
        onSyncSharedFileTree: vi.fn(),
        onRefreshWorkspaceSync: vi.fn(async () => undefined),
        onRetrySyncOperation: retry,
        onDiscardSyncOperation: vi.fn(async () => undefined),
        workspaceSyncDetails: {
          summary: {
            mode: 'v2',
            pending: 0,
            syncing: 0,
            failed: 1,
            conflicts: 0,
            online: true,
            blocked: { code: 'FAILED', operationId: blockedId, message: error },
            lastError: error,
          },
          operations: [
            {
              id: 'op-1',
              aggregateIds: ['file-1'],
              state: 'failed',
              attempts: 1,
              nextAttemptAt: 0,
              createdAt: 1,
              updatedAt: 1,
              lastError: error,
            },
          ],
          conflicts: [],
        },
      });
      fireEvent.click(screen.getByRole('button', { name: '同步 Manifest' }));
      expect(await screen.findAllByText(error)).toHaveLength(count);
      expect(screen.getByRole('button', { name: '放弃' })).toBeInTheDocument();
      fireEvent.click(screen.getByRole('button', { name: '重试' }));
      await waitFor(() => expect(retry).toHaveBeenCalledWith('op-1'));
    },
  );

  it.each([
    {
      name: 'same file issue',
      fileIds: ['file-1'],
      code: 'LOCAL_METADATA_INVALID',
      message: '文件类型损坏',
      hidden: true,
    },
    {
      name: 'different file',
      fileIds: ['file-2'],
      code: 'LOCAL_METADATA_INVALID',
      message: '文件类型损坏',
      hidden: false,
    },
    {
      name: 'different code',
      fileIds: ['file-1'],
      code: 'OTHER_BLOCKER',
      message: '文件类型损坏',
      hidden: false,
    },
    {
      name: 'different message',
      fileIds: ['file-1'],
      code: 'LOCAL_METADATA_INVALID',
      message: '另一个阻塞原因',
      hidden: false,
    },
    {
      name: 'only some blocked files displayed',
      fileIds: ['file-1', 'file-2'],
      code: 'LOCAL_METADATA_INVALID',
      message: '文件类型损坏',
      hidden: false,
    },
  ])(
    'deduplicates only the fully represented blocker: $name',
    async ({ fileIds, code, message, hidden }) => {
      const openRecovery = vi.fn();
      renderExplorer({
        onSyncSharedFileTree: vi.fn(),
        onOpenSyncRecovery: openRecovery,
        workspaceSyncDetails: {
          summary: {
            mode: 'v2',
            pending: 0,
            syncing: 0,
            failed: 0,
            conflicts: 0,
            online: true,
            recoveryRequired: 1,
            blocked: { fileIds, code, message },
          },
          operations: [],
          conflicts: [],
          fileIssues: [
            {
              fileId: 'file-1',
              code: 'LOCAL_METADATA_INVALID',
              message: '文件类型损坏',
              localContentAvailable: true,
              remoteIdentityKnown: true,
            },
          ],
        },
      });
      fireEvent.click(screen.getByRole('button', { name: '同步 Manifest' }));
      expect(await screen.findAllByText('文件类型损坏')).toHaveLength(
        !hidden && message === '文件类型损坏' ? 2 : 1,
      );
      if (hidden) expect(screen.queryByRole('alert')).not.toBeInTheDocument();
      else expect(screen.getByRole('alert')).toHaveTextContent(message);
      fireEvent.click(screen.getByRole('button', { name: '处理 home 的同步问题' }));
      expect(openRecovery).toHaveBeenLastCalledWith('file-1');
    },
  );

  it('shows actionable orphan issues when queue and conflict counts are zero', async () => {
    const openRecovery = vi.fn();
    renderExplorer({
      onSyncSharedFileTree: vi.fn(),
      onRefreshWorkspaceSync: vi.fn(async () => undefined),
      onOpenSyncRecovery: openRecovery,
      workspaceSyncDetails: {
        summary: {
          mode: 'v2',
          revision: '7',
          pending: 0,
          syncing: 0,
          failed: 0,
          conflicts: 0,
          online: true,
          recoveryRequired: 10,
        },
        operations: [],
        conflicts: [],
        fileIssues: [
          {
            fileId: 'file-1',
            code: 'LOCAL_CONTENT_MISSING',
            message: '本地没有可用正文，请从远端恢复',
            localContentAvailable: false,
            remoteIdentityKnown: true,
          },
        ],
      },
    });
    fireEvent.click(screen.getByRole('button', { name: '同步 Manifest' }));
    expect(await screen.findByText('需处理文件 10')).toBeInTheDocument();
    expect(screen.getByText('本地没有可用正文，请从远端恢复')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: '处理 home 的同步问题' }));
    expect(openRecovery).toHaveBeenLastCalledWith('file-1');
    fireEvent.click(screen.getByRole('button', { name: '同步 Manifest' }));
    fireEvent.click(await screen.findByRole('button', { name: '同步问题与本机备份' }));
    expect(openRecovery).toHaveBeenLastCalledWith();
  });

  it('keeps local backup history reachable when there are no synchronization issues', async () => {
    const openRecovery = vi.fn();
    renderExplorer({
      onSyncSharedFileTree: vi.fn(),
      onOpenSyncRecovery: openRecovery,
      workspaceSyncDetails: {
        summary: {
          mode: 'v2',
          revision: '7',
          pending: 0,
          syncing: 0,
          failed: 0,
          conflicts: 0,
          recoveryRequired: 0,
          online: true,
        },
        operations: [],
        conflicts: [],
      },
    });
    fireEvent.click(screen.getByRole('button', { name: '同步 Manifest' }));
    expect(await screen.findByText('需处理文件 0')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: '同步问题与本机备份' }));
    expect(openRecovery).toHaveBeenCalledWith();
  });

  it('alias冲突仅允许查看只读副本，不能通过保留本地或接受远端覆盖版本', async () => {
    const onRead = vi.fn().mockResolvedValue({ draft: '保留的修改' });
    renderExplorer({
      recoveryWorkspaceId: 'app',
      onSyncSharedFileTree: vi.fn(),
      onRefreshWorkspaceSync: vi.fn(async () => undefined),
      onReadLocalConflictFile: onRead,
      onResolveWorkspaceConflict: vi.fn(),
      workspaceSyncDetails: {
        summary: { pending: 0, syncing: 0, failed: 0, conflicts: 1, online: true },
        operations: [],
        files: [],
        conflicts: [
          {
            id: 'metadata-alias:local',
            projectId: 'app',
            fileId: 'local',
            operationId: '',
            reason: '保留本地副本',
            createdAt: 1,
            localContentMissing: false,
          },
        ],
      } as never,
    });
    fireEvent.click(screen.getByRole('button', { name: '同步 Manifest' }));
    expect(await screen.findByRole('button', { name: '查看本地副本' })).toBeEnabled();
    expect(screen.queryByRole('button', { name: '保留本地' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: '接受远端' })).not.toBeInTheDocument();
    expect(onRead).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: '查看本地副本' }));
    const content = await screen.findByRole('textbox', { name: '本地冲突副本（只读）' });
    expect(content).toHaveAttribute('readonly');
    expect(content).toHaveValue(JSON.stringify({ draft: '保留的修改' }, null, 2));
    expect(onRead).toHaveBeenCalledExactlyOnceWith('metadata-alias:local');
  });

  it('空alias副本提供清理提示操作，不使用覆盖正文确认并阻止重复点击', async () => {
    let finish!: () => void;
    const onResolve = vi.fn(
      () =>
        new Promise<void>((resolve) => {
          finish = resolve;
        }),
    );
    const confirmDelete = vi.fn(async () => true);
    const refresh = vi.fn(async () => undefined);
    renderExplorer({
      recoveryWorkspaceId: 'app',
      onSyncSharedFileTree: vi.fn(),
      onRefreshWorkspaceSync: refresh,
      onReadLocalConflictFile: vi.fn(),
      onResolveWorkspaceConflict: onResolve,
      confirmDelete,
      workspaceSyncDetails: {
        summary: { pending: 0, syncing: 0, failed: 0, conflicts: 1, online: true },
        operations: [],
        files: [],
        conflicts: [
          {
            id: 'metadata-alias:old-empty',
            projectId: 'app',
            fileId: 'old-empty',
            operationId: '',
            reason: '旧目录记录 PLAN 没有本地正文',
            createdAt: 1,
            localContentMissing: true,
          },
        ],
      } as never,
    });
    fireEvent.click(screen.getByRole('button', { name: '同步 Manifest' }));
    const cleanup = await screen.findByRole('button', { name: '清理空副本提示' });
    expect(cleanup).toBeEnabled();
    expect(
      screen.getByText('本地旧副本已无正文。清理会核对后台文件并移除提示，不修改正文。'),
    ).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: '查看本地副本' })).not.toBeInTheDocument();
    expect(screen.getByText('旧目录记录 PLAN 没有本地正文')).toBeInTheDocument();
    fireEvent.click(cleanup);
    fireEvent.click(cleanup);
    expect(onResolve).toHaveBeenCalledExactlyOnceWith('metadata-alias:old-empty', 'accept-remote');
    expect(cleanup).toBeDisabled();
    expect(confirmDelete).not.toHaveBeenCalled();
    await act(async () => finish());
    await waitFor(() => expect(cleanup).toBeEnabled());
    expect(refresh).toHaveBeenCalledTimes(2);
  });

  it('disables manifest sync action while sync is running', async () => {
    let finishSync!: () => void;
    const onSyncSharedFileTree = vi.fn(
      () =>
        new Promise<void>((resolve) => {
          finishSync = resolve;
        }),
    );
    renderExplorer({ onSyncSharedFileTree });

    fireEvent.click(screen.getByRole('button', { name: '同步 Manifest' }));
    fireEvent.click(await screen.findByText('合并同步'));

    await waitFor(() => {
      expect(screen.getByRole('button', { name: '同步 Manifest' })).toBeDisabled();
    });

    finishSync();

    await waitFor(() => {
      expect(screen.getByRole('button', { name: '同步 Manifest' })).not.toBeDisabled();
    });
  });

  it('文件过滤菜单按类型注册表提供全部筛选项与图标', async () => {
    renderExplorer();

    fireEvent.click(screen.getByRole('button', { name: '视图过滤' }));

    await waitFor(() => {
      expect(screen.getByText('全部')).toBeInTheDocument();
    });
    for (const label of [
      '页面',
      'React 页面',
      'React 模块',
      '移动页面',
      'API',
      '流程',
      '模型',
      '表结构',
      '需求',
      '计划',
    ]) {
      const item = screen.getByText(label).closest('button');
      expect(item, `过滤菜单缺少「${label}」`).not.toBeNull();
      expect(item!.querySelector('svg'), `「${label}」缺少图标`).not.toBeNull();
    }
  });

  it('可从新建文件菜单创建流程', async () => {
    const { onCreateFile } = renderExplorer();

    fireEvent.click(screen.getByRole('button', { name: '新建文件' }));
    fireEvent.click(await screen.findByText('流程'));

    const input = await screen.findByRole('textbox');
    fireEvent.change(input, { target: { value: '审批流程' } });
    fireEvent.keyDown(input, { key: 'Enter' });

    expect(onCreateFile).toHaveBeenCalledWith(null, '审批流程', 'flow', undefined);
  });

  it('新建文件菜单包含需求与计划，创建计划文档携带 docType', async () => {
    const { onCreateFile } = renderExplorer();

    fireEvent.click(screen.getByRole('button', { name: '新建文件' }));
    const planItem = await screen.findByText('计划');
    expect(screen.getByText('需求')).toBeInTheDocument();
    fireEvent.click(planItem);

    const input = await screen.findByRole('textbox');
    fireEvent.change(input, { target: { value: '迭代计划' } });
    fireEvent.keyDown(input, { key: 'Enter' });

    expect(onCreateFile).toHaveBeenCalledWith(null, '迭代计划', 'plan', undefined);
  });

  it('新建需求仍携带 requirement docType，正文用途不改变存储类型', async () => {
    const { onCreateFile } = renderExplorer();

    fireEvent.click(screen.getByRole('button', { name: '新建文件' }));
    fireEvent.click(await screen.findByText('需求'));

    const input = await screen.findByRole('textbox');
    fireEvent.change(input, { target: { value: '需求说明' } });
    fireEvent.keyDown(input, { key: 'Enter' });

    expect(onCreateFile).toHaveBeenCalledWith(null, '需求说明', 'requirement', undefined);
  });

  it('新建文件菜单不提供数据库入口（数据库节点只读）', async () => {
    renderExplorer();

    fireEvent.click(screen.getByRole('button', { name: '新建文件' }));

    await waitFor(() => {
      expect(screen.getByText('页面')).toBeInTheDocument();
    });
    expect(screen.queryByText('数据库')).not.toBeInTheDocument();
  });

  it('按计划和需求的唯一 docType 分别过滤', async () => {
    renderExplorer({
      tree: mdDocTypeTree,
      activeFileId: undefined,
      dirtyFileIds: new Set(),
    });

    fireEvent.click(screen.getByRole('button', { name: '视图过滤' }));
    fireEvent.click(await screen.findByText('计划'));

    await waitFor(() => {
      expect(screen.getByTitle('当前过滤：计划')).toBeInTheDocument();
    });
    expect(document.querySelector('[data-node-id="md-plan"]')).not.toBeNull();
    expect(document.querySelector('[data-node-id="md-req"]')).toBeNull();
    expect(document.querySelector('[data-node-id="md-legacy"]')).toBeNull();
    expect(document.querySelector('[data-node-id="page-x"]')).toBeNull();

    fireEvent.click(screen.getByRole('button', { name: '视图过滤' }));
    fireEvent.click(await screen.findByText('需求'));

    await waitFor(() => {
      expect(screen.getByTitle('当前过滤：需求')).toBeInTheDocument();
    });
    expect(document.querySelector('[data-node-id="md-req"]')).not.toBeNull();
    expect(document.querySelector('[data-node-id="md-legacy"]')).not.toBeNull();
    expect(document.querySelector('[data-node-id="md-plan"]')).toBeNull();
    expect(document.querySelector('[data-node-id="page-x"]')).toBeNull();
  });

  it('模型创建携带独立的作用域选择，保留文件目录参数', async () => {
    const { onCreateFile } = renderExplorer();
    fireEvent.click(screen.getByRole('button', { name: '新建文件' }));
    fireEvent.click(await screen.findByText('模型'));
    const inputs = await screen.findAllByRole('textbox');
    fireEvent.change(inputs[0]!, { target: { value: '订单模型' } });
    fireEvent.change(screen.getByLabelText('模型作用域模块'), { target: { value: 'sales' } });
    fireEvent.click(screen.getByRole('button', { name: '创建模型' }));
    expect(onCreateFile).toHaveBeenCalledWith(null, '订单模型', 'ontology', {
      scope: { moduleId: 'sales' },
    });
  });

  it('离线手填模块 ID 超过16字符时阻止按钮和回车提交', async () => {
    const { onCreateFile } = renderExplorer();
    fireEvent.click(screen.getByRole('button', { name: '新建文件' }));
    fireEvent.click(await screen.findByText('模型'));
    const inputs = await screen.findAllByRole('textbox');
    fireEvent.change(inputs[0]!, { target: { value: '测试模型' } });
    const moduleInput = screen.getByLabelText('模型作用域模块');
    expect(moduleInput).toHaveAttribute('maxLength', '16');
    fireEvent.change(moduleInput, { target: { value: 'M'.repeat(17) } });
    expect(screen.getByRole('alert')).toHaveTextContent('16');
    expect(screen.getByRole('button', { name: '创建模型' })).toBeDisabled();
    fireEvent.keyDown(inputs[0]!, { key: 'Enter' });
    expect(onCreateFile).not.toHaveBeenCalled();
    fireEvent.change(moduleInput, { target: { value: 'M'.repeat(16) } });
    fireEvent.click(screen.getByRole('button', { name: '创建模型' }));
    expect(onCreateFile).toHaveBeenCalledExactlyOnceWith(null, '测试模型', 'ontology', {
      scope: { moduleId: 'M'.repeat(16) },
    });
  });

  it('在线模型按名称选择当前应用模块，目录不决定模块', async () => {
    const request = vi.fn().mockResolvedValue([
      { applicationId: 'app', moduleId: 'app_common', moduleName: '通用模块', moduleType: 'C' },
      { applicationId: 'app', moduleId: 'sales', moduleName: '销售业务' },
      { applicationId: 'other', moduleId: 'foreign', moduleName: '外部模块' },
    ]);
    const { onCreateFile } = renderExplorer({ modelBackend: { applicationId: 'app', request } });
    expect(request).not.toHaveBeenCalled();
    fireEvent.contextMenu(getNodeRow('dir-1'));
    fireEvent.mouseEnter(screen.getByText('新建文件'));
    fireEvent.click(await screen.findByText('模型'));
    await screen.findByRole('option', { name: '销售业务' });
    expect(request).toHaveBeenCalledExactlyOnceWith('/app/module/list/app');
    expect(screen.queryByRole('option', { name: '外部模块' })).not.toBeInTheDocument();
    expect(screen.getByLabelText('模型作用域模块')).toHaveValue('app_common');
    fireEvent.change(screen.getByRole('textbox'), { target: { value: '订单模型' } });
    fireEvent.change(screen.getByLabelText('模型作用域模块'), { target: { value: 'sales' } });
    fireEvent.click(screen.getByRole('button', { name: '创建模型' }));
    expect(onCreateFile).toHaveBeenCalledWith('dir-1', '订单模型', 'ontology', {
      scope: { moduleId: 'sales' },
    });
  });

  it('模块加载失败不得通过回车或默认作用域创建，重试可恢复', async () => {
    const request = vi
      .fn()
      .mockRejectedValueOnce(new Error('无模块读取权限'))
      .mockResolvedValueOnce([
        { applicationId: 'app', moduleId: 'app_common', moduleName: '通用模块', moduleType: 'C' },
      ]);
    const { onCreateFile } = renderExplorer({ modelBackend: { applicationId: 'app', request } });
    fireEvent.click(screen.getByRole('button', { name: '新建文件' }));
    fireEvent.click(await screen.findByText('模型'));
    fireEvent.change(screen.getByRole('textbox'), { target: { value: '测试模型' } });
    fireEvent.keyDown(screen.getByRole('textbox'), { key: 'Enter' });
    await screen.findByRole('alert');
    expect(screen.getByRole('button', { name: '创建模型' })).toBeDisabled();
    fireEvent.keyDown(screen.getByRole('textbox'), { key: 'Enter' });
    expect(onCreateFile).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: '重试' }));
    await screen.findByRole('option', { name: '通用模块' });
    fireEvent.click(screen.getByRole('button', { name: '创建模型' }));
    expect(onCreateFile).toHaveBeenCalledExactlyOnceWith(null, '测试模型', 'ontology', {
      scope: { moduleId: 'app_common' },
    });
  });

  it('无通用模块时要求明确选择，取消后延迟响应不重新打开创建框', async () => {
    let finish: (value: unknown) => void = () => undefined;
    const request = vi
      .fn()
      .mockResolvedValueOnce([{ applicationId: 'app', moduleId: 'sales', moduleName: '销售业务' }])
      .mockImplementationOnce(
        () =>
          new Promise((resolve) => {
            finish = resolve;
          }),
      );
    const { onCreateFile } = renderExplorer({ modelBackend: { applicationId: 'app', request } });
    fireEvent.click(screen.getByRole('button', { name: '新建文件' }));
    fireEvent.click(await screen.findByText('模型'));
    await screen.findByRole('option', { name: '销售业务' });
    expect(screen.getByRole('button', { name: '创建模型' })).toBeDisabled();
    fireEvent.click(screen.getByRole('button', { name: '取消' }));
    fireEvent.click(screen.getByRole('button', { name: '新建文件' }));
    fireEvent.click(await screen.findByText('模型'));
    fireEvent.click(screen.getByRole('button', { name: '取消' }));
    await act(async () => {
      finish([{ applicationId: 'app', moduleId: 'app_common', moduleName: '通用模块' }]);
    });
    expect(screen.queryByLabelText('模型作用域模块')).not.toBeInTheDocument();
    expect(onCreateFile).not.toHaveBeenCalled();
  });

  it.each(['native-current-common', 'existing-common-identity'])(
    '在线模型默认使用后台唯一通用模块身份 %s',
    async (commonModuleId) => {
      const request = vi.fn().mockResolvedValue([
        {
          applicationId: 'other',
          moduleId: 'foreign-common',
          moduleName: '外部通用模块',
          moduleType: 'C',
        },
        { applicationId: 'app', moduleId: commonModuleId, moduleName: '通用模块', moduleType: 'C' },
      ]);
      const { onCreateFile } = renderExplorer({ modelBackend: { applicationId: 'app', request } });
      fireEvent.click(screen.getByRole('button', { name: '新建文件' }));
      fireEvent.click(await screen.findByText('模型'));
      await screen.findByRole('option', { name: '通用模块' });
      expect(screen.getByLabelText('模型作用域模块')).toHaveValue(commonModuleId);
      expect(screen.queryByRole('option', { name: '外部通用模块' })).not.toBeInTheDocument();
      fireEvent.change(screen.getByRole('textbox'), { target: { value: '测试模型' } });
      fireEvent.click(screen.getByRole('button', { name: '创建模型' }));
      expect(onCreateFile).toHaveBeenCalledExactlyOnceWith(null, '测试模型', 'ontology', {
        scope: { moduleId: commonModuleId },
      });
    },
  );

  it('通用模块身份不唯一时阻止默认创建', async () => {
    const request = vi.fn().mockResolvedValue([
      { applicationId: 'app', moduleId: 'common-one', moduleName: '通用一', moduleType: 'C' },
      { applicationId: 'app', moduleId: 'common-two', moduleName: '通用二', moduleType: 'C' },
    ]);
    const { onCreateFile } = renderExplorer({ modelBackend: { applicationId: 'app', request } });
    fireEvent.click(screen.getByRole('button', { name: '新建文件' }));
    fireEvent.click(await screen.findByText('模型'));
    await screen.findByRole('alert');
    expect(screen.getByRole('button', { name: '创建模型' })).toBeDisabled();
    expect(onCreateFile).not.toHaveBeenCalled();
  });

  it('可按流程筛选文件树并保留包含流程的目录', async () => {
    renderExplorer({
      tree: mixedTree,
      activeFileId: undefined,
      initialExpandedIds: ['dir-1', 'flow-only'],
    });

    fireEvent.click(screen.getByRole('button', { name: '视图过滤' }));
    const flowOptions = screen.getAllByText('流程');
    fireEvent.click(flowOptions[flowOptions.length - 1]!);

    await waitFor(() => {
      expect(screen.getByTitle('当前过滤：流程')).toBeInTheDocument();
      expect(getNodeRow('flow-1')).toBeInTheDocument();
      expect(getNodeRow('flow-2')).toBeInTheDocument();
      expect(document.querySelector('[data-node-id="api-1"]')).toBeNull();
      expect(document.querySelector('[data-node-id="page-1"]')).toBeNull();
    });
  });

  it('closes the new-file type dropdown on outside click', async () => {
    renderExplorer();

    fireEvent.click(screen.getByRole('button', { name: '新建文件' }));

    await screen.findByText('页面');
    await new Promise((resolve) => setTimeout(resolve, 20));
    fireEvent.mouseDown(document.body);

    await waitFor(() => {
      expect(screen.queryByText('页面')).not.toBeInTheDocument();
    });
  });

  it('starts file creation after selecting a file type from the dropdown', async () => {
    renderExplorer();

    fireEvent.click(screen.getByRole('button', { name: '新建文件' }));
    fireEvent.click(await screen.findByText('页面'));

    await waitFor(() => {
      expect(screen.getByRole('textbox')).toBeInTheDocument();
    });
  });

  it('普通点击文件会清空多选并保持打开文件', async () => {
    const { onOpenFile, onSelectFile } = renderExplorer({
      tree: multiSelectTree,
      activeFileId: undefined,
      initialExpandedIds: ['dir-1'],
    });

    fireEvent.click(await screen.findByText('home'), { ctrlKey: true });
    fireEvent.click(screen.getByText('settings'), { ctrlKey: true });
    expect(onOpenFile).not.toHaveBeenCalled();
    expectSelected('file-1');
    expectSelected('file-2');

    fireEvent.click(screen.getByText('home'));

    expect(onOpenFile).toHaveBeenCalledWith(
      'file-1',
      expect.objectContaining({ fileId: 'file-1', docType: 'page' }),
    );
    expect(onSelectFile).toHaveBeenCalledWith('file-1');
    expectSelected('file-1');
    expectSelected('file-2', false);
  });

  it('doubleClick 打开模式下单击只选中文件不打开', async () => {
    const { onOpenFile, onSelectFile } = renderExplorer({
      tree: multiSelectTree,
      activeFileId: undefined,
      initialExpandedIds: ['dir-1'],
      fileOpenTrigger: 'doubleClick',
    });

    fireEvent.click(await screen.findByText('home'));

    expect(onSelectFile).toHaveBeenCalledWith('file-1');
    expect(onOpenFile).not.toHaveBeenCalled();
    expectSelected('file-1');
  });

  it('双击文件和目录不改名，右键重命名和 F2 继续可用', async () => {
    const { onRenameNode } = renderExplorer({
      tree: multiSelectTree,
      initialExpandedIds: ['dir-1'],
    });
    fireEvent.doubleClick(await screen.findByText('home'));
    fireEvent.doubleClick(getNodeRow('dir-1'));
    expect(screen.queryByRole('textbox')).not.toBeInTheDocument();
    fireEvent.contextMenu(getNodeRow('file-1'));
    fireEvent.click(await screen.findByText('重命名'));
    const input = await screen.findByRole('textbox');
    fireEvent.change(input, { target: { value: 'renamed' } });
    fireEvent.keyDown(input, { key: 'Enter' });
    expect(onRenameNode).toHaveBeenCalledWith('file-1', 'renamed');
    const tree = getNodeRow('file-1').closest('[tabindex="0"]')!;
    fireEvent.click(getNodeRow('file-1'));
    fireEvent.keyDown(tree, { key: 'F2' });
    expect(await screen.findByRole('textbox')).toBeInTheDocument();
  });

  it('doubleClick 打开模式下双击文件才打开', async () => {
    const { onOpenFile } = renderExplorer({
      tree: multiSelectTree,
      activeFileId: undefined,
      initialExpandedIds: ['dir-1'],
      fileOpenTrigger: 'doubleClick',
    });

    fireEvent.doubleClick(await screen.findByText('home'));

    expect(onOpenFile).toHaveBeenCalledWith(
      'file-1',
      expect.objectContaining({ fileId: 'file-1', docType: 'page' }),
    );
  });

  it('doubleClick 打开模式下 Enter 打开聚焦文件', async () => {
    const { onOpenFile } = renderExplorer({
      tree: multiSelectTree,
      activeFileId: undefined,
      initialExpandedIds: ['dir-1'],
      initialFocusedId: 'file-1',
      fileOpenTrigger: 'doubleClick',
    });
    const treeContainer = (await screen.findByText('home')).closest('[tabindex="0"]');
    expect(treeContainer).not.toBeNull();

    fireEvent.keyDown(treeContainer as Element, { key: 'Enter' });

    expect(onOpenFile).toHaveBeenCalledWith(
      'file-1',
      expect.objectContaining({ fileId: 'file-1', docType: 'page' }),
    );
  });

  it('manual 打开模式下 Enter 不打开文件', async () => {
    const { onOpenFile } = renderExplorer({
      tree: multiSelectTree,
      activeFileId: undefined,
      initialExpandedIds: ['dir-1'],
      initialFocusedId: 'file-1',
      fileOpenTrigger: 'manual',
    });
    const treeContainer = (await screen.findByText('home')).closest('[tabindex="0"]');
    expect(treeContainer).not.toBeNull();

    fireEvent.keyDown(treeContainer as Element, { key: 'Enter' });

    expect(onOpenFile).not.toHaveBeenCalled();
  });

  it('Ctrl/Cmd 点击可切换多个节点选中，且不打开文件或展开目录', async () => {
    const { onOpenFile } = renderExplorer({
      tree: multiSelectTree,
      activeFileId: undefined,
      initialExpandedIds: ['dir-1'],
    });

    fireEvent.click(await screen.findByText('home'), { ctrlKey: true });
    fireEvent.click(screen.getByText('settings'), { metaKey: true });
    fireEvent.click(screen.getByText('pages'), { ctrlKey: true });

    expect(onOpenFile).not.toHaveBeenCalled();
    expectSelected('file-1');
    expectSelected('file-2');
    expectSelected('dir-1');
    expect(screen.getByText('settings')).toBeInTheDocument();
  });

  it('Shift 点击按当前可见顺序选择连续范围', async () => {
    renderExplorer({
      tree: multiSelectTree,
      activeFileId: undefined,
      initialExpandedIds: ['dir-1'],
    });

    fireEvent.click(await screen.findByText('home'), { ctrlKey: true });
    fireEvent.click(screen.getByText('about'), { shiftKey: true });

    expectSelected('file-1');
    expectSelected('file-2');
    expectSelected('file-3');
    expectSelected('dir-1', false);
  });

  it('将右键菜单挂在页面顶层并避让窗口右下边界', () => {
    const original = HTMLElement.prototype.getBoundingClientRect;
    const measure = vi
      .spyOn(HTMLElement.prototype, 'getBoundingClientRect')
      .mockImplementation(function () {
        if (this.dataset.testid === 'file-context-menu') {
          return {
            x: 0,
            y: 0,
            left: 0,
            top: 0,
            right: 200,
            bottom: 240,
            width: 200,
            height: 240,
            toJSON: () => ({}),
          };
        }
        return original.call(this);
      });
    try {
      renderExplorer();
      fireEvent.contextMenu(getNodeRow('dir-1'), {
        clientX: window.innerWidth - 2,
        clientY: window.innerHeight - 2,
      });
      const menu = screen.getByTestId('file-context-menu');
      expect(menu.parentElement).toBe(document.body);
      expect(menu.style.left).toBe(`${window.innerWidth - 208}px`);
      expect(menu.style.top).toBe(`${window.innerHeight - 248}px`);
    } finally {
      measure.mockRestore();
    }
  });
  describe('复制项目相对路径', () => {
    afterEach(() => {
      vi.unstubAllGlobals();
    });

    it.each<[FSTreeNode['docType'], string, string]>([
      ['requirement', '/需求 文档.md', '需求 文档.md'],
      ['page', '/业务目录/页面.page.json', '业务目录/页面.page.json'],
      ['mobile', '/业务目录/手机.mobile.json', '业务目录/手机.mobile.json'],
      ['api', '/业务目录/接口.api.json', '业务目录/接口.api.json'],
      ['flow', '/业务目录/审批.flow.json', '业务目录/审批.flow.json'],
      ['tableDesign', '/本地 PostgreSQL.db.json', '本地 PostgreSQL.db.json'],
      ['dict', '/字典.dict.json', '字典.dict.json'],
      ['ontology', '/模型.ontology.json', '模型.ontology.json'],
      ['react-page', '/页面.page.tsx', '页面.page.tsx'],
      ['react-module', '/模块.module.tsx', '模块.module.tsx'],
      ['requirement', '/workspace/计划.md', 'workspace/计划.md'],
    ])('在复制到下方提供统一入口并复制完整 %s 路径 %s', async (docType, path, copiedPath) => {
      const writeText = vi.fn().mockResolvedValue(undefined);
      vi.stubGlobal('navigator', { clipboard: { writeText } });
      const { onOpenFile, onCreateFile, onDeleteNode, onRefresh } = renderExplorer({
        tree: [{ id: 'copy-target', name: '显示名称', type: 'file', docType, path }],
        activeFileId: 'another-open-file',
        onCopyNode: vi.fn(),
      });

      fireEvent.contextMenu(getNodeRow('copy-target'));
      const menu = screen.getByTestId('file-context-menu');
      const labels = within(menu)
        .getAllByRole('button')
        .map((button) => button.textContent);
      expect(labels.indexOf('复制文件ID')).toBe(labels.indexOf('复制到') + 1);
      expect(labels.indexOf('复制路径')).toBe(labels.indexOf('复制文件ID') + 1);
      fireEvent.click(within(menu).getByRole('button', { name: '复制路径' }));

      expect(writeText).toHaveBeenCalledExactlyOnceWith(copiedPath);
      expect(await screen.findByRole('status')).toHaveTextContent('已复制 workspace 路径');
      expect(screen.queryByTestId('file-context-menu')).not.toBeInTheDocument();
      expect(onOpenFile).not.toHaveBeenCalled();
      expect(onCreateFile).not.toHaveBeenCalled();
      expect(onDeleteNode).not.toHaveBeenCalled();
      expect(onRefresh).not.toHaveBeenCalled();
    });

    it('多选时复制右键目标，保留选择且不复制当前打开文件', async () => {
      const writeText = vi.fn().mockResolvedValue(undefined);
      vi.stubGlobal('navigator', { clipboard: { writeText } });
      renderExplorer({ tree: multiSelectTree, initialExpandedIds: ['dir-1'] });
      fireEvent.click(await screen.findByText('home'), { ctrlKey: true });
      fireEvent.click(screen.getByText('settings'), { ctrlKey: true });
      fireEvent.contextMenu(getNodeRow('file-2'));
      fireEvent.click(screen.getByRole('button', { name: '复制路径' }));

      expect(writeText).toHaveBeenCalledExactlyOnceWith('pages/settings.page.json');
      expect(await screen.findByRole('status')).toHaveTextContent('已复制 workspace 路径');
      expectSelected('file-1');
      expectSelected('file-2');
    });

    it('目录也可以复制项目相对路径', async () => {
      const writeText = vi.fn().mockResolvedValue(undefined);
      vi.stubGlobal('navigator', { clipboard: { writeText } });
      renderExplorer();
      fireEvent.contextMenu(getNodeRow('dir-1'));
      expect(screen.queryByRole('button', { name: '复制文件ID' })).not.toBeInTheDocument();
      fireEvent.click(screen.getByRole('button', { name: '复制路径' }));

      expect(writeText).toHaveBeenCalledExactlyOnceWith('pages');
      expect(await screen.findByRole('status')).toHaveTextContent('已复制 workspace 路径');
    });

    it('剪贴板不可用时提示，不显示成功状态', () => {
      vi.stubGlobal('navigator', {});
      renderExplorer();
      fireEvent.contextMenu(getNodeRow('dir-1'));
      fireEvent.click(screen.getByRole('button', { name: '复制路径' }));

      expect(screen.getByRole('alert')).toHaveTextContent('当前浏览器不支持复制路径到剪贴板。');
      expect(screen.queryByRole('status')).not.toBeInTheDocument();
    });

    it('剪贴板拒绝时提示错误，允许重新复制', async () => {
      const writeText = vi.fn().mockRejectedValueOnce(new Error('NotAllowedError'));
      vi.stubGlobal('navigator', { clipboard: { writeText } });
      renderExplorer();
      fireEvent.contextMenu(getNodeRow('dir-1'));
      fireEvent.click(screen.getByRole('button', { name: '复制路径' }));

      expect(await screen.findByRole('alert')).toHaveTextContent('复制路径失败');
      expect(screen.queryByRole('status')).not.toBeInTheDocument();
      writeText.mockResolvedValueOnce(undefined);
      fireEvent.contextMenu(getNodeRow('dir-1'));
      fireEvent.click(screen.getByRole('button', { name: '复制路径' }));
      expect(await screen.findByRole('status')).toHaveTextContent('已复制 workspace 路径');
      expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    });
  });

  describe('复制文件ID', () => {
    afterEach(() => {
      vi.unstubAllGlobals();
    });

    it.each([
      ['已同步文件优先复制后台身份', 'backend-document-id', 'backend-document-id'],
      ['离线新文件复制自身身份', undefined, 'workspace-node-id'],
      ['未绑定后台身份的文件复制自身身份', '', 'workspace-node-id'],
    ])('%s，和当前打开标签无关', async (_scenario, remoteId, expectedId) => {
      const writeText = vi.fn().mockResolvedValue(undefined);
      vi.stubGlobal('navigator', { clipboard: { writeText } });
      const { onOpenFile, onCreateFile, onDeleteNode, onRefresh } = renderExplorer({
        tree: [
          {
            id: 'workspace-node-id',
            remoteId,
            name: '右键文档',
            type: 'file',
            docType: 'requirement',
            path: '/业务目录/右键文档.md',
          },
        ],
        activeFileId: 'another-open-document',
      });
      fireEvent.contextMenu(getNodeRow('workspace-node-id'));
      fireEvent.click(screen.getByRole('button', { name: '复制文件ID' }));

      expect(writeText).toHaveBeenCalledExactlyOnceWith(expectedId);
      expect(await screen.findByRole('status')).toHaveTextContent('已复制文件ID');
      expect(screen.queryByTestId('file-context-menu')).not.toBeInTheDocument();
      expect(onOpenFile).not.toHaveBeenCalled();
      expect(onCreateFile).not.toHaveBeenCalled();
      expect(onDeleteNode).not.toHaveBeenCalled();
      expect(onRefresh).not.toHaveBeenCalled();
    });

    it('多选时只复制右键目标的后台身份并保留选择', async () => {
      const writeText = vi.fn().mockResolvedValue(undefined);
      vi.stubGlobal('navigator', { clipboard: { writeText } });
      renderExplorer({
        tree: [
          {
            id: 'selected-first',
            remoteId: 'backend-first',
            name: '第一份文档',
            type: 'file',
            docType: 'requirement',
            path: '/第一份文档.md',
          },
          {
            id: 'selected-second',
            remoteId: 'backend-second',
            name: '第二份文档',
            type: 'file',
            docType: 'api',
            path: '/第二份文档.api.json',
          },
        ],
        activeFileId: 'selected-first',
      });
      fireEvent.click(screen.getByText('第一份文档'), { ctrlKey: true });
      fireEvent.click(screen.getByText('第二份文档'), { ctrlKey: true });
      fireEvent.contextMenu(getNodeRow('selected-second'));
      fireEvent.click(screen.getByRole('button', { name: '复制文件ID' }));

      expect(writeText).toHaveBeenCalledExactlyOnceWith('backend-second');
      expect(await screen.findByRole('status')).toHaveTextContent('已复制文件ID');
      expectSelected('selected-first');
      expectSelected('selected-second');
    });

    it('剪贴板不可用时显示文件ID复制提示', () => {
      vi.stubGlobal('navigator', {});
      renderExplorer({ initialExpandedIds: ['dir-1'] });
      fireEvent.contextMenu(getNodeRow('file-1'));
      fireEvent.click(screen.getByRole('button', { name: '复制文件ID' }));

      expect(screen.getByRole('alert')).toHaveTextContent('当前浏览器不支持复制文件ID到剪贴板。');
      expect(screen.queryByRole('status')).not.toBeInTheDocument();
    });

    it('剪贴板拒绝时提示文件ID复制错误，重试成功后清除错误', async () => {
      const writeText = vi.fn().mockRejectedValueOnce(new Error('NotAllowedError'));
      vi.stubGlobal('navigator', { clipboard: { writeText } });
      renderExplorer({ initialExpandedIds: ['dir-1'] });
      fireEvent.contextMenu(getNodeRow('file-1'));
      fireEvent.click(screen.getByRole('button', { name: '复制文件ID' }));

      expect(await screen.findByRole('alert')).toHaveTextContent('复制文件ID失败');
      expect(screen.queryByRole('status')).not.toBeInTheDocument();
      writeText.mockResolvedValueOnce(undefined);
      fireEvent.contextMenu(getNodeRow('file-1'));
      fireEvent.click(screen.getByRole('button', { name: '复制文件ID' }));
      expect(await screen.findByRole('status')).toHaveTextContent('已复制文件ID');
      expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    });
  });

  it('右键已选节点会保留 selection，并显示批量复制/移动/删除菜单', async () => {
    renderExplorer({
      tree: multiSelectTree,
      activeFileId: undefined,
      initialExpandedIds: ['dir-1'],
      onMoveNode: vi.fn(),
      onCopyNode: vi.fn(),
    });

    fireEvent.click(await screen.findByText('home'), { ctrlKey: true });
    fireEvent.click(screen.getByText('settings'), { ctrlKey: true });
    fireEvent.contextMenu(getNodeRow('file-1'));

    expectSelected('file-1');
    expectSelected('file-2');
    expect(screen.getByText('移动 2 项')).toBeInTheDocument();
    expect(screen.getByText('复制 2 项')).toBeInTheDocument();
    expect(screen.getByText('删除 2 项')).toBeInTheDocument();
    expect(screen.queryByText('重命名')).not.toBeInTheDocument();
  });

  it('右键未选节点会切换为单选菜单', async () => {
    renderExplorer({
      tree: multiSelectTree,
      activeFileId: undefined,
      initialExpandedIds: ['dir-1'],
    });

    fireEvent.click(await screen.findByText('home'), { ctrlKey: true });
    fireEvent.click(screen.getByText('settings'), { ctrlKey: true });
    fireEvent.contextMenu(getNodeRow('file-3'));

    expectSelected('file-1', false);
    expectSelected('file-2', false);
    expectSelected('file-3');
    expect(screen.getByText('删除')).toBeInTheDocument();
    expect(screen.getByText('重命名')).toBeInTheDocument();
  });

  it('多选复制会按裁剪后的可见顺序串行调用 onCopyNode，并在完成后刷新一次', async () => {
    let resolveFirstCopy!: () => void;
    const copySteps: string[] = [];
    const onCopyNode = vi.fn((nodeId: string) => {
      copySteps.push(`start:${nodeId}`);
      if (nodeId === 'file-1') {
        return new Promise<void>((resolve) => {
          resolveFirstCopy = () => {
            copySteps.push(`finish:${nodeId}`);
            resolve();
          };
        });
      }
      copySteps.push(`finish:${nodeId}`);
      return Promise.resolve();
    });
    const { onRefresh } = renderExplorer({
      tree: multiSelectTree,
      activeFileId: undefined,
      initialExpandedIds: ['dir-1'],
      onCopyNode,
    });

    fireEvent.click(await screen.findByText('home'), { ctrlKey: true });
    fireEvent.click(screen.getByText('settings'), { ctrlKey: true });
    fireEvent.contextMenu(getNodeRow('file-1'));
    fireEvent.click(screen.getByText('复制 2 项'));

    const dialog = screen.getByRole('dialog', { name: '复制到' });
    fireEvent.click(within(dialog).getByText('根目录'));
    fireEvent.click(within(dialog).getByText('确定'));

    await waitFor(() => {
      expect(onCopyNode).toHaveBeenCalledTimes(1);
    });
    expect(copySteps).toEqual(['start:file-1']);

    resolveFirstCopy();

    await waitFor(() => {
      expect(onCopyNode).toHaveBeenCalledTimes(2);
      expect(onRefresh).toHaveBeenCalledTimes(1);
    });
    expect(onCopyNode).toHaveBeenNthCalledWith(1, 'file-1', null);
    expect(onCopyNode).toHaveBeenNthCalledWith(2, 'file-2', null);
    expect(copySteps).toEqual(['start:file-1', 'finish:file-1', 'start:file-2', 'finish:file-2']);
  });

  it('多选移动会裁剪父子重复选择，并禁止选择源目录及其子目录作为目标', async () => {
    const onMoveNode = vi.fn(async () => undefined);
    const { onRefresh } = renderExplorer({
      tree: nestedMultiSelectTree,
      activeFileId: undefined,
      initialExpandedIds: ['dir-1', 'dir-child'],
      onMoveNode,
    });

    fireEvent.click(await screen.findByText('pages'), { ctrlKey: true });
    fireEvent.click(screen.getByText('nested'), { ctrlKey: true });
    fireEvent.contextMenu(getNodeRow('dir-1'));
    fireEvent.click(screen.getByText('移动 2 项'));

    const dialog = screen.getByRole('dialog', { name: '移动到' });
    expect(within(dialog).queryByRole('button', { name: 'pages' })).not.toBeInTheDocument();
    expect(within(dialog).queryByRole('button', { name: 'nested' })).not.toBeInTheDocument();

    fireEvent.click(within(dialog).getByText('archive'));
    fireEvent.click(within(dialog).getByText('确定'));

    await waitFor(() => {
      expect(onMoveNode).toHaveBeenCalledTimes(1);
      expect(onRefresh).toHaveBeenCalledTimes(1);
    });
    expect(onMoveNode).toHaveBeenCalledWith('dir-1', 'dir-2', null);
  });

  it('批量删除只弹一次确认，并按裁剪后的节点调用一次 onDeleteNodes', async () => {
    const confirmDelete = vi.fn(() => true);
    const onDeleteNode = vi.fn();
    const onDeleteNodes = vi.fn();
    const { onRefresh } = renderExplorer({
      tree: multiSelectTree,
      activeFileId: undefined,
      initialExpandedIds: ['dir-1'],
      confirmDelete,
      onDeleteNode,
      onDeleteNodes,
    });

    fireEvent.click(await screen.findByText('pages'), { ctrlKey: true });
    fireEvent.click(screen.getByText('home'), { ctrlKey: true });
    fireEvent.contextMenu(getNodeRow('dir-1'));
    fireEvent.click(screen.getByText('删除 2 项'));

    await waitFor(() => {
      expect(confirmDelete).toHaveBeenCalledTimes(1);
      expect(onDeleteNodes).toHaveBeenCalledTimes(1);
    });
    expect(confirmDelete).toHaveBeenCalledWith(
      '确定删除？\n\n其中 1 个文件有未保存修改，删除后这些修改将丢失。',
    );
    expect(onDeleteNodes).toHaveBeenCalledWith(['dir-1']);
    expect(onDeleteNode).not.toHaveBeenCalled();
    expect(onRefresh).not.toHaveBeenCalled();
  });

  it('删除请求未完成时忽略重复删除操作', async () => {
    let resolveDelete!: () => void;
    const deletePromise = new Promise<void>((resolve) => {
      resolveDelete = resolve;
    });
    const onDeleteNodes = vi.fn(() => deletePromise);
    renderExplorer({
      tree: multiSelectTree,
      activeFileId: undefined,
      initialExpandedIds: ['dir-1'],
      initialFocusedId: 'file-1',
      dirtyFileIds: new Set(),
      confirmDelete: vi.fn(() => true),
      onDeleteNodes,
    });
    const treeContainer = (await screen.findByText('home')).closest('[tabindex="0"]');
    expect(treeContainer).not.toBeNull();

    fireEvent.keyDown(treeContainer as Element, { key: 'Delete' });
    fireEvent.keyDown(treeContainer as Element, { key: 'Delete' });

    await waitFor(() => {
      expect(onDeleteNodes).toHaveBeenCalledTimes(1);
    });
    resolveDelete();
    await deletePromise;
  });

  it('批量删除时单个节点失败不中断后续删除，并保留失败项选中', async () => {
    const confirmDelete = vi.fn(() => true);
    const onDeleteNode = vi.fn(async (nodeId: string) => {
      if (nodeId === 'file-1') {
        throw new Error('sync failed');
      }
    });
    const { onRefresh } = renderExplorer({
      tree: multiSelectTree,
      activeFileId: undefined,
      initialExpandedIds: ['dir-1'],
      confirmDelete,
      onDeleteNode,
    });

    fireEvent.click(await screen.findByText('home'), { ctrlKey: true });
    fireEvent.click(screen.getByText('settings'), { ctrlKey: true });
    fireEvent.contextMenu(getNodeRow('file-1'));
    fireEvent.click(screen.getByText('删除 2 项'));

    await waitFor(() => {
      expect(onDeleteNode).toHaveBeenCalledTimes(2);
      expect(onRefresh).toHaveBeenCalledTimes(1);
    });
    expect(onDeleteNode).toHaveBeenCalledWith('file-1');
    expect(onDeleteNode).toHaveBeenCalledWith('file-2');
    expectSelected('file-1', true);
    expectSelected('file-2', false);
  });

  it('Delete 键优先删除多选集合；无多选时保持 focused 单删', async () => {
    const confirmDelete = vi.fn(() => true);
    const onDeleteNode = vi.fn();
    const onFocusedIdChange = vi.fn();
    renderExplorer({
      tree: multiSelectTree,
      activeFileId: undefined,
      initialExpandedIds: ['dir-1'],
      initialFocusedId: 'file-3',
      confirmDelete,
      onDeleteNode,
      onFocusedIdChange,
    });
    const treeContainer = (await screen.findByText('home')).closest('[tabindex="0"]');
    expect(treeContainer).not.toBeNull();

    fireEvent.click(screen.getByText('home'), { ctrlKey: true });
    fireEvent.click(screen.getByText('settings'), { ctrlKey: true });
    fireEvent.keyDown(treeContainer as Element, { key: 'Delete' });

    await waitFor(() => {
      expect(onDeleteNode).toHaveBeenCalledWith('file-1');
      expect(onDeleteNode).toHaveBeenCalledWith('file-2');
    });
    expect(confirmDelete).toHaveBeenCalledWith(
      '确定删除选中的 2 项？\n\n其中 1 个文件有未保存修改，删除后这些修改将丢失。',
    );

    fireEvent.click(screen.getByText('about'));
    fireEvent.keyDown(treeContainer as Element, { key: 'Delete' });

    await waitFor(() => {
      expect(onDeleteNode).toHaveBeenCalledWith('file-3');
    });
  });

  it('在普通文件树底部固定渲染回收站根节点并展开回收站文件', async () => {
    renderExplorer({
      recycleBin: {
        files: [
          {
            id: 'deleted-page',
            name: 'Deleted Page',
            docType: 'page',
          },
        ],
      },
    });

    expect(await screen.findByText('回收站')).toBeInTheDocument();
    fireEvent.click(screen.getByText('回收站'));

    expect(screen.getByText('Deleted Page')).toBeInTheDocument();
  });

  it('展示回收站加载、空和错误状态', async () => {
    const { rerender } = render(
      <FileExplorer
        tree={[]}
        activeFileId={undefined}
        recycleBin={{ files: [], loading: true }}
        onOpenFile={vi.fn()}
        onCreateFile={vi.fn()}
        onCreateDirectory={vi.fn()}
        onDeleteNode={vi.fn()}
        onRenameNode={vi.fn()}
        onRefresh={vi.fn()}
      />,
    );

    fireEvent.click(await screen.findByText('回收站'));
    expect(screen.getByText('加载中...')).toBeInTheDocument();

    rerender(
      <FileExplorer
        tree={[]}
        activeFileId={undefined}
        recycleBin={{ files: [] }}
        initialExpandedIds={['__locode_recycle_bin__']}
        onOpenFile={vi.fn()}
        onCreateFile={vi.fn()}
        onCreateDirectory={vi.fn()}
        onDeleteNode={vi.fn()}
        onRenameNode={vi.fn()}
        onRefresh={vi.fn()}
      />,
    );
    expect(screen.getByText('回收站')).toBeInTheDocument();
    expect(screen.queryByText('回收站为空')).not.toBeInTheDocument();

    rerender(
      <FileExplorer
        tree={[]}
        activeFileId={undefined}
        recycleBin={{ files: [], error: '加载失败' }}
        initialExpandedIds={['__locode_recycle_bin__']}
        onOpenFile={vi.fn()}
        onCreateFile={vi.fn()}
        onCreateDirectory={vi.fn()}
        onDeleteNode={vi.fn()}
        onRenameNode={vi.fn()}
        onRefresh={vi.fn()}
      />,
    );
    expect(screen.getByText('加载失败')).toBeInTheDocument();
  });

  it('右键回收站文件可还原，且不会打开文件', async () => {
    const onRestore = vi.fn();
    const onOpenFile = vi.fn();
    renderExplorer({
      activeFileId: undefined,
      onOpenFile,
      recycleBin: {
        files: [
          {
            id: 'deleted-page',
            name: 'Deleted Page',
            docType: 'page',
          },
        ],
        onRestore,
      },
    });

    fireEvent.click(await screen.findByText('回收站'));
    fireEvent.click(screen.getByText('Deleted Page'));
    fireEvent.contextMenu(getNodeRow('__locode_recycle_bin__:page:deleted-page'));
    expect(screen.queryByRole('button', { name: '复制文件ID' })).not.toBeInTheDocument();
    fireEvent.click(screen.getByText('还原'));

    expect(onOpenFile).not.toHaveBeenCalled();
    expect(onRestore).toHaveBeenCalledWith([{ id: 'deleted-page', docType: 'page' }]);
  });

  it('回收站文件支持 Ctrl 多选后按 Delete 批量彻底删除', async () => {
    const confirmDelete = vi.fn(() => true);
    const onDelete = vi.fn();
    renderExplorer({
      activeFileId: undefined,
      initialExpandedIds: ['__locode_recycle_bin__'],
      confirmDelete,
      recycleBin: {
        files: [
          {
            id: 'deleted-page',
            name: 'Deleted Page',
            docType: 'page',
          },
          {
            id: 'deleted-api',
            name: 'Deleted API',
            docType: 'api',
          },
        ],
        onDelete,
      },
    });
    const treeContainer = (await screen.findByText('Deleted Page')).closest('[tabindex="0"]');
    expect(treeContainer).not.toBeNull();

    fireEvent.click(screen.getByText('Deleted Page'), { ctrlKey: true });
    fireEvent.click(screen.getByText('Deleted API'), { ctrlKey: true });
    fireEvent.keyDown(treeContainer as Element, { key: 'Delete' });

    await waitFor(() => {
      expect(confirmDelete).toHaveBeenCalledWith('确定彻底删除选中的 2 个回收站文件？');
      expect(onDelete).toHaveBeenCalledWith(
        expect.arrayContaining([
          { id: 'deleted-page', docType: 'page' },
          { id: 'deleted-api', docType: 'api' },
        ]),
      );
    });
  });

  it('readOnly 模式隐藏编辑入口并禁用重命名/删除快捷键', async () => {
    const onDeleteNode = vi.fn();
    const onRenameNode = vi.fn();
    renderExplorer({
      tree: multiSelectTree,
      activeFileId: undefined,
      initialExpandedIds: ['dir-1'],
      readOnly: true,
      onDeleteNode,
      onRenameNode,
    });
    const treeContainer = (await screen.findByText('home')).closest('[tabindex="0"]');
    expect(treeContainer).not.toBeNull();

    expect(screen.queryByRole('button', { name: '新建文件' })).not.toBeInTheDocument();
    fireEvent.contextMenu(getNodeRow('file-1'));
    expect(screen.queryByText('删除')).not.toBeInTheDocument();

    fireEvent.doubleClick(screen.getByText('home'));
    expect(screen.queryByRole('textbox')).not.toBeInTheDocument();
    fireEvent.keyDown(treeContainer as Element, { key: 'Delete' });
    expect(onDeleteNode).not.toHaveBeenCalled();
    expect(onRenameNode).not.toHaveBeenCalled();
  });

  it('visibleDocTypes 只保留允许类型并保留包含目标文件的父目录', async () => {
    renderExplorer({
      tree: mixedTree,
      activeFileId: undefined,
      visibleDocTypes: ['page', 'api'],
      initialExpandedIds: ['dir-1'],
    });

    expect(await screen.findByText('业务目录')).toBeInTheDocument();
    expect(screen.getByText('页面')).toBeInTheDocument();
    expect(screen.getByText('接口')).toBeInTheDocument();
    expect(screen.queryByText('流程')).not.toBeInTheDocument();
    expect(screen.queryByText('只有流程')).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: '视图过滤' }));
    expect(screen.getAllByText('页面').length).toBeGreaterThan(0);
    expect(screen.getAllByText('接口').length).toBeGreaterThan(0);
    expect(screen.queryByText('文档')).not.toBeInTheDocument();
  });

  it('右键回收站根节点可刷新和清空回收站', async () => {
    const confirmDelete = vi.fn(() => true);
    const onRefresh = vi.fn();
    const onClear = vi.fn();
    renderExplorer({
      activeFileId: undefined,
      confirmDelete,
      recycleBin: {
        files: [
          {
            id: 'deleted-page',
            name: 'Deleted Page',
            docType: 'page',
          },
        ],
        onRefresh,
        onClear,
      },
    });

    fireEvent.contextMenu(await screen.findByText('回收站'));
    fireEvent.click(screen.getByText('刷新回收站'));
    expect(onRefresh).toHaveBeenCalledTimes(1);

    fireEvent.contextMenu(getNodeRow('__locode_recycle_bin__'));
    fireEvent.click(screen.getByText('清空回收站'));

    await waitFor(() => {
      expect(confirmDelete).toHaveBeenCalledWith('确定清空当前应用回收站？');
      expect(onClear).toHaveBeenCalledTimes(1);
    });
  });

  it('提供 onLocateReferences 时，页面文件右键菜单展示引用来源并打开来源文件', async () => {
    const onLocateReferences = vi.fn().mockResolvedValue({
      targetFileId: 'file-1',
      groups: [
        {
          fileId: 'file-2',
          name: '详情页',
          docType: 'page',
          path: '/pages/detail.page.json',
          refs: [
            {
              kind: 'gateway-call',
              schemaPath: '$.methods.submit.body[0]',
              targetFileId: 'file-1',
            },
          ],
        },
      ],
      unresolved: [],
      scannedFileCount: 3,
    });
    const { onOpenFile } = renderExplorer({
      tree: [
        ...tree,
        {
          id: 'file-2',
          name: '详情页',
          type: 'file',
          docType: 'page',
          path: '/pages/detail.page.json',
        },
      ],
      activeFileId: undefined,
      initialExpandedIds: ['dir-1'],
      onLocateReferences,
    });

    fireEvent.contextMenu(getNodeRow('file-1'));
    expect(screen.getByText('引用来源')).toBeInTheDocument();
    fireEvent.click(screen.getByText('引用来源'));

    expect(onLocateReferences).toHaveBeenCalledWith({
      fileId: 'file-1',
      name: 'home',
      docType: 'page',
    });
    const dialog = await screen.findByRole('dialog', { name: /引用来源/ });
    await waitFor(() => {
      expect(within(dialog).getByText('详情页')).toBeInTheDocument();
    });
    fireEvent.click(within(dialog).getByText(/调用接口/));
    expect(onOpenFile).toHaveBeenCalledWith('file-2');
    // 打开来源文件后弹窗关闭
    await waitFor(() => {
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    });
  });

  it('提供 onLocateApiReferences 时，页面文件右键菜单展示接口依赖并打开来源文件', async () => {
    const onLocateApiReferences = vi.fn().mockResolvedValue({
      targetFileId: 'file-1',
      groups: [
        {
          fileId: 'file-2',
          name: '保存接口',
          docType: 'page',
          path: '/pages/detail.page.json',
          refs: [
            {
              kind: 'gateway-call',
              schemaPath: '$.methods.submit.body[0]',
              targetFileId: 'file-1',
            },
          ],
        },
      ],
      unresolved: [],
      scannedFileCount: 3,
    });
    const { onOpenFile } = renderExplorer({
      tree: [
        ...tree,
        {
          id: 'file-2',
          name: '保存接口',
          type: 'file',
          docType: 'page',
          path: '/pages/detail.page.json',
        },
      ],
      activeFileId: undefined,
      initialExpandedIds: ['dir-1'],
      onLocateApiReferences,
    });

    fireEvent.contextMenu(getNodeRow('file-1'));
    expect(screen.getByText('接口依赖')).toBeInTheDocument();
    fireEvent.click(screen.getByText('接口依赖'));

    expect(onLocateApiReferences).toHaveBeenCalledWith({
      fileId: 'file-1',
      name: 'home',
      docType: 'page',
    });
    const dialog = await screen.findByRole('dialog', { name: /接口依赖/ });
    await waitFor(() => {
      expect(within(dialog).getByText('保存接口')).toBeInTheDocument();
    });
    fireEvent.click(within(dialog).getByText(/调用接口/));
    expect(onOpenFile).toHaveBeenCalledWith('file-2');
    // 打开来源文件后弹窗关闭
    await waitFor(() => {
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    });
  });

  it('提供 onLocatePageReferences 时，页面文件右键菜单展示页面依赖并打开来源文件', async () => {
    const onLocatePageReferences = vi.fn().mockResolvedValue({
      targetFileId: 'file-1',
      groups: [
        {
          fileId: 'file-2',
          name: '保存接口',
          docType: 'page',
          path: '/pages/detail.page.json',
          refs: [
            {
              kind: 'gateway-call',
              schemaPath: '$.methods.submit.body[0]',
              targetFileId: 'file-1',
            },
          ],
        },
      ],
      unresolved: [],
      scannedFileCount: 3,
    });
    const { onOpenFile } = renderExplorer({
      tree: [
        ...tree,
        {
          id: 'file-2',
          name: '保存接口',
          type: 'file',
          docType: 'page',
          path: '/pages/detail.page.json',
        },
      ],
      activeFileId: undefined,
      initialExpandedIds: ['dir-1'],
      onLocatePageReferences,
    });

    fireEvent.contextMenu(getNodeRow('file-1'));
    expect(screen.getByText('页面依赖')).toBeInTheDocument();
    fireEvent.click(screen.getByText('页面依赖'));

    expect(onLocatePageReferences).toHaveBeenCalledWith({
      fileId: 'file-1',
      name: 'home',
      docType: 'page',
    });
    const dialog = await screen.findByRole('dialog', { name: /页面依赖/ });
    await waitFor(() => {
      expect(within(dialog).getByText('保存接口')).toBeInTheDocument();
    });
    fireEvent.click(within(dialog).getByText(/调用接口/));
    expect(onOpenFile).toHaveBeenCalledWith('file-2');
    // 打开来源文件后弹窗关闭
    await waitFor(() => {
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    });
  });

  it('提供 onLocateFlowReferences 时，页面文件右键菜单展示流程依赖并打开来源文件', async () => {
    const onLocateFlowReferences = vi.fn().mockResolvedValue({
      targetFileId: 'file-1',
      groups: [
        {
          fileId: 'file-2',
          name: '保存接口',
          docType: 'page',
          path: '/pages/detail.page.json',
          refs: [
            {
              kind: 'gateway-call',
              schemaPath: '$.methods.submit.body[0]',
              targetFileId: 'file-1',
            },
          ],
        },
      ],
      unresolved: [],
      scannedFileCount: 3,
    });
    const { onOpenFile } = renderExplorer({
      tree: [
        ...tree,
        {
          id: 'file-2',
          name: '保存接口',
          type: 'file',
          docType: 'page',
          path: '/pages/detail.page.json',
        },
      ],
      activeFileId: undefined,
      initialExpandedIds: ['dir-1'],
      onLocateFlowReferences,
    });

    fireEvent.contextMenu(getNodeRow('file-1'));
    expect(screen.getByText('流程依赖')).toBeInTheDocument();
    fireEvent.click(screen.getByText('流程依赖'));

    expect(onLocateFlowReferences).toHaveBeenCalledWith({
      fileId: 'file-1',
      name: 'home',
      docType: 'page',
    });
    const dialog = await screen.findByRole('dialog', { name: /流程依赖/ });
    await waitFor(() => {
      expect(within(dialog).getByText('保存接口')).toBeInTheDocument();
    });
    fireEvent.click(within(dialog).getByText(/调用接口/));
    expect(onOpenFile).toHaveBeenCalledWith('file-2');
    // 打开来源文件后弹窗关闭
    await waitFor(() => {
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    });
  });

  it('引用来源扫描中显示加载态，无引用时显示空态', async () => {
    let resolveScan!: (report: unknown) => void;
    const onLocateReferences = vi.fn().mockImplementation(
      () =>
        new Promise((res) => {
          resolveScan = res;
        }),
    );
    renderExplorer({
      activeFileId: undefined,
      initialExpandedIds: ['dir-1'],
      onLocateReferences,
    });

    fireEvent.contextMenu(getNodeRow('file-1'));
    fireEvent.click(screen.getByText('引用来源'));

    expect((await screen.findAllByText('正在扫描引用...')).length).toBeGreaterThan(0);
    resolveScan({
      targetFileId: 'file-1',
      groups: [],
      unresolved: [],
      scannedFileCount: 5,
    });
    expect((await screen.findAllByText('未找到引用')).length).toBeGreaterThan(0);
    expect(screen.getByText(/已扫描 5 个文件/)).toBeInTheDocument();
  });

  it('接口依赖扫描中显示加载态，无引用时显示空态', async () => {
    let resolveScan!: (report: unknown) => void;
    const onLocateApiReferences = vi.fn().mockImplementation(
      () =>
        new Promise((res) => {
          resolveScan = res;
        }),
    );
    renderExplorer({
      activeFileId: undefined,
      initialExpandedIds: ['dir-1'],
      onLocateApiReferences,
    });

    fireEvent.contextMenu(getNodeRow('file-1'));
    fireEvent.click(screen.getByText('接口依赖'));

    expect((await screen.findAllByText('正在扫描引用...')).length).toBeGreaterThan(0);
    resolveScan({
      targetFileId: 'file-1',
      groups: [],
      unresolved: [],
      scannedFileCount: 5,
    });
    expect((await screen.findAllByText('未找到调用的工作区接口')).length).toBeGreaterThan(0);
    expect(screen.getByText(/已扫描 5 个文件/)).toBeInTheDocument();
  });

  it('关闭接口依赖弹窗后扫描完成不重新打开', async () => {
    let resolveScan!: (report: unknown) => void;
    renderExplorer({
      initialExpandedIds: ['dir-1'],
      onLocateApiReferences: () =>
        new Promise((resolve) => {
          resolveScan = resolve;
        }),
    });
    fireEvent.contextMenu(getNodeRow('file-1'));
    fireEvent.click(screen.getByText('接口依赖'));
    fireEvent.click(screen.getByText('关闭'));
    await act(async () =>
      resolveScan({ targetFileId: 'file-1', groups: [], unresolved: [], scannedFileCount: 1 }),
    );
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('未提供 onLocateReferences 时右键菜单不展示引用来源', async () => {
    renderExplorer({ activeFileId: undefined, initialExpandedIds: ['dir-1'] });

    fireEvent.contextMenu(getNodeRow('file-1'));
    expect(screen.getByText('重命名')).toBeInTheDocument();
    expect(screen.queryByText('引用来源')).not.toBeInTheDocument();
  });
});
