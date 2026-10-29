import { IDBFactory, IDBKeyRange, IDBRequest } from 'fake-indexeddb';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import type { WorkspaceFileSyncState } from '../workspace-sync';
import { IndexedDBFileSystemAdapter } from './indexeddb-fs';

const adapters: IndexedDBFileSystemAdapter[] = [];
beforeEach(() => {
  vi.stubGlobal('indexedDB', new IDBFactory());
  vi.stubGlobal('IDBRequest', IDBRequest);
  vi.stubGlobal('IDBKeyRange', IDBKeyRange);
});
afterEach(() => {
  adapters.splice(0).forEach((adapter) => adapter.dispose());
  vi.unstubAllGlobals();
});

async function fixture() {
  const adapter = new IndexedDBFileSystemAdapter();
  adapters.push(adapter);
  const projectId = 'hydration-generation';
  const node = {
    id: 'file',
    name: 'document',
    type: 'file' as const,
    docType: 'requirement' as const,
    parentId: null,
    path: '/document.md',
    remoteId: 'resource',
    contentCached: false,
    remoteNodeRevision: '1',
    remoteContentRevision: '1',
    createdAt: 1,
    updatedAt: 1,
  };
  const state: WorkspaceFileSyncState = {
    fileId: node.id,
    docType: node.docType,
    remoteId: node.remoteId,
    status: 'metadata-only',
    localRevision: 0,
    remoteNodeRevision: '1',
    remoteContentRevision: '1',
    updatedAt: 1,
  };
  await adapter.applyRemoteMetadataSnapshot(projectId, [{ node, state }], [], {
    revision: '9',
    projectVersion: { generation: '0', projectRevision: '10' },
  });
  return { adapter, projectId, node, state: (await adapter.getFileSyncState(projectId, node.id))! };
}

it('caches a body and base when the generation frozen before the request is unchanged', async () => {
  const { adapter, projectId, state } = await fixture();
  await adapter.writeRemoteFileAtomic(projectId, 'file', 'remote body', state, '0', 'remote base');
  expect(await adapter.readFile(projectId, 'file')).toBe('remote body');
  expect(await adapter.getWorkspaceMeta(projectId, 'workspace-sync:base:file')).toBe('remote base');
  expect(await adapter.getFileSyncState(projectId, 'file')).toMatchObject({
    status: 'clean',
    localRevision: 0,
  });
  expect(
    (await adapter.searchWorkspace(projectId, { kind: 'text', query: 'remote body' })).matches,
  ).toHaveLength(1);
});

it('rejects an old body after full generation recovery reuses the same IDs and file revisions', async () => {
  const { adapter, projectId, node, state } = await fixture();
  const snapshot = await adapter.getWorkspaceSnapshot(projectId);
  await adapter.applyWorkspaceRecovery(projectId, {
    expectedNodes: snapshot.nodes,
    expectedFileStates: [state],
    expectedLocalRevisions: { file: 0 },
    expectedOutbox: [],
    expectedConflicts: [],
    expectedWorkspaceRevision: '9',
    workspaceRevision: '2',
    generationRecovery: { expectedGeneration: '0', generation: '1', projectRevision: '20' },
    backup: {
      id: 'before-recovery',
      createdAt: 1,
      reason: 'generation-recovery',
      generation: '0',
      resolution: 'accept-remote',
      outbox: [],
      conflicts: [],
      files: [{ fileId: 'file', node: snapshot.nodes[0]!, state }],
    },
    files: [{ fileId: 'file', node, state: { ...state, updatedAt: 2 } }],
    replacementOutbox: [],
  });
  const recovered = await adapter.getWorkspaceSnapshot(projectId);
  await expect(
    adapter.writeRemoteFileAtomic(projectId, 'file', 'old generation body', state, '0'),
  ).rejects.toMatchObject({ code: 'PROJECT_GENERATION_CHANGED' });
  expect((await adapter.getWorkspaceSnapshot(projectId)).nodes).toEqual(recovered.nodes);
  expect(await adapter.getWorkspaceMeta(projectId, 'workspace-sync:generation')).toBe('1');
  expect(await adapter.getWorkspaceMeta(projectId, 'workspace-sync:base:file')).toBeUndefined();
  await expect(adapter.readFile(projectId, 'file')).rejects.toMatchObject({
    code: 'FILE_CONTENT_MISSING',
  });
  expect(
    (await adapter.searchWorkspace(projectId, { kind: 'text', query: 'old generation' })).matches,
  ).toEqual([]);
  const current = (await adapter.getFileSyncState(projectId, 'file'))!;
  await adapter.writeRemoteFileAtomic(projectId, 'file', 'new generation body', current, '1');
  expect(await adapter.readFile(projectId, 'file')).toBe('new generation body');
});

it('preserves a concurrent local draft and its pending status in the same generation', async () => {
  const { adapter, projectId, state } = await fixture();
  await adapter.writeFileAtomic(projectId, 'file', 'local draft');
  const pending = await adapter.getFileSyncState(projectId, 'file');
  await expect(
    adapter.writeRemoteFileAtomic(projectId, 'file', 'late remote body', state, '0'),
  ).rejects.toThrow('Local file changed while remote content was loading');
  expect(await adapter.readFile(projectId, 'file')).toBe('local draft');
  expect(await adapter.getFileSyncState(projectId, 'file')).toEqual(pending);
  expect(await adapter.getWorkspaceMeta(projectId, 'workspace-sync:base:file')).toBeUndefined();
});

it.each([undefined, '', '00', '-1', '9223372036854775808'])(
  'refuses unproven expected generation %s without writing body, base or status',
  async (expectedGeneration) => {
    const { adapter, projectId, state } = await fixture();
    await expect(
      adapter.writeRemoteFileAtomic(
        projectId,
        'file',
        'unproven body',
        state,
        expectedGeneration as string,
      ),
    ).rejects.toMatchObject({ code: 'PROJECT_GENERATION_REQUIRED' });
    expect(await adapter.getFileSyncState(projectId, 'file')).toEqual(state);
    expect(await adapter.getWorkspaceMeta(projectId, 'workspace-sync:base:file')).toBeUndefined();
    await expect(adapter.readFile(projectId, 'file')).rejects.toMatchObject({
      code: 'FILE_CONTENT_MISSING',
    });
  },
);

it('refuses caching when the durable generation baseline has disappeared', async () => {
  const { adapter, projectId, state } = await fixture();
  await adapter.putWorkspaceMeta(projectId, {
    key: 'workspace-sync:generation',
    value: undefined,
    updatedAt: 2,
  });
  await expect(
    adapter.writeRemoteFileAtomic(projectId, 'file', 'unproven body', state, '0'),
  ).rejects.toMatchObject({ code: 'PROJECT_GENERATION_REQUIRED' });
  expect(await adapter.getFileSyncState(projectId, 'file')).toEqual(state);
  expect(await adapter.getWorkspaceMeta(projectId, 'workspace-sync:base:file')).toBeUndefined();
});
