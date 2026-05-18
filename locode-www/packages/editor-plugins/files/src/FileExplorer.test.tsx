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

describe('FileExplorer', () => {
  beforeEach(() => {
    Element.prototype.scrollIntoView = vi.fn();
  });

  function renderExplorer() {
    const onCreateFile = vi.fn();

    render(
      <FileExplorer
        tree={tree}
        activeFileId="file-1"
        dirtyFileIds={new Set(['file-1'])}
        onOpenFile={vi.fn()}
        onCreateFile={onCreateFile}
        onCreateDirectory={vi.fn()}
        onDeleteNode={vi.fn()}
        onRenameNode={vi.fn()}
        onRefresh={vi.fn()}
      />,
    );

    return { onCreateFile };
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
});
