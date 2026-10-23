import { IndexedDBFileSystemAdapter } from '@shenbi/editor-core';
import { IDBFactory, IDBKeyRange, IDBRequest } from 'fake-indexeddb';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import type { LocodeApiClient } from './client';
import { disposeLocodeDraftLinkStore } from './draft-link-store';
import { LocodeSyncedVfsAdapter } from './synced-vfs';

function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((done) => {
    resolve = done;
  });
  return { promise, resolve };
}

function lockManager() {
  type Job = {
    name: string;
    mode: string;
    callback: (lock: unknown) => unknown;
    resolve(value: unknown): void;
    reject(error: unknown): void;
  };
  const held: Array<{ name: string; mode: string }> = [];
  const pending: Job[] = [];
  const cycle = deferred<'shared-bootstrap-exclusive'>();
  const start = (job: Job) => {
    pending.splice(pending.indexOf(job), 1);
    const lock = { name: job.name, mode: job.mode };
    held.push(lock);
    Promise.resolve()
      .then(() => job.callback(lock))
      .then(job.resolve, job.reject)
      .finally(() => {
        held.splice(held.indexOf(lock), 1);
        drain();
      });
  };
  const drain = () => {
    for (const job of [...pending]) {
      if (
        held.some(
          (lock) =>
            lock.name === job.name && (lock.mode === 'exclusive' || job.mode === 'exclusive'),
        )
      )
        continue;
      start(job);
    }
  };
  return {
    cycle: cycle.promise,
    forceCleanup: () => {
      for (const job of [...pending]) start(job);
    },
    api: {
      query: async () => ({
        held: [...held],
        pending: pending.map(({ name, mode }) => ({ name, mode })),
      }),
      request: (name: string, options: unknown, callback?: (lock: unknown) => unknown) => {
        const opts =
          typeof options === 'function'
            ? {}
            : (options as { mode?: string; ifAvailable?: boolean });
        const run =
          typeof options === 'function' ? (options as (lock: unknown) => unknown) : callback!;
        if (opts.ifAvailable && held.some((lock) => lock.name === name))
          return Promise.resolve(run(null));
        return new Promise((resolve, reject) => {
          const job = { name, mode: opts.mode ?? 'exclusive', callback: run, resolve, reject };
          pending.push(job);
          if (
            name.startsWith('locode-maintenance:') &&
            job.mode === 'exclusive' &&
            held.some((lock) => lock.name === name && lock.mode === 'shared')
          )
            cycle.resolve('shared-bootstrap-exclusive');
          drain();
        });
      },
    },
  };
}

const disposables: Array<{ dispose(): void }> = [];
beforeEach(() => {
  vi.stubGlobal('indexedDB', new IDBFactory());
  vi.stubGlobal('IDBRequest', IDBRequest);
  vi.stubGlobal('IDBKeyRange', IDBKeyRange);
});
afterEach(() => {
  disposables.splice(0).forEach((value) => value.dispose());
  disposeLocodeDraftLinkStore();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

it.each([
  'createFile',
  'writeFileAtomic',
  'writeFile',
  'deleteNodes',
  'createDirectory',
  'rename',
  'move',
  'copy',
  'staleAtomicSave',
  'generationBlockedSave',
  'recoveredCreate',
  'recoveredWrite',
  'recoveredRename',
] as const)(
  'finishes %s started during generation-link bootstrap without a shared/exclusive lock cycle',
  async (action) => {
    const projectId = crypto.randomUUID();
    const locks = lockManager();
    vi.stubGlobal('navigator', { onLine: false, locks: locks.api });
    const base = new IndexedDBFileSystemAdapter();
    disposables.push(base);
    await base.initialize(projectId);
    await base.createFile(
      projectId,
      null,
      'Page',
      'page',
      { id: 'native', body: [], marker: 'local' },
      { id: 'page' },
    );
    await base.createDirectory(projectId, null, 'Destination', { id: 'destination' });
    await base.putFileSyncState(projectId, {
      fileId: 'page',
      fileType: 'page',
      remoteId: 'native',
      status: 'clean',
      localRevision: 0,
      remoteNodeRevision: '1',
      remoteContentRevision: '1',
      updatedAt: 1,
    });
    await base.putFileSyncState(projectId, {
      fileId: 'destination',
      status: 'clean',
      localRevision: 0,
      remoteNodeRevision: '1',
      updatedAt: 1,
    });
    for (const [key, value] of Object.entries({
      'workspace-sync:generation': '1',
      'workspace-sync:mode': 'v2',
      'workspace-sync:revision': '1',
      'workspace-sync:cache-version': 3,
      'workspace-sync:generation-recovery-links': { generation: '1' },
    }))
      await base.putWorkspaceMeta(projectId, { key, value, updatedAt: 1 });
    const markerRead = deferred<void>();
    const releaseMarker = deferred<void>();
    const getMeta = base.getWorkspaceMeta.bind(base);
    let pause = true;
    vi.spyOn(base, 'getWorkspaceMeta').mockImplementation(
      async <T>(project: string, key: string) => {
        const value = await getMeta<T>(project, key);
        if (key === 'workspace-sync:generation-recovery-links' && pause) {
          pause = false;
          markerRead.resolve();
          await releaseMarker.promise;
        }
        return value;
      },
    );
    const request = vi.fn(async (path: string) => {
      if (path.endsWith('/snapshot'))
        return {
          applicationId: projectId,
          generation: '1',
          projectRevision: '1',
          mode: 'v2',
          revision: '1',
          minRetainedRevision: '0',
          fileTree: {
            version: 1,
            applicationId: projectId,
            tombstones: [],
            nodes: [
              {
                id: 'page',
                type: 'file',
                fileType: 'page',
                remoteId: 'native',
                name: 'Page',
                parentId: null,
                createdAt: 1,
                updatedAt: 1,
                nodeRevision: '1',
                contentRevision: '1',
              },
              {
                id: 'destination',
                type: 'directory',
                name: 'Destination',
                parentId: null,
                createdAt: 1,
                updatedAt: 1,
                nodeRevision: '1',
              },
            ],
          },
        };
      throw new Error(`Unexpected ${path}`);
    });
    const adapter = new LocodeSyncedVfsAdapter({
      applicationId: projectId,
      baseVfs: base,
      client: { request } as unknown as LocodeApiClient,
    });
    disposables.unshift(adapter);
    await adapter.initialize(projectId);
    await markerRead.promise;
    if (action === 'generationBlockedSave')
      await base.putOutboxRecord(projectId, {
        id: 'unproven-existing-job',
        projectId,
        transactionId: 'original',
        aggregateIds: ['unrelated'],
        localRevisions: { unrelated: 1 },
        payload: { operations: [] },
        state: 'failed',
        attempts: 0,
        createdAt: 1,
        updatedAt: 1,
        nextAttemptAt: Number.MAX_SAFE_INTEGER,
      });
    const content = { id: 'native', body: [], marker: 'saved local edit' };
    const rejectRecoveredWrite = async (write: () => Promise<unknown>) => {
      await adapter.captureReadyProjectGeneration(projectId);
      await adapter.recoverWorkspace(projectId, { source: 'remote' });
      expect(await base.getWorkspaceMeta(projectId, 'workspace-sync:generation')).toBe('1');
      const evidence = async () => ({
        nodes: (await base.getWorkspaceSnapshot(projectId)).nodes,
        states: await base.listFileSyncStates(projectId),
        outbox: await base.listOutboxRecords(projectId),
        body: await base.readFile(projectId, 'page').catch(() => undefined),
      });
      const baseline = await evidence();
      await expect(write()).rejects.toMatchObject({ code: 'PROJECT_GENERATION_NOT_READY' });
      expect(await evidence()).toEqual(baseline);
      expect(await base.getNode(projectId, 'created')).toBeUndefined();
    };
    const actions = {
      createFile: () =>
        adapter.createFile(projectId, null, 'Created', 'md', '# created', {
          id: 'created',
          docType: 'requirement',
        }),
      writeFileAtomic: () =>
        adapter.writeFileAtomic(projectId, 'page', content, { expectedLocalRevision: 0 }),
      writeFile: () => adapter.writeFile(projectId, 'page', content),
      deleteNodes: () => adapter.deleteNodes(projectId, ['page']),
      createDirectory: () =>
        adapter.createDirectory(projectId, null, 'Created folder', { id: 'created' }),
      rename: () => adapter.rename(projectId, 'page', 'Renamed'),
      move: () => adapter.move(projectId, 'page', 'destination'),
      copy: () => adapter.copy(projectId, 'page', 'destination'),
      staleAtomicSave: () =>
        adapter.writeFileAtomic(projectId, 'page', content, { expectedLocalRevision: -1 }),
      generationBlockedSave: () => adapter.writeFile(projectId, 'page', content),
      recoveredCreate: () =>
        rejectRecoveredWrite(() =>
          adapter.createFile(projectId, null, 'Created', 'md', '# stale', {
            id: 'created',
            docType: 'requirement',
          }),
        ),
      recoveredWrite: () =>
        rejectRecoveredWrite(() => adapter.writeFile(projectId, 'page', content)),
      recoveredRename: () =>
        rejectRecoveredWrite(() => adapter.rename(projectId, 'page', 'Stale rename')),
    };
    const saving = actions[action]();
    const result = saving.then(
      () => 'saved',
      (error: unknown) => {
        if (action !== 'staleAtomicSave' && action !== 'generationBlockedSave') throw error;
        expect(error).toMatchObject({
          code:
            action === 'staleAtomicSave' ? 'AGENT_WRITE_CONFLICT' : 'PROJECT_GENERATION_REQUIRED',
        });
        return 'rejected';
      },
    );
    releaseMarker.resolve();
    try {
      expect(await Promise.race([result, locks.cycle])).toBe(
        action === 'staleAtomicSave' || action === 'generationBlockedSave' ? 'rejected' : 'saved',
      );
      if (
        action === 'writeFile' ||
        action === 'writeFileAtomic' ||
        action === 'generationBlockedSave'
      )
        expect(await base.readFile(projectId, 'page')).toEqual(content);
      else if (action !== 'deleteNodes' && !action.startsWith('recovered'))
        expect(await base.readFile(projectId, 'page')).toMatchObject({ marker: 'local' });
      expect(await base.listOutboxRecords(projectId)).toHaveLength(
        action === 'staleAtomicSave' || action.startsWith('recovered') ? 0 : 1,
      );
      if (action === 'generationBlockedSave')
        expect(await base.listOutboxRecords(projectId)).toEqual([
          expect.objectContaining({ id: 'unproven-existing-job' }),
        ]);
    } finally {
      locks.forceCleanup();
      await saving.catch(() => undefined);
    }
  },
);
