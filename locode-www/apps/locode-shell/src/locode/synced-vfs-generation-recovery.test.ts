import { IndexedDBFileSystemAdapter, type WorkspaceOutboxRecord } from '@shenbi/editor-core';
import { IDBFactory, IDBKeyRange, IDBRequest } from 'fake-indexeddb';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { LocodeApiClient, LocodeRequestOptions } from './client';
import {
  disposeLocodeDraftLinkStore,
  saveLocodeDraftLink,
  loadLocodeDraftLink,
} from './draft-link-store';
import { LocodeSyncedVfsAdapter } from './synced-vfs';

describe('project generation recovery', () => {
  const disposables: Array<{ dispose(): void }> = [];
  beforeEach(() => {
    vi.stubGlobal('IDBRequest', IDBRequest);
    vi.stubGlobal('IDBKeyRange', IDBKeyRange);
    vi.stubGlobal('indexedDB', new IDBFactory());
    vi.stubGlobal('navigator', { onLine: true });
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
  });
  afterEach(() => {
    disposables.splice(0).forEach((item) => item.dispose());
    disposeLocodeDraftLinkStore();
    vi.useRealTimers();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  async function fixture() {
    const projectId = 'generation-recovery';
    const base = new IndexedDBFileSystemAdapter();
    disposables.push(base);
    await base.initialize(projectId);
    await base.createFile(projectId, null, 'Local source', 'md', 'unsynchronized source', {
      id: 'local-copy',
      docType: 'requirement',
    });
    await base.putFileSyncState(projectId, {
      fileId: 'local-copy',
      fileType: 'md',
      status: 'recovery',
      localRevision: 3,
      updatedAt: 1,
    });
    await base.putWorkspaceMeta(projectId, {
      key: 'workspace-sync:revision',
      value: '4',
      updatedAt: 1,
    });
    const record = {
      id: 'original-job',
      operationId: 'original-job',
      transactionId: 'original-transaction',
      projectId,
      aggregateIds: ['local-copy'],
      localRevisions: { 'local-copy': 3 },
      state: 'pending',
      attempts: 0,
      createdAt: 1,
      updatedAt: 1,
      nextAttemptAt: 0,
      payload: { operationId: 'original-job', baseRevision: '4', operations: [] },
    } as unknown as WorkspaceOutboxRecord;
    await base.putOutboxRecord(projectId, record);
    await saveLocodeDraftLink({
      projectId,
      fileId: 'remote-node',
      fileType: 'md',
      remoteId: 'remote-document',
      syncStatus: 'pending',
      visibility: 'recovery',
      orphanReason: 'old-recovery',
    });
    let generation = '1';
    const request = vi.fn(async (path: string, options?: LocodeRequestOptions) => {
      if (path.endsWith('/snapshot'))
        return {
          applicationId: projectId,
          mode: 'v2',
          generation,
          projectRevision: '9',
          revision: '8',
          minRetainedRevision: '1',
          fileTree: {
            version: 1,
            applicationId: projectId,
            updatedAt: '2026-10-23T00:00:00Z',
            tombstones: [],
            nodes: [
              {
                id: 'remote-node',
                remoteId: 'remote-document',
                type: 'file',
                fileType: 'md',
                docType: 'requirement',
                name: 'Current remote',
                parentId: null,
                createdAt: 1,
                updatedAt: 1,
                nodeRevision: '8',
                contentRevision: '8',
              },
            ],
          },
          workspaceSync: {
            protocolVersion: 2,
            mode: 'v2',
            revision: '8',
            minRetainedRevision: '1',
          },
        };
      if (path.endsWith('/changes'))
        return {
          applicationId: projectId,
          mode: 'v2',
          generation,
          projectRevision: '9',
          revision: '8',
          minRetainedRevision: '1',
          resetRequired: false,
          changes: [],
        };
      if (path.endsWith('/contents:batch'))
        return {
          applicationId: projectId,
          revision: '8',
          items: [
            {
              remoteId: 'remote-document',
              nodeId: 'remote-node',
              fileType: 'md',
              status: 'ok',
              nodeRevision: '8',
              contentRevision: '8',
              draft: {
                docId: 'remote-document',
                applicationId: projectId,
                docType: 'requirement',
                docContent: 'current remote source',
              },
            },
          ],
        };
      throw new Error(`Unexpected request: ${path} ${options?.method ?? 'GET'}`);
    });
    const create = () => {
      const adapter = new LocodeSyncedVfsAdapter({
        applicationId: projectId,
        baseVfs: base,
        client: { request } as unknown as LocodeApiClient,
      });
      disposables.unshift(adapter);
      return adapter;
    };
    const adapter = create();
    await adapter.initialize(projectId);
    await adapter.getSyncSummary(projectId);
    return {
      projectId,
      base,
      adapter,
      create,
      request,
      record,
      changeGeneration: () => {
        generation = '2';
      },
    };
  }

  it('retains original jobs, stored and unsaved copies, then loads the remote baseline in a fresh editor', async () => {
    const f = await fixture();
    await expect(f.adapter.captureReadyProjectGeneration(f.projectId)).rejects.toThrow(
      '原项目代数',
    );
    const backup = await f.adapter.recoverWorkspaceGeneration(f.projectId, {
      localContents: { 'local-copy': 'new unsaved source' },
    });
    expect(backup.outbox).toEqual([f.record]);
    expect(backup.generation).toBeUndefined();
    expect(backup.files.find((file) => file.fileId === 'local-copy')).toMatchObject({
      local: 'unsynchronized source',
      working: 'new unsaved source',
      state: { status: 'recovery', localRevision: 3 },
    });
    expect(await f.base.listOutboxRecords(f.projectId)).toEqual([]);
    expect(await f.base.getWorkspaceMeta(f.projectId, 'workspace-sync:generation')).toBe('1');
    expect(await f.base.getNode(f.projectId, 'local-copy')).toBeUndefined();
    expect(() => f.adapter.captureProjectGeneration(f.projectId)).toThrow();
    f.adapter.dispose();
    const reopened = f.create();
    expect(await reopened.captureReadyProjectGeneration(f.projectId)).toBe('1');
    expect((await reopened.listTree(f.projectId)).some((node) => node.id === 'remote-node')).toBe(
      true,
    );
    expect(await loadLocodeDraftLink(f.projectId, 'remote-node')).toMatchObject({
      syncStatus: 'synced',
      remoteId: 'remote-document',
    });
    expect((await loadLocodeDraftLink(f.projectId, 'remote-node'))?.visibility).not.toBe(
      'recovery',
    );
    expect(
      await f.base.getWorkspaceMeta(f.projectId, 'workspace-sync:generation-recovery-links'),
    ).toBeNull();
    expect(await reopened.readFile(f.projectId, 'remote-node')).toBe('current remote source');
    expect(backup.draftLinks).toContainEqual(
      expect.objectContaining({ visibility: 'recovery', fileId: 'remote-node' }),
    );
    expect((await reopened.listSyncRecoveryBackups(f.projectId))[0]).toEqual(backup);
    expect(f.request.mock.calls.some(([path]) => path.endsWith('/commit'))).toBe(false);
  });

  it('does not change the cache when the host detects a changed working copy', async () => {
    const f = await fixture();
    await expect(
      f.adapter.recoverWorkspaceGeneration(f.projectId, {
        beforeApply: () => {
          throw new Error('Working copy changed');
        },
      }),
    ).rejects.toThrow('Working copy changed');
    expect(await f.base.readFile(f.projectId, 'local-copy')).toBe('unsynchronized source');
    expect(await f.base.listOutboxRecords(f.projectId)).toEqual([f.record]);
    expect(await f.base.getWorkspaceMeta(f.projectId, 'workspace-sync:generation')).toBeUndefined();
    expect(await f.adapter.listSyncRecoveryBackups(f.projectId)).toEqual([]);
  });

  it('rejects recovery for another project before reading or replacing its cache', async () => {
    const f = await fixture();
    f.request.mockClear();
    await expect(f.adapter.recoverWorkspaceGeneration('other-project')).rejects.toThrow();
    expect(f.request).not.toHaveBeenCalled();
    expect(await f.base.readFile(f.projectId, 'local-copy')).toBe('unsynchronized source');
    expect(await f.base.listOutboxRecords(f.projectId)).toEqual([f.record]);
  });

  it('rejects a remote generation race without adopting its new generation', async () => {
    const f = await fixture();
    const original = f.request.getMockImplementation()!;
    let snapshots = 0;
    f.request.mockImplementation(async (path, options) => {
      if (path.endsWith('/snapshot') && ++snapshots === 2) f.changeGeneration();
      return original(path, options);
    });
    await expect(f.adapter.recoverWorkspaceGeneration(f.projectId)).rejects.toThrow('远端项目');
    expect(await f.base.readFile(f.projectId, 'local-copy')).toBe('unsynchronized source');
    expect(await f.base.listOutboxRecords(f.projectId)).toEqual([f.record]);
    expect(await f.base.getWorkspaceMeta(f.projectId, 'workspace-sync:generation')).toBeUndefined();
  });
});
