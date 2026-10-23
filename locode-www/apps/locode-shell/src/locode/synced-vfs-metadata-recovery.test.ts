import { IndexedDBFileSystemAdapter, type WorkspaceOutboxRecord } from '@shenbi/editor-core';
import { IDBFactory, IDBKeyRange, IDBRequest } from 'fake-indexeddb';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import type { LocodeApiClient } from './client';
import {
  disposeLocodeDraftLinkStore,
  loadLocodeDraftLink,
  saveLocodeDraftLink,
} from './draft-link-store';
import { LocodeSyncedVfsAdapter } from './synced-vfs';

const disposables: Array<{ dispose(): void }> = [];

beforeEach(() => {
  vi.stubGlobal('indexedDB', new IDBFactory());
  vi.stubGlobal('IDBRequest', IDBRequest);
  vi.stubGlobal('IDBKeyRange', IDBKeyRange);
  vi.stubGlobal('navigator', { onLine: false });
});

afterEach(() => {
  disposables.splice(0).forEach((item) => item.dispose());
  disposeLocodeDraftLinkStore();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

async function fixture() {
  const projectId = crypto.randomUUID();
  const fileId = 'remote-mirror';
  const base = new IndexedDBFileSystemAdapter({ scopeKey: projectId });
  let present = true;
  let revision = 1;
  const node = {
    id: fileId,
    remoteId: 'native-page',
    type: 'file',
    fileType: 'page',
    name: 'Remote mirror',
    parentId: null,
    createdAt: 1,
    updatedAt: 1,
    nodeRevision: '1',
    contentRevision: '1',
  };
  const request = vi.fn(async (path: string) => {
    if (path.endsWith('/snapshot'))
      return {
        applicationId: projectId,
        generation: '1',
        projectRevision: String(revision),
        mode: 'v2',
        revision: String(revision),
        minRetainedRevision: '0',
        fileTree: {
          version: 1,
          applicationId: projectId,
          nodes: present ? [node] : [],
          tombstones: [],
        },
      };
    throw new Error(`Metadata reconciliation must not read bodies or send writes: ${path}`);
  });
  const adapter = new LocodeSyncedVfsAdapter({
    applicationId: projectId,
    scopeKey: projectId,
    baseVfs: base,
    client: { request } as unknown as LocodeApiClient,
  });
  disposables.push(adapter, base);
  await adapter.initialize(projectId);
  await adapter.captureReadyProjectGeneration(projectId);
  await adapter.getSyncSummary(projectId);
  expect(await base.getNode(projectId, fileId)).toMatchObject({ contentCached: false });
  expect(await base.getFileSyncState(projectId, fileId)).toMatchObject({
    status: 'metadata-only',
    localRevision: 0,
  });
  const initialLink = (await loadLocodeDraftLink(projectId, fileId, projectId))!;
  expect(initialLink).toMatchObject({ syncStatus: 'synced' });
  const link = { ...initialLink, visibility: 'workspace' as const };
  await saveLocodeDraftLink(link, projectId);
  request.mockClear();
  const fullSnapshot = async (remotePresent: boolean) => {
    present = remotePresent;
    revision++;
    return adapter.requestRemotePull(projectId, { fullSnapshot: true, fresh: true });
  };
  return { projectId, fileId, base, adapter, request, fullSnapshot, link };
}

it.each(['metadata-only', 'clean'] as const)(
  'removes an absent untouched %s metadata mirror without manufacturing a recovery copy',
  async (status) => {
    const f = await fixture();
    const state = (await f.base.getFileSyncState(f.projectId, f.fileId))!;
    await f.base.putFileSyncState(f.projectId, { ...state, status });
    const readBody = vi.spyOn(f.base, 'readFile');
    const readVersionedBody = vi.spyOn(f.base, 'readFileVersioned');

    await f.fullSnapshot(false);

    expect(await f.base.getNode(f.projectId, f.fileId)).toBeUndefined();
    expect(await f.base.getFileSyncState(f.projectId, f.fileId)).toBeUndefined();
    expect(await loadLocodeDraftLink(f.projectId, f.fileId, f.projectId)).toBeUndefined();
    expect(await f.base.listWorkspaceConflicts(f.projectId)).toEqual([]);
    expect(await f.base.listOutboxRecords(f.projectId)).toEqual([]);
    expect(readBody).not.toHaveBeenCalled();
    expect(readVersionedBody).not.toHaveBeenCalled();
    expect(f.request.mock.calls.every(([path]) => path.endsWith('/snapshot'))).toBe(true);
  },
);

it.each(['pending', 'revision', 'body', 'queue', 'conflict', 'working'] as const)(
  'preserves an absent mirror with %s evidence instead of discarding possible local work',
  async (evidence) => {
    const f = await fixture();
    const content = { id: 'native-page', body: [], marker: 'PRESERVE LOCAL CONTENT' };
    let queued: WorkspaceOutboxRecord | undefined;
    if (evidence === 'pending') {
      const state = (await f.base.getFileSyncState(f.projectId, f.fileId))!;
      await f.base.putFileSyncState(f.projectId, {
        ...state,
        status: 'pending',
        pendingChange: 'content',
        localRevision: 1,
      });
    } else if (evidence === 'revision') {
      const state = (await f.base.getFileSyncState(f.projectId, f.fileId))!;
      await f.base.putFileSyncState(f.projectId, { ...state, localRevision: 1 });
    } else if (evidence === 'body') {
      await f.base.writeFile(f.projectId, f.fileId, content);
    } else if (evidence === 'queue') {
      queued = {
        id: 'original-queue',
        projectId: f.projectId,
        transactionId: 'original-transaction',
        aggregateIds: [f.fileId],
        localRevisions: { [f.fileId]: 0 },
        expectedGeneration: '1',
        payload: { expectedGeneration: '1', operations: [] },
        state: 'failed',
        attempts: 1,
        nextAttemptAt: Number.MAX_SAFE_INTEGER,
        createdAt: 1,
        updatedAt: 1,
      };
      await f.base.putOutboxRecord(f.projectId, queued);
    } else if (evidence === 'conflict') {
      await f.base.putWorkspaceConflict(f.projectId, {
        id: 'original-conflict',
        projectId: f.projectId,
        fileId: f.fileId,
        operationId: 'original-operation',
        reason: 'Keep this local candidate',
        createdAt: 1,
      });
    } else {
      disposables.push(
        f.adapter.registerReconciliationProtection(f.projectId, () => ({
          [f.fileId]: 'unsaved editor working content',
        })),
      );
    }
    const readBody = vi.spyOn(f.base, 'readFile');

    await f.fullSnapshot(false);

    expect(await f.base.getNode(f.projectId, f.fileId)).toBeDefined();
    expect(await loadLocodeDraftLink(f.projectId, f.fileId, f.projectId)).toMatchObject({
      visibility: 'recovery',
      orphanReason: 'manifest_external',
    });
    expect(readBody).not.toHaveBeenCalled();
    if (evidence === 'body') expect(await f.base.readFile(f.projectId, f.fileId)).toEqual(content);
    if (queued) expect(await f.base.listOutboxRecords(f.projectId)).toEqual([queued]);
    if (evidence === 'pending')
      expect(await f.base.getFileSyncState(f.projectId, f.fileId)).toMatchObject({
        status: 'pending',
        localRevision: 1,
      });
    if (evidence === 'revision')
      expect(await f.base.getFileSyncState(f.projectId, f.fileId)).toMatchObject({
        localRevision: 1,
      });
    if (evidence === 'conflict')
      expect(await f.base.listWorkspaceConflicts(f.projectId)).toEqual([
        expect.objectContaining({ id: 'original-conflict' }),
      ]);
    expect(f.request.mock.calls.every(([path]) => path.endsWith('/snapshot'))).toBe(true);
  },
);

it('preserves existing recovery residues for an explicit cleanup decision', async () => {
  const f = await fixture();
  const state = (await f.base.getFileSyncState(f.projectId, f.fileId))!;
  await f.base.putFileSyncState(f.projectId, { ...state, status: 'recovery' });
  await saveLocodeDraftLink(
    { ...f.link, visibility: 'recovery', orphanReason: 'manifest_external' },
    f.projectId,
  );

  await f.fullSnapshot(false);

  expect(await f.base.getNode(f.projectId, f.fileId)).toBeDefined();
  expect(await f.base.getFileSyncState(f.projectId, f.fileId)).toMatchObject({
    status: 'recovery',
  });
  expect(await loadLocodeDraftLink(f.projectId, f.fileId, f.projectId)).toMatchObject({
    visibility: 'recovery',
  });
});

it('shows a canonical clean metadata node despite its old recovery link', async () => {
  const f = await fixture();
  await saveLocodeDraftLink(
    { ...f.link, visibility: 'recovery', orphanReason: 'generation_unproven' },
    f.projectId,
  );
  expect((await f.adapter.listTree(f.projectId)).some((node) => node.id === f.fileId)).toBe(false);

  await f.fullSnapshot(true);

  expect(await f.base.getFileSyncState(f.projectId, f.fileId)).toMatchObject({
    status: 'metadata-only',
    localRevision: 0,
  });
  const canonicalLink = await loadLocodeDraftLink(f.projectId, f.fileId, f.projectId);
  expect(canonicalLink).toMatchObject({ syncStatus: 'synced' });
  expect(canonicalLink?.visibility).not.toBe('recovery');
  expect(canonicalLink?.orphanReason).toBeUndefined();
  expect((await f.adapter.listTree(f.projectId)).some((node) => node.id === f.fileId)).toBe(true);
  expect(await f.base.listWorkspaceConflicts(f.projectId)).toEqual([]);
});
