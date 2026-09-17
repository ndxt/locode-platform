import { describe, expect, it, vi } from 'vitest';
import type { FSNodeMetadata, WorkspaceFileSyncState } from '@shenbi/editor-core';
import { LocodeApiClient } from './client';
import {
  PagePublicationApi,
  loadPagePublicationTargets,
  needsPagePublication,
  preparePagePublication,
  publishPageBatch,
  saveAndSyncPageDraft,
  type PagePublicationHost,
  type PagePublicationStatus,
  type PagePublicationTarget,
  type PublicationVfs,
} from './page-publication';

function status(
  pageId = 'remote-1',
  overrides: Partial<PagePublicationStatus> = {},
): PagePublicationStatus {
  return {
    pageId,
    pageName: '业务助手',
    fileType: 'page',
    status: 'unpublished',
    hasPublishedVersion: false,
    draftDigest: 'draft-1',
    publishedDigest: null,
    publishTime: null,
    contentRevision: '7',
    ...overrides,
  };
}
function fixture() {
  const row = status();
  const node = {
    id: 'local-1',
    remoteId: row.pageId,
    name: '业务助手',
    type: 'file',
    fileType: 'page',
    path: '/业务助手.page.json',
    parentId: null,
  } as FSNodeMetadata;
  const sync: WorkspaceFileSyncState = {
    fileId: node.id,
    status: 'clean',
    remoteId: row.pageId,
    localRevision: 2,
    remoteContentRevision: '7',
    updatedAt: 0,
  };
  const vfs = {
    listTree: vi.fn(async () => [node]),
    getFileSyncState: vi.fn(async () => sync),
    getPagePublicationFileIds: vi.fn(async () => [node.id]),
    flushPendingChanges: vi.fn(async () => ({})),
    readFile: vi.fn(async () => 'export default function Page() {}'),
    writeFile: vi.fn(async () => {}),
  } as unknown as PublicationVfs;
  const api = new PagePublicationApi('app');
  const list = vi.spyOn(api, 'list').mockImplementation(async () => [{ ...row }]);
  const publish = vi.spyOn(api, 'publish').mockResolvedValue();
  const dirty = new Set<string>();
  const saveFile = vi.fn(async (fileId: string) => {
    dirty.delete(fileId);
  });
  const host: PagePublicationHost = {
    vfs,
    projectId: 'project',
    api,
    saveFile,
    getDirtyFileIds: () => dirty,
  };
  const target: PagePublicationTarget = {
    pageId: row.pageId,
    pageName: row.pageName,
    fileType: 'page',
    fileId: node.id,
    status: { ...row },
    relatedFileIds: [node.id],
    syncStatus: 'clean',
  };
  return { host, target, row, node, sync, vfs, dirty, saveFile, list, publish };
}

describe('page publication', () => {
  it('queries application-scoped status and sends a digest to the existing publish endpoint', async () => {
    const request = vi
      .fn()
      .mockResolvedValueOnce([status()])
      .mockResolvedValueOnce({ pageId: 'remote-1' });
    const api = new PagePublicationApi('app/one', { request } as unknown as LocodeApiClient);
    expect(await api.list()).toHaveLength(1);
    await api.publish('remote-1', 'expected');
    expect(request).toHaveBeenNthCalledWith(
      1,
      '/page/info/publication-status',
      expect.objectContaining({ query: { applicationId: 'app/one' }, cache: 'no-store' }),
    );
    expect(request).toHaveBeenNthCalledWith(
      2,
      '/page/info/publish/remote-1',
      expect.objectContaining({
        method: 'POST',
        headers: { 'X-Locode-Application-Id': 'app/one', 'X-Locode-Reference-Kind': 'resource' },
        body: { expectedDraftDigest: 'expected' },
      }),
    );
  });

  it('maps remote IDs without downloading metadata-only files', async () => {
    const { vfs, row } = fixture();
    const targets = await loadPagePublicationTargets(vfs, 'project', [row]);
    expect(targets).toHaveLength(1);
    expect(targets[0]).toMatchObject({ pageId: 'remote-1', fileId: 'local-1' });
    expect(vfs.readFile).not.toHaveBeenCalled();
  });

  it('saves dirty tabs, waits for backend acknowledgement, then publishes the remote ID', async () => {
    const { host, target, dirty, saveFile, vfs, publish } = fixture();
    dirty.add('local-1');
    const result = await publishPageBatch(host, [target], vi.fn());
    expect(saveFile).toHaveBeenCalledWith('local-1');
    expect(vi.mocked(saveFile).mock.invocationCallOrder[0]).toBeLessThan(
      vi.mocked(vfs.flushPendingChanges!).mock.invocationCallOrder[0]!,
    );
    expect(vi.mocked(vfs.flushPendingChanges!).mock.invocationCallOrder[0]).toBeLessThan(
      publish.mock.invocationCallOrder[0]!,
    );
    expect(publish).toHaveBeenCalledWith('remote-1', 'draft-1', undefined);
    expect(result[0]?.phase).toBe('success');
  });

  it('blocks a locally saved page whose remote synchronization failed', async () => {
    const { host, target, sync, publish } = fixture();
    sync.status = 'conflict';
    sync.lastError = '并发冲突';
    const results = await publishPageBatch(host, [target], vi.fn());
    expect(results[0]).toMatchObject({ phase: 'failed', message: '并发冲突' });
    expect(publish).not.toHaveBeenCalled();
  });

  it('refuses publishing when a synchronized node has no confirmed remote identity', async () => {
    const { host, target, node, sync, publish } = fixture();
    delete node.remoteId;
    delete sync.remoteId;
    const results = await publishPageBatch(host, [target], vi.fn());
    expect(results[0]).toMatchObject({ phase: 'failed', message: '资源尚未同步或不存在' });
    expect(publish).not.toHaveBeenCalled();
  });

  it('does not publish a different revision that arrives between saving and status lookup', async () => {
    const { host, target, row, publish } = fixture();
    row.contentRevision = '8';
    row.draftDigest = 'someone-elses-draft';
    const results = await publishPageBatch(host, [target], vi.fn());
    expect(results[0]?.phase).toBe('failed');
    expect(publish).not.toHaveBeenCalled();
  });

  it('continues after a failed page and skips already-published content', async () => {
    const { host, target, row, publish, list } = fixture();
    const second = {
      ...target,
      pageId: 'p2',
      fileId: undefined,
      status: status('p2'),
      relatedFileIds: [],
    };
    list.mockResolvedValue([row, status('p2')]);
    publish.mockRejectedValueOnce(new Error('第一张页面发布失败'));
    const results = await publishPageBatch(host, [target, second], vi.fn());
    expect(results.map((result) => result.phase)).toEqual(['failed', 'success']);
    row.status = 'published';
    row.hasPublishedVersion = true;
    row.publishedDigest = row.draftDigest;
    const skipped = await publishPageBatch(host, [target], vi.fn());
    expect(skipped[0]?.phase).toBe('skipped');
    expect(publish).toHaveBeenCalledTimes(2);
  });

  it('reconciles a timed-out response instead of publishing twice', async () => {
    const { host, target, row, publish } = fixture();
    publish.mockImplementation(async () => {
      row.status = 'published';
      row.hasPublishedVersion = true;
      row.publishedDigest = row.draftDigest;
      throw new Error('请求超时');
    });
    expect((await publishPageBatch(host, [target], vi.fn()))[0]?.phase).toBe('success');
    expect(publish).toHaveBeenCalledTimes(1);
  });

  it('includes dirty React source modules before saving the entry and publishing', async () => {
    const { host, target, vfs, dirty, saveFile, row, node } = fixture();
    target.fileType = 'react-page';
    row.fileType = 'react-page';
    node.fileType = 'react-page';
    target.relatedFileIds = ['module-1', 'local-1'];
    vi.mocked(vfs.getPagePublicationFileIds!).mockResolvedValue(target.relatedFileIds);
    dirty.add('module-1');
    dirty.add('local-1');
    expect(needsPagePublication(target, dirty)).toBe(true);
    await preparePagePublication(host, target);
    expect(saveFile.mock.calls.map((call) => call[0])).toEqual(['module-1', 'local-1']);
    expect(vfs.writeFile).toHaveBeenCalledWith('project', 'local-1', expect.any(String));
  });

  it('does not fall back to stale status when the status endpoint is unavailable', async () => {
    const { host, target, list, publish } = fixture();
    list.mockRejectedValue(new Error('状态不可用'));
    expect((await publishPageBatch(host, [target], vi.fn()))[0]?.phase).toBe('failed');
    expect(publish).not.toHaveBeenCalled();
    await expect(saveAndSyncPageDraft(host, target)).resolves.toMatchObject({ pageId: 'remote-1' });
  });

  it('does not include edits made to a later page after batch publication started', async () => {
    const { host, target, vfs, row, dirty, list, publish, saveFile } = fixture();
    const later = {
      ...target,
      pageId: 'p2',
      fileId: 'local-2',
      status: status('p2'),
      relatedFileIds: ['local-2'],
    };
    dirty.add('local-2');
    let revision = 1;
    host.getFileRevision = () => revision;
    vi.mocked(vfs.getPagePublicationFileIds!).mockImplementation(async (_project, fileId) => [
      fileId,
    ]);
    list.mockResolvedValue([row, status('p2')]);
    publish.mockImplementation(async () => {
      revision += 1;
    });
    const results = await publishPageBatch(host, [target, later], vi.fn());
    expect(results.map((result) => result.phase)).toEqual(['success', 'failed']);
    expect(results[1]?.message).toContain('本次发布开始后');
    expect(saveFile).not.toHaveBeenCalled();
    expect(dirty.has('local-2')).toBe(true);
    expect(publish).toHaveBeenCalledTimes(1);
  });

  it('cancels remaining work when the application changes', async () => {
    const { host, target, publish } = fixture();
    const controller = new AbortController();
    controller.abort();
    host.signal = controller.signal;
    expect(await publishPageBatch(host, [target], vi.fn())).toEqual([]);
    expect(publish).not.toHaveBeenCalled();
  });

  it('stops a page with invalid saved content before sending a publication request', async () => {
    const { host, target, publish, vfs } = fixture();
    vfs.validatePagePublication = vi.fn().mockRejectedValue(new Error('页面定义校验失败'));
    const results = await publishPageBatch(host, [target], vi.fn());
    expect(results[0]).toMatchObject({ phase: 'failed', message: '页面定义校验失败' });
    expect(publish).not.toHaveBeenCalled();
  });
});
