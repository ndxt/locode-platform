import React from 'react';
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { FSTreeNode, WorkspaceTextSearchResult } from '@shenbi/editor-core';
import { WorkspaceSearchPalette } from './WorkspaceSearchPalette';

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
        docType: 'page',
        path: '/业务目录/用户列表',
      },
      {
        id: 'api-1',
        name: '用户接口',
        type: 'file',
        docType: 'api',
        path: '/业务目录/用户接口',
      },
    ],
  },
  { id: 'page-2', name: '首页', type: 'file', docType: 'page', path: '/首页' },
  { id: 'flow-1', name: '审批流程', type: 'file', docType: 'flow', path: '/审批流程' },
];

function renderWorkspaceSearchPalette(
  overrides: Partial<React.ComponentProps<typeof WorkspaceSearchPalette>> = {},
) {
  const onOpenFile = vi.fn();
  const onClose = vi.fn();
  const renderResult = render(
    <WorkspaceSearchPalette
      tree={SEARCH_TREE}
      open
      onClose={onClose}
      onOpenFile={onOpenFile}
      {...overrides}
    />,
  );
  return { ...renderResult, onOpenFile, onClose };
}

const EMPTY_TEXT_RESULT: WorkspaceTextSearchResult = {
  matches: [],
  searchedFiles: 4,
  failedFileIds: [],
  truncated: false,
  complete: true,
};

function textResult(
  text = '申请正文包含 Needle 内容',
  fileId = 'page-1',
): WorkspaceTextSearchResult {
  const matchStart = text.toLowerCase().indexOf('needle');
  return {
    ...EMPTY_TEXT_RESULT,
    matches: [
      { fileId, lineNumber: 3, columnNumber: matchStart + 1, text, matchStart, matchLength: 6 },
    ],
  };
}

function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (reason: unknown) => void;
  const promise = new Promise<T>((onResolve, onReject) => {
    resolve = onResolve;
    reject = onReject;
  });
  return { promise, resolve, reject };
}

async function advanceSearch() {
  await act(async () => {
    await vi.advanceTimersByTimeAsync(300);
  });
}

function enterTextSearch(query = 'needle') {
  fireEvent.click(screen.getByRole('tab', { name: '全文检索' }));
  fireEvent.change(screen.getByRole('textbox'), { target: { value: query } });
}

afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

describe('WorkspaceSearchPalette', () => {
  it('renders nothing when closed', () => {
    render(
      <WorkspaceSearchPalette
        tree={SEARCH_TREE}
        open={false}
        onClose={vi.fn()}
        onOpenFile={vi.fn()}
      />,
    );

    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('lists all workspace files when opened without a query', () => {
    renderWorkspaceSearchPalette();

    expect(screen.getByRole('option', { name: /用户列表/ })).toBeInTheDocument();
    expect(screen.getByRole('option', { name: /用户接口/ })).toBeInTheDocument();
    expect(screen.getByRole('option', { name: /首页/ })).toBeInTheDocument();
    expect(screen.getByRole('option', { name: /审批流程/ })).toBeInTheDocument();
  });

  it('filters files by name query', () => {
    renderWorkspaceSearchPalette();

    fireEvent.change(screen.getByRole('textbox'), { target: { value: '用户' } });

    expect(screen.getByRole('option', { name: /用户列表/ })).toBeInTheDocument();
    expect(screen.getByRole('option', { name: /用户接口/ })).toBeInTheDocument();
    expect(screen.queryByRole('option', { name: /首页/ })).toBeNull();
    expect(screen.queryByRole('option', { name: /审批流程/ })).toBeNull();
  });

  it('filters files by the selected type entry', () => {
    renderWorkspaceSearchPalette();

    fireEvent.click(screen.getByRole('button', { name: '按类型过滤' }));
    fireEvent.click(screen.getByRole('menuitemradio', { name: '流程' }));

    expect(screen.getByRole('option', { name: /审批流程/ })).toBeInTheDocument();
    expect(screen.queryByRole('option', { name: /用户列表/ })).toBeNull();
    expect(screen.queryByRole('option', { name: /首页/ })).toBeNull();
  });

  it('opens the clicked file with node info and closes the palette', () => {
    const { onOpenFile, onClose } = renderWorkspaceSearchPalette();

    fireEvent.click(screen.getByRole('option', { name: /用户列表/ }));

    expect(onOpenFile).toHaveBeenCalledTimes(1);
    expect(onOpenFile).toHaveBeenCalledWith('page-1', {
      fileId: 'page-1',
      docType: 'page',
    });
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('opens the selected file with Enter and closes with Escape', () => {
    const { onOpenFile, onClose } = renderWorkspaceSearchPalette();

    const input = screen.getByRole('textbox');
    fireEvent.keyDown(input, { key: 'ArrowDown' });
    fireEvent.keyDown(input, { key: 'Enter' });

    expect(onOpenFile).toHaveBeenCalledTimes(1);
    expect(onClose).toHaveBeenCalledTimes(1);

    fireEvent.keyDown(input, { key: 'Escape' });

    expect(onClose).toHaveBeenCalledTimes(2);
  });

  it('matches directory paths and ranks a filename prefix before a containing name', () => {
    renderWorkspaceSearchPalette({
      tree: [
        {
          id: 'contains',
          name: 'List user',
          type: 'file',
          docType: 'requirement',
          path: '/notes/list',
        },
        {
          id: 'prefix',
          name: 'user details',
          type: 'file',
          docType: 'requirement',
          path: '/notes/details',
        },
        {
          id: 'path',
          name: 'Overview',
          type: 'file',
          docType: 'requirement',
          path: '/user/Overview',
        },
      ],
    });
    fireEvent.change(screen.getByRole('textbox'), { target: { value: 'USER' } });

    expect(screen.getAllByRole('option').map((item) => item.textContent)).toEqual([
      'user detailsnotes/details',
      'List usernotes/list',
      'Overviewuser',
    ]);
  });

  it('supports accessible tab navigation without closing on Tab', () => {
    const { onClose } = renderWorkspaceSearchPalette();
    const filesTab = screen.getByRole('tab', { name: '文件搜索' });
    const textTab = screen.getByRole('tab', { name: '全文检索' });
    expect(filesTab).toHaveAttribute('aria-selected', 'true');
    expect(filesTab).toHaveAttribute('tabindex', '0');
    expect(textTab).toHaveAttribute('tabindex', '-1');
    fireEvent.keyDown(screen.getByRole('textbox'), { key: 'Tab' });
    expect(onClose).not.toHaveBeenCalled();
    fireEvent.keyDown(filesTab, { key: 'ArrowRight' });
    expect(textTab).toHaveAttribute('aria-selected', 'true');
    expect(textTab).toHaveFocus();
    fireEvent.keyDown(textTab, { key: 'Home' });
    expect(filesTab).toHaveFocus();
    expect(filesTab).toHaveAttribute('aria-selected', 'true');
    fireEvent.keyDown(filesTab, { key: 'Escape' });
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('supports keyboard navigation inside the type filter menu', () => {
    renderWorkspaceSearchPalette();
    const filter = screen.getByRole('button', { name: '按类型过滤' });
    fireEvent.keyDown(filter, { key: 'ArrowDown' });
    const entries = screen.getAllByRole('menuitemradio');
    expect(entries[0]).toHaveFocus();
    fireEvent.keyDown(entries[0]!, { key: 'End' });
    expect(entries.at(-1)).toHaveFocus();
    fireEvent.keyDown(entries.at(-1)!, { key: 'ArrowDown' });
    expect(entries[0]).toHaveFocus();
  });

  it('keeps keyboard focus inside the modal and restores the trigger when closed', () => {
    const trigger = document.createElement('button');
    document.body.append(trigger);
    trigger.focus();
    const { rerender, onClose, onOpenFile } = renderWorkspaceSearchPalette();
    expect(screen.getByRole('textbox')).toHaveFocus();
    const filesTab = screen.getByRole('tab', { name: '文件搜索' });
    const filter = screen.getByRole('button', { name: '按类型过滤' });
    filter.focus();
    fireEvent.keyDown(filter, { key: 'Tab' });
    expect(filesTab).toHaveFocus();
    fireEvent.keyDown(filesTab, { key: 'Tab', shiftKey: true });
    expect(filter).toHaveFocus();
    expect(onClose).not.toHaveBeenCalled();
    rerender(
      <WorkspaceSearchPalette
        tree={SEARCH_TREE}
        open={false}
        onClose={onClose}
        onOpenFile={onOpenFile}
      />,
    );
    expect(trigger).toHaveFocus();
    trigger.remove();
  });

  it('reports missing text search capability instead of displaying zero results', () => {
    renderWorkspaceSearchPalette();
    enterTextSearch();
    expect(screen.getByRole('status')).toHaveTextContent('当前工作区未提供全文检索能力');
    expect(screen.queryByText('没有匹配的正文')).toBeNull();
  });

  it('debounces body search, keeps filenames out of its eligibility filter, and safely highlights text', async () => {
    vi.useFakeTimers();
    const searchText = vi.fn().mockResolvedValue(textResult('<script> Needle </script>'));
    const { onOpenFile, onClose, container } = renderWorkspaceSearchPalette({ searchText });
    enterTextSearch();
    await act(async () => {
      await vi.advanceTimersByTimeAsync(299);
    });
    expect(searchText).not.toHaveBeenCalled();
    await act(async () => {
      await vi.advanceTimersByTimeAsync(1);
    });

    expect(searchText).toHaveBeenCalledTimes(1);
    const [query, files, signal] = searchText.mock.calls[0]!;
    expect(query).toBe('needle');
    expect(files.map((node: FSTreeNode) => node.id).sort()).toEqual([
      'api-1',
      'flow-1',
      'page-1',
      'page-2',
    ]);
    expect(signal.aborted).toBe(false);
    const option = screen.getByRole('option', { name: /用户列表/ });
    expect(option).toHaveTextContent('第 3 行');
    expect(option).toHaveTextContent('<script> Needle </script>');
    expect(within(option).getByText('Needle', { selector: 'mark' })).toBeInTheDocument();
    expect(container.querySelector('script')).toBeNull();
    fireEvent.click(option);
    expect(onOpenFile).toHaveBeenCalledWith('page-1', { fileId: 'page-1', docType: 'page' });
    expect(onClose).toHaveBeenCalledTimes(1);
    expect(signal.aborted).toBe(true);
  });

  it('shares the type filter between tabs and only searches matching file types', async () => {
    vi.useFakeTimers();
    const searchText = vi.fn().mockResolvedValue(textResult('needle', 'flow-1'));
    renderWorkspaceSearchPalette({ searchText });
    fireEvent.click(screen.getByRole('button', { name: '按类型过滤' }));
    fireEvent.click(screen.getByRole('menuitemradio', { name: '流程' }));
    enterTextSearch();
    await advanceSearch();
    expect(searchText.mock.calls[0]![1].map((node: FSTreeNode) => node.id)).toEqual(['flow-1']);
    expect(screen.getByRole('option', { name: /审批流程/ })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('tab', { name: '文件搜索' }));
    expect(screen.getByRole('textbox')).toHaveValue('needle');
    fireEvent.change(screen.getByRole('textbox'), { target: { value: '' } });
    expect(screen.getAllByRole('option')).toHaveLength(1);
    expect(screen.getByRole('option', { name: /审批流程/ })).toBeInTheDocument();
  });

  it('discards a slow previous query even when its search promise resolves after cancellation', async () => {
    vi.useFakeTimers();
    const previous = deferred<WorkspaceTextSearchResult>();
    const current = deferred<WorkspaceTextSearchResult>();
    const searchText = vi
      .fn()
      .mockReturnValueOnce(previous.promise)
      .mockReturnValueOnce(current.promise);
    renderWorkspaceSearchPalette({ searchText });
    enterTextSearch('old');
    await advanceSearch();
    const oldSignal = searchText.mock.calls[0]![2] as AbortSignal;
    fireEvent.change(screen.getByRole('textbox'), { target: { value: 'needle' } });
    expect(oldSignal.aborted).toBe(true);
    await advanceSearch();
    await act(async () => {
      current.resolve(textResult());
    });
    expect(screen.getByRole('option', { name: /用户列表/ })).toBeInTheDocument();
    await act(async () => {
      previous.resolve(textResult('old needle', 'api-1'));
    });
    expect(screen.queryByRole('option', { name: /用户接口/ })).toBeNull();
    expect(screen.getByRole('option', { name: /用户列表/ })).toBeInTheDocument();
  });

  it('prevents opening stale results while a changed query is loading', async () => {
    vi.useFakeTimers();
    const pending = deferred<WorkspaceTextSearchResult>();
    const searchText = vi
      .fn()
      .mockResolvedValueOnce(textResult())
      .mockReturnValueOnce(pending.promise);
    const { onOpenFile } = renderWorkspaceSearchPalette({ searchText });
    enterTextSearch();
    await advanceSearch();
    expect(screen.getByRole('option', { name: /用户列表/ })).toBeInTheDocument();
    fireEvent.change(screen.getByRole('textbox'), { target: { value: 'different' } });
    fireEvent.keyDown(screen.getByRole('textbox'), { key: 'Enter' });
    expect(screen.queryByRole('option')).toBeNull();
    expect(screen.getByRole('listbox')).toHaveAttribute('aria-busy', 'true');
    expect(onOpenFile).not.toHaveBeenCalled();
    await advanceSearch();
    expect(onOpenFile).not.toHaveBeenCalled();
  });

  it('does not invoke text search after closing during the debounce window', async () => {
    vi.useFakeTimers();
    const searchText = vi.fn().mockResolvedValue(EMPTY_TEXT_RESULT);
    renderWorkspaceSearchPalette({ searchText });
    enterTextSearch();
    fireEvent.keyDown(document, { key: 'Escape' });
    await advanceSearch();
    expect(searchText).not.toHaveBeenCalled();
  });

  it.each(['tab', 'filter', 'close'] as const)(
    'cancels an in-flight text query when changing %s',
    async (action) => {
      vi.useFakeTimers();
      const pending = deferred<WorkspaceTextSearchResult>();
      const searchText = vi.fn().mockReturnValue(pending.promise);
      const { onClose } = renderWorkspaceSearchPalette({ searchText });
      enterTextSearch();
      await advanceSearch();
      const signal = searchText.mock.calls[0]![2] as AbortSignal;
      if (action === 'tab') fireEvent.click(screen.getByRole('tab', { name: '文件搜索' }));
      if (action === 'filter') {
        fireEvent.click(screen.getByRole('button', { name: '按类型过滤' }));
        fireEvent.click(screen.getByRole('menuitemradio', { name: '流程' }));
      }
      if (action === 'close') {
        fireEvent.keyDown(document, { key: 'Escape' });
        expect(onClose).toHaveBeenCalledTimes(1);
      }
      expect(signal.aborted).toBe(true);
      await act(async () => {
        pending.resolve(textResult());
      });
      expect(screen.queryByText('申请正文包含')).toBeNull();
    },
  );

  it('cancels and clears a search when the workspace scope changes', async () => {
    vi.useFakeTimers();
    const pending = deferred<WorkspaceTextSearchResult>();
    const searchText = vi.fn().mockReturnValue(pending.promise);
    const { rerender, onClose, onOpenFile } = renderWorkspaceSearchPalette({
      searchText,
      scopeId: 'old',
    });
    enterTextSearch();
    await advanceSearch();
    const signal = searchText.mock.calls[0]![2] as AbortSignal;
    rerender(
      <WorkspaceSearchPalette
        tree={SEARCH_TREE}
        open
        onClose={onClose}
        onOpenFile={onOpenFile}
        searchText={searchText}
        scopeId="new"
      />,
    );
    expect(signal.aborted).toBe(true);
    expect(screen.getByRole('textbox')).toHaveValue('');
    await act(async () => {
      pending.resolve(textResult());
    });
    expect(screen.queryByRole('option')).toBeNull();
    expect(screen.getByRole('status')).toHaveTextContent('输入关键词');
  });

  it('resets to the file tab when reopened and cancels pending work when closed', async () => {
    vi.useFakeTimers();
    const pending = deferred<WorkspaceTextSearchResult>();
    const searchText = vi.fn().mockReturnValue(pending.promise);
    const { rerender, onClose, onOpenFile } = renderWorkspaceSearchPalette({ searchText });
    enterTextSearch();
    await advanceSearch();
    const signal = searchText.mock.calls[0]![2] as AbortSignal;
    rerender(
      <WorkspaceSearchPalette
        tree={SEARCH_TREE}
        open={false}
        onClose={onClose}
        onOpenFile={onOpenFile}
        searchText={searchText}
      />,
    );
    expect(signal.aborted).toBe(true);
    rerender(
      <WorkspaceSearchPalette
        tree={SEARCH_TREE}
        open
        onClose={onClose}
        onOpenFile={onOpenFile}
        searchText={searchText}
      />,
    );
    expect(screen.getByRole('tab', { name: '文件搜索' })).toHaveAttribute('aria-selected', 'true');
    expect(screen.getByRole('textbox')).toHaveValue('');
    expect(screen.getAllByRole('option')).toHaveLength(4);
  });

  it('reports empty results and unreadable files without duplicating incomplete warnings', async () => {
    vi.useFakeTimers();
    const searchText = vi.fn().mockResolvedValue({
      ...EMPTY_TEXT_RESULT,
      searchedFiles: 2,
      failedFileIds: ['page-1'],
      complete: false,
      truncated: false,
    });
    renderWorkspaceSearchPalette({ searchText });
    enterTextSearch();
    await advanceSearch();
    expect(screen.getByText('没有匹配的正文')).toBeInTheDocument();
    expect(screen.getByText('检索了 2 个文件，找到 0 处匹配')).toBeInTheDocument();
    expect(screen.getByText(/1 个文件正文读取失败/)).toBeInTheDocument();
    expect(screen.queryByText(/部分文件正文尚不可用/)).toBeNull();
  });

  it('reports incomplete coverage when no individual unreadable file identities are provided', async () => {
    vi.useFakeTimers();
    const searchText = vi.fn().mockResolvedValue({ ...EMPTY_TEXT_RESULT, complete: false });
    renderWorkspaceSearchPalette({ searchText });
    enterTextSearch();
    await advanceSearch();
    expect(screen.getByText(/部分文件正文尚不可用/)).toBeInTheDocument();
    expect(screen.queryByText(/文件正文读取失败/)).toBeNull();
  });

  it('displays all returned full-text matches and reports their actual count when truncated', async () => {
    vi.useFakeTimers();
    const result = textResult('needle');
    result.matches = Array.from({ length: 200 }, (_, index) => ({
      ...result.matches[0]!,
      lineNumber: index + 1,
    }));
    result.truncated = true;
    const searchText = vi.fn().mockResolvedValue(result);
    renderWorkspaceSearchPalette({ searchText });
    enterTextSearch();
    await advanceSearch();
    expect(screen.getAllByRole('option')).toHaveLength(200);
    expect(screen.getByText(/仅显示前 200 条结果/)).toBeInTheDocument();
    expect(screen.queryByText(/仅显示前 100 条结果/)).toBeNull();
  });

  it('reports a rejected text search as an error and keeps it distinct from empty results', async () => {
    vi.useFakeTimers();
    const searchText = vi.fn().mockRejectedValue(new Error('offline'));
    renderWorkspaceSearchPalette({ searchText });
    enterTextSearch();
    await advanceSearch();
    expect(screen.getByRole('alert')).toHaveTextContent('全文检索失败');
    expect(screen.queryByText('没有匹配的正文')).toBeNull();
  });

  it('opens a selected full-text result with Enter and forwards document and remote identity', async () => {
    vi.useFakeTimers();
    const node = {
      ...SEARCH_TREE[2]!,
      docType: 'requirement' as const,
      remoteId: 'remote-1',
    };
    const searchText = vi.fn().mockResolvedValue(textResult('needle', node.id));
    const { onOpenFile } = renderWorkspaceSearchPalette({ tree: [node], searchText });
    enterTextSearch();
    await advanceSearch();
    fireEvent.keyDown(screen.getByRole('textbox'), { key: 'Enter' });
    expect(onOpenFile).toHaveBeenCalledWith(node.id, {
      fileId: node.id,
      docType: 'requirement',
      remoteId: 'remote-1',
    });
  });
});
