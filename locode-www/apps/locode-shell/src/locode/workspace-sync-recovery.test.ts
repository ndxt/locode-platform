import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { IDBFactory, IDBKeyRange, IDBRequest } from 'fake-indexeddb';
import { IndexedDBFileSystemAdapter } from '@shenbi/editor-core';
import { LocodeSyncedVfsAdapter } from './synced-vfs';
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

async function fixture(react = false) {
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
  const draft = () => ({
    pageId: 'draft',
    pageName: '页面',
    pageDefinition: react
      ? buildReactPageDraftPageDefinition(reactProject.source, {
          entry: reactProject.entry,
          modules: reactProject.modules,
        })
      : content,
    dataStructure: {},
  });
  const commits: WorkspaceSyncCommitCommand[] = [];
  const receipts = new Map<string, unknown>();
  const remoteNode = () => ({
    id: 'page',
    type: 'file',
    fileType: react ? 'react-page' : 'page',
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
        return { mode: 'v2', revision: String(revision), changes: [], resetRequired: false };
      if (path.startsWith('/page/info/draft/')) return draft();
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
              fileType: react ? 'react-page' : 'page',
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
    setNetwork: (value: boolean) => {
      network = value;
    },
    loseNextReply: () => {
      lostReply = true;
    },
  };
}

describe('workspace recovery and causal acknowledgments', () => {
  it('accepts a remote file even while an unrelated command is permanently blocked', async () => {
    const f = await fixture();
    await f.base.putOutboxRecord(f.project, {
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
