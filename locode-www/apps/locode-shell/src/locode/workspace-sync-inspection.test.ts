import { IndexedDBFileSystemAdapter } from '@shenbi/editor-core';
import { IDBFactory, IDBKeyRange, IDBRequest } from 'fake-indexeddb';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { LocodeApiClient } from './client';
import { disposeLocodeDraftLinkStore } from './draft-link-store';
import { LocodeSyncedVfsAdapter } from './synced-vfs';
import type { WorkspaceSyncContentResult } from './workspace-sync-protocol';

type ContentPatch = {
  [Key in keyof WorkspaceSyncContentResult]?: WorkspaceSyncContentResult[Key] | undefined;
};

const adapters: LocodeSyncedVfsAdapter[] = [];
beforeEach(() => {
  vi.stubGlobal('indexedDB', new IDBFactory());
  vi.stubGlobal('IDBRequest', IDBRequest);
  vi.stubGlobal('IDBKeyRange', IDBKeyRange);
});
afterEach(() => {
  adapters.splice(0).forEach((adapter) => adapter.dispose());
  disposeLocodeDraftLinkStore();
  vi.unstubAllGlobals();
});

async function fixture(storedGeneration?: string) {
  const projectId = crypto.randomUUID();
  const baseVfs = new IndexedDBFileSystemAdapter({ scopeKey: projectId });
  await baseVfs.initialize(projectId);
  await baseVfs.createFile(
    projectId,
    null,
    'Local work',
    'page',
    { id: 'local-page', marker: 'unsubmitted local content' },
    { id: 'local-page' },
  );
  await baseVfs.putFileSyncState(projectId, {
    fileId: 'local-page',
    fileType: 'page',
    remoteId: 'remote-draft',
    localRevision: 1,
    status: 'recovery',
    updatedAt: 1,
  });
  await baseVfs.putWorkspaceConflict(projectId, {
    id: 'local-conflict',
    projectId,
    fileId: 'local-page',
    remoteFileId: 'remote-page',
    operationId: 'original-operation',
    reason: 'local content retained',
    createdAt: 1,
  });
  const queued = {
    id: 'unproven-queue',
    projectId,
    transactionId: 'original-transaction',
    aggregateIds: ['local-page'],
    state: 'preparing' as const,
    payload: { operations: [{ kind: 'upsert', nodeId: 'local-page' }] },
    localRevisions: { 'local-page': 1 },
    attempts: 0,
    nextAttemptAt: 0,
    createdAt: 1,
    updatedAt: 1,
  };
  await baseVfs.putOutboxRecord(projectId, queued);
  if (storedGeneration !== undefined)
    await baseVfs.putWorkspaceMeta(projectId, {
      key: 'workspace-sync:generation',
      value: storedGeneration,
      updatedAt: 1,
    });
  const remoteNode = {
    id: 'remote-page',
    remoteId: 'remote-draft',
    type: 'file',
    fileType: 'page',
    name: 'Remote page',
    parentId: null,
    nodeRevision: '2',
    contentRevision: '2',
    createdAt: 1,
    updatedAt: 1,
  };
  let snapshot: Record<string, unknown> = {
    applicationId: projectId,
    generation: '1',
    projectRevision: '31',
    mode: 'v2',
    revision: '7',
    minRetainedRevision: '0',
    fileTree: { version: 1, applicationId: projectId, nodes: [remoteNode], tombstones: [] },
    workspaceSync: { protocolVersion: 2, mode: 'v2', revision: '7', minRetainedRevision: '0' },
  };
  const remoteContent = { id: 'remote-draft', name: 'Remote page', body: [], marker: 'remote' };
  let contentPatch: ContentPatch = {};
  const request = vi.fn(async (path: string) => {
    if (path.endsWith('/snapshot')) return structuredClone(snapshot);
    if (path.endsWith('/contents:batch'))
      return {
        applicationId: projectId,
        revision: '7',
        items: [
          {
            nodeId: 'remote-page',
            remoteId: 'remote-draft',
            fileType: 'page',
            nodeRevision: '2',
            contentRevision: '2',
            status: 'ok',
            draft: {
              pageId: 'remote-draft',
              pageName: 'Remote page',
              pageDefinition: remoteContent,
              dataStructure: {},
            },
            ...contentPatch,
          },
        ],
      };
    throw new Error(`Unexpected mutation or read: ${path}`);
  });
  const adapter = new LocodeSyncedVfsAdapter({
    applicationId: projectId,
    scopeKey: projectId,
    baseVfs,
    client: { request } as unknown as LocodeApiClient,
  });
  adapters.push(adapter);
  await adapter.initialize(projectId);
  await adapter.captureReadyProjectGeneration(projectId).catch(() => undefined);
  const summary = await adapter.getSyncSummary(projectId);
  expect(summary.blocked?.code, summary.blocked?.message).toBe(
    storedGeneration === undefined ? 'PROJECT_GENERATION_REQUIRED' : 'PROJECT_GENERATION_CHANGED',
  );
  const readLocalEvidence = async () => ({
    nodes: (await baseVfs.getWorkspaceSnapshot(projectId)).nodes,
    states: await baseVfs.listFileSyncStates(projectId),
    outbox: await baseVfs.listOutboxRecords(projectId),
    conflicts: await baseVfs.listWorkspaceConflicts(projectId),
    content: await baseVfs.readFile(projectId, 'local-page'),
    generation: await baseVfs.getWorkspaceMeta(projectId, 'workspace-sync:generation'),
    projectRevision: await baseVfs.getWorkspaceMeta(projectId, 'workspace-sync:project-revision'),
    workspaceRevision: await baseVfs.getWorkspaceMeta(projectId, 'workspace-sync:revision'),
  });
  request.mockClear();
  return {
    adapter,
    projectId,
    request,
    remoteContent,
    readLocalEvidence,
    setSnapshot: (patch: Record<string, unknown>) => {
      snapshot = { ...snapshot, ...patch };
    },
    setContentPatch: (patch: ContentPatch) => {
      contentPatch = patch;
    },
  };
}

describe('read-only inspection of a generation-blocked workspace', () => {
  it.each([undefined, '0'])(
    'compares remote versions without adopting them or changing local work (generation %s)',
    async (storedGeneration) => {
      const f = await fixture(storedGeneration);
      const before = await f.readLocalEvidence();
      const preview = await f.adapter.inspectSyncRecovery(f.projectId, 'local-page');
      expect(preview.affectedFileIds).toEqual(['local-page', 'remote-page']);
      expect(preview.remoteRevisions?.['remote-page']).toEqual({
        exists: true,
        nodeRevision: '2',
        contentRevision: '2',
      });
      expect(preview.remoteContent).toMatchObject(f.remoteContent);
      expect(preview.restore?.allowed).toBe(true);
      expect(f.request.mock.calls.map(([path]) => path.split('/').at(-1))).toEqual([
        'snapshot',
        'contents:batch',
      ]);
      f.request.mockClear();
      expect(
        await f.adapter.readRemoteFile(f.projectId, 'remote-page', {
          expectedNodeRevision: '2',
          expectedContentRevision: '2',
        }),
      ).toMatchObject(f.remoteContent);
      expect(await f.readLocalEvidence()).toEqual(before);
      expect(() => f.adapter.captureProjectGeneration(f.projectId)).toThrow();
      await expect(
        f.adapter.resolveFileConflict(f.projectId, 'local-page', 'accept-remote'),
      ).rejects.toThrow();
      expect(await f.readLocalEvidence()).toEqual(before);
      expect(
        f.request.mock.calls.every(
          ([path]) => path.endsWith('/snapshot') || path.endsWith('/contents:batch'),
        ),
      ).toBe(true);
    },
  );

  it.each([
    ['snapshot application', { applicationId: 'other-application' }],
    [
      'tree application',
      { fileTree: { version: 1, applicationId: 'other-application', nodes: [], tombstones: [] } },
    ],
    ['generation', { generation: 1 }],
    ['project revision', { projectRevision: 'invalid' }],
    ['workspace revision', { revision: 'invalid' }],
    ['mode', { mode: 'v1' }],
  ])(
    'retains local inspection but refuses recovery from invalid remote %s',
    async (_label, patch) => {
      const f = await fixture();
      const before = await f.readLocalEvidence();
      f.setSnapshot(patch);
      const preview = await f.adapter.inspectSyncRecovery(f.projectId, 'local-page');
      expect(preview.localVersion?.available).toBe(true);
      expect(preview.remoteVersion?.available).toBe(false);
      expect(preview.restore?.allowed).toBe(false);
      expect(preview.deletion?.allowed).toBe(false);
      await expect(f.adapter.recoverWorkspace(f.projectId, { source: 'remote' })).rejects.toThrow();
      await expect(
        f.adapter.readRemoteFile(f.projectId, 'remote-page', {
          expectedNodeRevision: '2',
          expectedContentRevision: '2',
        }),
      ).rejects.toThrow();
      expect(await f.readLocalEvidence()).toEqual(before);
      expect(f.request.mock.calls.every(([path]) => path.endsWith('/snapshot'))).toBe(true);
    },
  );

  it.each([
    ['missing node identity', { nodeId: undefined }],
    ['missing node revision', { nodeRevision: undefined }],
    ['missing content revision', { contentRevision: undefined }],
    ['different node identity', { nodeId: 'other-node' }],
    ['different node revision', { nodeRevision: '3' }],
    ['different content revision', { contentRevision: '3' }],
  ] as const)('does not preview or cache a batch item with %s', async (_label, patch) => {
    const f = await fixture();
    const before = await f.readLocalEvidence();
    f.setContentPatch(patch);
    const preview = await f.adapter.inspectSyncRecovery(f.projectId, 'local-page');
    expect(preview.localVersion?.available).toBe(true);
    expect(preview.remoteContent).toBeUndefined();
    expect(preview.remoteVersion?.available).toBe(false);
    expect(preview.restore?.allowed).toBe(false);
    expect(f.request.mock.calls.map(([path]) => path.split('/').at(-1))).toEqual([
      'snapshot',
      'contents:batch',
    ]);
    await expect(f.adapter.readRemoteFile(f.projectId, 'remote-page')).rejects.toMatchObject({
      code: 'WORKSPACE_RECOVERY_REMOTE_CHANGED',
    });
    expect(await f.readLocalEvidence()).toEqual(before);
  });
});
