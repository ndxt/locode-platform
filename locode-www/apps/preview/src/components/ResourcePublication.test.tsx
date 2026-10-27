import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { i18n } from '@shenbi/i18n';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  ResourcePublicationBadge,
  ResourcePublicationFolderBadge,
  ResourcePublicationPanel,
  ResourcePublicationToolbar,
  PublicationEntry,
} from './ResourcePublication';
import type { ResourcePublicationTarget } from '../../../locode-shell/src/locode/resource-publication';

function target(
  id: string,
  state: 'unpublished' | 'published' | 'modified' | 'unknown' = 'unpublished',
): ResourcePublicationTarget {
  return {
    resourceId: id,
    name: id,
    fileId: id,
    fileType: 'page',
    relatedFileIds: [id],
    syncStatus: 'clean',
    status: {
      resourceId: id,
      name: id,
      fileType: 'page',
      status: state,
      hasPublishedVersion: state === 'published' || state === 'modified',
      draftDigest: 'draft',
      publishedDigest: state === 'published' ? 'draft' : null,
      contentRevision: '1',
      publishTime: null,
    },
  };
}

function listedResources() {
  return screen
    .getAllByRole('checkbox', { name: /^选择 / })
    .map((checkbox) => checkbox.getAttribute('aria-label')?.replace(/^选择 /, ''));
}

beforeEach(async () => {
  await i18n.changeLanguage('zh-CN');
  const computedStyle = window.getComputedStyle;
  vi.spyOn(window, 'getComputedStyle').mockImplementation((element) => computedStyle(element));
  vi.stubGlobal(
    'matchMedia',
    vi.fn(() => ({ matches: false, addListener() {}, removeListener() {} })),
  );
  vi.stubGlobal(
    'ResizeObserver',
    class {
      observe() {}
      unobserve() {}
      disconnect() {}
    },
  );
});
afterEach(async () => {
  cleanup();
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  await i18n.changeLanguage('zh-CN');
});

describe('page publication controls', () => {
  it('aggregates nested publication states once per state and clears dots when all are published', () => {
    const node = {
      id: 'folder',
      name: 'folder',
      type: 'directory' as const,
      path: '/folder',
      children: [
        {
          id: 'nested',
          name: 'nested',
          type: 'directory' as const,
          path: '/folder/nested',
          children: ['a', 'b', 'c'].map((id) => ({
            id,
            name: id,
            type: 'file' as const,
            path: `/folder/nested/${id}`,
          })),
        },
      ],
    };
    const { rerender } = render(
      <ResourcePublicationFolderBadge
        node={node}
        targets={[
          target('a', 'modified'),
          target('b', 'modified'),
          target('c', 'unpublished'),
          target('outside', 'unknown'),
        ]}
      />,
    );
    expect(screen.getAllByLabelText('待发布更新')).toHaveLength(1);
    expect(screen.getByLabelText('待发布更新')).toHaveStyle({ backgroundColor: '#d97706' });
    expect(screen.getAllByLabelText('未发布')).toHaveLength(1);
    expect(screen.queryByLabelText('状态未知')).not.toBeInTheDocument();
    rerender(
      <ResourcePublicationFolderBadge
        node={node}
        targets={['a', 'b', 'c'].map((id) => target(id, 'published'))}
      />,
    );
    expect(screen.queryByLabelText('待发布更新')).not.toBeInTheDocument();
    expect(screen.queryByLabelText('未发布')).not.toBeInTheDocument();
  });

  it('reaches 100% when the last result ends publishing and hides after a short pause', () => {
    vi.useFakeTimers();
    const props = {
      open: true,
      targets: [target('页面一'), target('页面二')],
      dirtyIds: new Set<string>(),
      loading: false,
      onClose: vi.fn(),
      onRefresh: vi.fn(),
      onPublish: vi.fn(),
    };
    const queued = {
      'page:页面一': { resourceId: '页面一', fileType: 'page', phase: 'queued' },
      'page:页面二': { resourceId: '页面二', fileType: 'page', phase: 'queued' },
    } as const;
    const { rerender } = render(<ResourcePublicationPanel {...props} busy={false} results={{}} />);
    expect(screen.queryByRole('progressbar')).not.toBeInTheDocument();
    rerender(<ResourcePublicationPanel {...props} busy results={queued} />);
    expect(screen.getByRole('progressbar', { name: '发布中 0/2' })).toHaveAttribute(
      'aria-valuenow',
      '0',
    );
    const halfway = {
      ...queued,
      'page:页面一': { ...queued['page:页面一'], phase: 'success' as const },
    };
    rerender(<ResourcePublicationPanel {...props} busy results={halfway} />);
    expect(screen.getByRole('progressbar', { name: '发布中 1/2' })).toHaveAttribute(
      'aria-valuenow',
      '50',
    );
    const done = {
      ...halfway,
      'page:页面二': { ...queued['page:页面二'], phase: 'failed' as const },
    };
    rerender(<ResourcePublicationPanel {...props} busy={false} results={done} />);
    expect(screen.getByRole('progressbar', { name: '发布中 2/2' })).toHaveAttribute(
      'aria-valuenow',
      '100',
    );
    act(() => vi.advanceTimersByTime(1999));
    expect(screen.getByRole('progressbar')).toHaveAttribute('aria-valuenow', '100');
    act(() => vi.advanceTimersByTime(1));
    expect(screen.queryByRole('progressbar')).not.toBeInTheDocument();

    // Saving/previewing another resource must not replay the completed batch.
    rerender(<ResourcePublicationPanel {...props} busy results={done} />);
    expect(screen.queryByRole('progressbar')).not.toBeInTheDocument();
  });

  it('keeps a new batch visible when the previous completion timer expires', () => {
    vi.useFakeTimers();
    const props = {
      open: true,
      targets: [target('页面一')],
      dirtyIds: new Set<string>(),
      loading: false,
      onClose: vi.fn(),
      onRefresh: vi.fn(),
      onPublish: vi.fn(),
    };
    const queued = {
      'page:页面一': { resourceId: '页面一', fileType: 'page', phase: 'queued' },
    } as const;
    const done = {
      'page:页面一': { ...queued['page:页面一'], phase: 'skipped' as const },
    };
    const { rerender } = render(<ResourcePublicationPanel {...props} busy results={queued} />);
    rerender(<ResourcePublicationPanel {...props} busy={false} results={done} />);
    expect(screen.getByRole('progressbar')).toHaveAttribute('aria-valuenow', '100');
    act(() => vi.advanceTimersByTime(500));
    rerender(<ResourcePublicationPanel {...props} busy results={queued} />);
    act(() => vi.advanceTimersByTime(2000));
    expect(screen.getByRole('progressbar')).toHaveAttribute('aria-valuenow', '0');
    rerender(<ResourcePublicationPanel {...props} busy={false} results={done} />);
    act(() => vi.advanceTimersByTime(1999));
    expect(screen.getByRole('progressbar')).toHaveAttribute('aria-valuenow', '100');
    act(() => vi.advanceTimersByTime(1));
    expect(screen.queryByRole('progressbar')).not.toBeInTheDocument();
  });

  it('does not replay completed progress when reopening the panel', () => {
    vi.useFakeTimers();
    const props = {
      targets: [target('页面一')],
      dirtyIds: new Set<string>(),
      loading: false,
      onClose: vi.fn(),
      onRefresh: vi.fn(),
      onPublish: vi.fn(),
    };
    const queued = {
      'page:页面一': { resourceId: '页面一', fileType: 'page', phase: 'queued' },
    } as const;
    const done = {
      'page:页面一': { ...queued['page:页面一'], phase: 'success' as const },
    };
    const { rerender } = render(<ResourcePublicationPanel {...props} open busy results={queued} />);
    rerender(<ResourcePublicationPanel {...props} open busy={false} results={done} />);
    expect(screen.getByRole('progressbar')).toHaveAttribute('aria-valuenow', '100');
    rerender(<ResourcePublicationPanel {...props} open={false} busy={false} results={done} />);
    rerender(<ResourcePublicationPanel {...props} open busy={false} results={done} />);
    expect(screen.queryByRole('progressbar')).not.toBeInTheDocument();
    act(() => vi.advanceTimersByTime(2000));
    expect(screen.queryByRole('progressbar')).not.toBeInTheDocument();
  });

  it('updates chrome without resetting search or selection or triggering publication', async () => {
    const onRefresh = vi.fn();
    const onPublish = vi.fn();
    render(
      <ResourcePublicationPanel
        open
        targets={[target('业务页面')]}
        dirtyIds={new Set()}
        loading={false}
        busy={false}
        results={{}}
        onClose={vi.fn()}
        onRefresh={onRefresh}
        onPublish={onPublish}
      />,
    );
    const input = screen.getByPlaceholderText('搜索页面或接口');
    fireEvent.change(input, { target: { value: '业务' } });
    const selection = screen.getByRole('checkbox', { name: '选择 业务页面' });
    const checked = (selection as HTMLInputElement).checked;
    await act(async () => {
      await i18n.changeLanguage('en-US');
    });
    expect(screen.getByPlaceholderText('Search pages or APIs')).toBe(input);
    expect(input).toHaveValue('业务');
    expect(screen.getByRole('checkbox', { name: 'Select 业务页面' })).toBe(selection);
    expect((selection as HTMLInputElement).checked).toBe(checked);
    expect(screen.getByRole('button', { name: 'Confirm Publication' })).toBeEnabled();
    expect(screen.getByText('业务页面')).toBeInTheDocument();
    expect(onRefresh).not.toHaveBeenCalled();
    expect(onPublish).not.toHaveBeenCalled();
    await act(async () => {
      await i18n.changeLanguage('zh-CN');
    });
    expect(screen.getByPlaceholderText('搜索页面或接口')).toBe(input);
    expect(input).toHaveValue('业务');
  });

  it('sorts publication states in both directions and keeps selections through filtering', () => {
    const published = target('业务已发布', 'published');
    const missing = { ...target('业务状态待确认'), status: undefined };
    const modified = { ...target('业务接口更新', 'modified'), fileType: 'api' as const };
    const unpublished = target('业务未发布');
    const unknown = target('业务状态未知', 'unknown');
    const onPublish = vi.fn();
    const onRefresh = vi.fn();
    render(
      <ResourcePublicationPanel
        open
        targets={[published, missing, modified, unpublished, unknown]}
        dirtyIds={new Set()}
        loading={false}
        busy={false}
        results={{}}
        onClose={vi.fn()}
        onRefresh={onRefresh}
        onPublish={onPublish}
      />,
    );
    expect(listedResources()).toEqual([
      modified.name,
      unpublished.name,
      published.name,
      missing.name,
      unknown.name,
    ]);
    fireEvent.click(screen.getByRole('checkbox', { name: `选择 ${modified.name}` }));
    fireEvent.click(screen.getByRole('checkbox', { name: `选择 ${published.name}` }));
    const header = screen.getByRole('columnheader', { name: /发布状态/ });

    fireEvent.click(header);
    expect(header).toHaveAttribute('aria-sort', 'ascending');
    expect(listedResources()).toEqual([
      unpublished.name,
      modified.name,
      published.name,
      missing.name,
      unknown.name,
    ]);
    fireEvent.click(header);
    expect(header).toHaveAttribute('aria-sort', 'descending');
    expect(listedResources()).toEqual([
      missing.name,
      unknown.name,
      published.name,
      modified.name,
      unpublished.name,
    ]);

    fireEvent.click(screen.getByRole('radio', { name: '接口' }));
    expect(listedResources()).toEqual([modified.name]);
    expect(screen.getByRole('checkbox', { name: `选择 ${modified.name}` })).not.toBeChecked();
    fireEvent.click(screen.getByRole('radio', { name: '全部' }));
    const search = screen.getByPlaceholderText('搜索页面或接口');
    fireEvent.change(search, { target: { value: '业务已发布' } });
    expect(listedResources()).toEqual([published.name]);
    expect(screen.getByRole('checkbox', { name: `选择 ${published.name}` })).toBeChecked();
    fireEvent.change(search, { target: { value: '' } });
    expect(screen.getByRole('checkbox', { name: `选择 ${unpublished.name}` })).toBeChecked();
    expect(screen.getByRole('checkbox', { name: `选择 ${missing.name}` })).toBeDisabled();
    expect(screen.getByRole('checkbox', { name: `选择 ${unknown.name}` })).toBeDisabled();
    expect(screen.getByRole('button', { name: '确认发布' })).toBeEnabled();
    expect(onPublish).not.toHaveBeenCalled();
    expect(onRefresh).not.toHaveBeenCalled();

    fireEvent.click(header);
    expect(header).not.toHaveAttribute('aria-sort');
    expect(listedResources()).toEqual([
      modified.name,
      unpublished.name,
      published.name,
      missing.name,
      unknown.name,
    ]);
  });

  it('changes the rendered page size and keeps selection when returning from a single page', async () => {
    const targets = Array.from({ length: 65 }, (_, index) =>
      target(`业务页面 ${String(index + 1).padStart(2, '0')}`),
    );
    const onPublish = vi.fn();
    const onRefresh = vi.fn();
    render(
      <ResourcePublicationPanel
        open
        targets={targets}
        dirtyIds={new Set()}
        loading={false}
        busy={false}
        results={{}}
        onClose={vi.fn()}
        onRefresh={onRefresh}
        onPublish={onPublish}
      />,
    );
    const names = targets.map((resource) => resource.name);
    const changePageSize = async (size: number) => {
      fireEvent.mouseDown(screen.getByRole('combobox'));
      fireEvent.click(await screen.findByTitle(`${size} / page`));
    };

    expect(listedResources()).toEqual(names.slice(0, 20));
    fireEvent.click(screen.getByRole('checkbox', { name: `选择 ${names[0]}` }));
    fireEvent.click(screen.getByTitle('2'));
    expect(listedResources()).toEqual(names.slice(20, 40));
    await changePageSize(10);
    expect(listedResources()).toEqual(names.slice(10, 20));
    fireEvent.click(screen.getByTitle('1'));
    await changePageSize(50);
    expect(listedResources()).toEqual(names.slice(0, 50));
    await changePageSize(100);
    expect(listedResources()).toEqual(names);
    await changePageSize(10);
    expect(listedResources()).toEqual(names.slice(0, 10));

    const search = screen.getByPlaceholderText('搜索页面或接口');
    fireEvent.change(search, { target: { value: names[64] } });
    expect(listedResources()).toEqual([names[64]]);
    expect(screen.getByRole('checkbox', { name: `选择 ${names[64]}` })).toBeChecked();
    fireEvent.change(search, { target: { value: '' } });
    expect(listedResources()).toEqual(names.slice(0, 10));
    expect(screen.getByRole('checkbox', { name: `选择 ${names[0]}` })).not.toBeChecked();
    expect(screen.getByRole('button', { name: '确认发布' })).toBeEnabled();
    expect(onPublish).not.toHaveBeenCalled();
    expect(onRefresh).not.toHaveBeenCalled();
  }, 15000);

  it('sorts last publication chronologically for numeric and offset times, including empty values', () => {
    const latest = target('最近发布', 'published');
    latest.status!.publishTime = Date.UTC(2026, 9, 19, 7);
    const earliest = target('较早发布', 'published');
    earliest.status!.publishTime = '2026-10-19T09:00:00+08:00';
    const never = target('从未发布');
    const middle = target('稍后发布', 'published');
    middle.status!.publishTime = '2026-10-19T04:00:00Z';
    const missing = { ...target('状态待确认'), status: undefined };
    const onPublish = vi.fn();
    render(
      <ResourcePublicationPanel
        open
        targets={[latest, earliest, never, middle, missing]}
        dirtyIds={new Set()}
        loading={false}
        busy={false}
        results={{}}
        onClose={vi.fn()}
        onRefresh={vi.fn()}
        onPublish={onPublish}
      />,
    );
    const header = screen.getByRole('columnheader', { name: /上次发布/ });
    fireEvent.click(header);
    expect(header).toHaveAttribute('aria-sort', 'ascending');
    expect(listedResources()).toEqual([
      never.name,
      missing.name,
      earliest.name,
      middle.name,
      latest.name,
    ]);
    fireEvent.click(header);
    expect(header).toHaveAttribute('aria-sort', 'descending');
    expect(listedResources()).toEqual([
      latest.name,
      middle.name,
      earliest.name,
      never.name,
      missing.name,
    ]);
    expect(screen.getByRole('checkbox', { name: `选择 ${never.name}` })).toBeChecked();
    expect(screen.getByRole('checkbox', { name: `选择 ${latest.name}` })).not.toBeChecked();
    expect(screen.getByRole('button', { name: '确认发布' })).toBeEnabled();
    expect(onPublish).not.toHaveBeenCalled();
  });

  it('shows unconfirmed publication separately and opens recovery before any publish attempt', async () => {
    const page: ResourcePublicationTarget = {
      ...target('仓库列表查询'),
      fileType: 'api',
      status: undefined,
      syncStatus: 'pending',
      syncIssue: {
        fileId: '仓库列表查询',
        code: 'LOCAL_CONTENT_MISSING',
        message: '本地没有可用正文，请从远端恢复',
        localContentAvailable: false,
        remoteIdentityKnown: true,
      },
    };
    const onRecover = vi.fn();
    const onPublish = vi.fn();
    render(
      <ResourcePublicationPanel
        open
        targets={[page]}
        dirtyIds={new Set()}
        loading={false}
        busy={false}
        results={{}}
        onClose={vi.fn()}
        onRefresh={vi.fn()}
        onPublish={onPublish}
        onRecover={onRecover}
      />,
    );
    expect(screen.getByText('发布状态待确认')).toBeInTheDocument();
    expect(screen.queryByText('未发布')).not.toBeInTheDocument();
    expect(screen.getByText('· 草稿待恢复')).toBeInTheDocument();
    expect(screen.getByRole('checkbox', { name: '选择 仓库列表查询' })).toBeDisabled();
    fireEvent.click(screen.getByRole('button', { name: '处理 仓库列表查询 的同步问题' }));
    expect(onRecover).toHaveBeenCalledExactlyOnceWith('仓库列表查询');
    expect(onPublish).not.toHaveBeenCalled();
  });

  it('opens recovery for the actual blocker and preserves selection without publishing', async () => {
    const page = target('业务页面');
    const onRecover = vi.fn();
    const onPublish = vi.fn();
    render(
      <ResourcePublicationPanel
        open
        targets={[page]}
        dirtyIds={new Set()}
        loading={false}
        busy={false}
        results={{
          'page:业务页面': {
            resourceId: page.resourceId,
            fileType: page.fileType,
            phase: 'failed',
            message: '前序接口阻塞同步',
            recoveryFileId: 'blocking-api',
          },
        }}
        onClose={vi.fn()}
        onRefresh={vi.fn()}
        onPublish={onPublish}
        onRecover={onRecover}
      />,
    );
    fireEvent.click(await screen.findByRole('button', { name: '查看 业务页面 的发布详情' }));
    fireEvent.click(await screen.findByRole('button', { name: '处理同步问题' }));
    expect(onRecover).toHaveBeenCalledWith('blocking-api');
    expect(onPublish).not.toHaveBeenCalled();
    expect(screen.getByRole('button', { name: /确认发布/ })).toBeEnabled();
  });
  it.each(['page', 'api'] as const)(
    'uses an accessible green check only for clean published %s tree nodes',
    (fileType) => {
      const published = { ...target('resource', 'published'), fileType };
      const view = render(<ResourcePublicationBadge target={published} compact />);
      const icon = screen.getByRole('img', { name: '已发布' });
      expect(icon).toHaveAttribute('width', '14');
      expect(icon.closest('[title]')).toHaveAttribute('title', expect.stringContaining('已发布'));
      view.rerender(<ResourcePublicationBadge target={published} compact dirty />);
      expect(screen.queryByRole('img', { name: '已发布' })).not.toBeInTheDocument();
      expect(screen.getByText('正式版已发布')).toBeInTheDocument();
      expect(screen.getByText('· 本地未保存')).toBeInTheDocument();
      view.rerender(
        <ResourcePublicationBadge target={{ ...published, syncStatus: 'pending' }} compact />,
      );
      expect(screen.getByText('· 草稿未同步')).toBeInTheDocument();
      view.rerender(<ResourcePublicationBadge target={published} />);
      expect(screen.getByText('已发布')).toBeInTheDocument();
      expect(screen.queryByRole('img')).not.toBeInTheDocument();
    },
  );

  it.each(['unpublished', 'modified', 'unknown'] as const)(
    'keeps %s text in the tree',
    (status) => {
      const view = render(<ResourcePublicationBadge target={target('resource', status)} compact />);
      expect(view.container.querySelector('svg')).toBeNull();
      expect(view.container.textContent).toMatch(/未发布|待发布更新|状态未知/);
    },
  );

  it.each(['pending', 'syncing', 'error', 'conflict'] as const)(
    'keeps the published green check for metadata-only %s changes',
    (syncStatus) => {
      render(
        <ResourcePublicationBadge
          target={{ ...target('page', 'published'), syncStatus, pendingChange: 'metadata' }}
          compact
        />,
      );
      expect(screen.getByRole('img', { name: '已发布' })).toBeInTheDocument();
      expect(screen.queryByText('· 草稿未同步')).not.toBeInTheDocument();
      expect(screen.queryByText('未发布')).not.toBeInTheDocument();
    },
  );

  it('does not offer republishing an unchanged draft after directory reordering', () => {
    render(
      <ResourcePublicationToolbar
        target={{
          ...target('page', 'published'),
          syncStatus: 'pending',
          pendingChange: 'metadata',
        }}
        dirty={false}
        busy={false}
        onSave={vi.fn()}
        onPreview={vi.fn()}
        onViewPublished={vi.fn()}
        onPublish={vi.fn()}
        onRefresh={vi.fn()}
      />,
    );
    expect(screen.getByRole('button', { name: '已是最新' })).toBeDisabled();
    expect(screen.getByRole('button', { name: '查看正式版' })).toBeEnabled();
    expect(screen.queryByText('· 草稿未同步')).not.toBeInTheDocument();
  });

  it('shows directory synchronization failures separately without selecting a published draft', () => {
    const page = {
      ...target('业务页面', 'published'),
      syncStatus: 'error' as const,
      pendingChange: 'metadata' as const,
    };
    render(
      <ResourcePublicationPanel
        open
        targets={[page]}
        dirtyIds={new Set()}
        loading={false}
        busy={false}
        results={{}}
        onClose={vi.fn()}
        onRefresh={vi.fn()}
        onPublish={vi.fn()}
      />,
    );
    expect(screen.getByText('目录同步失败')).toBeInTheDocument();
    expect(screen.getByRole('checkbox', { name: '选择 业务页面' })).not.toBeChecked();
    expect(screen.getByRole('button', { name: '确认发布' })).toBeDisabled();
    expect(screen.queryByText('· 草稿未同步')).not.toBeInTheDocument();
  });
  it('shows a compact publish entry with a separate pending count', () => {
    const open = vi.fn();
    render(<PublicationEntry count={12} unknown={false} onClick={open} />);
    fireEvent.click(screen.getByRole('button', { name: '发布中心，12 项待发布' }));
    expect(open).toHaveBeenCalledTimes(1);
    expect(screen.getByText('12')).toBeInTheDocument();
  });

  it('offers saving and publication for APIs without page preview links', () => {
    const api = { ...target('接口'), fileType: 'api' as const };
    render(
      <ResourcePublicationToolbar
        target={api}
        dirty
        busy={false}
        onSave={vi.fn()}
        onPreview={vi.fn()}
        onViewPublished={vi.fn()}
        onPublish={vi.fn()}
        onRefresh={vi.fn()}
      />,
    );
    expect(screen.getByRole('button', { name: '保存并发布' })).toBeEnabled();
    expect(screen.queryByRole('button', { name: '草稿预览' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: '查看正式版' })).not.toBeInTheDocument();
  });

  it('separates page/API selections and expands deduplicated failure details on demand', () => {
    const page = target('同名页面');
    const api = { ...target('查询接口'), resourceId: page.resourceId, fileType: 'api' as const };
    const publish = vi.fn();
    render(
      <ResourcePublicationPanel
        open
        targets={[page, api]}
        dirtyIds={new Set()}
        loading={false}
        busy={false}
        results={{
          'api:同名页面': {
            resourceId: page.resourceId,
            fileType: 'api',
            phase: 'failed',
            message: '字段缺失；动作参数不完整；字段缺失',
          },
        }}
        onClose={vi.fn()}
        onRefresh={vi.fn()}
        onPublish={publish}
      />,
    );
    fireEvent.click(screen.getByRole('checkbox', { name: '选择 同名页面' }));
    fireEvent.click(screen.getByRole('button', { name: '确认发布' }));
    expect(publish).toHaveBeenCalledWith([api]);
    expect(screen.queryByText('动作参数不完整')).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: '查看 查询接口 的发布详情' }));
    expect(
      // The shared test setup fixes antd's useId; locate the second dialog by its actual title.
      within(
        screen.getByText('发布失败详情').closest('[role="dialog"]') as HTMLElement,
      ).getAllByRole('listitem'),
    ).toHaveLength(2);
    expect(screen.getByText('动作参数不完整')).toBeInTheDocument();
  });

  it('separates published content from unsaved local changes', () => {
    render(<ResourcePublicationBadge target={target('page', 'published')} dirty />);
    expect(screen.getByText('正式版已发布')).toBeInTheDocument();
    expect(screen.getByText('· 本地未保存')).toBeInTheDocument();
  });

  it('keeps saving and draft preview available when publication status is unknown', () => {
    render(
      <ResourcePublicationToolbar
        target={target('page', 'unknown')}
        dirty
        busy={false}
        onSave={vi.fn()}
        onPreview={vi.fn()}
        onViewPublished={vi.fn()}
        onPublish={vi.fn()}
        onRefresh={vi.fn()}
      />,
    );
    expect(screen.getByRole('button', { name: '保存草稿' })).toBeEnabled();
    expect(screen.getByRole('button', { name: '草稿预览' })).toBeEnabled();
    expect(screen.getByRole('button', { name: '查看正式版' })).toBeDisabled();
    expect(screen.getByRole('button', { name: '保存并发布' })).toBeDisabled();
    expect(screen.getByRole('button', { name: '刷新' })).toBeEnabled();
  });

  it('distinguishes a saved but unsynced draft from the published version', () => {
    const page = { ...target('page', 'published'), syncStatus: 'conflict' as const };
    render(
      <ResourcePublicationToolbar
        target={page}
        dirty={false}
        busy={false}
        onSave={vi.fn()}
        onPreview={vi.fn()}
        onViewPublished={vi.fn()}
        onPublish={vi.fn()}
        onRefresh={vi.fn()}
      />,
    );
    expect(screen.getByText('正式版已发布')).toBeInTheDocument();
    expect(screen.getByText('· 草稿未同步')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: '发布' })).toBeEnabled();
  });

  it('defaults to pending pages, includes inactive dirty pages, and retries only failures', () => {
    const pages = [
      target('新页面'),
      target('已发布', 'published'),
      target('后台更新', 'modified'),
      target('未保存', 'published'),
      target('查询失败', 'unknown'),
    ];
    const publish = vi.fn();
    render(
      <ResourcePublicationPanel
        open
        targets={pages}
        dirtyIds={new Set(['未保存'])}
        loading={false}
        busy={false}
        results={{
          'page:新页面': { resourceId: '新页面', fileType: 'page', phase: 'success' },
          'page:后台更新': {
            resourceId: '后台更新',
            fileType: 'page',
            phase: 'failed',
            message: '同步冲突',
          },
        }}
        onClose={vi.fn()}
        onRefresh={vi.fn()}
        onPublish={publish}
      />,
    );
    expect(screen.getByRole('checkbox', { name: '选择 已发布' })).not.toBeChecked();
    expect(screen.getByRole('checkbox', { name: '选择 未保存' })).toBeChecked();
    expect(screen.getByRole('checkbox', { name: '选择 查询失败' })).toBeDisabled();
    expect(
      screen
        .getAllByRole('checkbox', { name: /^选择 / })
        .map((checkbox) => checkbox.getAttribute('aria-label')),
    ).toEqual(['选择 新页面', '选择 后台更新', '选择 未保存', '选择 已发布', '选择 查询失败']);
    expect(pages.map((page) => page.resourceId)).toEqual([
      '新页面',
      '已发布',
      '后台更新',
      '未保存',
      '查询失败',
    ]);
    fireEvent.click(screen.getByRole('button', { name: '确认发布' }));
    expect(
      publish.mock.calls[0]?.[0].map((page: ResourcePublicationTarget) => page.resourceId),
    ).toEqual(['新页面', '后台更新', '未保存']);
    fireEvent.click(screen.getByRole('button', { name: '重试失败（1）' }));
    expect(
      publish.mock.calls[1]?.[0].map((page: ResourcePublicationTarget) => page.resourceId),
    ).toEqual(['后台更新']);
    fireEvent.click(screen.getByRole('checkbox', { name: '选择当前列表全部资源' }));
    expect(screen.getByRole('checkbox', { name: '选择 查询失败' })).not.toBeChecked();
    expect(screen.getByRole('status')).toHaveTextContent('成功 1 · 跳过 0 · 失败 1');
  });
});
