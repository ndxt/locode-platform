import React from 'react';
import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import type { FSTreeNode } from '@shenbi/editor-core';
import { FileSearchPalette } from './FileSearchPalette';

const SEARCH_TREE: FSTreeNode[] = [
  {
    id: 'dir-1',
    name: '业务目录',
    type: 'directory',
    path: '/业务目录',
    children: [
      {
        id: 'page-1',
        name: '用户列表',
        type: 'file',
        fileType: 'page',
        path: '/业务目录/用户列表',
      },
      {
        id: 'api-1',
        name: '用户接口',
        type: 'file',
        fileType: 'api',
        path: '/业务目录/用户接口',
      },
    ],
  },
  { id: 'page-2', name: '首页', type: 'file', fileType: 'page', path: '/首页' },
  { id: 'flow-1', name: '审批流程', type: 'file', fileType: 'flow', path: '/审批流程' },
];

function renderFileSearchPalette(
  overrides: Partial<React.ComponentProps<typeof FileSearchPalette>> = {},
) {
  const onOpenFile = vi.fn();
  const onClose = vi.fn();
  const renderResult = render(
    <FileSearchPalette
      tree={SEARCH_TREE}
      open
      onClose={onClose}
      onOpenFile={onOpenFile}
      {...overrides}
    />,
  );
  return { ...renderResult, onOpenFile, onClose };
}

describe('FileSearchPalette', () => {
  it('renders nothing when closed', () => {
    render(
      <FileSearchPalette tree={SEARCH_TREE} open={false} onClose={vi.fn()} onOpenFile={vi.fn()} />,
    );

    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('lists all workspace files when opened without a query', () => {
    renderFileSearchPalette();

    expect(screen.getByRole('option', { name: /用户列表/ })).toBeInTheDocument();
    expect(screen.getByRole('option', { name: /用户接口/ })).toBeInTheDocument();
    expect(screen.getByRole('option', { name: /首页/ })).toBeInTheDocument();
    expect(screen.getByRole('option', { name: /审批流程/ })).toBeInTheDocument();
  });

  it('filters files by name query', () => {
    renderFileSearchPalette();

    fireEvent.change(screen.getByRole('textbox'), { target: { value: '用户' } });

    expect(screen.getByRole('option', { name: /用户列表/ })).toBeInTheDocument();
    expect(screen.getByRole('option', { name: /用户接口/ })).toBeInTheDocument();
    expect(screen.queryByRole('option', { name: /首页/ })).toBeNull();
    expect(screen.queryByRole('option', { name: /审批流程/ })).toBeNull();
  });

  it('filters files by the selected type entry', () => {
    renderFileSearchPalette();

    fireEvent.click(screen.getByRole('button', { name: '按类型过滤' }));
    fireEvent.click(screen.getByRole('button', { name: '流程' }));

    expect(screen.getByRole('option', { name: /审批流程/ })).toBeInTheDocument();
    expect(screen.queryByRole('option', { name: /用户列表/ })).toBeNull();
    expect(screen.queryByRole('option', { name: /首页/ })).toBeNull();
  });

  it('opens the clicked file with node info and closes the palette', () => {
    const { onOpenFile, onClose } = renderFileSearchPalette();

    fireEvent.click(screen.getByRole('option', { name: /用户列表/ }));

    expect(onOpenFile).toHaveBeenCalledTimes(1);
    expect(onOpenFile).toHaveBeenCalledWith('page-1', {
      fileId: 'page-1',
      fileType: 'page',
    });
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('opens the selected file with Enter and closes with Escape', () => {
    const { onOpenFile, onClose } = renderFileSearchPalette();

    const input = screen.getByRole('textbox');
    fireEvent.keyDown(input, { key: 'ArrowDown' });
    fireEvent.keyDown(input, { key: 'Enter' });

    expect(onOpenFile).toHaveBeenCalledTimes(1);
    expect(onClose).toHaveBeenCalledTimes(1);

    fireEvent.keyDown(input, { key: 'Escape' });

    expect(onClose).toHaveBeenCalledTimes(2);
  });
});
