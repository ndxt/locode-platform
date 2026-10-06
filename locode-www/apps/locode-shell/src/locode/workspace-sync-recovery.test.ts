import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { IDBFactory, IDBKeyRange, IDBRequest } from 'fake-indexeddb';
import { IndexedDBFileSystemAdapter } from '@shenbi/editor-core';
import { LocodeSyncedVfsAdapter } from './synced-vfs';
import {
  gatewayDocumentToDraftFields,
  type LocodeGatewayDocument,
} from '@local/claude-code-agent-locode-bridge';
import { disposeLocodeDraftLinkStore, saveLocodeDraftLink } from './draft-link-store';
import { LocodeApiError, type LocodeApiClient, type LocodeRequestOptions } from './client';
import type { WorkspaceSyncCommitCommand } from './workspace-sync-protocol';
import {
  buildReactPageDraftPageDefinition,
  extractReactPageProjectFromDraft,
} from './react-page-draft';

const adapters: LocodeSyncedVfsAdapter[] = [];
beforeEach(() => {
  vi.stubGlobal('IDBRequest', IDBRequest);
  vi.stubGlobal('IDBKeyRange', IDBKeyRange);
  vi.stubGlobal('indexedDB', new IDBFactory());
});
afterEach(() => {
  adapters.splice(0).forEach((adapter) => adapter.dispose());
  disposeLocodeDraftLinkStore();
  vi.unstubAllGlobals();
});

async function fixture(react = false, api = false) {
  const project = 'recovery-' + Math.random();
  let revision = 1;
  let content = { id: 'page', name: '页面', body: [], marker: 'remote' };
  let network = false;
  let lostReply = false;
  let deleted = false;
  let reactProject = {
    source: 'export default () => null',
    entry: '页面.page.tsx',
    modules: { './A.tsx': 'export const A = 1', './Old.tsx': 'export const Old = 1' } as Record<
      string,
      string
    >,
  };
  const gatewayDocument: LocodeGatewayDocument = {
    id: 'page',
    name: '页面',
    type: 'api-gateway',
    meta: { taskType: 'G', routeUrl: '/list', optDesc: 'List items' },
    nodes: [
      {
        id: 'start',
        kind: 'start',
        label: 'start',
        position: { x: 0, y: 0 },
        config: { httpMethod: 'GET', path: '/list' },
      },
    ],
    edges: [],
    extProps: { customContract: { required: true } },
  };
  const draft = () =>
    api
      ? {
          optApiId: 'draft',
          optName: '页面',
          applicationId: project,
          logLevel: 1,
          ...gatewayDocumentToDraftFields(gatewayDocument),
        }
      : {
          pageId: 'draft',
          pageName: '页面',
          pageDefinition: react
            ? buildReactPageDraftPageDefinition(reactProject.source, {
                entry: reactProject.entry,
                modules: reactProject.modules,
              })
            : content,
          dataStructure: {},
        };
  const commits: WorkspaceSyncCommitCommand[] = [];
  const receipts = new Map<string, unknown>();
  const remoteNode = () => ({
    id: 'page',
    type: 'file',
    fileType: api ? 'api' : react ? 'react-page' : 'page',
    ...(api ? { apiTaskType: 'G' } : {}),
    name: '页面',
    parentId: null,
    remoteId: 'draft',
    createdAt: 1,
    updatedAt: 1,
    nodeRevision: String(revision),
    contentRevision: String(revision),
  });
  const client = {
    request: vi.fn(async (path: string, options?: LocodeRequestOptions) => {
      if (path.endsWith('/snapshot'))
        return {
          generation: '0',
          projectRevision: '0',
          applicationId: project,
          mode: 'v2',
          revision: String(revision),
          minRetainedRevision: '1',
          fileTree: {
            version: 1,
            applicationId: project,
            nodes: deleted ? [] : [remoteNode()],
            tombstones: deleted ? [{ id: 'page', deletedAt: new Date().toISOString() }] : [],
          },
          workspaceSync: {
            protocolVersion: 2,
            mode: 'v2',
            revision: String(revision),
            minRetainedRevision: '1',
          },
        };
      if (path.includes('/changes'))
        return {
          generation: '0',
          projectRevision: '0',
          mode: 'v2',
          revision: String(revision),
          changes: [],
          resetRequired: false,
        };
      if (path.startsWith('/page/info/draft/')) return draft();
      if (api && path.endsWith('/object-current'))
        return { kind: 'api', sourceId: 'draft', body: draft() };
      if (path.includes('/operations/')) {
        if (network) throw new TypeError('offline');
        const id = path.split('/').at(-1)!;
        return receipts.has(id)
          ? {
              status: 'committed',
              result: receipts.get(id),
              currentRevision: String(revision),
              fileTree: {
                version: 1,
                applicationId: project,
                nodes: [remoteNode()],
                tombstones: [],
              },
            }
          : { status: 'unknown' };
      }
      if (path.endsWith('/contents:batch'))
        return {
          applicationId: project,
          revision: String(revision),
          items: [
            {
              remoteId: 'draft',
              fileType: api ? 'api' : react ? 'react-page' : 'page',
              nodeId: 'page',
              nodeRevision: String(revision),
              contentRevision: String(revision),
              status: 'ok',
              draft: draft(),
            },
          ],
        };
      if (path.endsWith('/commit')) {
        const command = structuredClone(options?.body) as WorkspaceSyncCommitCommand;
        commits.push(command);
        if (receipts.has(command.operationId)) return receipts.get(command.operationId);
        if (network) throw new TypeError('offline');
        if (BigInt(command.baseRevision) > BigInt(revision))
          throw new LocodeApiError('客户端版本高于服务端版本', 409, {
            message: '客户端版本高于服务端版本',
            data: { object: { code: 'WORKSPACE_REVISION_AHEAD' } },
          });
        for (const operation of command.operations) {
          if (operation.nodeId === 'page' && operation.expectedContentRevision !== String(revision))
            throw new LocodeApiError('版本冲突', 409);
          if (react && operation.draft) {
            const next = extractReactPageProjectFromDraft(operation.draft);
            if (next)
              reactProject = {
                source: next.source,
                entry: next.entryFileName,
                modules: next.modules,
              };
          } else if (operation.draft?.pageDefinition)
            content = operation.draft.pageDefinition as typeof content;
        }
        revision++;
        const result = {
          generation: '0',
          projectRevision: '0',
          status: 'committed',
          applicationId: project,
          operationId: command.operationId,
          transactionId: command.transactionId,
          revision: String(revision),
          nodes: command.operations.map((operation) => ({
            ...operation.node,
            id: operation.nodeId,
            remoteId: operation.remoteId,
            nodeRevision: String(revision),
            contentRevision: String(revision),
          })),
        };
        receipts.set(command.operationId, result);
        if (lostReply) {
          lostReply = false;
          throw new TypeError('reply lost');
        }
        return result;
      }
      throw new Error('Unexpected request ' + path);
    }),
  } as unknown as LocodeApiClient;
  const base = new IndexedDBFileSystemAdapter({ scopeKey: project });
  const adapter = new LocodeSyncedVfsAdapter({
    applicationId: project,
    scopeKey: project,
    baseVfs: base,
    client,
  });
  adapters.push(adapter);
  await adapter.initialize(project);
  await adapter.getSyncSummary(project);
  await adapter.readFile(project, 'page');
  return {
    project,
    base,
    adapter,
    client,
    commits,
    content: () => content,
    gatewayDocument,
    reactProject: () => reactProject,
    deleteRemote: () => {
      deleted = true;
      revision++;
    },
    setReactRemote: (modules: Record<string, string>) => {
      revision++;
      reactProject = { ...reactProject, source: 'export default () => "remote changed"', modules };
    },
    setRemote: (marker: string) => {
      revision++;
      content = { ...content, marker };
    },
    restoreRemote: (marker: string) => {
      revision = 1;
      content = { ...content, marker };
    },
    setNetwork: (value: boolean) => {
      network = value;
    },
    loseNextReply: () => {
      lostReply = true;
    },
  };
}

describe('API documentation metadata writes', () => {
  it.each([
    { name: 'changed text', metadata: { optDesc: 'Revised description', fakeData: '{"ok":true}' } },
    { name: 'explicit empty text', metadata: { optDesc: '', fakeData: '' } },
    { name: 'omitted text', metadata: {} },
    { name: 'null text', metadata: { optDesc: null, fakeData: null } },
  ])('preserves the save semantics for $name', async ({ metadata }) => {
    const f = await fixture(false, true);
    await f.adapter.writeFile(f.project, 'page', {
      ...f.gatewayDocument,
      meta: { taskType: 'G', routeUrl: '/list', ...metadata },
    });
    await f.adapter.flushPendingChanges(f.project);

    expect(f.commits).toHaveLength(1);
    const operation = f.commits[0]!.operations[0]!;
    expect(operation.publish).toBe(false);
    expect(operation.draft?.extProps).toMatchObject({ customContract: { required: true } });
    for (const key of ['optDesc', 'fakeData'] as const) {
      if (typeof metadata[key] === 'string') {
        expect(operation.draft).toHaveProperty(key, metadata[key]);
      } else {
        expect(operation.draft).not.toHaveProperty(key);
      }
    }
  });
});

describe('equivalent external saves', () => {
  it('confirms the MCP wire representation without discarding different contracts', async () => {
    const f = await fixture(false, true);
    // The backend decoder supplies defaults absent from the original saved document.
    const document = { ...f.gatewayDocument, id: 'draft' };
    // Workspace node identity and API identity are intentionally different in this fixture.
    f.gatewayDocument.id = 'draft';
    await f.base.writeFileAtomic(f.project, 'page', document);
    expect(await f.adapter.reconcileRemoteCopies(f.project)).toContain('page');
    expect(await f.base.readFile(f.project, 'page')).toEqual(document);
    await f.base.writeFileAtomic(f.project, 'page', {
      ...document,
      extProps: { customContract: { required: false } },
    });
    expect(await f.adapter.reconcileRemoteCopies(f.project)).toEqual([]);
    expect((await f.base.getFileSyncState(f.project, 'page'))?.status).not.toBe('clean');
    expect(f.commits).toEqual([]);
  });

  it('preserves unsaved editor sessions while confirming other copies', async () => {
    const f = await fixture();
    await pending(f, 'same');
    f.setRemote('same');
    const protection = f.adapter.registerReconciliationProtection(f.project, () => ({
      page: 'unsaved editor',
    }));
    try {
      expect(await f.adapter.reconcileRemoteCopies(f.project)).toEqual([]);
      expect(await f.base.listOutboxRecords(f.project)).toHaveLength(1);
    } finally {
      protection.dispose();
    }
  });
  async function pending(f: Awaited<ReturnType<typeof fixture>>, marker: string) {
    await f.base.writeFileAtomic(f.project, 'page', {
      ...((await f.base.readFile(f.project, 'page')) as object),
      marker,
    });
    const state = await f.base.getFileSyncState(f.project, 'page');
    await f.base.putOutboxRecord(f.project, {
      expectedGeneration: '0',
      id: 'old-save',
      projectId: f.project,
      transactionId: 'old-save',
      aggregateIds: ['page'],
      localRevisions: { page: state!.localRevision },
      state: 'conflict',
      attempts: 1,
      nextAttemptAt: 0,
      createdAt: 1,
      updatedAt: 1,
      payload: {
        operations: [{ kind: 'upsert', nodeId: 'page', draft: { marker: 'older queued body' } }],
      },
    });
    await f.base.putWorkspaceConflict(f.project, {
      id: 'conflict:old-save',
      projectId: f.project,
      fileId: 'page',
      operationId: 'old-save',
      reason: 'version changed',
      createdAt: 1,
    });
  }

  it('acknowledges matching current bodies, backs up stale queue, and sends no business write', async () => {
    const f = await fixture();
    await pending(f, 'same');
    f.setRemote('same');
    const result = await f.adapter.reconcileRemoteCopies(f.project);
    expect(result).toContain('page');
    expect(await f.base.listOutboxRecords(f.project)).toEqual([]);
    expect(await f.base.listWorkspaceConflicts(f.project)).toEqual([]);
    expect(await f.base.getFileSyncState(f.project, 'page')).toMatchObject({
      status: 'clean',
      remoteContentRevision: '2',
    });
    expect(await f.base.readFile(f.project, 'page')).toMatchObject({ marker: 'same' });
    expect((await f.adapter.listSyncRecoveryBackups(f.project))[0]).toMatchObject({
      outbox: [{ id: 'old-save' }],
    });
    expect(f.commits).toEqual([]);
  });

  it('preserves different bodies and unresolved operations without replay', async () => {
    const f = await fixture();
    await pending(f, 'local');
    f.setRemote('different');
    expect(await f.adapter.reconcileRemoteCopies(f.project)).toEqual([]);
    expect(await f.base.listOutboxRecords(f.project)).toHaveLength(1);
    expect(await f.base.listWorkspaceConflicts(f.project)).toHaveLength(1);
    expect(f.commits).toEqual([]);
  });

  it('atomically reunites a legacy directory with an existing canonical parent and retires their old jobs', async () => {
    const f = await fixture();
    await pending(f, 'same');
    f.setRemote('same');
    const legacy = await f.base.createDirectory(f.project, null, 'folder (本地冲突)', {
      id: 'legacy',
    });
    const canonical = await f.base.createDirectory(f.project, null, 'folder', { id: 'canonical' });
    const moved = await f.base.move(f.project, 'page', legacy.id);
    const oldSave = (await f.base.listOutboxRecords(f.project))[0]!;
    await f.base.putOutboxRecord(f.project, {
      ...oldSave,
      id: 'old-directory',
      transactionId: 'old-directory',
      aggregateIds: [legacy.id],
      localRevisions: { [legacy.id]: 0 },
      payload: { operations: [{ kind: 'metadata', nodeId: legacy.id }] },
    });
    await f.base.putWorkspaceConflict(f.project, {
      id: 'metadata-path:legacy',
      projectId: f.project,
      fileId: legacy.id,
      remoteFileId: canonical.id,
      operationId: 'snapshot:2',
      reason: 'path',
      createdAt: 1,
    });
    const original = vi.mocked(f.client.request).getMockImplementation()!;
    vi.spyOn(f.client, 'request').mockImplementation(async (path, options) => {
      const result = await original(path, options);
      if (path.endsWith('/snapshot')) {
        const snapshot = result as { fileTree: { nodes: Array<Record<string, unknown>> } };
        snapshot.fileTree.nodes[0]!.parentId = canonical.id;
        snapshot.fileTree.nodes[0]!.sortOrder = moved.sortOrder;
        snapshot.fileTree.nodes.push({ ...canonical, nodeRevision: '2' });
      }
      return result;
    });
    expect(await f.adapter.reconcileRemoteCopies(f.project)).toContain('page');
    expect(await f.base.getNode(f.project, legacy.id)).toBeUndefined();
    expect(await f.base.getNode(f.project, 'page')).toMatchObject({
      parentId: canonical.id,
      path: '/folder/页面.page.json',
    });
    expect(await f.base.readFile(f.project, 'page')).toMatchObject({ marker: 'same' });
    expect(await f.base.listOutboxRecords(f.project)).toEqual([]);
    expect(await f.base.listWorkspaceConflicts(f.project)).toEqual([]);
    const backup = (await f.adapter.listSyncRecoveryBackups(f.project))[0]!;
    expect(backup.outbox).toHaveLength(2);
    expect(backup.files.some((file) => file.fileId === legacy.id)).toBe(true);
    expect(f.commits).toEqual([]);
  });

  it('does not consume an uncertain in-flight write even when latest bodies match', async () => {
    const f = await fixture();
    await pending(f, 'same');
    const record = (await f.base.listOutboxRecords(f.project))[0]!;
    await f.base.putOutboxRecord(f.project, { ...record, state: 'retry' });
    f.setRemote('same');
    expect(await f.adapter.reconcileRemoteCopies(f.project)).toEqual([]);
    expect(await f.base.listOutboxRecords(f.project)).toHaveLength(1);
    expect(f.commits).toEqual([]);
  });

  it('rejects a remote version change during readback', async () => {
    const f = await fixture();
    await pending(f, 'same');
    f.setRemote('same');
    const original = vi.mocked(f.client.request).getMockImplementation()!;
    vi.spyOn(f.client, 'request').mockImplementation(async (path, options) => {
      const result = await original(path, options);
      if (path.endsWith('/contents:batch')) f.setRemote('newer remote');
      return result;
    });
    await expect(f.adapter.reconcileRemoteCopies(f.project)).rejects.toThrow('远端版本变化');
    expect(await f.base.listOutboxRecords(f.project)).toHaveLength(1);
    expect(await f.adapter.listSyncRecoveryBackups(f.project)).toEqual([]);
    expect(f.commits).toEqual([]);
  });

  it('rejects a concurrent local edit without clearing its old conflict', async () => {
    const f = await fixture();
    await pending(f, 'same');
    f.setRemote('same');
    const original = f.base.applyWorkspaceRecovery.bind(f.base);
    vi.spyOn(f.base, 'applyWorkspaceRecovery').mockImplementation(async (project, request) => {
      await f.base.writeFileAtomic(project, 'page', {
        ...((await f.base.readFile(project, 'page')) as object),
        marker: 'new local edit',
      });
      return original(project, request);
    });
    await expect(f.adapter.reconcileRemoteCopies(f.project)).rejects.toMatchObject({
      code: 'WORKSPACE_RECOVERY_LOCAL_CHANGED',
    });
    expect(await f.base.readFile(f.project, 'page')).toMatchObject({ marker: 'new local edit' });
    expect(await f.base.listOutboxRecords(f.project)).toHaveLength(1);
    expect(await f.adapter.listSyncRecoveryBackups(f.project)).toEqual([]);
  });
});

describe('workspace recovery and causal acknowledgments', () => {
  async function restoredWorkspaceConflict() {
    const f = await fixture();
    await f.adapter.writeFile(f.project, 'page', { ...f.content(), marker: 'before-restore' });
    await f.adapter.flushPendingChanges(f.project);
    f.restoreRemote('restored-remote');
    await f.adapter.writeFile(f.project, 'page', { ...f.content(), marker: 'retained-local' });
    await expect(f.adapter.flushPendingChanges(f.project)).rejects.toMatchObject({
      code: 'WORKSPACE_SYNC_INCOMPLETE',
      summary: { blocked: { code: 'WORKSPACE_REVISION_AHEAD' } },
    });
    return f;
  }

  it('adopts a compared restored workspace baseline only during explicit recovery', async () => {
    const f = await restoredWorkspaceConflict();
    const compared = await f.adapter.inspectSyncRecovery(f.project, 'page');
    const original = f.base.applyWorkspaceRecovery.bind(f.base);
    vi.spyOn(f.base, 'applyWorkspaceRecovery').mockImplementation(async (project, request) => {
      for (const file of request.files)
        if (file.node?.type === 'file') file.node.contentCached = false;
      return original(project, request);
    });
    await f.adapter.resolveFileConflict(f.project, 'page', 'keep-local', {
      expectedRemoteRevisions: compared.remoteRevisions,
    });
    expect(f.commits.at(-1)?.baseRevision).toBe('1');
    expect(f.content().marker).toBe('retained-local');
    expect(await f.base.readFile(f.project, 'page')).toMatchObject({ marker: 'retained-local' });
    expect(await f.adapter.getNode(f.project, 'page')).toMatchObject({ contentCached: true });
    const backup = (await f.adapter.listSyncRecoveryBackups(f.project))[0]!;
    expect(backup.files[0]?.local).toMatchObject({ marker: 'retained-local' });
    expect(backup.files[0]?.remote).toMatchObject({ marker: 'restored-remote' });
    await f.adapter.writeFile(f.project, 'page', { ...f.content(), marker: 'after-recovery' });
    await f.adapter.flushPendingChanges(f.project);
    expect(f.content().marker).toBe('after-recovery');
    expect(await f.base.getWorkspaceMeta(f.project, 'workspace-sync:revision')).toBe('3');
    expect(await f.base.listOutboxRecords(f.project)).toEqual([]);
  });

  it('rejects a workspace revision advanced by another tab before the recovery transaction', async () => {
    const f = await restoredWorkspaceConflict();
    const original = f.base.applyWorkspaceRecovery.bind(f.base);
    vi.spyOn(f.base, 'applyWorkspaceRecovery').mockImplementation(async (project, request) => {
      await f.base.advanceWorkspaceRevision(project, '3');
      return original(project, request);
    });
    await expect(
      f.adapter.resolveFileConflict(f.project, 'page', 'keep-local'),
    ).rejects.toMatchObject({
      code: 'WORKSPACE_RECOVERY_LOCAL_CHANGED',
    });
    expect(await f.base.getWorkspaceMeta(f.project, 'workspace-sync:revision')).toBe('3');
    expect(await f.base.readFile(f.project, 'page')).toMatchObject({ marker: 'retained-local' });
    expect(f.content().marker).toBe('restored-remote');
    expect(await f.adapter.listSyncRecoveryBackups(f.project)).toEqual([]);
    expect(await f.base.listWorkspaceConflicts(f.project)).toHaveLength(1);
  });

  it('keeps the restored baseline and confirmed local body readable while recovery sync is offline', async () => {
    const f = await restoredWorkspaceConflict();
    f.setNetwork(true);
    await expect(
      f.adapter.resolveFileConflict(f.project, 'page', 'keep-local'),
    ).rejects.toMatchObject({
      code: 'WORKSPACE_RECOVERY_PENDING',
      applied: true,
    });
    expect(await f.base.getWorkspaceMeta(f.project, 'workspace-sync:revision')).toBe('1');
    expect(await f.adapter.readFile(f.project, 'page')).toMatchObject({ marker: 'retained-local' });
    expect(await f.adapter.getNode(f.project, 'page')).toMatchObject({ contentCached: true });
    expect((await f.base.getWorkspaceSnapshot(f.project)).nodes[0]).toMatchObject({
      contentCached: true,
    });
    const backup = (await f.adapter.listSyncRecoveryBackups(f.project))[0]!;
    expect(backup.files[0]?.local).toMatchObject({ marker: 'retained-local' });
    expect(backup.files[0]?.remote).toMatchObject({ marker: 'restored-remote' });
    expect((await f.base.listOutboxRecords(f.project))[0]?.state).toBe('retry');
  });

  it('rolls back the restored baseline and backup when the recovery guard rejects the decision', async () => {
    const f = await restoredWorkspaceConflict();
    await expect(
      f.adapter.resolveFileConflict(f.project, 'page', 'keep-local', {
        beforeApply: () => {
          throw new Error('recovery cancelled');
        },
      }),
    ).rejects.toThrow('recovery cancelled');
    expect(await f.base.getWorkspaceMeta(f.project, 'workspace-sync:revision')).toBe('2');
    expect(await f.base.readFile(f.project, 'page')).toMatchObject({ marker: 'retained-local' });
    expect(f.content().marker).toBe('restored-remote');
    expect(await f.adapter.listSyncRecoveryBackups(f.project)).toEqual([]);
    expect((await f.base.listOutboxRecords(f.project))[0]?.blockedCode).toBe(
      'WORKSPACE_REVISION_AHEAD',
    );
  });

  it.each([
    ['folder (本地冲突) (本地冲突)', 'folder'],
    ['folder (本地冲突-deadbeef)', 'folder'],
    ['folder', 'moved-folder'],
  ])('does not rename %s again for an obsolete path conflict', async (localName, remoteName) => {
    const f = await fixture();
    const local = await f.base.createDirectory(f.project, null, localName, { id: 'local-dir' });
    const original = vi.mocked(f.client.request).getMockImplementation()!;
    vi.spyOn(f.client, 'request').mockImplementation(async (path, options) => {
      const result = await original(path, options);
      if (path.endsWith('/snapshot')) {
        const snapshot = result as { fileTree: { nodes: Array<Record<string, unknown>> } };
        snapshot.fileTree.nodes.push({ ...local, id: 'remote-dir', name: remoteName });
      }
      return result;
    });
    // Historical observations can survive the original rename or remote move.
    for (let attempt = 0; attempt < 2; attempt++) {
      await f.base.putWorkspaceConflict(f.project, {
        id: 'metadata-path:old-' + attempt,
        projectId: f.project,
        fileId: local.id,
        remoteFileId: 'remote-dir',
        operationId: 'snapshot:old',
        reason: 'path',
        createdAt: 1,
      });
      await f.adapter.resolveFileConflict(f.project, local.id, 'keep-local');
      expect(await f.base.getNode(f.project, local.id)).toMatchObject({
        name: localName,
        path: '/' + localName,
      });
      expect(await f.base.getNode(f.project, 'remote-dir')).toMatchObject({ name: remoteName });
    }
    expect(await f.adapter.listSyncRecoveryBackups(f.project)).toHaveLength(2);
    expect(await f.base.listWorkspaceConflicts(f.project)).toEqual([]);
  });

  it('uses one available suffix for a real collision, preserving both directory identities', async () => {
    const f = await fixture();
    const local = await f.base.createDirectory(f.project, null, 'folder (本地冲突)', {
      id: 'local-dir',
    });
    await f.base.createDirectory(f.project, null, 'folder (本地冲突) 2', { id: 'other-local' });
    const original = vi.mocked(f.client.request).getMockImplementation()!;
    vi.spyOn(f.client, 'request').mockImplementation(async (path, options) => {
      const result = await original(path, options);
      if (path.endsWith('/snapshot')) {
        const snapshot = result as { fileTree: { nodes: Array<Record<string, unknown>> } };
        snapshot.fileTree.nodes.push(
          { ...local, id: 'remote-dir' },
          { ...local, id: 'other-remote', name: 'folder (本地冲突) 3' },
        );
      }
      return result;
    });
    await f.base.putWorkspaceConflict(f.project, {
      id: 'metadata-path:real',
      projectId: f.project,
      fileId: local.id,
      remoteFileId: 'remote-dir',
      operationId: 'snapshot:1',
      reason: 'path',
      createdAt: 1,
    });
    await f.adapter.resolveFileConflict(f.project, local.id, 'keep-local');
    expect(await f.base.getNode(f.project, local.id)).toMatchObject({
      name: 'folder (本地冲突) 4',
      path: '/folder (本地冲突) 4',
    });
    expect(await f.base.getNode(f.project, 'remote-dir')).toMatchObject({ name: local.name });
    expect(await f.base.getNode(f.project, 'other-local')).toMatchObject({
      name: 'folder (本地冲突) 2',
    });
    await f.base.putWorkspaceConflict(f.project, {
      id: 'metadata-path:repeated',
      projectId: f.project,
      fileId: local.id,
      remoteFileId: 'remote-dir',
      operationId: 'snapshot:old',
      reason: 'path',
      createdAt: 1,
    });
    await f.adapter.resolveFileConflict(f.project, local.id, 'keep-local');
    expect((await f.base.getNode(f.project, local.id))?.name).toBe('folder (本地冲突) 4');
    const backups = await f.adapter.listSyncRecoveryBackups(f.project);
    expect(backups).toHaveLength(2);
    expect(backups.every((backup) => backup.files.some((file) => file.fileId === local.id))).toBe(
      true,
    );
  });

  it('preserves the recovery point when another local node takes the proposed copy name', async () => {
    const f = await fixture();
    const local = await f.base.createDirectory(f.project, null, 'folder', { id: 'local-dir' });
    const original = vi.mocked(f.client.request).getMockImplementation()!;
    vi.spyOn(f.client, 'request').mockImplementation(async (path, options) => {
      const result = await original(path, options);
      if (path.endsWith('/snapshot')) {
        const snapshot = result as { fileTree: { nodes: Array<Record<string, unknown>> } };
        snapshot.fileTree.nodes.push({ ...local, id: 'remote-dir' });
      }
      return result;
    });
    await f.base.putWorkspaceConflict(f.project, {
      id: 'metadata-path:real',
      projectId: f.project,
      fileId: local.id,
      remoteFileId: 'remote-dir',
      operationId: 'snapshot:1',
      reason: 'path',
      createdAt: 1,
    });
    const apply = f.base.applyWorkspaceRecovery.bind(f.base);
    vi.spyOn(f.base, 'applyWorkspaceRecovery').mockImplementationOnce(
      async (projectId, request) => {
        await f.base.createDirectory(projectId, null, 'folder (本地冲突)', {
          id: 'concurrent-dir',
        });
        return apply(projectId, request);
      },
    );
    await expect(
      f.adapter.resolveFileConflict(f.project, local.id, 'keep-local'),
    ).rejects.toMatchObject({ code: 'WORKSPACE_RECOVERY_LOCAL_CHANGED' });
    expect((await f.base.getNode(f.project, local.id))?.name).toBe('folder');
    expect((await f.base.getNode(f.project, 'concurrent-dir'))?.name).toBe('folder (本地冲突)');
    expect(await f.base.listWorkspaceConflicts(f.project)).toHaveLength(1);
    expect(await f.adapter.listSyncRecoveryBackups(f.project)).toEqual([]);
    expect(f.commits).toEqual([]);
  });

  it('accepts a remote file even while an unrelated command is permanently blocked', async () => {
    const f = await fixture();
    await f.base.putOutboxRecord(f.project, {
      expectedGeneration: '0',
      id: 'blocked-api',
      projectId: f.project,
      transactionId: 'blocked-api',
      aggregateIds: ['other-api'],
      state: 'failed',
      payload: { operations: [] },
      localRevisions: { 'other-api': 1 },
      attempts: 1,
      nextAttemptAt: 0,
      createdAt: 1,
      updatedAt: 1,
      lastError: '模块无效',
    });
    f.setRemote('accepted');
    await expect(
      f.adapter.resolveFileConflict(f.project, 'page', 'accept-remote'),
    ).resolves.toBeUndefined();
    expect(await f.adapter.readFile(f.project, 'page')).toMatchObject({ marker: 'accepted' });
    expect((await f.base.listOutboxRecords(f.project)).map((record) => record.id)).toEqual([
      'blocked-api',
    ]);
  });

  it('reports applied but unconfirmed local recovery when the backend cannot acknowledge it', async () => {
    const f = await fixture();
    f.setNetwork(true);
    await expect(
      f.adapter.resolveFileConflict(f.project, 'page', 'keep-local', {
        localContent: { ...f.content(), marker: 'safe-local' },
      }),
    ).rejects.toMatchObject({
      code: 'WORKSPACE_RECOVERY_PENDING',
      applied: true,
      fileIds: ['page'],
    });
    expect(await f.adapter.readFile(f.project, 'page')).toMatchObject({ marker: 'safe-local' });
    expect(await f.adapter.listSyncRecoveryBackups(f.project)).toHaveLength(1);
    expect((await f.base.listOutboxRecords(f.project))[0]?.state).toBe('retry');
  });

  it('binds reads to the reviewed remote identity after local deletion and retains the original base', async () => {
    const f = await fixture();
    await f.base.deleteFile(f.project, 'page');
    const remote = await f.adapter.readRemoteFile(f.project, 'page', {
      expectedNodeRevision: '1',
      expectedContentRevision: '1',
    });
    expect(remote).toMatchObject({ marker: 'remote' });
    f.setRemote('new-version');
    await expect(
      f.adapter.readRemoteFile(f.project, 'page', {
        expectedNodeRevision: '1',
        expectedContentRevision: '1',
      }),
    ).rejects.toMatchObject({ code: 'WORKSPACE_RECOVERY_REMOTE_CHANGED' });
  });

  it('accepts an entire remote React bundle, removes obsolete modules and restores a complete backup copy', async () => {
    const f = await fixture(true);
    f.setReactRemote({
      './A.tsx': 'export const A = 2',
      './nested/New.tsx': 'export const New = 2',
    });
    await f.adapter.resolveFileConflict(f.project, 'page', 'accept-remote');
    const modules = (await f.base.listTree(f.project)).filter(
      (node) => node.fileType === 'react-page-module',
    );
    expect(modules.map((node) => node.name).sort()).toEqual(['A', 'New']);
    expect(
      await f.base.readFile(f.project, modules.find((node) => node.name === 'A')!.id),
    ).toContain('A = 2');
    const backups = await f.adapter.listSyncRecoveryBackups(f.project);
    expect(backups[0]?.files.find((file) => file.fileId === 'page')).toMatchObject({
      base: { modules: { './Old.tsx': 'export const Old = 1' } },
      local: { modules: { './Old.tsx': 'export const Old = 1' } },
      remote: { modules: { './nested/New.tsx': 'export const New = 2' } },
    });
    await f.adapter.restoreSyncRecoveryBackup(f.project, backups[0]!.id, 'page', 'local');
    const copy = (await f.base.listTree(f.project)).find(
      (node) => node.fileType === 'react-page' && node.id !== 'page',
    )!;
    expect(copy.name).toContain('恢复副本');
    expect(
      (await f.base.listTree(f.project)).filter((node) =>
        node.id.startsWith('react-page-module:' + copy.id + ':'),
      ),
    ).toHaveLength(2);
    expect((await f.adapter.getFileSyncState(f.project, copy.id))?.status).toBe('clean');
  });

  it('keeps unsaved React module buffers in the same owner draft and atomic backup', async () => {
    const f = await fixture(true);
    const module = (await f.base.listTree(f.project)).find(
      (node) => node.fileType === 'react-page-module' && node.name === 'A',
    )!;
    const preview = await f.adapter.inspectSyncRecovery(f.project, module.id);
    expect(preview.affectedFileIds).toContain('page');
    await f.adapter.resolveFileConflict(f.project, module.id, 'keep-local', {
      localContents: { [module.id]: 'export const A = 42' },
      expectedLocalRevisions: preview.expectedLocalRevisions,
    });
    expect(f.reactProject().modules['./A.tsx']).toBe('export const A = 42');
    expect((await f.adapter.getFileSyncState(f.project, module.id))?.status).toBe('clean');
    expect(
      (await f.adapter.listSyncRecoveryBackups(f.project))[0]?.files.find(
        (file) => file.fileId === 'page',
      )?.local,
    ).toMatchObject({ modules: { './A.tsx': 'export const A = 42' } });
  });

  it('preserves local content as a confirmed new identity when the remote file was deleted', async () => {
    const f = await fixture();
    const listTree = f.base.listTree.bind(f.base);
    vi.spyOn(f.base, 'listTree').mockImplementation(async (projectId) =>
      (await listTree(projectId)).map((node) =>
        node.id === 'page' ? { ...node, remoteId: 'deleted-remote-resource' } : node,
      ),
    );
    f.deleteRemote();
    await f.adapter.resolveFileConflict(f.project, 'page', 'keep-local');
    const nodes = await f.base.listTree(f.project);
    expect(nodes.some((node) => node.id === 'page')).toBe(false);
    const copy = nodes.find((node) => node.type === 'file')!;
    expect(copy.name).toContain('恢复副本');
    expect(f.commits[0]?.operations[0]?.nodeId).toBe(copy.id);
    expect(f.commits[0]?.operations[0]?.remoteId).toBe(copy.id);
    expect((await f.adapter.getFileSyncState(f.project, copy.id))?.status).toBe('clean');
  });

  it('retains unrelated alias conflicts when resolving their canonical target', async () => {
    const f = await fixture();
    for (const id of ['alias-one', 'alias-two'])
      await f.base.putWorkspaceConflict(f.project, {
        id: 'metadata-alias:page:' + id,
        projectId: f.project,
        fileId: id,
        remoteFileId: 'page',
        operationId: 'identity',
        reason: 'alias',
        createdAt: 1,
      });
    await f.adapter.resolveFileConflict(f.project, 'page', 'accept-remote');
    expect(
      (await f.base.listWorkspaceConflicts(f.project)).map((conflict) => conflict.fileId).sort(),
    ).toEqual(['alias-one', 'alias-two']);
  });

  it('does not overwrite local data or create a misleading backup after an IndexedDB read failure', async () => {
    const f = await fixture();
    const read = vi
      .spyOn(f.base, 'readFile')
      .mockRejectedValue(new DOMException('storage failure', 'UnknownError'));
    await expect(f.adapter.resolveFileConflict(f.project, 'page', 'accept-remote')).rejects.toThrow(
      'storage failure',
    );
    read.mockRestore();
    expect(await f.adapter.readFile(f.project, 'page')).toMatchObject({ marker: 'remote' });
    expect(await f.adapter.listSyncRecoveryBackups(f.project)).toEqual([]);
  });
  it('sends consecutive local saves against their acknowledged predecessor without a self conflict', async () => {
    const f = await fixture();
    await f.adapter.writeFile(f.project, 'page', { ...f.content(), marker: 'first' });
    await f.adapter.writeFile(f.project, 'page', { ...f.content(), marker: 'second' });
    const summary = await f.adapter.flushPendingChanges(f.project);
    expect(f.commits.map((command) => command.operations[0]?.expectedContentRevision)).toEqual([
      '1',
      '2',
    ]);
    expect(summary).toMatchObject({ conflicts: 0, pending: 0 });
    expect(f.content().marker).toBe('second');
  });

  it('accepts remote with pending successors, backs up both versions, and never replays discarded edits', async () => {
    const f = await fixture();
    await f.adapter.writeFile(f.project, 'page', { ...f.content(), marker: 'first' });
    await f.adapter.writeFile(f.project, 'page', { ...f.content(), marker: 'latest-local' });
    f.setRemote('other-editor');
    await expect(f.adapter.flushPendingChanges(f.project)).rejects.toMatchObject({
      code: 'WORKSPACE_SYNC_INCOMPLETE',
      summary: { conflicts: 1 },
    });
    await f.adapter.acceptRemoteFile(f.project, 'page');
    expect(await f.adapter.readFile(f.project, 'page')).toMatchObject({ marker: 'other-editor' });
    expect(await f.base.listOutboxRecords(f.project)).toEqual([]);
    expect(await f.base.listWorkspaceConflicts(f.project)).toEqual([]);
    const backups = await f.adapter.listSyncRecoveryBackups(f.project);
    expect(backups[0]?.files[0]).toMatchObject({
      local: { marker: 'latest-local' },
      remote: { marker: 'other-editor' },
    });
    expect(f.commits).toHaveLength(1);
  });

  it('keeps the newest local value and clears all covered metadata conflicts in one decision', async () => {
    const f = await fixture();
    await f.adapter.writeFile(f.project, 'page', { ...f.content(), marker: 'first' });
    await f.adapter.writeFile(f.project, 'page', { ...f.content(), marker: 'latest' });
    f.setRemote('competing');
    await expect(f.adapter.flushPendingChanges(f.project)).rejects.toMatchObject({
      code: 'WORKSPACE_SYNC_INCOMPLETE',
      summary: { conflicts: 1 },
    });
    await f.base.putWorkspaceConflict(f.project, {
      id: 'metadata-version:2:page',
      projectId: f.project,
      fileId: 'page',
      operationId: 'snapshot:2',
      reason: 'conflict',
      createdAt: 1,
    });
    await f.adapter.resolveFileConflict(f.project, 'page', 'keep-local');
    expect(f.content().marker).toBe('latest');
    expect((await f.base.getNode(f.project, 'page'))?.name).toBe('页面');
    expect(await f.base.listWorkspaceConflicts(f.project)).toEqual([]);
    expect(await f.base.listOutboxRecords(f.project)).toEqual([]);
  });

  it('preserves a new edit when local CAS or the unsaved-session guard changes', async () => {
    const f = await fixture();
    const preview = await f.adapter.inspectSyncRecovery(f.project, 'page');
    // Keep the edit conflicted so a successful background sync cannot drain the queue.
    f.setRemote('competing');
    await f.adapter.writeFile(f.project, 'page', { ...f.content(), marker: 'new-edit' });
    await expect(f.adapter.flushPendingChanges(f.project)).rejects.toMatchObject({
      code: 'WORKSPACE_SYNC_INCOMPLETE',
      summary: { conflicts: 1 },
    });
    await expect(
      f.adapter.resolveFileConflict(f.project, 'page', 'accept-remote', {
        expectedLocalRevisions: preview.expectedLocalRevisions,
      }),
    ).rejects.toMatchObject({ code: 'WORKSPACE_RECOVERY_LOCAL_CHANGED' });
    await expect(
      f.adapter.resolveFileConflict(f.project, 'page', 'accept-remote', {
        beforeApply: () => {
          throw new Error('session changed');
        },
      }),
    ).rejects.toThrow('session changed');
    expect(await f.adapter.readFile(f.project, 'page')).toMatchObject({ marker: 'new-edit' });
    expect(await f.adapter.listSyncRecoveryBackups(f.project)).toEqual([]);
    expect((await f.base.listOutboxRecords(f.project)).length).toBeGreaterThan(0);
  });

  it('refuses a remote version different from the version the user compared', async () => {
    const f = await fixture();
    const preview = await f.adapter.inspectSyncRecovery(f.project, 'page');
    f.setRemote('changed-again');
    await expect(
      f.adapter.resolveFileConflict(f.project, 'page', 'accept-remote', {
        expectedRemoteRevisions: preview.remoteRevisions,
      }),
    ).rejects.toMatchObject({ code: 'WORKSPACE_RECOVERY_REMOTE_CHANGED' });
    expect(await f.adapter.readFile(f.project, 'page')).toMatchObject({ marker: 'remote' });
  });

  it('keeps the historical acknowledged base when another client edited after a lost reply', async () => {
    const f = await fixture();
    f.loseNextReply();
    await f.adapter.writeFile(f.project, 'page', { ...f.content(), marker: 'A' });
    await expect(f.adapter.flushPendingChanges(f.project)).rejects.toMatchObject({
      code: 'WORKSPACE_SYNC_INCOMPLETE',
      summary: { pending: 1, conflicts: 0, failed: 0 },
    });
    await f.adapter.writeFile(f.project, 'page', { ...f.content(), marker: 'B' });
    f.setRemote('other-client-C');

    // Receipt contains the current C manifest outside the original A result.
    // Cancelling the review settles A only; it does not authorize overwriting C.
    await expect(
      f.adapter.resolveFileConflict(f.project, 'page', 'accept-remote', {
        beforeApply: () => {
          throw new Error('review cancelled');
        },
      }),
    ).rejects.toThrow('review cancelled');
    await expect(f.adapter.flushPendingChanges(f.project)).rejects.toMatchObject({
      code: 'WORKSPACE_SYNC_INCOMPLETE',
      summary: { conflicts: 1 },
    });

    expect(f.commits).toHaveLength(2);
    expect(f.commits[1]?.operations[0]?.expectedContentRevision).toBe('2');
    expect(f.commits[1]?.operations[0]?.expectedNodeRevision).toBe('2');
    expect(f.content().marker).toBe('other-client-C');
    expect(await f.adapter.readFile(f.project, 'page')).toMatchObject({ marker: 'B' });
    expect((await f.base.listOutboxRecords(f.project))[0]?.state).toBe('conflict');
    expect(await f.adapter.listSyncRecoveryBackups(f.project)).toEqual([]);
  });

  it('uses a committed receipt after a lost reply and preserves unknown requests while offline', async () => {
    const f = await fixture();
    f.loseNextReply();
    await f.adapter.writeFile(f.project, 'page', { ...f.content(), marker: 'sent' });
    await expect(f.adapter.flushPendingChanges(f.project)).rejects.toMatchObject({
      code: 'WORKSPACE_SYNC_INCOMPLETE',
      summary: { pending: 1, conflicts: 0, failed: 0 },
    });
    f.setNetwork(true);
    await expect(
      f.adapter.resolveFileConflict(f.project, 'page', 'accept-remote'),
    ).rejects.toMatchObject({ code: 'WORKSPACE_RECOVERY_UNKNOWN_OUTCOME' });
    expect(await f.base.listOutboxRecords(f.project)).toHaveLength(1);
    f.setNetwork(false);
    await f.adapter.resolveFileConflict(f.project, 'page', 'accept-remote');
    expect(await f.base.listOutboxRecords(f.project)).toEqual([]);
    expect(f.commits).toHaveLength(1);
  });

  it('rejects aliases whose resource type differs even when the backend ID matches', async () => {
    const f = await fixture();
    await f.base.createFile(
      f.project,
      null,
      'API别名',
      'api',
      { type: 'api-gateway', nodes: [], edges: [] },
      { id: 'wrong-type' },
    );
    await f.base.putFileSyncState(f.project, {
      fileId: 'wrong-type',
      fileType: 'api',
      remoteId: 'draft',
      status: 'conflict',
      localRevision: 1,
      updatedAt: 1,
    });
    await saveLocodeDraftLink(
      {
        projectId: f.project,
        fileId: 'wrong-type',
        fileType: 'api',
        remoteId: 'draft',
        syncStatus: 'pending',
      },
      f.project,
    );
    await f.base.putWorkspaceConflict(f.project, {
      id: 'metadata-alias:page:wrong-type',
      projectId: f.project,
      fileId: 'wrong-type',
      remoteFileId: 'page',
      operationId: 'identity',
      reason: 'alias',
      createdAt: 1,
    });
    await expect(
      f.adapter.resolveFileConflict(f.project, 'wrong-type', 'keep-local'),
    ).rejects.toThrow('后台文件身份不唯一或已变化');
    expect(await f.base.getNode(f.project, 'wrong-type')).toMatchObject({ fileType: 'api' });
    expect(await f.adapter.listSyncRecoveryBackups(f.project)).toEqual([]);
    expect(f.commits).toEqual([]);
  });

  it('safely adopts a nonempty alias through the unique canonical identity', async () => {
    const f = await fixture();
    await f.base.createFile(
      f.project,
      null,
      '页面副本',
      'page',
      { ...f.content(), marker: 'alias-local' },
      { id: 'alias' },
    );
    await f.base.putFileSyncState(f.project, {
      fileId: 'alias',
      fileType: 'page',
      remoteId: 'draft',
      status: 'conflict',
      localRevision: 1,
      updatedAt: 1,
    });
    await saveLocodeDraftLink(
      {
        projectId: f.project,
        fileId: 'alias',
        fileType: 'page',
        remoteId: 'draft',
        syncStatus: 'pending',
      },
      f.project,
    );
    await f.base.putWorkspaceConflict(f.project, {
      id: 'metadata-alias:page:alias',
      projectId: f.project,
      fileId: 'alias',
      remoteFileId: 'page',
      operationId: 'identity',
      reason: 'alias',
      createdAt: 1,
    });
    await f.adapter.resolveFileConflict(f.project, 'alias', 'keep-local');
    expect(f.content().marker).toBe('alias-local');
    expect(await f.base.getNode(f.project, 'alias')).toBeUndefined();
    expect(await f.adapter.listSyncRecoveryBackups(f.project)).toHaveLength(1);
    await expect(f.adapter.writeFile(f.project, 'alias', { body: [] })).rejects.toThrow('已归档');
  });
});
