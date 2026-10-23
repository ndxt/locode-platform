import { IDBFactory, IDBKeyRange, IDBObjectStore, IDBRequest } from 'fake-indexeddb';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import type { WorkspaceDerivedFilesCacheRequest, WorkspaceFileSyncStatus } from '../workspace-sync';
import { IndexedDBFileSystemAdapter } from './indexeddb-fs';

const adapters: IndexedDBFileSystemAdapter[] = [];
beforeEach(() => {
  vi.stubGlobal('indexedDB', new IDBFactory());
  vi.stubGlobal('IDBRequest', IDBRequest);
  vi.stubGlobal('IDBKeyRange', IDBKeyRange);
});
afterEach(() => {
  adapters.splice(0).forEach((adapter) => adapter.dispose());
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

async function fixture() {
  const adapter = new IndexedDBFileSystemAdapter();
  adapters.push(adapter);
  const projectId = 'derived-cache';
  await adapter.applyRemoteMetadataSnapshot(
    projectId,
    [
      {
        node: {
          id: 'owner',
          name: 'Screen',
          type: 'file',
          fileType: 'react-page',
          parentId: null,
          path: '/Screen.page.tsx',
          createdAt: 1,
          updatedAt: 1,
        },
        state: {
          fileId: 'owner',
          fileType: 'react-page',
          remoteId: 'remote-owner',
          status: 'metadata-only',
          localRevision: 0,
          remoteNodeRevision: '1',
          remoteContentRevision: '1',
          updatedAt: 1,
        },
      },
    ],
    [],
    { revision: '1', projectVersion: { generation: '0', projectRevision: '1' } },
  );
  const request: WorkspaceDerivedFilesCacheRequest = {
    expectedGeneration: '0',
    ownerId: 'owner',
    expectedOwnerNode: (await adapter.getNode(projectId, 'owner'))!,
    expectedOwnerState: (await adapter.getFileSyncState(projectId, 'owner'))!,
    entries: [
      {
        node: {
          id: 'root',
          name: 'Screen.modules',
          type: 'directory',
          parentId: null,
          path: '/Screen.modules',
          createdAt: 1,
          updatedAt: 1,
        },
      },
      {
        node: {
          id: 'components',
          name: 'components',
          type: 'directory',
          parentId: 'root',
          path: '/Screen.modules/components',
          createdAt: 1,
          updatedAt: 1,
        },
      },
      {
        node: {
          id: 'module',
          name: 'Card',
          type: 'file',
          fileType: 'react-page-module',
          parentId: 'components',
          path: '/Screen.modules/components/Card.tsx',
          createdAt: 1,
          updatedAt: 1,
        },
        content: 'remote module source',
      },
    ],
  };
  return { adapter, projectId, request };
}

it('atomically creates derived directories and bodies after owner hydration without adding sync jobs', async () => {
  const { adapter, projectId, request } = await fixture();
  await adapter.writeRemoteFileAtomic(
    projectId,
    'owner',
    'owner source',
    request.expectedOwnerState,
    '0',
  );
  const result = await adapter.cacheDerivedFilesAtomic(projectId, request);
  expect(result).toEqual({ hydratedFileIds: ['module'], skippedFileIds: [] });
  expect(await adapter.readFile(projectId, 'module')).toBe('remote module source');
  expect(await adapter.getFileSyncState(projectId, 'module')).toBeUndefined();
  expect(await adapter.listOutboxRecords(projectId)).toEqual([]);
  expect(
    (await adapter.searchWorkspace(projectId, { kind: 'text', query: 'module source' })).matches,
  ).toHaveLength(1);
});

it('fills a missing clean module body without replacing its state', async () => {
  const { adapter, projectId, request } = await fixture();
  await adapter.cacheDerivedFilesAtomic(projectId, {
    ...request,
    entries: request.entries.map(({ node }) => ({ node })),
  });
  const state = {
    fileId: 'module',
    fileType: 'react-page-module' as const,
    status: 'clean' as const,
    localRevision: 4,
    updatedAt: 2,
  };
  await adapter.putFileSyncState(projectId, state);
  expect((await adapter.cacheDerivedFilesAtomic(projectId, request)).hydratedFileIds).toEqual([
    'module',
  ]);
  expect(await adapter.getFileSyncState(projectId, 'module')).toEqual(state);
});

it('keeps every existing module body even when the remote source differs', async () => {
  const { adapter, projectId, request } = await fixture();
  await adapter.cacheDerivedFilesAtomic(projectId, request);
  await adapter.writeFile(projectId, 'module', 'local body');
  const result = await adapter.cacheDerivedFilesAtomic(projectId, request);
  expect(result).toEqual({ hydratedFileIds: [], skippedFileIds: ['module'] });
  expect(await adapter.readFile(projectId, 'module')).toBe('local body');
});

it.each([
  'local-only',
  'pending',
  'syncing',
  'conflict',
  'error',
  'recovery',
] satisfies WorkspaceFileSyncStatus[])(
  'does not fill a missing module body whose durable state is %s',
  async (status) => {
    const { adapter, projectId, request } = await fixture();
    await adapter.cacheDerivedFilesAtomic(projectId, {
      ...request,
      entries: request.entries.map(({ node }) => ({ node })),
    });
    const state = { fileId: 'module', status, localRevision: 3, updatedAt: 2 };
    await adapter.putFileSyncState(projectId, state);
    expect(await adapter.cacheDerivedFilesAtomic(projectId, request)).toEqual({
      hydratedFileIds: [],
      skippedFileIds: ['module'],
    });
    expect(await adapter.getFileSyncState(projectId, 'module')).toEqual(state);
    await expect(adapter.readFile(projectId, 'module')).rejects.toMatchObject({
      code: 'FILE_CONTENT_MISSING',
    });
  },
);

it.each(['generation', 'owner-edit', 'owner-remote-revision'] as const)(
  'rejects a %s race before creating any derived nodes',
  async (race) => {
    const { adapter, projectId, request } = await fixture();
    if (race === 'generation')
      await adapter.putWorkspaceMeta(projectId, {
        key: 'workspace-sync:generation',
        value: '1',
        updatedAt: 2,
      });
    else if (race === 'owner-edit')
      await adapter.writeFileAtomic(projectId, 'owner', 'local owner draft');
    else
      await adapter.putFileSyncState(projectId, {
        ...request.expectedOwnerState,
        remoteContentRevision: '2',
      });
    await expect(adapter.cacheDerivedFilesAtomic(projectId, request)).rejects.toMatchObject({
      code:
        race === 'generation' ? 'PROJECT_GENERATION_CHANGED' : 'WORKSPACE_DERIVED_CACHE_CHANGED',
    });
    expect((await adapter.getWorkspaceSnapshot(projectId)).nodes.map((node) => node.id)).toEqual([
      'owner',
    ]);
    expect(await adapter.listOutboxRecords(projectId)).toEqual([]);
  },
);

it('skips an incompatible directory and its descendants instead of taking over the path', async () => {
  const { adapter, projectId, request } = await fixture();
  await adapter.createDirectory(projectId, null, 'Other', { id: 'root' });
  const original = await adapter.getNode(projectId, 'root');
  expect(await adapter.cacheDerivedFilesAtomic(projectId, request)).toEqual({
    hydratedFileIds: [],
    skippedFileIds: ['root', 'components', 'module'],
  });
  expect(await adapter.getNode(projectId, 'root')).toEqual(original);
  expect(await adapter.getNode(projectId, 'components')).toBeUndefined();
});

it('rejects a stale owner path even if the caller captured its newer state after a rename', async () => {
  const { adapter, projectId, request } = await fixture();
  await adapter.rename(projectId, 'owner', 'Renamed', { trackSync: true });
  request.expectedOwnerState = (await adapter.getFileSyncState(projectId, 'owner'))!;
  await expect(adapter.cacheDerivedFilesAtomic(projectId, request)).rejects.toMatchObject({
    code: 'WORKSPACE_DERIVED_CACHE_CHANGED',
  });
  expect(await adapter.getNode(projectId, 'root')).toBeUndefined();
});

it('rolls back directory and module creation if caching a body fails', async () => {
  const { adapter, projectId, request } = await fixture();
  const put = IDBObjectStore.prototype.put;
  vi.spyOn(IDBObjectStore.prototype, 'put').mockImplementation(function (
    this: IDBObjectStore,
    ...args: Parameters<IDBObjectStore['put']>
  ) {
    if (this.name === 'fs_content') throw new Error('body write failed');
    return put.apply(this, args);
  });
  await expect(adapter.cacheDerivedFilesAtomic(projectId, request)).rejects.toThrow(
    'body write failed',
  );
  expect((await adapter.getWorkspaceSnapshot(projectId)).nodes.map((node) => node.id)).toEqual([
    'owner',
  ]);
  expect(await adapter.getFileSyncState(projectId, 'module')).toBeUndefined();
});
