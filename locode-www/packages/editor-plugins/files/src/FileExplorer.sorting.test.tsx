import type { FSTreeNode } from '@shenbi/editor-core';
import { fireEvent, render, screen, within } from '@testing-library/react';
import React from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { FileExplorer } from './FileExplorer';

const files: FSTreeNode[] = [
  {
    id: 'charlie',
    name: 'Charlie',
    type: 'file',
    fileType: 'page',
    path: '/Charlie.page.json',
    updatedAt: 300,
  },
  {
    id: 'alpha',
    name: 'Alpha',
    type: 'file',
    fileType: 'api',
    path: '/Alpha.api.json',
    updatedAt: 200,
  },
  {
    id: 'bravo',
    name: 'Bravo',
    type: 'file',
    fileType: 'flow',
    path: '/Bravo.flow.json',
    updatedAt: 100,
  },
];

function renderExplorer(overrides: Partial<React.ComponentProps<typeof FileExplorer>> = {}) {
  return render(
    <FileExplorer
      tree={files}
      activeFileId={undefined}
      onOpenFile={vi.fn()}
      onCreateFile={vi.fn()}
      onCreateDirectory={vi.fn()}
      onDeleteNode={vi.fn()}
      onRenameNode={vi.fn()}
      onRefresh={vi.fn()}
      {...overrides}
    />,
  );
}

function getFileOrder() {
  return [...document.querySelectorAll<HTMLElement>('[data-node-id]')]
    .filter((row) => files.some((file) => file.id === row.dataset.nodeId))
    .map((row) => row.dataset.nodeId);
}

function getSortButton() {
  return screen.getByRole('button', { name: /^排序设置：/ });
}

describe('FileExplorer sorting controls', () => {
  beforeEach(() => {
    Element.prototype.scrollIntoView = vi.fn();
  });

  it('keeps type filtering separate from the sort field and direction menu', () => {
    renderExplorer({ onSyncSharedFileTree: vi.fn() });

    expect(screen.getAllByRole('button')).toHaveLength(7);
    expect(getSortButton()).toHaveAccessibleName('排序设置：类型（升序）');
    fireEvent.mouseEnter(getSortButton());
    expect(screen.getByRole('tooltip')).toHaveTextContent('排序设置：类型（升序）');
    expect(screen.queryByRole('menu', { name: '文件排序' })).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: '视图过滤' }));
    expect(screen.getByRole('button', { name: '全部' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'API' })).toBeInTheDocument();
    expect(screen.queryByText('文件名')).not.toBeInTheDocument();
    expect(screen.queryByText('修改时间')).not.toBeInTheDocument();

    fireEvent.click(getSortButton());
    const menu = screen.getByRole('menu', { name: '文件排序' });
    expect(within(menu).getAllByRole('menuitemradio')).toHaveLength(3);
    expect(within(menu).getByRole('menuitemradio', { name: '类型 升序' })).toHaveAttribute(
      'aria-checked',
      'true',
    );
    expect(within(menu).getByRole('menuitemradio', { name: '文件名' })).toBeInTheDocument();
    expect(within(menu).getByRole('menuitemradio', { name: '修改时间' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: '全部' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: '升序排列' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: '降序排列' })).not.toBeInTheDocument();
  });

  it('sorts ascending for a new field, reverses repeated selections, and resets direction on field changes', () => {
    const onVisibleFileOrderChange = vi.fn();
    renderExplorer({ onVisibleFileOrderChange });

    expect(getFileOrder()).toEqual(['charlie', 'alpha', 'bravo']);
    fireEvent.click(getSortButton());
    // The default field is type, so selecting it again reverses the current order.
    fireEvent.click(screen.getByRole('menuitemradio', { name: /^类型/ }));
    expect(getFileOrder()).toEqual(['bravo', 'alpha', 'charlie']);
    expect(getSortButton()).toHaveAccessibleName('排序设置：类型（降序）');
    expect(onVisibleFileOrderChange).toHaveBeenLastCalledWith(['bravo', 'alpha', 'charlie']);

    fireEvent.click(screen.getByRole('menuitemradio', { name: /^文件名/ }));
    expect(getFileOrder()).toEqual(['alpha', 'bravo', 'charlie']);
    expect(getSortButton()).toHaveAccessibleName('排序设置：文件名（升序）');
    expect(onVisibleFileOrderChange).toHaveBeenLastCalledWith(['alpha', 'bravo', 'charlie']);

    fireEvent.click(screen.getByRole('menuitemradio', { name: /^文件名/ }));
    expect(getFileOrder()).toEqual(['charlie', 'bravo', 'alpha']);
    expect(getSortButton()).toHaveAccessibleName('排序设置：文件名（降序）');
    expect(screen.getByRole('menuitemradio', { name: '文件名 降序' })).toHaveAttribute(
      'aria-checked',
      'true',
    );
    expect(onVisibleFileOrderChange).toHaveBeenLastCalledWith(['charlie', 'bravo', 'alpha']);

    fireEvent.click(screen.getByRole('menuitemradio', { name: /^文件名/ }));
    expect(getFileOrder()).toEqual(['alpha', 'bravo', 'charlie']);

    fireEvent.click(screen.getByRole('menuitemradio', { name: /^修改时间/ }));
    expect(getFileOrder()).toEqual(['bravo', 'alpha', 'charlie']);
    expect(getSortButton()).toHaveAccessibleName('排序设置：修改时间（升序）');
    fireEvent.click(screen.getByRole('menuitemradio', { name: /^修改时间/ }));
    expect(getFileOrder()).toEqual(['charlie', 'alpha', 'bravo']);
    expect(getSortButton()).toHaveAccessibleName('排序设置：修改时间（降序）');

    fireEvent.click(screen.getByRole('menuitemradio', { name: /^类型/ }));
    expect(getFileOrder()).toEqual(['charlie', 'alpha', 'bravo']);
    expect(getSortButton()).toHaveAccessibleName('排序设置：类型（升序）');
    expect(onVisibleFileOrderChange).toHaveBeenLastCalledWith(['charlie', 'alpha', 'bravo']);
  });

  it('toggles the sort menu on click and closes it immediately on outside click or Escape', () => {
    renderExplorer();
    fireEvent.click(getSortButton());
    expect(getSortButton()).toHaveAttribute('aria-expanded', 'true');
    // Include mousedown, which previously could close and reopen a dropdown in one click.
    fireEvent.mouseDown(getSortButton());
    fireEvent.click(getSortButton());
    expect(screen.queryByRole('menu', { name: '文件排序' })).not.toBeInTheDocument();

    fireEvent.click(getSortButton());
    fireEvent.mouseDown(document.body);
    expect(screen.queryByRole('menu', { name: '文件排序' })).not.toBeInTheDocument();

    fireEvent.click(getSortButton());
    fireEvent.click(screen.getByRole('menuitemradio', { name: '文件名' }));
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(screen.queryByRole('menu', { name: '文件排序' })).not.toBeInTheDocument();
    expect(getFileOrder()).toEqual(['alpha', 'bravo', 'charlie']);
  });
});
