import React from 'react';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { FileExplorer } from './FileExplorer';
import type { FSTreeNode } from '@shenbi/editor-core';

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
        fileType: 'page',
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
    fileType: 'db',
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
        fileType: 'db',
        path: '/事项管理/事项管理元数据.db.json',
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
        fileType: 'page',
        path: '/pages/home.page.json',
      },
      {
        id: 'file-2',
        name: 'settings',
        type: 'file',
        fileType: 'page',
        path: '/pages/settings.page.json',
      },
    ],
  },
  {
    id: 'file-3',
    name: 'about',
    type: 'file',
    fileType: 'page',
    path: '/about.page.json',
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

  function renderExplorer(overrides: Partial<React.ComponentProps<typeof FileExplorer>> = {}) {
    const onOpenFile = vi.fn();
    const onCreateFile = vi.fn();
    const onCreateDirectory = vi.fn();
    const onDeleteNode = vi.fn();
    const onRenameNode = vi.fn();
    const onRefresh = vi.fn();

    render(
      <FileExplorer
        tree={overrides.tree ?? tree}
        activeFileId={overrides.activeFileId ?? 'file-1'}
        dirtyFileIds={overrides.dirtyFileIds ?? new Set(['file-1'])}
        savingFileIds={overrides.savingFileIds}
        problemCountByFileId={overrides.problemCountByFileId}
        initialExpandedIds={overrides.initialExpandedIds}
        initialFocusedId={overrides.initialFocusedId}
        onFocusedIdChange={overrides.onFocusedIdChange}
        onExpandedIdsChange={overrides.onExpandedIdsChange}
        onOpenFile={overrides.onOpenFile ?? onOpenFile}
        onCreateFile={onCreateFile}
        onCreateDirectory={onCreateDirectory}
        onDeleteNode={overrides.onDeleteNode ?? onDeleteNode}
        onRenameNode={overrides.onRenameNode ?? onRenameNode}
        onRefresh={onRefresh}
        onExportProject={overrides.onExportProject}
        onImportProject={overrides.onImportProject}
        confirmDelete={overrides.confirmDelete}
      />,
    );

    return { onOpenFile, onCreateFile, onCreateDirectory, onDeleteNode, onRenameNode, onRefresh };
  }

  it('hides db files from the explorer tree', async () => {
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
    expect(screen.queryByText('本地 PostgreSQL')).not.toBeInTheDocument();
  });

  it('keeps directories that only contain hidden db files visible', async () => {
    renderExplorer({
      tree: treeWithDirectoryOnlyDb,
      activeFileId: undefined,
      dirtyFileIds: new Set(),
    });

    await waitFor(() => {
      expect(screen.getByText('事项管理')).toBeInTheDocument();
    });
    expect(screen.queryByText('事项管理元数据')).not.toBeInTheDocument();
  });

  it('shows page/api/docs project import and export actions when handlers are provided', async () => {
    const onExportProject = vi.fn();
    const onImportProject = vi.fn();
    renderExplorer({
      onExportProject,
      onImportProject,
    });

    fireEvent.click(screen.getByLabelText('导出页面/手机/API/文档工程'));
    expect(onExportProject).toHaveBeenCalledTimes(1);

    const input = document.querySelector('input[accept=".zip,application/zip"]');
    expect(input).not.toBeNull();
    fireEvent.change(input!, {
      target: {
        files: [new File(['{}'], 'project.zip', { type: 'application/zip' })],
      },
    });
    expect(onImportProject).toHaveBeenCalledTimes(1);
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

  it('opens the new-file type dropdown from the toolbar', async () => {
    renderExplorer();

    fireEvent.click(screen.getByTitle('新建文件'));

    await waitFor(() => {
      expect(screen.getByText('页面')).toBeInTheDocument();
      expect(screen.getByText('API')).toBeInTheDocument();
      expect(screen.queryByText('数据表')).not.toBeInTheDocument();
      expect(screen.queryByText('流程')).not.toBeInTheDocument();
      expect(screen.queryByText('字典')).not.toBeInTheDocument();
    });
  });

  it('文件过滤菜单只提供全部、页面和接口', async () => {
    renderExplorer();

    fireEvent.click(screen.getByTitle('视图过滤'));

    await waitFor(() => {
      expect(screen.getByText('全部')).toBeInTheDocument();
      expect(screen.getByText('页面')).toBeInTheDocument();
      expect(screen.getByText('接口')).toBeInTheDocument();
      expect(screen.queryByText('流程')).not.toBeInTheDocument();
    });
  });

  it('closes the new-file type dropdown on outside click', async () => {
    renderExplorer();

    fireEvent.click(screen.getByTitle('新建文件'));

    await screen.findByText('页面');
    await new Promise((resolve) => setTimeout(resolve, 20));
    fireEvent.mouseDown(document.body);

    await waitFor(() => {
      expect(screen.queryByText('页面')).not.toBeInTheDocument();
    });
  });

  it('starts file creation after selecting a file type from the dropdown', async () => {
    renderExplorer();

    fireEvent.click(screen.getByTitle('新建文件'));
    fireEvent.click(await screen.findByText('页面'));

    await waitFor(() => {
      expect(screen.getByRole('textbox')).toBeInTheDocument();
    });
  });

  it('普通点击文件会清空多选并保持打开文件', async () => {
    const { onOpenFile } = renderExplorer({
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

    expect(onOpenFile).toHaveBeenCalledWith('file-1');
    expectSelected('file-1');
    expectSelected('file-2', false);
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

  it('右键已选节点会保留 selection，并显示批量删除菜单', async () => {
    renderExplorer({
      tree: multiSelectTree,
      activeFileId: undefined,
      initialExpandedIds: ['dir-1'],
    });

    fireEvent.click(await screen.findByText('home'), { ctrlKey: true });
    fireEvent.click(screen.getByText('settings'), { ctrlKey: true });
    fireEvent.contextMenu(getNodeRow('file-1'));

    expectSelected('file-1');
    expectSelected('file-2');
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

  it('批量删除只弹一次确认，并按裁剪后的节点调用 onDeleteNode', async () => {
    const confirmDelete = vi.fn(() => true);
    const onDeleteNode = vi.fn();
    renderExplorer({
      tree: multiSelectTree,
      activeFileId: undefined,
      initialExpandedIds: ['dir-1'],
      confirmDelete,
      onDeleteNode,
    });

    fireEvent.click(await screen.findByText('pages'), { ctrlKey: true });
    fireEvent.click(screen.getByText('home'), { ctrlKey: true });
    fireEvent.contextMenu(getNodeRow('dir-1'));
    fireEvent.click(screen.getByText('删除 2 项'));

    await waitFor(() => {
      expect(confirmDelete).toHaveBeenCalledTimes(1);
      expect(onDeleteNode).toHaveBeenCalledTimes(1);
    });
    expect(confirmDelete).toHaveBeenCalledWith('确定删除选中的 2 项？');
    expect(onDeleteNode).toHaveBeenCalledWith('dir-1');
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
    expect(confirmDelete).toHaveBeenCalledWith('确定删除选中的 2 项？');

    fireEvent.click(screen.getByText('about'));
    fireEvent.keyDown(treeContainer as Element, { key: 'Delete' });

    await waitFor(() => {
      expect(onDeleteNode).toHaveBeenCalledWith('file-3');
    });
  });
});
