import { describe, expect, it, vi } from 'vitest';
import type {
  FSNodeMetadata,
  WorkspaceFileSyncState,
  WorkspaceSyncSummary,
} from '@shenbi/editor-core';
import { LocodeApiClient } from './client';
import {
  ResourcePublicationApi,
  publicationKey,
  loadResourcePublicationTargets,
  needsResourcePublication,
  prepareResourcePublication,
  publishResourceBatch,
  saveAndSyncResourceDraft,
  type ResourcePublicationHost,
  type ResourcePublicationStatus,
  type ResourcePublicationTarget,
  type PublicationVfs,
} from './resource-publication';

function status(
  resourceId = 'remote-1',
  overrides: Partial<ResourcePublicationStatus> = {},
): ResourcePublicationStatus {
  return {
    resourceId,
    name: '业务助手',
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
    remoteId: row.resourceId,
    name: '业务助手',
    type: 'file',
    fileType: 'page',
    path: '/业务助手.page.json',
    parentId: null,
  } as FSNodeMetadata;
  const sync: WorkspaceFileSyncState = {
    fileId: node.id,
    status: 'clean',
    remoteId: row.resourceId,
    localRevision: 2,
    remoteContentRevision: '7',
    updatedAt: 0,
  };
  const vfs = {
    captureProjectGeneration: vi.fn(() => '9007199254740993'),
    listTree: vi.fn(async () => [node]),
    getFileSyncState: vi.fn(async () => sync),
    getResourcePublicationFileIds: vi.fn(async () => [node.id]),
    flushPendingChanges: vi.fn(async () => ({})),
    readFile: vi.fn(async () => 'export default function Page() {}'),
    writeFile: vi.fn(async () => {}),
  } as unknown as PublicationVfs;
  const api = new ResourcePublicationApi('app');
  const list = vi.spyOn(api, 'list').mockImplementation(async () => [{ ...row }]);
  const publish = vi.spyOn(api, 'publish').mockResolvedValue();
  const dirty = new Set<string>();
  const saveFile = vi.fn(async (fileId: string) => {
    dirty.delete(fileId);
  });
  const host: ResourcePublicationHost = {
    vfs,
    projectId: 'project',
    api,
    saveFile,
    getDirtyFileIds: () => dirty,
  };
  const target: ResourcePublicationTarget = {
    resourceId: row.resourceId,
    name: row.name,
    fileType: 'page',
    fileId: node.id,
    status: { ...row },
    relatedFileIds: [node.id],
    syncStatus: 'clean',
  };
  return { host, target, row, node, sync, vfs, dirty, saveFile, list, publish };
}

describe('page publication', () => {
  it('freezes the original editor generation before a draft flush changes the observed epoch', async () => {
    const f = fixture();
    let generation = '9007199254740993';
    f.vfs.captureProjectGeneration = () => generation;
    vi.mocked(f.vfs.flushPendingChanges!).mockImplementation(async () => {
      generation = '9007199254740994';
      return {} as WorkspaceSyncSummary;
    });
    await publishResourceBatch(f.host, [f.target], vi.fn());
    expect(f.publish).toHaveBeenCalledWith(
      'remote-1',
      'draft-1',
      '9007199254740993',
      undefined,
      'page',
    );
  });
  it('does not start saving or publishing without an initialized generation', async () => {
    const f = fixture();
    delete f.vfs.captureProjectGeneration;
    await expect(publishResourceBatch(f.host, [f.target], vi.fn())).rejects.toThrow();
    expect(f.saveFile).not.toHaveBeenCalled();
    expect(f.publish).not.toHaveBeenCalled();
  });
  it('publishes an API through the scoped API endpoint with its expected draft digest', async () => {
    const request = vi
      .fn()
      .mockResolvedValueOnce([{ ...status(), optApiId: 'api/one', optName: '查询接口' }])
      .mockResolvedValueOnce({ optApiId: 'api/one' });
    const api = new ResourcePublicationApi('app', { request } as unknown as LocodeApiClient);
    expect(await api.list(undefined, 'api')).toEqual([
      expect.objectContaining({ resourceId: 'api/one', name: '查询接口', fileType: 'api' }),
    ]);
    await api.publish('api/one', 'expected', '9007199254740993', undefined, 'api');
    expect(request).toHaveBeenLastCalledWith(
      '/dde/info/publish/api%2Fone',
      expect.objectContaining({
        body: { expectedDraftDigest: 'expected' },
        headers: {
          'X-Locode-Application-Id': 'app',
          'X-Locode-Reference-Kind': 'resource',
          'X-Project-Generation': '9007199254740993',
        },
      }),
    );
  });

  it('keeps page status available when the API status endpoint fails', async () => {
    const request = vi.fn(async (path: string) => {
      if (path.startsWith('/dde/')) throw new Error('接口查询失败');
      return [{ ...status(), pageId: 'remote-1', pageName: '业务助手' }];
    });
    const api = new ResourcePublicationApi('app', { request } as unknown as LocodeApiClient);
    expect(await api.list()).toHaveLength(1);
    expect(api.queryErrors).toEqual({ api: '接口查询失败' });
  });

  it('keeps API and page identities distinct even if their backend IDs coincide', async () => {
    const { vfs, row, node } = fixture();
    vi.mocked(vfs.listTree).mockResolvedValue([
      node,
      { ...node, id: 'local-api', fileType: 'api' },
    ]);
    const targets = await loadResourcePublicationTargets(vfs, 'project', [
      row,
      { ...row, fileType: 'api', name: '接口' },
    ]);
    expect(targets).toHaveLength(2);
    expect(new Set(targets.map(publicationKey))).toEqual(
      new Set(['page:remote-1', 'api:remote-1']),
    );
    expect(targets.find((target) => target.fileType === 'api')?.fileId).toBe('local-api');
  });

  it('saves an inactive dirty API and publishes its remote identity after synchronization', async () => {
    const { host, target, row, node, dirty, saveFile, publish } = fixture();
    row.fileType = 'api';
    node.fileType = 'api';
    target.fileType = 'api';
    target.status = { ...row };
    dirty.add(node.id);
    const results = await publishResourceBatch(host, [target], vi.fn());
    expect(saveFile).toHaveBeenCalledWith('local-1');
    expect(publish).toHaveBeenCalledWith(
      'remote-1',
      'draft-1',
      '9007199254740993',
      undefined,
      'api',
    );
    expect(results[0]).toMatchObject({ phase: 'success', fileType: 'api' });
  });

  it('queries application-scoped status and sends a digest to the existing publish endpoint', async () => {
    const request = vi
      .fn()
      .mockResolvedValueOnce([{ ...status(), pageId: 'remote-1', pageName: '业务助手' }])
      .mockResolvedValueOnce({ pageId: 'remote-1' });
    const api = new ResourcePublicationApi('app/one', { request } as unknown as LocodeApiClient);
    expect(await api.list(undefined, 'page')).toHaveLength(1);
    await api.publish('remote-1', 'expected', '9007199254740993');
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
        headers: {
          'X-Locode-Application-Id': 'app/one',
          'X-Locode-Reference-Kind': 'resource',
          'X-Project-Generation': '9007199254740993',
        },
        body: { expectedDraftDigest: 'expected' },
      }),
    );
  });

  it('maps remote IDs without downloading metadata-only files', async () => {
    const { vfs, row } = fixture();
    const targets = await loadResourcePublicationTargets(vfs, 'project', [row]);
    expect(targets).toHaveLength(1);
    expect(targets[0]).toMatchObject({ resourceId: 'remote-1', fileId: 'local-1' });
    expect(vfs.readFile).not.toHaveBeenCalled();
  });

  it.each(['pending', 'syncing', 'error', 'conflict'] as const)(
    'does not count a published resource with only %s directory changes as pending publication',
    async (syncStatus) => {
      const { vfs, row, sync } = fixture();
      row.status = 'published';
      row.hasPublishedVersion = true;
      row.publishedDigest = row.draftDigest;
      sync.status = syncStatus;
      sync.pendingChange = 'metadata';
      const [target] = await loadResourcePublicationTargets(vfs, 'project', [row]);
      expect(target).toMatchObject({
        syncStatus,
        pendingChange: 'metadata',
        status: { status: 'published' },
      });
      expect(needsResourcePublication(target!, new Set())).toBe(false);
      expect(needsResourcePublication(target!, new Set(['local-1']))).toBe(true);
      expect(
        needsResourcePublication({ ...target!, status: { ...row, status: 'modified' } }, new Set()),
      ).toBe(true);
      expect(vfs.readFile).not.toHaveBeenCalled();
    },
  );

  it.each(['local-only', 'pending', 'syncing', 'error', 'conflict', 'recovery'] as const)(
    'keeps legacy unclassified %s content conservatively pending publication',
    (syncStatus) => {
      const { target, row } = fixture();
      target.status = { ...row, status: 'published' };
      target.syncStatus = syncStatus;
      expect(needsResourcePublication(target, new Set())).toBe(true);
    },
  );

  it.each([
    { node: { remoteId: 'remote-1' }, sync: {} },
    { node: {}, sync: { remoteId: 'remote-1' } },
    { node: { remoteNodeRevision: '3' }, sync: {} },
    { node: { remoteContentRevision: '3' }, sync: {} },
    { node: {}, sync: { remoteNodeRevision: '3' } },
    { node: {}, sync: { remoteContentRevision: '3' } },
    { node: {}, sync: { lastSyncedDigest: 'draft-1' } },
  ])('keeps a missing remote status unknown when remote evidence exists: %j', async (evidence) => {
    const { vfs, node, sync } = fixture();
    node.remoteId = undefined;
    sync.remoteId = undefined;
    sync.remoteContentRevision = undefined;
    sync.status = 'pending';
    Object.assign(node, evidence.node);
    Object.assign(sync, evidence.sync);
    const [target] = await loadResourcePublicationTargets(vfs, 'project', []);
    expect(target?.status).toBeUndefined();
  });

  it('does not infer an absent formal version from pending files without remote identity', async () => {
    const { vfs, node, sync } = fixture();
    node.remoteId = undefined;
    sync.remoteId = undefined;
    sync.remoteContentRevision = undefined;
    sync.status = 'pending';
    const [target] = await loadResourcePublicationTargets(vfs, 'project', []);
    expect(target?.status).toBeUndefined();
    sync.pendingChange = 'metadata';
    const [reordered] = await loadResourcePublicationTargets(vfs, 'project', []);
    expect(reordered?.status).toBeUndefined();
  });

  it('attaches recovery issues without changing backend-confirmed publication status', async () => {
    const { vfs, row, sync } = fixture();
    row.status = 'published';
    row.hasPublishedVersion = true;
    row.publishedDigest = row.draftDigest;
    sync.status = 'pending';
    const issue = {
      fileId: 'local-1',
      code: 'LOCAL_CONTENT_MISSING',
      message: '本地没有可用正文，请从远端恢复',
      localContentAvailable: false,
      remoteIdentityKnown: true,
    };
    vfs.getSyncDetails = vi.fn<NonNullable<PublicationVfs['getSyncDetails']>>(async () => ({
      summary: {
        mode: 'v2',
        revision: '7',
        pending: 0,
        syncing: 0,
        failed: 0,
        conflicts: 0,
        online: true,
        recoveryRequired: 1,
      },
      operations: [],
      conflicts: [],
      fileIssues: [issue],
    }));
    const [target] = await loadResourcePublicationTargets(vfs, 'project', [row]);
    expect(target).toMatchObject({ status: { status: 'published' }, syncIssue: issue });
    expect(vfs.readFile).not.toHaveBeenCalled();
  });

  it('includes saved React module failures even when the entry only has directory changes', async () => {
    const { vfs, row, node, sync } = fixture();
    row.status = 'published';
    row.fileType = 'react-page';
    node.fileType = 'react-page';
    sync.status = 'pending';
    sync.pendingChange = 'metadata';
    const moduleState: WorkspaceFileSyncState = {
      fileId: 'module-1',
      status: 'error',
      pendingChange: 'content',
      localRevision: 2,
      updatedAt: 0,
    };
    vi.mocked(vfs.getFileSyncState!).mockImplementation(async (_project, fileId) =>
      fileId === 'module-1' ? moduleState : sync,
    );
    vi.mocked(vfs.getResourcePublicationFileIds!).mockResolvedValue(['module-1', node.id]);
    const [target] = await loadResourcePublicationTargets(vfs, 'project', [row]);
    expect(target).toMatchObject({
      syncStatus: 'error',
      pendingChange: 'content',
      relatedFileIds: ['module-1', node.id],
      status: { status: 'published' },
    });
    expect(needsResourcePublication(target!, new Set())).toBe(true);
    moduleState.pendingChange = 'metadata';
    const [metadataOnly] = await loadResourcePublicationTargets(vfs, 'project', [row]);
    expect(needsResourcePublication(metadataOnly!, new Set())).toBe(false);
  });

  it('saves dirty tabs, waits for backend acknowledgement, then publishes the remote ID', async () => {
    const { host, target, dirty, saveFile, vfs, publish } = fixture();
    dirty.add('local-1');
    const result = await publishResourceBatch(host, [target], vi.fn());
    expect(saveFile).toHaveBeenCalledWith('local-1');
    expect(vi.mocked(saveFile).mock.invocationCallOrder[0]).toBeLessThan(
      vi.mocked(vfs.flushPendingChanges!).mock.invocationCallOrder[0]!,
    );
    expect(vi.mocked(vfs.flushPendingChanges!).mock.invocationCallOrder[0]).toBeLessThan(
      publish.mock.invocationCallOrder[0]!,
    );
    expect(publish).toHaveBeenCalledWith(
      'remote-1',
      'draft-1',
      '9007199254740993',
      undefined,
      'page',
    );
    expect(result[0]?.phase).toBe('success');
  });

  it('blocks a locally saved page whose remote synchronization failed', async () => {
    const { host, target, sync, publish } = fixture();
    sync.status = 'conflict';
    sync.lastError = '并发冲突';
    const results = await publishResourceBatch(host, [target], vi.fn());
    expect(results[0]).toMatchObject({ phase: 'failed', message: '并发冲突' });
    expect(publish).not.toHaveBeenCalled();
  });

  it('reports the preceding API that blocks a selected page and retains its recovery identity', async () => {
    const { host, target, sync, vfs, node, publish, list } = fixture();
    sync.status = 'pending';
    const blocked: WorkspaceSyncSummary = {
      mode: 'v2',
      revision: '7',
      pending: 1,
      syncing: 0,
      failed: 1,
      conflicts: 0,
      online: true,
      blocked: {
        code: 'ARTIFACT_MODULE_INVALID',
        message: '请选择有效业务模块',
        operationId: 'api-op',
        fileIds: ['local-api'],
      },
    };
    vfs.getSyncDetails = vi.fn(async () => ({ summary: blocked, operations: [], conflicts: [] }));
    vfs.getNode = vi.fn<PublicationVfs['getNode']>(async (_project, id) =>
      id === 'local-api' ? { ...node, id, fileType: 'api', name: '空白证保存接口' } : node,
    );
    const onResult = vi.fn();
    const results = await publishResourceBatch(host, [target], onResult);
    expect(results[0]).toMatchObject({
      phase: 'failed',
      recoveryFileId: 'local-api',
      message: '“业务助手”尚未发布：前序接口“空白证保存接口”阻塞了草稿同步。请选择有效业务模块',
    });
    expect(onResult).toHaveBeenLastCalledWith(results[0]);
    expect(list).not.toHaveBeenCalled();
    expect(publish).not.toHaveBeenCalled();
    expect(vfs.writeFile).not.toHaveBeenCalled();
  });

  it('retains blocker recovery data when flushing throws, including draft-preview callers', async () => {
    const { host, target, sync, vfs, node, publish } = fixture();
    sync.status = 'pending';
    vi.mocked(vfs.flushPendingChanges!).mockRejectedValue(new Error('同步队列被阻塞'));
    vfs.getSyncDetails = vi.fn<NonNullable<PublicationVfs['getSyncDetails']>>(async () => ({
      summary: {
        mode: 'v2',
        revision: '7',
        pending: 1,
        syncing: 0,
        failed: 1,
        conflicts: 0,
        online: true,
        blocked: {
          code: 'SYNC_VALIDATION_FAILED',
          message: '接口模块无效',
          operationId: 'api-op',
          fileIds: ['local-api'],
        },
      },
      operations: [],
      conflicts: [],
    }));
    vfs.getNode = vi.fn<PublicationVfs['getNode']>(async () => ({
      ...node,
      id: 'local-api',
      fileType: 'api',
      name: '查询接口',
    }));
    await expect(saveAndSyncResourceDraft(host, target)).rejects.toMatchObject({
      name: 'ResourcePublicationSyncError',
      recoveryFileId: 'local-api',
      blockedOperationId: 'api-op',
      blockedCode: 'SYNC_VALIDATION_FAILED',
    });
    expect((await publishResourceBatch(host, [target], vi.fn()))[0]).toMatchObject({
      phase: 'failed',
      recoveryFileId: 'local-api',
    });
    expect(publish).not.toHaveBeenCalled();
  });

  it('reports the selected orphan file rather than an unrelated first blocker', async () => {
    const { host, target, sync, vfs, publish } = fixture();
    sync.status = 'pending';
    vfs.getSyncDetails = vi.fn<NonNullable<PublicationVfs['getSyncDetails']>>(async () => ({
      summary: {
        mode: 'v2',
        revision: '7',
        pending: 0,
        syncing: 0,
        failed: 0,
        conflicts: 0,
        online: true,
        recoveryRequired: 2,
        blocked: { code: 'LOCAL_CONTENT_MISSING', message: '其他文件没有正文', fileIds: ['other'] },
      },
      operations: [],
      conflicts: [],
      fileIssues: [
        {
          fileId: 'local-1',
          code: 'LOCAL_CONTENT_MISSING',
          message: '业务助手本地没有可用正文，请从远端恢复',
          localContentAvailable: false,
          remoteIdentityKnown: true,
        },
      ],
    }));
    const [result] = await publishResourceBatch(host, [target], vi.fn());
    expect(result).toMatchObject({
      phase: 'failed',
      recoveryFileId: 'local-1',
      message: '业务助手本地没有可用正文，请从远端恢复',
    });
    expect(publish).not.toHaveBeenCalled();
  });

  it('allows a confirmed resource to publish when only unrelated orphan drafts remain', async () => {
    const { host, target, vfs, publish } = fixture();
    vi.mocked(vfs.flushPendingChanges!).mockRejectedValue(
      Object.assign(new Error('还有待恢复文件'), {
        code: 'WORKSPACE_SYNC_INCOMPLETE',
        summary: {
          mode: 'v2',
          revision: '7',
          pending: 0,
          syncing: 0,
          failed: 0,
          conflicts: 0,
          online: true,
          recoveryRequired: 10,
          blocked: {
            code: 'LOCAL_CONTENT_MISSING',
            message: '其他文件没有正文',
            fileIds: ['other'],
          },
        },
      }),
    );
    const [result] = await publishResourceBatch(host, [target], vi.fn());
    expect(result?.phase).toBe('success');
    expect(publish).toHaveBeenCalledWith(
      'remote-1',
      'draft-1',
      '9007199254740993',
      undefined,
      'page',
    );
  });

  it.each(['bootstrap', 'transport', 'related-module', 'queue', 'remote-version'])(
    'does not bypass %s failures even when orphan drafts also exist',
    async (failure) => {
      const { host, target, vfs, sync, publish } = fixture();
      if (failure === 'remote-version') sync.remoteContentRevision = undefined;
      if (failure === 'related-module') {
        vi.mocked(vfs.getResourcePublicationFileIds!).mockResolvedValue(['local-1', 'module']);
        vi.mocked(vfs.getFileSyncState!).mockImplementation(async (_project, id) =>
          id === 'module' ? { ...sync, fileId: id, status: 'pending' } : sync,
        );
      }
      vi.mocked(vfs.flushPendingChanges!).mockRejectedValue(
        Object.assign(new Error('同步尚未完成'), {
          code: failure === 'transport' ? 'NETWORK_ERROR' : 'WORKSPACE_SYNC_INCOMPLETE',
          summary: {
            mode: 'v2',
            revision: '7',
            pending: failure === 'queue' ? 1 : 0,
            syncing: 0,
            failed: 0,
            conflicts: 0,
            online: true,
            recoveryRequired: 10,
            blocked: {
              code:
                failure === 'bootstrap' ? 'WORKSPACE_BOOTSTRAP_FAILED' : 'LOCAL_CONTENT_MISSING',
              message: '同步尚未完成',
            },
          },
        }),
      );
      const [result] = await publishResourceBatch(host, [target], vi.fn());
      expect(result?.phase).toBe('failed');
      expect(publish).not.toHaveBeenCalled();
    },
  );

  it('uses the flush blocker when details are unavailable and preserves the failure if a node is gone', async () => {
    const { host, target, sync, vfs, publish } = fixture();
    sync.status = 'pending';
    vi.mocked(vfs.flushPendingChanges!).mockResolvedValue({
      mode: 'v2',
      revision: '7',
      pending: 1,
      syncing: 0,
      failed: 1,
      conflicts: 0,
      online: true,
      blocked: {
        code: 'SYNC_VALIDATION_FAILED',
        message: '草稿校验失败',
        fileIds: ['missing-api-node'],
      },
    });
    vfs.getSyncDetails = vi.fn().mockRejectedValue(new Error('详情暂不可用'));
    vfs.getNode = vi.fn().mockResolvedValue(undefined);
    const result = (await publishResourceBatch(host, [target], vi.fn()))[0];
    expect(result).toMatchObject({ phase: 'failed', recoveryFileId: 'missing-api-node' });
    expect(result?.message).toContain('missing-api-node');
    expect(result?.message).toContain('草稿校验失败');
    expect(publish).not.toHaveBeenCalled();
  });

  it('keeps edits made during a pending synchronization and does not publish an older draft', async () => {
    const { host, target, vfs, dirty, publish } = fixture();
    let revision = 'before-sync';
    host.getFileRevision = () => revision;
    vi.mocked(vfs.flushPendingChanges!).mockImplementation(async () => {
      revision = 'typed-during-sync';
      dirty.add('local-1');
      return {
        mode: 'v2',
        revision: '7',
        pending: 0,
        syncing: 0,
        failed: 0,
        conflicts: 0,
        online: true,
      };
    });
    const result = (await publishResourceBatch(host, [target], vi.fn()))[0];
    expect(result?.phase).toBe('failed');
    expect(result?.message).toContain('又有修改');
    expect(dirty.has('local-1')).toBe(true);
    expect(vfs.writeFile).not.toHaveBeenCalled();
    expect(publish).not.toHaveBeenCalled();
  });

  it('keeps edits made during status lookup even when the saved file is still clean', async () => {
    const { host, target, row, list, dirty, publish } = fixture();
    let revision = 'before-status';
    host.getFileRevision = () => revision;
    list.mockImplementation(async () => {
      revision = 'typed-during-status';
      dirty.add('local-1');
      return [row];
    });
    const result = (await publishResourceBatch(host, [target], vi.fn()))[0];
    expect(result?.phase).toBe('failed');
    expect(result?.message).toContain('又有修改');
    expect(dirty.has('local-1')).toBe(true);
    expect(publish).not.toHaveBeenCalled();
  });

  it('compares acknowledgement snapshots even if a VFS updates its shared state object in place', async () => {
    const { host, target, row, sync, list, publish } = fixture();
    list.mockImplementation(async () => {
      sync.localRevision += 1;
      sync.remoteContentRevision = '8';
      row.contentRevision = '8';
      row.draftDigest = 'newer-draft';
      return [row];
    });
    const result = (await publishResourceBatch(host, [target], vi.fn()))[0];
    expect(result?.phase).toBe('failed');
    expect(result?.message).toContain('远端草稿已变化');
    expect(publish).not.toHaveBeenCalled();
  });

  it('refuses publishing when a synchronized node has no confirmed remote identity', async () => {
    const { host, target, node, sync, publish } = fixture();
    delete node.remoteId;
    delete sync.remoteId;
    const results = await publishResourceBatch(host, [target], vi.fn());
    expect(results[0]).toMatchObject({ phase: 'failed', message: '资源尚未同步或不存在' });
    expect(publish).not.toHaveBeenCalled();
  });

  it('does not publish a different revision that arrives between saving and status lookup', async () => {
    const { host, target, row, publish } = fixture();
    row.contentRevision = '8';
    row.draftDigest = 'someone-elses-draft';
    const results = await publishResourceBatch(host, [target], vi.fn());
    expect(results[0]?.phase).toBe('failed');
    expect(publish).not.toHaveBeenCalled();
  });

  it('does not treat a directory reorder as permission to publish an unseen remote draft', async () => {
    const { host, target, row, sync, publish } = fixture();
    target.syncStatus = 'pending';
    target.pendingChange = 'metadata';
    // Remote synchronization can finish before refreshing the publication center.
    sync.remoteContentRevision = '8';
    row.contentRevision = '8';
    row.draftDigest = 'someone-elses-draft';
    const [result] = await publishResourceBatch(host, [target], vi.fn());
    expect(result).toMatchObject({ phase: 'failed', message: '草稿已变化，请刷新并重新发布' });
    expect(publish).not.toHaveBeenCalled();
  });

  it('continues after a failed page and skips already-published content', async () => {
    const { host, target, row, publish, list } = fixture();
    const second = {
      ...target,
      resourceId: 'p2',
      fileId: undefined,
      status: status('p2'),
      relatedFileIds: [],
    };
    list.mockResolvedValue([row, status('p2')]);
    publish.mockRejectedValueOnce(new Error('第一张页面发布失败'));
    const results = await publishResourceBatch(host, [target, second], vi.fn());
    expect(results.map((result) => result.phase)).toEqual(['failed', 'success']);
    row.status = 'published';
    row.hasPublishedVersion = true;
    row.publishedDigest = row.draftDigest;
    const skipped = await publishResourceBatch(host, [target], vi.fn());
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
    expect((await publishResourceBatch(host, [target], vi.fn()))[0]?.phase).toBe('success');
    expect(publish).toHaveBeenCalledTimes(1);
  });

  it('includes dirty React source modules before saving the entry and publishing', async () => {
    const { host, target, vfs, dirty, saveFile, row, node } = fixture();
    target.fileType = 'react-page';
    row.fileType = 'react-page';
    node.fileType = 'react-page';
    target.relatedFileIds = ['module-1', 'local-1'];
    vi.mocked(vfs.getResourcePublicationFileIds!).mockResolvedValue(target.relatedFileIds);
    dirty.add('module-1');
    dirty.add('local-1');
    expect(needsResourcePublication(target, dirty)).toBe(true);
    await prepareResourcePublication(host, target);
    expect(saveFile.mock.calls.map((call) => call[0])).toEqual(['module-1', 'local-1']);
    expect(vfs.writeFile).toHaveBeenCalledWith('project', 'local-1', expect.any(String));
  });

  it('does not fall back to stale status when the status endpoint is unavailable', async () => {
    const { host, target, list, publish } = fixture();
    list.mockRejectedValue(new Error('状态不可用'));
    expect((await publishResourceBatch(host, [target], vi.fn()))[0]?.phase).toBe('failed');
    expect(publish).not.toHaveBeenCalled();
    await expect(saveAndSyncResourceDraft(host, target)).resolves.toMatchObject({
      resourceId: 'remote-1',
    });
  });

  it('does not include edits made to a later page after batch publication started', async () => {
    const { host, target, vfs, row, dirty, list, publish, saveFile } = fixture();
    const later = {
      ...target,
      resourceId: 'p2',
      fileId: 'local-2',
      status: status('p2'),
      relatedFileIds: ['local-2'],
    };
    dirty.add('local-2');
    let revision = 1;
    host.getFileRevision = () => revision;
    vi.mocked(vfs.getResourcePublicationFileIds!).mockImplementation(async (_project, fileId) => [
      fileId,
    ]);
    list.mockResolvedValue([row, status('p2')]);
    publish.mockImplementation(async () => {
      revision += 1;
    });
    const results = await publishResourceBatch(host, [target, later], vi.fn());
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
    expect(await publishResourceBatch(host, [target], vi.fn())).toEqual([]);
    expect(publish).not.toHaveBeenCalled();
  });

  it('stops a page with invalid saved content before sending a publication request', async () => {
    const { host, target, publish, vfs } = fixture();
    vfs.validateResourcePublication = vi.fn().mockRejectedValue(new Error('页面定义校验失败'));
    const results = await publishResourceBatch(host, [target], vi.fn());
    expect(results[0]).toMatchObject({ phase: 'failed', message: '页面定义校验失败' });
    expect(publish).not.toHaveBeenCalled();
  });
});
