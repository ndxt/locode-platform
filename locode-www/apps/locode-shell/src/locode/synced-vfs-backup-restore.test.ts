import { IndexedDBFileSystemAdapter, type WorkspaceSyncRecoveryBackup } from '@shenbi/editor-core';
import { IDBFactory, IDBKeyRange, IDBRequest } from 'fake-indexeddb';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { LocodeApiError, type LocodeApiClient, type LocodeRequestOptions } from './client';
import { disposeLocodeDraftLinkStore } from './draft-link-store';
import { LocodeSyncedVfsAdapter } from './synced-vfs';
import type {
  WorkspaceSyncCommitCommand,
  WorkspaceSyncManifestNode,
} from './workspace-sync-protocol';

const projectId = 'P78treq7';
const scopeKey = 'isolated-backup-restore';
const adapters: LocodeSyncedVfsAdapter[] = [];
beforeEach(() => {
  vi.stubGlobal('indexedDB', new IDBFactory());
  vi.stubGlobal('IDBRequest', IDBRequest);
  vi.stubGlobal('IDBKeyRange', IDBKeyRange);
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
});
afterEach(() => {
  adapters.splice(0).forEach((adapter) => adapter.dispose());
  disposeLocodeDraftLinkStore();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

async function fixture() {
  const base = new IndexedDBFileSystemAdapter({ scopeKey });
  let revision = 1;
  const remote = new Map<
    string,
    { node: WorkspaceSyncManifestNode; draft: Record<string, unknown> }
  >();
  const commits: WorkspaceSyncCommitCommand[] = [];
  const request = vi.fn(async (path: string, options?: LocodeRequestOptions) => {
    const version = {
      applicationId: projectId,
      generation: '1',
      projectRevision: String(revision),
      mode: 'v2',
      revision: String(revision),
      minRetainedRevision: '0',
    };
    if (path.endsWith('/snapshot'))
      return {
        ...version,
        fileTree: {
          version: 1,
          applicationId: projectId,
          nodes: [...remote.values()].map((item) => item.node),
          tombstones: [],
        },
        workspaceSync: {
          protocolVersion: 2,
          mode: 'v2',
          revision: String(revision),
          minRetainedRevision: '0',
        },
      };
    if (path.endsWith('/changes')) return { ...version, resetRequired: false, changes: [] };
    if (path.endsWith('/contents:batch'))
      return {
        applicationId: projectId,
        revision: String(revision),
        items: (options!.body as Array<{ remoteId: string; fileType: string }>).map((item) => {
          const stored = remote.get(item.remoteId)!;
          return {
            ...item,
            status: 'ok',
            nodeId: stored.node.id,
            nodeRevision: stored.node.nodeRevision,
            contentRevision: stored.node.contentRevision,
            draft: stored.draft,
          };
        }),
      };
    if (path.endsWith('/commit')) {
      const command = structuredClone(options!.body) as WorkspaceSyncCommitCommand;
      commits.push(command);
      for (const operation of command.operations) {
        // ApplicationDocumentManagerImpl.saveWorkspaceDocument rejects new DOC_IDs
        // outside this exact contract before saving the workspace transaction.
        if (
          ['md', 'db', 'ontology', 'document'].includes(operation.fileType ?? '') &&
          !remote.has(operation.remoteId!) &&
          !/^[0-9a-fA-F]{32}$/.test(String(operation.draft?.docId ?? ''))
        )
          throw new LocodeApiError('新文档 DOC_ID 必须为 UUID32', 611);
      }
      revision++;
      const nodes = command.operations.map((operation) => {
        const node = {
          ...operation.node,
          id: operation.nodeId,
          remoteId: operation.remoteId,
          remoteModuleId: '',
          nodeRevision: String(revision),
          contentRevision: String(revision),
        } as WorkspaceSyncManifestNode;
        remote.set(operation.remoteId!, { node, draft: operation.draft! });
        return node;
      });
      return {
        ...version,
        revision: String(revision),
        projectRevision: String(revision),
        status: 'committed',
        operationId: command.operationId,
        transactionId: command.transactionId,
        nodes,
        deletedNodeIds: [],
      };
    }
    throw new Error('Unexpected real backend access in isolated fixture: ' + path);
  });
  const create = () => {
    const adapter = new LocodeSyncedVfsAdapter({
      applicationId: projectId,
      baseVfs: base,
      scopeKey,
      client: { request } as unknown as LocodeApiClient,
    });
    adapters.push(adapter);
    return adapter;
  };
  const adapter = create();
  await adapter.initialize(projectId);
  await adapter.captureReadyProjectGeneration(projectId);
  const ownerId = 'original-owner';
  const rootId = `react-page-module-dir:${ownerId}:root`;
  const moduleId = `react-page-module:${ownerId}:${encodeURIComponent('./View.tsx')}`;
  const backup: WorkspaceSyncRecoveryBackup = {
    id: 'historical-workspace',
    createdAt: 1,
    resolution: 'accept-remote',
    reason: 'generation-recovery',
    outbox: [
      {
        id: 'retired-original-job',
        projectId,
        transactionId: 'retired-transaction',
        aggregateIds: [ownerId],
        localRevisions: { [ownerId]: 3 },
        state: 'failed',
        attempts: 1,
        nextAttemptAt: 0,
        createdAt: 1,
        updatedAt: 1,
        payload: { operations: [{ nodeId: ownerId, draft: { source: 'old request evidence' } }] },
      },
    ],
    files: [
      {
        fileId: ownerId,
        node: {
          id: ownerId,
          name: 'Old',
          type: 'file',
          fileType: 'react-page',
          parentId: null,
          path: '/Old.page.tsx',
          createdAt: 1,
          updatedAt: 1,
        },
        local: 'persisted entry',
      },
      {
        fileId: rootId,
        node: {
          id: rootId,
          name: 'Old.modules',
          type: 'directory',
          parentId: null,
          path: '/Old.modules',
          createdAt: 1,
          updatedAt: 1,
        },
      },
      {
        fileId: moduleId,
        node: {
          id: moduleId,
          name: 'View',
          type: 'file',
          fileType: 'react-page-module',
          parentId: rootId,
          path: '/Old.modules/View.tsx',
          createdAt: 1,
          updatedAt: 1,
        },
        local: 'persisted module',
        working: '',
      },
    ],
  };
  const saveBackup = () =>
    base.putWorkspaceMeta(projectId, {
      key: `workspace-sync:recovery-backup:${backup.id}`,
      value: backup,
      updatedAt: 1,
    });
  await saveBackup();
  return { adapter, base, backup, ownerId, moduleId, create, request, commits, saveBackup };
}

it('restores a selected module working version as one fresh complete React bundle and retains it after a full pull', async () => {
  const f = await fixture();
  await f.adapter.restoreSyncRecoveryBackup(projectId, f.backup.id, f.moduleId, 'working');
  const restored = (await f.base.listTree(projectId)).find(
    (node) => node.fileType === 'react-page',
  )!;
  const derived = (await f.base.listTree(projectId)).filter((node) => node.id !== restored.id);
  expect(restored.id).not.toBe(f.ownerId);
  expect(f.commits).toHaveLength(1);
  expect(f.commits[0]!.operationId).not.toBe('retired-original-job');
  expect(f.commits[0]!.operations).toHaveLength(1);
  expect(f.commits[0]!.operations[0]).toMatchObject({
    kind: 'upsert',
    nodeId: restored.id,
    remoteId: restored.id,
    publish: false,
    draft: {
      pageId: restored.id,
      pageDefinition: { config: { source: 'persisted entry', modules: { './View.tsx': '' } } },
    },
  });
  for (const node of derived)
    expect(await f.base.getFileSyncState(projectId, node.id)).toBeUndefined();
  f.adapter.dispose();
  const reopened = f.create();
  await reopened.captureReadyProjectGeneration(projectId);
  await reopened.requestRemotePull(projectId, { fresh: true, fullSnapshot: true });
  for (const node of derived) expect(await f.base.getNode(projectId, node.id)).toBeDefined();
  expect(await reopened.readFile(projectId, restored.id)).toBe('persisted entry');
  const module = derived.find((node) => node.fileType === 'react-page-module')!;
  expect(await reopened.readFile(projectId, module.id)).toBe('');
  expect((await reopened.getSyncDetails(projectId)).fileIssues ?? []).toEqual([]);
  expect(
    await reopened.readRemoteFile(projectId, restored.id, {
      expectedNodeRevision: '2',
      expectedContentRevision: '2',
      includeProject: true,
    }),
  ).toMatchObject({ source: 'persisted entry', modules: { './View.tsx': '' } });
  expect(
    (await f.base.listSyncRecoveryBackups(projectId)).find((item) => item.id === f.backup.id),
  ).toEqual(f.backup);
});

it('refuses incomplete local bundles without creating nodes or replaying an archived task', async () => {
  const f = await fixture();
  delete f.backup.files[2]!.local;
  delete f.backup.files[2]!.working;
  await f.saveBackup();
  await expect(
    f.adapter.restoreSyncRecoveryBackup(projectId, f.backup.id, f.ownerId, 'local'),
  ).rejects.toThrow('View');
  expect(await f.base.listTree(projectId)).toEqual([]);
  expect(await f.base.listOutboxRecords(projectId)).toEqual([]);
  expect(f.commits).toEqual([]);
});

it('does not fake a remote bundle from a raw remote source and locally available modules', async () => {
  const f = await fixture();
  f.backup.files[0]!.remote = 'remote entry without a complete module snapshot';
  await f.saveBackup();
  await expect(
    f.adapter.restoreSyncRecoveryBackup(projectId, f.backup.id, f.ownerId, 'remote'),
  ).rejects.toThrow();
  expect(await f.base.listTree(projectId)).toEqual([]);
  expect(f.commits).toEqual([]);
});

it.each([
  { fileType: 'md' as const, docType: 'requirement', content: '' },
  { fileType: 'md' as const, docType: 'plan', content: '# Recovery plan' },
  { fileType: 'db' as const, docType: 'tableDesign', content: { tables: [], relations: [] } },
  { fileType: 'ontology' as const, docType: 'ontology', content: { entities: [], version: {} } },
])(
  'restores $docType under the backend UUID32 document contract',
  async ({ fileType, docType, content }) => {
    const f = await fixture();
    f.backup.files.push({
      fileId: 'old-markdown',
      node: {
        id: 'old-markdown',
        name: 'Empty',
        type: 'file',
        fileType,
        docType,
        parentId: null,
        path: '/Empty.md',
        createdAt: 1,
        updatedAt: 1,
      },
      local: content,
    });
    await f.saveBackup();
    await f.adapter.restoreSyncRecoveryBackup(projectId, f.backup.id, 'old-markdown', 'local');
    const operation = f.commits[0]!.operations[0]!;
    expect(operation.nodeId).not.toBe('old-markdown');
    expect(operation).toMatchObject({
      remoteId: operation.nodeId,
      draft: {
        docId: operation.nodeId,
        docType,
        docContent: typeof content === 'string' ? content : JSON.stringify(content),
      },
      publish: false,
    });
    expect(await f.base.getFileSyncState(projectId, operation.nodeId)).toMatchObject({
      status: 'clean',
    });
    expect(await f.base.readFile(projectId, operation.nodeId)).toEqual(content);
    expect(
      (await f.base.listSyncRecoveryBackups(projectId)).find((item) => item.id === f.backup.id),
    ).toEqual(f.backup);
  },
);

it.each([
  { fileType: 'md' as const, docType: 'requirement', content: '' },
  { fileType: 'md' as const, docType: 'plan', content: '# Kept plan' },
  { fileType: 'db' as const, docType: 'tableDesign', content: { tables: [], relations: [] } },
  { fileType: 'ontology' as const, docType: 'ontology', content: { entities: [], version: {} } },
])(
  'keeps a remotely deleted $docType in a new backend-valid document identity',
  async ({ fileType, docType, content }) => {
    const f = await fixture();
    const oldId = 'retired-document';
    await f.base.createFile(projectId, null, 'Deleted remotely', fileType, content, {
      id: oldId,
      docType,
    });
    await f.base.putFileSyncState(projectId, {
      fileId: oldId,
      fileType,
      remoteId: oldId,
      remoteNodeRevision: '1',
      remoteContentRevision: '1',
      localRevision: 2,
      status: 'recovery',
      updatedAt: 1,
    });
    await f.adapter.resolveFileConflict(projectId, oldId, 'keep-local');
    const operation = f.commits[0]!.operations[0]!;
    expect(operation.nodeId).not.toBe(oldId);
    expect(operation).toMatchObject({
      kind: 'upsert',
      remoteId: operation.nodeId,
      draft: {
        docId: operation.nodeId,
        docType,
        docContent: typeof content === 'string' ? content : JSON.stringify(content),
      },
      publish: false,
    });
    expect(await f.base.getFileSyncState(projectId, operation.nodeId)).toMatchObject({
      status: 'clean',
    });
    expect(await f.base.readFile(projectId, operation.nodeId)).toEqual(content);
    expect(await f.base.getNode(projectId, oldId)).toBeUndefined();
    expect(await f.base.listOutboxRecords(projectId)).toEqual([]);
    expect(
      (await f.base.listSyncRecoveryBackups(projectId)).some((backup) =>
        backup.files.some(
          (file) => file.fileId === oldId && JSON.stringify(file.local) === JSON.stringify(content),
        ),
      ),
    ).toBe(true);
  },
);
