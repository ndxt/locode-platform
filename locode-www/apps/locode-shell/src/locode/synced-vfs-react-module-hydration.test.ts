import { IndexedDBFileSystemAdapter } from '@shenbi/editor-core';
import { IDBFactory, IDBKeyRange, IDBRequest } from 'fake-indexeddb';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import type { LocodeApiClient } from './client';
import { disposeLocodeDraftLinkStore } from './draft-link-store';
import { buildReactPageDraftPageDefinition } from './react-page-draft';
import { LocodeSyncedVfsAdapter } from './synced-vfs';

const disposables: Array<{ dispose(): void }> = [];
beforeEach(() => {
  vi.stubGlobal('indexedDB', new IDBFactory());
  vi.stubGlobal('IDBRequest', IDBRequest);
  vi.stubGlobal('IDBKeyRange', IDBKeyRange);
});
afterEach(() => {
  disposables.splice(0).forEach((item) => item.dispose());
  disposeLocodeDraftLinkStore();
  vi.unstubAllGlobals();
});

async function fixture() {
  const projectId = crypto.randomUUID();
  const base = new IndexedDBFileSystemAdapter();
  const source = "import A from './A'; export default A;";
  const modules = { './A.tsx': 'export default () => null', './B.ts': 'export const B = 1;' };
  const node = {
    id: 'react-parent',
    remoteId: 'native-parent',
    type: 'file',
    docType: 'react-page',
    name: 'Demo',
    parentId: null,
    createdAt: 1,
    updatedAt: 1,
    nodeRevision: '1',
    contentRevision: '1',
  };
  let beforeContents: (() => Promise<void>) | undefined;
  const request = vi.fn(async (path: string) => {
    if (path.endsWith('/changes'))
      return {
        applicationId: projectId,
        generation: '0',
        projectRevision: '1',
        mode: 'v2',
        revision: '1',
        minRetainedRevision: '0',
        resetRequired: true,
        changes: [],
      };
    if (path.endsWith('/snapshot'))
      return {
        applicationId: projectId,
        generation: '0',
        projectRevision: '1',
        mode: 'v2',
        revision: '1',
        minRetainedRevision: '0',
        fileTree: { version: 1, applicationId: projectId, nodes: [node], tombstones: [] },
        workspaceSync: { protocolVersion: 2, mode: 'v2', revision: '1', minRetainedRevision: '0' },
      };
    if (path.endsWith('/contents:batch')) {
      await beforeContents?.();
      return {
        applicationId: projectId,
        revision: '1',
        items: [
          {
            nodeId: node.id,
            remoteId: node.remoteId,
            docType: node.docType,
            nodeRevision: '1',
            contentRevision: '1',
            status: 'ok',
            draft: {
              pageId: node.remoteId,
              pageName: 'Demo',
              applicationId: projectId,
              pageDefinition: buildReactPageDraftPageDefinition(source, {
                entry: 'Demo.page.tsx',
                modules,
              }),
            },
          },
        ],
      };
    }
    throw new Error(`Unexpected request ${path}`);
  });
  const adapter = new LocodeSyncedVfsAdapter({
    applicationId: projectId,
    baseVfs: base,
    client: { request } as unknown as LocodeApiClient,
  });
  disposables.push(adapter, base);
  await adapter.initialize(projectId);
  await adapter.captureReadyProjectGeneration(projectId);
  expect(await adapter.readFile(projectId, node.id)).toBe(source);
  const moduleId = `react-page-module:${node.id}:${encodeURIComponent('./A.tsx')}`;
  const otherModuleId = `react-page-module:${node.id}:${encodeURIComponent('./B.ts')}`;
  expect(await base.readFile(projectId, moduleId)).toBe(modules['./A.tsx']);
  const evict = (fileId: string) =>
    new Promise<void>((resolve, reject) => {
      const opening = indexedDB.open(`shenbi-vfs-${projectId}`);
      opening.onerror = () => reject(opening.error);
      opening.onsuccess = () => {
        const db = opening.result;
        const transaction = db.transaction('fs_content', 'readwrite');
        transaction.objectStore('fs_content').delete(fileId);
        transaction.oncomplete = () => {
          db.close();
          resolve();
        };
        transaction.onerror = () => reject(transaction.error);
      };
    });
  request.mockClear();
  return {
    projectId,
    base,
    adapter,
    source,
    modules,
    node,
    moduleId,
    otherModuleId,
    request,
    evict,
    onContents: (callback: () => Promise<void>) => {
      beforeContents = callback;
    },
  };
}

it('preserves pending module bodies and original queues when a missing parent is hydrated', async () => {
  const f = await fixture();
  await f.base.writeFile(f.projectId, f.moduleId, 'UNSYNCHRONIZED MODULE EDIT');
  const state = {
    fileId: f.moduleId,
    docType: 'react-page-module' as const,
    status: 'pending' as const,
    localRevision: 1,
    updatedAt: 1,
  };
  await f.base.putFileSyncState(f.projectId, state);
  const queued = {
    id: 'original-module-job',
    projectId: f.projectId,
    transactionId: 'original',
    aggregateIds: [f.moduleId],
    localRevisions: { [f.moduleId]: 1 },
    state: 'pending' as const,
    expectedGeneration: '0',
    payload: { expectedGeneration: '0', operations: [] },
    attempts: 0,
    createdAt: 1,
    updatedAt: 1,
    nextAttemptAt: Number.MAX_SAFE_INTEGER,
  };
  await f.base.putOutboxRecord(f.projectId, queued);
  await f.evict(f.node.id);
  expect(await f.adapter.readFile(f.projectId, f.node.id)).toBe(f.source);
  expect(await f.base.readFile(f.projectId, f.moduleId)).toBe('UNSYNCHRONIZED MODULE EDIT');
  expect(await f.base.getFileSyncState(f.projectId, f.moduleId)).toEqual(state);
  expect(await f.base.listOutboxRecords(f.projectId)).toEqual([queued]);
});

it.each(['readFile', 'readFileVersioned'] as const)(
  'repairs a missing clean module through cached parent %s without replacing any existing body',
  async (method) => {
    const f = await fixture();
    const parent = await f.base.readFileVersioned(f.projectId, f.node.id);
    await f.base.writeFile(f.projectId, f.otherModuleId, 'retained local B source');
    await f.evict(f.moduleId);
    await f.adapter[method](f.projectId, f.node.id);
    expect(await f.base.readFileVersioned(f.projectId, f.node.id)).toEqual(parent);
    expect(await f.adapter.readFile(f.projectId, f.moduleId)).toBe(f.modules['./A.tsx']);
    expect(await f.base.readFile(f.projectId, f.otherModuleId)).toBe('retained local B source');
    expect(f.request.mock.calls.filter(([path]) => path.endsWith('/contents:batch'))).toHaveLength(
      1,
    );
    expect(f.request.mock.calls.some(([path]) => path.endsWith('/commit'))).toBe(false);
    f.request.mockClear();
    await f.adapter.readFile(f.projectId, f.node.id);
    expect(f.request).not.toHaveBeenCalled();
  },
);

it('repairs a missing sidecar opened directly through its owner without replacing the cached parent', async () => {
  const f = await fixture();
  await f.evict(f.moduleId);
  expect(await f.adapter.readFile(f.projectId, f.moduleId)).toBe(f.modules['./A.tsx']);
  expect(await f.base.readFile(f.projectId, f.node.id)).toBe(f.source);
});

it('repairs a clean missing module despite an unrelated unproven queue while retaining the write barrier', async () => {
  const f = await fixture();
  f.adapter.dispose();
  await f.base.createFile(f.projectId, null, 'Unrelated', 'requirement', '# unsent local work', {
    id: 'unrelated-local',
  });
  await f.base.putFileSyncState(f.projectId, {
    fileId: 'unrelated-local',
    docType: 'requirement',
    status: 'pending',
    localRevision: 1,
    updatedAt: 1,
  });
  const queued = {
    id: 'unproven-unrelated-job',
    projectId: f.projectId,
    transactionId: 'original',
    aggregateIds: ['unrelated-local'],
    localRevisions: { 'unrelated-local': 1 },
    state: 'failed' as const,
    payload: { operations: [] },
    attempts: 0,
    createdAt: 1,
    updatedAt: 1,
    nextAttemptAt: Number.MAX_SAFE_INTEGER,
  };
  await f.base.putOutboxRecord(f.projectId, queued);
  await f.evict(f.moduleId);
  const adapter = new LocodeSyncedVfsAdapter({
    applicationId: f.projectId,
    baseVfs: f.base,
    client: { request: f.request } as unknown as LocodeApiClient,
  });
  disposables.push(adapter);
  await adapter.initialize(f.projectId);
  await adapter.captureReadyProjectGeneration(f.projectId).catch(() => undefined);
  expect((await adapter.getSyncSummary(f.projectId)).blocked?.code).toBe(
    'PROJECT_GENERATION_REQUIRED',
  );
  const parent = await f.base.readFileVersioned(f.projectId, f.node.id);
  const states = await f.base.listFileSyncStates(f.projectId);
  f.request.mockClear();

  expect(await adapter.readFile(f.projectId, f.moduleId)).toBe(f.modules['./A.tsx']);

  expect(await f.base.readFileVersioned(f.projectId, f.node.id)).toEqual(parent);
  expect(await f.base.listFileSyncStates(f.projectId)).toEqual(states);
  expect(await f.base.readFile(f.projectId, 'unrelated-local')).toBe('# unsent local work');
  expect(await f.base.listOutboxRecords(f.projectId)).toEqual([queued]);
  expect(() => adapter.captureProjectGeneration(f.projectId)).toThrow();
  expect(
    f.request.mock.calls.every(
      ([path]) => path.endsWith('/snapshot') || path.endsWith('/contents:batch'),
    ),
  ).toBe(true);
});

it('keeps cached parent and other module bodies readable when repairing a missing module fails', async () => {
  const f = await fixture();
  const parent = await f.base.readFileVersioned(f.projectId, f.node.id);
  await f.base.writeFile(f.projectId, f.otherModuleId, 'retained local B source');
  await f.evict(f.moduleId);
  f.onContents(async () => {
    throw new Error('module network unavailable');
  });

  expect(await f.adapter.readFile(f.projectId, f.node.id)).toBe(f.source);
  expect(await f.base.readFileVersioned(f.projectId, f.node.id)).toEqual(parent);
  expect(await f.adapter.readFile(f.projectId, f.otherModuleId)).toBe('retained local B source');
  await expect(f.adapter.readFile(f.projectId, f.moduleId)).rejects.toThrow(
    'module network unavailable',
  );
  await expect(f.base.readFile(f.projectId, f.moduleId)).rejects.toThrow();
});

it('retains a missing pending module for explicit recovery instead of choosing the remote version', async () => {
  const f = await fixture();
  await f.evict(f.moduleId);
  const state = {
    fileId: f.moduleId,
    docType: 'react-page-module' as const,
    status: 'pending' as const,
    localRevision: 4,
    updatedAt: 1,
  };
  await f.base.putFileSyncState(f.projectId, state);
  await expect(f.adapter.readFile(f.projectId, f.moduleId)).rejects.toThrow();
  await expect(f.base.readFile(f.projectId, f.moduleId)).rejects.toThrow();
  expect(await f.base.getFileSyncState(f.projectId, f.moduleId)).toEqual(state);
});

it('rejects a generation change during module repair without writing any missing module', async () => {
  const f = await fixture();
  await f.evict(f.moduleId);
  f.onContents(async () => {
    await f.base.putWorkspaceMeta(f.projectId, {
      key: 'workspace-sync:generation',
      value: '1',
      updatedAt: Date.now(),
    });
  });
  await expect(f.adapter.readFile(f.projectId, f.moduleId)).rejects.toThrow();
  await expect(f.base.readFile(f.projectId, f.moduleId)).rejects.toThrow();
  expect(await f.base.readFile(f.projectId, f.node.id)).toBe(f.source);
  expect(await f.base.getWorkspaceMeta(f.projectId, 'workspace-sync:generation')).toBe('1');
});

it('rejects owner metadata changes during module repair instead of caching at a stale path', async () => {
  const f = await fixture();
  await f.evict(f.moduleId);
  f.onContents(async () => {
    await f.base.rename(f.projectId, f.node.id, 'Renamed');
  });
  await expect(f.adapter.readFile(f.projectId, f.moduleId)).rejects.toThrow();
  await expect(f.base.readFile(f.projectId, f.moduleId)).rejects.toThrow();
  expect((await f.base.getNode(f.projectId, f.node.id))?.name).toBe('Renamed');
  expect(await f.base.readFile(f.projectId, f.node.id)).toBe(f.source);
});
