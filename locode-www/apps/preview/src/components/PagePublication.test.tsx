import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  PagePublicationBadge,
  PagePublicationPanel,
  PagePublicationToolbar,
} from './PagePublication';
import type { PagePublicationTarget } from '../../../locode-shell/src/locode/page-publication';

function target(
  id: string,
  state: 'unpublished' | 'published' | 'modified' | 'unknown' = 'unpublished',
): PagePublicationTarget {
  return {
    pageId: id,
    pageName: id,
    fileId: id,
    fileType: 'page',
    relatedFileIds: [id],
    syncStatus: 'clean',
    status: {
      pageId: id,
      pageName: id,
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

beforeEach(() => {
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
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('page publication controls', () => {
  it('separates published content from unsaved local changes', () => {
    render(<PagePublicationBadge target={target('page', 'published')} dirty />);
    expect(screen.getByText('正式版已发布')).toBeInTheDocument();
    expect(screen.getByText('· 本地未保存')).toBeInTheDocument();
  });

  it('keeps saving and draft preview available when publication status is unknown', () => {
    render(
      <PagePublicationToolbar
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
      <PagePublicationToolbar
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
      <PagePublicationPanel
        open
        targets={pages}
        dirtyIds={new Set(['未保存'])}
        loading={false}
        busy={false}
        results={{
          新页面: { pageId: '新页面', phase: 'success' },
          后台更新: { pageId: '后台更新', phase: 'failed', message: '同步冲突' },
        }}
        onClose={vi.fn()}
        onRefresh={vi.fn()}
        onPublish={publish}
      />,
    );
    expect(screen.getByRole('checkbox', { name: '选择 已发布' })).not.toBeChecked();
    expect(screen.getByRole('checkbox', { name: '选择 未保存' })).toBeChecked();
    expect(screen.getByRole('checkbox', { name: '选择 查询失败' })).toBeDisabled();
    fireEvent.click(screen.getByRole('button', { name: '保存并发布全部待发布页面（3）' }));
    expect(publish.mock.calls[0]?.[0].map((page: PagePublicationTarget) => page.pageId)).toEqual([
      '新页面',
      '后台更新',
      '未保存',
    ]);
    fireEvent.click(screen.getByRole('button', { name: '仅重试失败项（1）' }));
    expect(publish.mock.calls[1]?.[0].map((page: PagePublicationTarget) => page.pageId)).toEqual([
      '后台更新',
    ]);
    fireEvent.click(screen.getByRole('checkbox', { name: '选择全部页面' }));
    expect(screen.getByRole('checkbox', { name: '选择 查询失败' })).not.toBeChecked();
    expect(
      within(screen.getByRole('status')).getByText(/成功 1 · 跳过 0 · 失败 1/),
    ).toBeInTheDocument();
  });
});
