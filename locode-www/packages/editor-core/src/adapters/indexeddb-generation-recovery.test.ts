import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { IDBFactory, IDBKeyRange, IDBObjectStore, IDBRequest } from 'fake-indexeddb';
import type {
  WorkspaceConflictRecord,
  WorkspaceOutboxRecord,
  WorkspaceRecoveryTransaction,
} from '../workspace-sync';
import { IndexedDBFileSystemAdapter } from './indexeddb-fs';

const projectId = 'generation-recovery';
const adapters: IndexedDBFileSystemAdapter[] = [];
beforeEach(() => {
  vi.stubGlobal('IDBRequest', IDBRequest);
  vi.stubGlobal('IDBKeyRange', IDBKeyRange);
  vi.stubGlobal('indexedDB', new IDBFactory());
});
afterEach(() => {
  adapters.splice(0).forEach((adapter) => adapter.dispose());
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

async function putRaw(store: string, value: unknown) {
  const db = await new Promise<IDBDatabase>((resolve, reject) => {
    const open = indexedDB.open(`shenbi-vfs-${projectId}`);
    open.onsuccess = () => resolve(open.result);
    open.onerror = () => reject(open.error);
  });
  try {
    await new Promise<void>((resolve, reject) => {
      const transaction = db.transaction(store, 'readwrite');
      transaction.objectStore(store).put(value);
      transaction.oncomplete = () => resolve();
      transaction.onerror = () => reject(transaction.error);
    });
  } finally {
    db.close();
  }
}

async function fixture() {
  const vfs = new IndexedDBFileSystemAdapter();
  adapters.push(vfs);
  await vfs.createFile(
    projectId,
    null,
    'local schema',
    'tableDesign',
    { tables: ['local'] },
    { id: 'tableDesign' },
  );
  await vfs.putFileSyncState(projectId, {
    fileId: 'tableDesign',
    docType: 'tableDesign',
    status: 'recovery',
    localRevision: 2,
    remoteContentRevision: 'old-body',
    updatedAt: 1,
  });
  const record: WorkspaceOutboxRecord = {
    id: 'old-job',
    projectId,
    transactionId: 'original',
    aggregateIds: ['tableDesign'],
    state: 'failed',
    payload: { original: true },
    localRevisions: { tableDesign: 2 },
    attempts: 1,
    nextAttemptAt: 0,
    createdAt: 1,
    updatedAt: 1,
  };
  const conflict: WorkspaceConflictRecord = {
    id: 'old-conflict',
    projectId,
    fileId: 'tableDesign',
    operationId: record.id,
    reason: 'retain original evidence',
    local: { tables: ['conflict'] },
    createdAt: 1,
  };
  await vfs.putOutboxRecord(projectId, record);
  await vfs.putWorkspaceConflict(projectId, conflict);
  for (const [key, value] of [
    ['workspace-sync:revision', '9'],
    ['workspace-sync:base:tableDesign', { tables: ['base'] }],
    ['workspace-sync:normalization:tableDesign', { localRevision: 2, contentRevision: 'old-body' }],
    ['workspace-sync:module:tableDesign', 'old-module'],
    ['workspace-sync:reload-link:tableDesign', { pending: true }],
    ['workspace-reconciliation:unavailable', { remote: '9' }],
    ['workspace-sync:archived-alias:alias', { fileId: 'alias' }],
    ['workspace-sync:archived-alias:remote', { fileId: 'remote' }],
    ['workspace-sync:recovery-backup:previous', { id: 'previous', createdAt: 0, files: [] }],
  ] as const)
    await vfs.putWorkspaceMeta(projectId, { key, value, updatedAt: 1 });
  const snapshot = await vfs.getWorkspaceSnapshot(projectId);
  const states = await vfs.listFileSyncStates(projectId);
  const request: WorkspaceRecoveryTransaction = {
    expectedNodes: snapshot.nodes,
    expectedLocalRevisions: { tableDesign: 2 },
    expectedFileStates: states,
    expectedOutbox: [record],
    expectedConflicts: [conflict],
    expectedWorkspaceRevision: '9',
    workspaceRevision: '2',
    generationRecovery: { expectedGeneration: undefined, generation: '1', projectRevision: '25' },
    replacementOutbox: [],
    backup: {
      id: 'new-backup',
      createdAt: 2,
      resolution: 'accept-remote',
      reason: 'generation-recovery',
      outbox: [record],
      conflicts: [conflict],
      files: [
        {
          fileId: 'tableDesign',
          node: snapshot.nodes[0]!,
          state: states[0]!,
          local: { tables: ['local'] },
          base: { tables: ['base'] },
          remote: { tables: ['stale remote must not become a base'] },
          working: { tables: ['unsaved editor'] },
        },
      ],
    },
    files: [
      {
        fileId: 'remote',
        node: {
          id: 'remote',
          name: 'remote schema',
          type: 'file',
          docType: 'tableDesign',
          parentId: null,
          path: '/remote schema.db',
          contentCached: false,
          createdAt: 2,
          updatedAt: 2,
        },
        state: {
          fileId: 'remote',
          docType: 'tableDesign',
          status: 'metadata-only',
          localRevision: 0,
          updatedAt: 2,
        },
      },
    ],
  };
  return { vfs, request, record, conflict };
}

it('caps generation backups at three and clears the previous normalization proof atomically', async () => {
  const { vfs, request } = await fixture();
  for (const [id, createdAt] of [
    ['older', 1],
    ['recent', 2],
  ] as const)
    await vfs.putWorkspaceMeta(projectId, {
      key: `workspace-sync:recovery-backup:${id}`,
      value: { id, createdAt, resolution: 'keep-local', files: [] },
      updatedAt: createdAt,
    });
  request.backup.createdAt = 3;
  await vfs.applyWorkspaceRecovery(projectId, request);

  expect(
    await vfs.getWorkspaceMeta(projectId, 'workspace-sync:recovery-backup:previous'),
  ).toBeUndefined();
  expect((await vfs.listSyncRecoveryBackups(projectId)).map((item) => item.id)).toEqual([
    'new-backup',
    'recent',
    'older',
  ]);
  expect(
    await vfs.getWorkspaceMeta(projectId, 'workspace-sync:normalization:tableDesign'),
  ).toBeUndefined();
  expect((await vfs.listSyncRecoveryBackups(projectId))[0]?.workspaceMeta).toEqual(
    expect.arrayContaining([
      expect.objectContaining({ key: 'workspace-sync:normalization:tableDesign' }),
    ]),
  );
});

function localCopy(fileId = 'local-copy', content = 'editable local copy') {
  return {
    fileId,
    localCopy: true as const,
    content,
    node: {
      id: fileId,
      name: 'Local copy',
      type: 'file' as const,
      docType: 'requirement' as const,
      parentId: null,
      path: '/Local copy.md',
      contentCached: true,
      createdAt: 2,
      updatedAt: 2,
    },
    state: {
      fileId,
      docType: 'requirement' as const,
      status: 'local-only' as const,
      localRevision: 1,
      updatedAt: 2,
    },
  };
}

function addLocalCopies(request: WorkspaceRecoveryTransaction, content = 'editable local copy') {
  request.backup.resolution = 'keep-local';
  request.files.push(localCopy('local-copy', content));
}

function addReactCopies(request: WorkspaceRecoveryTransaction) {
  request.backup.resolution = 'keep-local';
  request.files.push(
    {
      fileId: 'react-copy',
      localCopy: true,
      content: 'export default () => null;',
      node: {
        id: 'react-copy',
        name: 'Recovered',
        type: 'file',
        docType: 'react-page',
        parentId: null,
        path: '/Recovered.page.tsx',
        contentCached: true,
        createdAt: 2,
        updatedAt: 2,
      },
      state: {
        fileId: 'react-copy',
        docType: 'react-page',
        status: 'local-only',
        localRevision: 1,
        updatedAt: 2,
      },
    },
    {
      fileId: 'derived-directory',
      localCopy: true,
      derivedFrom: 'react-copy',
      node: {
        id: 'derived-directory',
        name: 'Recovered.modules',
        type: 'directory',
        parentId: null,
        path: '/Recovered.modules',
        createdAt: 2,
        updatedAt: 2,
      },
    },
    {
      fileId: 'derived-module',
      localCopy: true,
      derivedFrom: 'react-copy',
      content: '',
      node: {
        id: 'derived-module',
        name: 'Empty',
        type: 'file',
        docType: 'react-page-module',
        parentId: 'derived-directory',
        path: '/Recovered.modules/Empty.tsx',
        contentCached: true,
        createdAt: 2,
        updatedAt: 2,
      },
    },
  );
}

it('retains derived bundle directories and empty module bodies through the next full snapshot without independent sync states', async () => {
  const { vfs, request } = await fixture();
  addReactCopies(request);
  await vfs.applyWorkspaceRecovery(projectId, request);
  await vfs.applyRemoteMetadataSnapshot(
    projectId,
    request.files
      .filter((file) => !file.localCopy)
      .map((file) => ({ node: file.node!, state: file.state! })),
    [],
    {
      mode: 'replace',
      revision: '3',
      projectVersion: { generation: '1', projectRevision: '26' },
    },
  );
  expect(await vfs.getNode(projectId, 'derived-directory')).toBeDefined();
  expect(await vfs.readFile(projectId, 'derived-module')).toBe('');
  expect(await vfs.getFileSyncState(projectId, 'derived-directory')).toBeUndefined();
  expect(await vfs.getFileSyncState(projectId, 'derived-module')).toBeUndefined();
  expect(await vfs.getFileSyncState(projectId, 'react-copy')).toMatchObject({
    status: 'local-only',
    localRevision: 1,
  });
  expect(await vfs.listOutboxRecords(projectId)).toEqual([]);
});

it.each(['missing-owner', 'independent-state', 'non-module-body', 'remote-identity'] as const)(
  'rejects unsafe derived local copies: %s',
  async (invalid) => {
    const { vfs, request } = await fixture();
    addReactCopies(request);
    const derived = request.files.at(-1)!;
    if (invalid === 'missing-owner') derived.derivedFrom = 'absent-owner';
    else if (invalid === 'independent-state')
      derived.state = {
        fileId: derived.fileId,
        status: 'local-only',
        localRevision: 1,
        updatedAt: 2,
      };
    else if (invalid === 'non-module-body') derived.content = { invalid: true };
    else derived.node!.remoteId = 'old-module-identity';
    await expect(vfs.applyWorkspaceRecovery(projectId, request)).rejects.toMatchObject({
      code: 'WORKSPACE_RECOVERY_LOCAL_CHANGED',
    });
    expect(await vfs.getNode(projectId, 'react-copy')).toBeUndefined();
    expect(await vfs.readFile(projectId, 'tableDesign')).toEqual({ tables: ['local'] });
  },
);

it.each(['', 'editable local copy'])(
  'creates independent editable copies, including empty contents, without queueing them: %s',
  async (content) => {
    const { vfs, request } = await fixture();
    addLocalCopies(request, content);
    await vfs.applyWorkspaceRecovery(projectId, request);
    expect(await vfs.readFile(projectId, 'local-copy')).toBe(content);
    expect(await vfs.getFileSyncState(projectId, 'local-copy')).toMatchObject({
      status: 'local-only',
      localRevision: 1,
    });
    expect((await vfs.getNode(projectId, 'local-copy'))?.remoteId).toBeUndefined();
    expect(await vfs.getWorkspaceMeta(projectId, 'workspace-sync:base:local-copy')).toBeUndefined();
    expect(await vfs.listOutboxRecords(projectId)).toEqual([]);
    if (content)
      expect(
        (await vfs.searchWorkspace(projectId, { kind: 'text', query: content })).matches,
      ).toHaveLength(1);
    expect(
      (await vfs.listSyncRecoveryBackups(projectId))
        .find((backup) => backup.id === request.backup.id)
        ?.files.find((file) => file.fileId === 'tableDesign')?.local,
    ).toEqual({ tables: ['local'] });
  },
);

it.each(['old-node', 'old-state', 'old-job'] as const)(
  'refuses a local copy reusing an identity from an %s',
  async (source) => {
    const { vfs, request, record } = await fixture();
    let fileId = 'tableDesign';
    if (source === 'old-state') {
      fileId = 'orphan-state';
      const state = { fileId, status: 'recovery' as const, localRevision: 1, updatedAt: 2 };
      await vfs.putFileSyncState(projectId, state);
      request.expectedFileStates!.push(state);
      request.expectedLocalRevisions[fileId] = 1;
      request.backup.files.push({ fileId, state });
    } else if (source === 'old-job') {
      fileId = 'queued-only';
      const queued = {
        ...record,
        aggregateIds: ['tableDesign', fileId],
        localRevisions: { tableDesign: 2, [fileId]: 1 },
      };
      await vfs.putOutboxRecord(projectId, queued);
      request.expectedOutbox = [queued];
      request.backup.outbox = [queued];
    }
    request.files.push(localCopy(fileId));
    await expect(vfs.applyWorkspaceRecovery(projectId, request)).rejects.toMatchObject({
      code: 'WORKSPACE_RECOVERY_LOCAL_CHANGED',
    });
    expect(await vfs.readFile(projectId, 'tableDesign')).toEqual({ tables: ['local'] });
    expect(await vfs.getWorkspaceMeta(projectId, 'workspace-sync:generation')).toBeUndefined();
  },
);

it.each(['node-id', 'state-id', 'node-revision', 'state-revision'] as const)(
  'refuses a supposedly independent local copy carrying remote %s',
  async (identity) => {
    const { vfs, request } = await fixture();
    addLocalCopies(request);
    const copy = request.files.at(-1)!;
    if (identity === 'node-id') copy.node!.remoteId = 'old-remote';
    else if (identity === 'state-id') copy.state!.remoteId = 'old-remote';
    else if (identity === 'node-revision') copy.node!.remoteNodeRevision = '1';
    else copy.state!.remoteContentRevision = '1';
    await expect(vfs.applyWorkspaceRecovery(projectId, request)).rejects.toMatchObject({
      code: 'WORKSPACE_RECOVERY_LOCAL_CHANGED',
    });
    expect(await vfs.getNode(projectId, 'local-copy')).toBeUndefined();
    expect(await vfs.readFile(projectId, 'tableDesign')).toEqual({ tables: ['local'] });
  },
);

it('rolls back backup and baseline replacement if a local-copy body cannot be stored', async () => {
  const { vfs, request, record } = await fixture();
  addLocalCopies(request);
  const put = IDBObjectStore.prototype.put;
  vi.spyOn(IDBObjectStore.prototype, 'put').mockImplementation(function (
    this: IDBObjectStore,
    ...args: Parameters<IDBObjectStore['put']>
  ) {
    if (this.name === 'fs_content') throw new Error('local copy cannot be stored');
    return put.apply(this, args);
  });
  await expect(vfs.applyWorkspaceRecovery(projectId, request)).rejects.toThrow(
    'local copy cannot be stored',
  );
  expect(await vfs.readFile(projectId, 'tableDesign')).toEqual({ tables: ['local'] });
  expect(await vfs.getNode(projectId, 'local-copy')).toBeUndefined();
  expect(await vfs.listOutboxRecords(projectId)).toEqual([record]);
  expect((await vfs.listSyncRecoveryBackups(projectId)).map((backup) => backup.id)).toEqual([
    'previous',
  ]);
});

it('archives original local/working bodies, orphan records and jobs before replacing the entire epoch', async () => {
  const { vfs, request, record, conflict } = await fixture();
  await putRaw('fs_content', { fileId: 'orphan', content: 'orphan local body', updatedAt: 1 });
  await putRaw('fs_sync_base', { fileId: 'auxiliary-base', body: 'retained raw baseline' });
  await vfs.putWorkspaceMeta(projectId, {
    key: 'workspace-sync:base:orphan',
    value: 'orphan base',
    updatedAt: 1,
  });
  await vfs.applyWorkspaceRecovery(projectId, request);
  expect(await vfs.getWorkspaceMeta(projectId, 'workspace-sync:generation')).toBe('1');
  expect(await vfs.getWorkspaceMeta(projectId, 'workspace-sync:project-revision')).toBe('25');
  expect(await vfs.getWorkspaceMeta(projectId, 'workspace-sync:revision')).toBe('2');
  expect((await vfs.getWorkspaceSnapshot(projectId)).nodes.map((node) => node.id)).toEqual([
    'remote',
  ]);
  expect(await vfs.listFileSyncStates(projectId)).toEqual([request.files[0]!.state]);
  expect(await vfs.listOutboxRecords(projectId)).toEqual([]);
  expect(await vfs.listWorkspaceConflicts(projectId)).toEqual([]);
  const backups = await vfs.listSyncRecoveryBackups(projectId);
  expect(backups.map((backup) => backup.id).sort()).toEqual(['new-backup', 'previous']);
  const backup = backups.find((item) => item.id === 'new-backup')!;
  expect(backup.files.find((file) => file.fileId === 'tableDesign')).toMatchObject({
    local: { tables: ['local'] },
    working: { tables: ['unsaved editor'] },
    base: { tables: ['base'] },
    state: { status: 'recovery', localRevision: 2 },
  });
  expect(backup.files.find((file) => file.fileId === 'orphan')).toEqual({
    fileId: 'orphan',
    local: 'orphan local body',
    base: 'orphan base',
  });
  expect(backup.outbox).toEqual([record]);
  expect(backup.conflicts).toEqual([conflict]);
  expect(backup.baselineRecords).toEqual([
    { fileId: 'auxiliary-base', body: 'retained raw baseline' },
  ]);
  expect(
    backup.workspaceMeta?.some((meta) => meta.key.startsWith('workspace-sync:recovery-backup:')),
  ).toBe(false);
  expect(backup.workspaceMeta).toContainEqual({
    key: 'workspace-sync:reload-link:tableDesign',
    value: { pending: true },
    updatedAt: 1,
  });
  for (const key of [
    'base:tableDesign',
    'base:orphan',
    'module:tableDesign',
    'reload-link:tableDesign',
  ])
    expect(await vfs.getWorkspaceMeta(projectId, `workspace-sync:${key}`)).toBeUndefined();
  expect(
    await vfs.getWorkspaceMeta(projectId, 'workspace-reconciliation:unavailable'),
  ).toBeUndefined();
  expect(await vfs.getWorkspaceMeta(projectId, 'workspace-sync:archived-alias:alias')).toEqual({
    fileId: 'alias',
  });
  expect(
    await vfs.getWorkspaceMeta(projectId, 'workspace-sync:archived-alias:remote'),
  ).toBeUndefined();
  expect(backup.workspaceMeta).toContainEqual({
    key: 'workspace-sync:archived-alias:remote',
    value: { fileId: 'remote' },
    updatedAt: 1,
  });
  expect(await vfs.getWorkspaceMeta(projectId, 'workspace-sync:generation-recovery-links')).toEqual(
    {
      generation: '1',
    },
  );
  expect(await vfs.getWorkspaceMeta(projectId, 'workspace-sync:base:remote')).toBeUndefined();
  expect((await vfs.searchWorkspace(projectId, { kind: 'text', query: 'local' })).matches).toEqual(
    [],
  );
});

it.each(['missing', 'stale'] as const)(
  'archives verified raw queue and conflicts when caller backup evidence is %s',
  async (evidence) => {
    const { vfs, request, record, conflict } = await fixture();
    // The full state snapshot is authoritative, not a second revision projection.
    request.expectedLocalRevisions = { tableDesign: -1 };
    if (evidence === 'missing') {
      delete request.backup.outbox;
      delete request.backup.conflicts;
    } else {
      request.backup.outbox = [{ ...record, payload: { stale: true } }];
      request.backup.conflicts = [{ ...conflict, local: 'stale evidence' }];
    }
    await vfs.applyWorkspaceRecovery(projectId, request);
    const backup = (await vfs.listSyncRecoveryBackups(projectId)).find(
      (item) => item.id === request.backup.id,
    )!;
    expect(backup.outbox).toEqual([record]);
    expect(backup.conflicts).toEqual([conflict]);
    expect(backup.files.find((file) => file.fileId === 'tableDesign')).toMatchObject({
      local: { tables: ['local'] },
      working: { tables: ['unsaved editor'] },
      state: { status: 'recovery', localRevision: 2 },
    });
    expect(await vfs.listOutboxRecords(projectId)).toEqual([]);
    expect(await vfs.listWorkspaceConflicts(projectId)).toEqual([]);
  },
);

it.each([
  'generation',
  'revision',
  'state',
  'local-revision',
  'queue',
  'conflict',
  'body',
  'base',
] as const)(
  'rejects a concurrent %s change without archiving or replacing any record',
  async (race) => {
    const { vfs, request, record, conflict } = await fixture();
    if (race === 'generation' || race === 'revision')
      await vfs.putWorkspaceMeta(projectId, {
        key: `workspace-sync:${race}`,
        value: 'new value',
        updatedAt: 2,
      });
    if (race === 'state')
      await vfs.putFileSyncState(projectId, {
        fileId: 'new orphan',
        status: 'recovery',
        localRevision: 1,
        updatedAt: 2,
      });
    if (race === 'local-revision') {
      request.expectedLocalRevisions = {};
      await vfs.putFileSyncState(projectId, {
        ...request.expectedFileStates![0]!,
        localRevision: 3,
      });
      // Isolate the complete-state guard from the projected-node guard.
      request.expectedNodes = (await vfs.getWorkspaceSnapshot(projectId)).nodes;
    }
    if (race === 'queue')
      await vfs.putOutboxRecord(projectId, {
        ...record,
        id: 'unrelated job',
        aggregateIds: ['unrelated'],
      });
    if (race === 'conflict')
      await vfs.putWorkspaceConflict(projectId, {
        ...conflict,
        id: 'unrelated conflict',
        fileId: 'unrelated',
      });
    if (race === 'body')
      await putRaw('fs_content', {
        fileId: 'tableDesign',
        content: { tables: ['new body at same revision'] },
        updatedAt: 2,
      });
    if (race === 'base')
      await vfs.putWorkspaceMeta(projectId, {
        key: 'workspace-sync:base:tableDesign',
        value: { changed: true },
        updatedAt: 2,
      });
    const jobs = await vfs.listOutboxRecords(projectId);
    const conflicts = await vfs.listWorkspaceConflicts(projectId);
    await expect(vfs.applyWorkspaceRecovery(projectId, request)).rejects.toMatchObject({
      code: 'WORKSPACE_RECOVERY_LOCAL_CHANGED',
    });
    expect(await vfs.getNode(projectId, 'tableDesign')).toBeDefined();
    expect(await vfs.getNode(projectId, 'remote')).toBeUndefined();
    expect(await vfs.listOutboxRecords(projectId)).toEqual(jobs);
    expect(await vfs.listWorkspaceConflicts(projectId)).toEqual(conflicts);
    expect((await vfs.listSyncRecoveryBackups(projectId)).map((backup) => backup.id)).toEqual([
      'previous',
    ]);
  },
);

it.each(['', '-1', '1.5', '1e3', '9223372036854775808'])(
  'rejects malformed or overflowing remote counters: %s',
  async (value) => {
    const { vfs, request } = await fixture();
    request.generationRecovery!.projectRevision = value;
    await expect(vfs.applyWorkspaceRecovery(projectId, request)).rejects.toMatchObject({
      code: 'WORKSPACE_RECOVERY_LOCAL_CHANGED',
    });
    expect(await vfs.readFile(projectId, 'tableDesign')).toEqual({ tables: ['local'] });
    expect(await vfs.getWorkspaceMeta(projectId, 'workspace-sync:revision')).toBe('9');
  },
);

it.each(['beforeApply', 'backup', 'generation'] as const)(
  'rolls back all replacement and archive writes when %s fails',
  async (stage) => {
    const { vfs, request, record, conflict } = await fixture();
    if (stage === 'beforeApply')
      request.beforeApply = () => {
        throw new Error('host changed');
      };
    else {
      const original = IDBObjectStore.prototype.put;
      vi.spyOn(IDBObjectStore.prototype, 'put').mockImplementation(function (
        this: IDBObjectStore,
        ...args: Parameters<IDBObjectStore['put']>
      ) {
        const key = (args[0] as { key?: string }).key;
        if (
          key ===
          (stage === 'backup'
            ? 'workspace-sync:recovery-backup:new-backup'
            : 'workspace-sync:generation')
        )
          throw new Error('archive write failed');
        return original.apply(this, args);
      });
    }
    await expect(vfs.applyWorkspaceRecovery(projectId, request)).rejects.toThrow();
    expect(await vfs.readFile(projectId, 'tableDesign')).toEqual({ tables: ['local'] });
    expect(await vfs.getFileSyncState(projectId, 'tableDesign')).toMatchObject({
      status: 'recovery',
      localRevision: 2,
    });
    expect(await vfs.listOutboxRecords(projectId)).toEqual([record]);
    expect(await vfs.listWorkspaceConflicts(projectId)).toEqual([conflict]);
    expect(await vfs.getWorkspaceMeta(projectId, 'workspace-sync:revision')).toBe('9');
    expect(await vfs.getWorkspaceMeta(projectId, 'workspace-sync:generation')).toBeUndefined();
    expect((await vfs.listSyncRecoveryBackups(projectId)).map((backup) => backup.id)).toEqual([
      'previous',
    ]);
  },
);
