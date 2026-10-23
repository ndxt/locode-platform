import { IndexedDBFileSystemAdapter } from '@shenbi/editor-core';
import { IDBFactory, IDBKeyRange, IDBRequest } from 'fake-indexeddb';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { LocodeApiError, type LocodeApiClient, type LocodeRequestOptions } from './client';
import {
  disposeLocodeDraftLinkStore,
  loadLocodeDraftLink,
  removeLocodeDraftLink,
  saveLocodeDraftLink,
} from './draft-link-store';
import { draftDigest } from './draft-digest';
import { LocodeSyncedVfsAdapter } from './synced-vfs';
import type {
  WorkspaceSyncCommitCommand,
  WorkspaceSyncManifestNode,
} from './workspace-sync-protocol';

const fileIds = ['api-a', 'api-b', 'api-c'];
const publishedDigest = draftDigest('published API body');
const adapters: LocodeSyncedVfsAdapter[] = [];

async function createFixture(projectId: string, cached = false, allowContentReads = false) {
  const remoteNodes = new Map<string, WorkspaceSyncManifestNode>(
    fileIds.map((id) => [
      id,
      {
        id,
        remoteId: `remote-${id}`,
        name: id,
        type: 'file',
        fileType: 'api',
        apiTaskType: 'G',
        parentId: null,
        sortOrder: 0,
        createdAt: 1,
        updatedAt: 1,
        nodeRevision: '1',
        contentRevision: '1',
      },
    ]),
  );
  const commits: WorkspaceSyncCommitCommand[] = [];
  let revision = 1;
  const request = vi.fn(async (path: string, options?: LocodeRequestOptions) => {
    if (path.endsWith('/snapshot')) {
      return {
        generation: '0',
        projectRevision: '0',
        applicationId: projectId,
        mode: 'v2',
        revision: String(revision),
        minRetainedRevision: '1',
        fileTree: {
          version: 1,
          applicationId: projectId,
          nodes: [...remoteNodes.values()],
          tombstones: [],
        },
        workspaceSync: {
          protocolVersion: 2,
          mode: 'v2',
          revision: String(revision),
          minRetainedRevision: '1',
        },
      };
    }
    if (path.endsWith('/changes')) {
      return {
        generation: '0',
        projectRevision: '0',
        mode: 'v2',
        revision: String(revision),
        changes: [],
        resetRequired: false,
      };
    }
    if (allowContentReads && path.endsWith('/contents:batch')) {
      const requested = options?.body as Array<{ remoteId: string }>;
      return {
        applicationId: projectId,
        items: requested.map(({ remoteId }) => ({
          remoteId,
          fileType: 'api',
          status: 'ok',
          nodeRevision: '1',
          contentRevision: '1',
          draft: {
            optApiId: remoteId,
            optName: 'Remote API title',
            taskType: 'G',
            optDesc: 'Remote API body',
            dataOptDescJson: { nodes: [], edges: [] },
          },
        })),
      };
    }
    if (allowContentReads && path.endsWith('/object-current')) {
      const sourceId = options?.query?.sourceId;
      return {
        kind: 'api',
        sourceId,
        body: {
          optApiId: sourceId,
          applicationId: projectId,
          schemaProps: { extensionOwnedByAnotherFeature: { preserved: true } },
        },
      };
    }
    if (path.endsWith('/commit')) {
      const command = structuredClone(options?.body) as WorkspaceSyncCommitCommand;
      for (const operation of command.operations) {
        const previous = remoteNodes.get(operation.nodeId)!;
        if (
          operation.expectedNodeRevision !== previous.nodeRevision ||
          operation.expectedContentRevision !== previous.contentRevision
        ) {
          throw new LocodeApiError('Stale file revision', 409, {
            code: 'WORKSPACE_CONFLICT',
            nodeId: operation.nodeId,
          });
        }
      }
      commits.push(command);
      revision += 1;
      const nodes = command.operations.map((operation) => {
        const previous = remoteNodes.get(operation.nodeId)!;
        const node: WorkspaceSyncManifestNode = {
          ...previous,
          ...operation.node,
          nodeRevision: String(revision),
          contentRevision:
            operation.kind === 'upsert' ? String(revision) : previous.contentRevision,
        };
        remoteNodes.set(node.id, node);
        return node;
      });
      return {
        generation: '0',
        projectRevision: '0',
        status: 'committed',
        applicationId: projectId,
        operationId: command.operationId,
        transactionId: command.transactionId,
        revision: String(revision),
        nodes,
        deletedNodeIds: [],
      };
    }
    throw new Error(`Unexpected request (sorting must not hydrate API bodies): ${path}`);
  });
  const baseVfs = new IndexedDBFileSystemAdapter({ scopeKey: projectId });
  const restart = async () => {
    const adapter = new LocodeSyncedVfsAdapter({
      applicationId: projectId,
      baseVfs,
      client: { request } as unknown as LocodeApiClient,
      scopeKey: projectId,
    });
    adapters.push(adapter);
    await adapter.initialize(projectId);
    await adapter.captureReadyProjectGeneration(projectId);
    return adapter;
  };
  const adapter = await restart();
  for (const id of fileIds) {
    if (cached) {
      const state = (await baseVfs.getFileSyncState(projectId, id))!;
      await baseVfs.writeRemoteFileAtomic(projectId, id, { id, marker: 'original' }, state, '0');
    }
    await saveLocodeDraftLink(
      {
        projectId,
        fileId: id,
        fileType: 'api',
        remoteId: `remote-${id}`,
        remoteExists: true,
        syncStatus: 'synced',
        lastSyncedDigest: publishedDigest,
        lastPublishedDigest: publishedDigest,
      },
      projectId,
    );
  }
  const read = vi.spyOn(baseVfs, 'readFile');
  const readVersioned = vi.spyOn(baseVfs, 'readFileVersioned');
  request.mockClear();
  return { adapter, baseVfs, commits, remoteNodes, request, read, readVersioned, restart };
}

async function expectSettledMetadata(
  projectId: string,
  fixture: Awaited<ReturnType<typeof createFixture>>,
) {
  const operations = fixture.commits.flatMap((command) => command.operations);
  expect(operations.map((operation) => operation.nodeId).sort()).toEqual(['api-b', 'api-c']);
  expect(operations.every((operation) => operation.kind === 'metadata')).toBe(true);
  expect(operations.every((operation) => operation.draft === undefined)).toBe(true);
  expect(fixture.read).not.toHaveBeenCalled();
  expect(fixture.readVersioned).not.toHaveBeenCalled();
  expect(
    fixture.request.mock.calls.every(
      ([path]) => path.endsWith('/commit') || path.endsWith('/changes'),
    ),
  ).toBe(true);
  expect(await fixture.baseVfs.listOutboxRecords(projectId)).toEqual([]);
  for (const id of fileIds) {
    const state = await fixture.baseVfs.getFileSyncState(projectId, id);
    expect(state).toMatchObject({
      remoteId: `remote-${id}`,
      remoteContentRevision: '1',
    });
    expect(['clean', 'metadata-only']).toContain(state?.status);
    expect(state?.pendingChange).toBeUndefined();
    expect(await loadLocodeDraftLink(projectId, id, projectId)).toMatchObject({
      remoteId: `remote-${id}`,
      syncStatus: 'synced',
      lastSyncedDigest: publishedDigest,
      lastPublishedDigest: publishedDigest,
    });
  }
  expect(
    [...fixture.remoteNodes.values()]
      .sort((left, right) => Number(left.sortOrder) - Number(right.sortOrder))
      .map((node) => node.id),
  ).toEqual(['api-a', 'api-c', 'api-b']);
}

describe('LocodeSyncedVfsAdapter file ordering', () => {
  beforeEach(() => {
    vi.stubGlobal('IDBRequest', IDBRequest);
    vi.stubGlobal('IDBKeyRange', IDBKeyRange);
    vi.stubGlobal('indexedDB', new IDBFactory());
    vi.stubGlobal('navigator', { onLine: true });
  });

  afterEach(() => {
    for (const adapter of adapters.splice(0)) adapter.dispose();
    disposeLocodeDraftLinkStore();
    vi.unstubAllGlobals();
  });

  it.each([false, true])(
    'normalizes equal sibling orders using only metadata (bodies cached: %s)',
    async (cached) => {
      const projectId = `ordering-cached-${cached}`;
      const fixture = await createFixture(projectId, cached);

      await fixture.adapter.move(projectId, 'api-c', null, 'api-a');
      await fixture.adapter.flushPendingChanges(projectId);

      await expectSettledMetadata(projectId, fixture);
    },
  );

  it('resumes offline ordering after restart without converting metadata into drafts', async () => {
    const projectId = 'ordering-offline-restart';
    const fixture = await createFixture(projectId);
    vi.stubGlobal('navigator', { onLine: false });

    await fixture.adapter.move(projectId, 'api-c', null, 'api-a');
    await expect(fixture.adapter.flushPendingChanges(projectId)).rejects.toMatchObject({
      code: 'WORKSPACE_SYNC_INCOMPLETE',
      summary: { online: false },
    });
    expect(fixture.commits).toEqual([]);
    fixture.adapter.dispose();

    vi.stubGlobal('navigator', { onLine: true });
    const restarted = await fixture.restart();
    await restarted.flushPendingChanges(projectId);

    await expectSettledMetadata(projectId, fixture);
  });

  it('recovers ordering persisted immediately before a crash interrupted outbox creation', async () => {
    const projectId = 'ordering-unqueued-restart';
    const fixture = await createFixture(projectId);
    fixture.adapter.dispose();
    // The metadata and pending classification are one durable VFS transaction.
    await fixture.baseVfs.move(projectId, 'api-c', null, 'api-a', { trackSync: true });
    expect(await fixture.baseVfs.listOutboxRecords(projectId)).toEqual([]);

    const restarted = await fixture.restart();
    await restarted.flushPendingChanges(projectId);

    await expectSettledMetadata(projectId, fixture);
  });

  it('does not let saving unchanged content acknowledge an unsynced ordering change', async () => {
    const projectId = 'ordering-unchanged-content-save';
    const fixture = await createFixture(projectId, true);
    const content = { id: 'api-c', marker: 'original' };
    const digest = draftDigest(JSON.stringify({ fileType: 'api', name: 'api-c', content }));
    const link = (await loadLocodeDraftLink(projectId, 'api-c', projectId))!;
    await saveLocodeDraftLink(
      { ...link, lastSyncedDigest: digest, lastPublishedDigest: digest },
      projectId,
    );
    vi.stubGlobal('navigator', { onLine: false });
    await fixture.adapter.move(projectId, 'api-c', null, 'api-a');
    await fixture.adapter.writeFile(projectId, 'api-c', content);

    expect((await fixture.baseVfs.getFileSyncState(projectId, 'api-c'))?.status).toBe('pending');
    vi.stubGlobal('navigator', { onLine: true });
    await fixture.adapter.flushPendingChanges(projectId);

    expect(await fixture.baseVfs.listOutboxRecords(projectId)).toEqual([]);
    expect(fixture.remoteNodes.get('api-c')?.sortOrder).toBe(500);
    expect(fixture.remoteNodes.get('api-b')?.sortOrder).toBe(1000);
    for (const state of await fixture.baseVfs.listFileSyncStates(projectId)) {
      expect(['clean', 'metadata-only']).toContain(state.status);
      expect(state.pendingChange).toBeUndefined();
    }
    expect(await fixture.baseVfs.readFile(projectId, 'api-c')).toEqual(content);
  });

  it('uses the existing remote identity when saving without a rebuildable draft link', async () => {
    const projectId = 'ordering-missing-draft-link';
    const fixture = await createFixture(projectId, true);
    await removeLocodeDraftLink(projectId, 'api-b', projectId);

    await fixture.adapter.writeFile(projectId, 'api-b', { marker: 'updated without link' });
    await fixture.adapter.flushPendingChanges(projectId);

    expect(await fixture.baseVfs.listOutboxRecords(projectId)).toEqual([]);
    expect(fixture.commits.flatMap((command) => command.operations)).toEqual([
      expect.objectContaining({
        kind: 'upsert',
        nodeId: 'api-b',
        remoteId: 'remote-api-b',
        node: expect.objectContaining({ remoteId: 'remote-api-b' }),
        draft: expect.objectContaining({ optApiId: 'remote-api-b' }),
      }),
    ]);
    expect(await loadLocodeDraftLink(projectId, 'api-b', projectId)).toMatchObject({
      remoteId: 'remote-api-b',
      syncStatus: 'synced',
    });
    expect((await fixture.baseVfs.getFileSyncState(projectId, 'api-b'))?.remoteId).toBe(
      'remote-api-b',
    );
  });

  it('hydrates an uncached API before renaming its file and business draft', async () => {
    const projectId = 'ordering-rename-uncached-api';
    const fixture = await createFixture(projectId, false, true);
    const rename = vi.spyOn(fixture.baseVfs, 'rename');

    const renamed = await fixture.adapter.rename(projectId, 'api-b', 'Renamed API');
    await fixture.adapter.flushPendingChanges(projectId);

    expect(renamed).toMatchObject({ name: 'Renamed API', path: '/Renamed API.api.json' });
    const hydrationCallIndex = fixture.request.mock.calls.findIndex(([path]) =>
      path.endsWith('/contents:batch'),
    );
    expect(hydrationCallIndex).toBeGreaterThanOrEqual(0);
    expect(fixture.request.mock.invocationCallOrder[hydrationCallIndex]).toBeLessThan(
      rename.mock.invocationCallOrder[0]!,
    );
    expect(
      fixture.request.mock.calls.filter(([path]) => path.endsWith('/contents:batch')),
    ).toHaveLength(1);
    expect(fixture.commits.flatMap((command) => command.operations)).toEqual([
      expect.objectContaining({
        kind: 'upsert',
        nodeId: 'api-b',
        remoteId: 'remote-api-b',
        node: expect.objectContaining({ name: 'Renamed API' }),
        draft: expect.objectContaining({
          optApiId: 'remote-api-b',
          optName: 'Renamed API',
          optDesc: 'Remote API body',
        }),
      }),
    ]);
    expect(fixture.remoteNodes.get('api-b')?.name).toBe('Renamed API');
    expect(await fixture.baseVfs.listOutboxRecords(projectId)).toEqual([]);
    expect(await fixture.baseVfs.getFileSyncState(projectId, 'api-b')).toMatchObject({
      status: 'clean',
      remoteId: 'remote-api-b',
    });
    expect(
      (await fixture.baseVfs.getFileSyncState(projectId, 'api-b'))?.pendingChange,
    ).toBeUndefined();
  });

  it.each(['conflict', 'recovery'] as const)(
    'retains %s protection when renaming a cached API',
    async (status) => {
      const projectId = `ordering-rename-${status}`;
      const fixture = await createFixture(projectId, true);
      const before = (await fixture.baseVfs.getFileSyncState(projectId, 'api-b'))!;
      await fixture.baseVfs.putFileSyncState(projectId, {
        ...before,
        status,
        pendingChange: 'content',
      });

      const renamed = await fixture.adapter.rename(projectId, 'api-b', 'Protected API');
      await expect(fixture.adapter.flushPendingChanges(projectId)).rejects.toMatchObject({
        code: 'WORKSPACE_SYNC_INCOMPLETE',
        summary: { recoveryRequired: 1 },
      });

      expect(renamed.name).toBe('Protected API');
      expect(await fixture.baseVfs.getFileSyncState(projectId, 'api-b')).toMatchObject({
        status,
        pendingChange: 'content',
        remoteId: before.remoteId,
        remoteNodeRevision: before.remoteNodeRevision,
        remoteContentRevision: before.remoteContentRevision,
        localRevision: before.localRevision + 1,
      });
      expect(await fixture.baseVfs.readFile(projectId, 'api-b')).toEqual({
        id: 'api-b',
        marker: 'original',
      });
      expect(await fixture.baseVfs.listOutboxRecords(projectId)).toEqual([]);
      expect(fixture.commits).toEqual([]);
      expect(fixture.request).not.toHaveBeenCalled();
      expect(fixture.remoteNodes.get('api-b')?.name).toBe('api-b');
    },
  );

  it('can open an uncached API while ordering is pending without losing its queued metadata', async () => {
    const projectId = 'ordering-open-pending-metadata';
    const fixture = await createFixture(projectId, false, true);
    vi.stubGlobal('navigator', { onLine: false });
    await fixture.adapter.move(projectId, 'api-c', null, 'api-a');
    const beforeState = (await fixture.baseVfs.getFileSyncState(projectId, 'api-c'))!;
    const beforeNode = (await fixture.baseVfs.getNode(projectId, 'api-c'))!;
    const queued = await fixture.baseVfs.listOutboxRecords(projectId);

    const content = await fixture.adapter.readFile(projectId, 'api-c');

    expect(content).toMatchObject({
      id: 'remote-api-c',
      type: 'api-gateway',
      name: 'Remote API title',
      meta: { optDesc: 'Remote API body' },
    });
    expect(await fixture.baseVfs.readFile(projectId, 'api-c')).toEqual(content);
    expect(await fixture.baseVfs.getFileSyncState(projectId, 'api-c')).toMatchObject({
      status: 'pending',
      pendingChange: 'metadata',
      localRevision: beforeState.localRevision,
      remoteId: beforeState.remoteId,
      remoteNodeRevision: beforeState.remoteNodeRevision,
      remoteContentRevision: beforeState.remoteContentRevision,
    });
    expect(await fixture.baseVfs.getNode(projectId, 'api-c')).toMatchObject({
      name: beforeNode.name,
      path: beforeNode.path,
      parentId: beforeNode.parentId,
      sortOrder: 500,
    });
    expect(await fixture.baseVfs.listOutboxRecords(projectId)).toEqual(queued);
    expect(
      fixture.request.mock.calls.filter(([path]) => path.endsWith('/contents:batch')),
    ).toHaveLength(1);

    vi.stubGlobal('navigator', { onLine: true });
    await fixture.adapter.flushPendingChanges(projectId);
    expect(await fixture.baseVfs.listOutboxRecords(projectId)).toEqual([]);
    expect(fixture.remoteNodes.get('api-c')?.sortOrder).toBe(500);
    expect(fixture.remoteNodes.get('api-c')?.contentRevision).toBe('1');
    expect(
      (await fixture.baseVfs.getFileSyncState(projectId, 'api-c'))?.pendingChange,
    ).toBeUndefined();
    expect(
      fixture.commits
        .flatMap((command) => command.operations)
        .every((operation) => operation.kind === 'metadata'),
    ).toBe(true);
  });

  it.each(['api-b', 'api-c'])(
    'preserves newer content and ordering for %s when an older upsert is already queued',
    async (editedId) => {
      const projectId = `ordering-with-pending-content-${editedId}`;
      const fixture = await createFixture(projectId, true);
      vi.stubGlobal('navigator', { onLine: false });
      await fixture.adapter.writeFile(projectId, editedId, { marker: 'first edit' });
      const oldRecords = await fixture.baseVfs.listOutboxRecords(projectId);
      expect(oldRecords).toHaveLength(1);
      await fixture.baseVfs.writeFileAtomic(projectId, editedId, { marker: 'newest edit' });

      await fixture.adapter.move(projectId, 'api-c', null, 'api-a');
      const pending = (await fixture.baseVfs.getFileSyncState(projectId, editedId))!;
      expect(pending.pendingChange).toBe('content');
      const queued = await fixture.baseVfs.listOutboxRecords(projectId);
      expect(
        queued.some((record) => record.localRevisions[editedId] === pending.localRevision),
      ).toBe(true);
      expect(pending.localRevision).toBeGreaterThan(oldRecords[0]!.localRevisions[editedId]!);

      vi.stubGlobal('navigator', { onLine: true });
      await fixture.adapter.flushPendingChanges(projectId);

      expect(await fixture.baseVfs.listOutboxRecords(projectId)).toEqual([]);
      const contentOperations = fixture.commits
        .flatMap((command) => command.operations)
        .filter((operation) => operation.nodeId === editedId);
      expect(contentOperations).toHaveLength(2);
      expect(contentOperations.at(-1)).toMatchObject({
        kind: 'upsert',
        node: { sortOrder: editedId === 'api-b' ? 1000 : 500, remoteId: `remote-${editedId}` },
        draft: { dataOptDescJson: { marker: 'newest edit' } },
      });
      expect(
        fixture.commits
          .flatMap((command) => command.operations)
          .filter((operation) => operation.nodeId !== editedId)
          .every((operation) => operation.kind === 'metadata'),
      ).toBe(true);
      expect(await fixture.baseVfs.readFile(projectId, editedId)).toEqual({
        marker: 'newest edit',
      });
      for (const state of await fixture.baseVfs.listFileSyncStates(projectId)) {
        expect(['clean', 'metadata-only']).toContain(state.status);
        expect(state.pendingChange).toBeUndefined();
      }
      expect(fixture.remoteNodes.get(editedId)?.sortOrder).toBe(editedId === 'api-b' ? 1000 : 500);
    },
  );
});
