import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { IDBFactory, IDBKeyRange, IDBRequest } from 'fake-indexeddb';
import { IndexedDBFileSystemAdapter } from './indexeddb-fs';
import type { WorkspaceFileSyncState } from '../workspace-sync';
import { assertWorkflowFlowSaveIntent } from '@shenbi/schema';

describe('IndexedDBFileSystemAdapter', () => {
  beforeEach(() => {
    vi.stubGlobal('IDBRequest', IDBRequest);
    vi.stubGlobal('IDBKeyRange', IDBKeyRange);
    vi.stubGlobal('indexedDB', new IDBFactory());
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  async function remoteFiles(
    adapter: IndexedDBFileSystemAdapter,
    projectId: string,
    orders: number[],
    status: WorkspaceFileSyncState['status'] = 'clean',
  ) {
    await establishGeneration(adapter, projectId);
    await adapter.applyRemoteMetadataSnapshot(
      projectId,
      orders.map((sortOrder, index) => ({
        node: {
          id: `file-${index}`,
          name: `File ${index}`,
          type: 'file' as const,
          docType: 'api' as const,
          parentId: null,
          path: `/File ${index}.api.json`,
          sortOrder,
          createdAt: 1,
          updatedAt: 1,
        },
        state: {
          fileId: `file-${index}`,
          docType: 'api' as const,
          remoteId: `draft-${index}`,
          status,
          localRevision: 3,
          remoteNodeRevision: '5',
          remoteContentRevision: '7',
          lastSyncedDigest: 'same-digest',
          lastPublishedDigest: 'same-digest',
          updatedAt: 1,
        },
      })),
    );
  }

  async function establishGeneration(adapter: IndexedDBFileSystemAdapter, projectId: string) {
    await adapter.putWorkspaceMeta(projectId, {
      key: 'workspace-sync:generation',
      value: '1',
      updatedAt: 1,
    });
  }

  it.each(['clean', 'pending'] as const)(
    'keeps cached bodies and queued work when a remote directory meets damaged %s type metadata',
    async (status) => {
      const projectId = `damaged-type-${status}`;
      const adapter = new IndexedDBFileSystemAdapter();
      const content = { id: 'draft', local: 'keep this exact saved body' };
      const node = await adapter.createFile(projectId, null, 'Draft', 'api', content, {
        id: 'draft',
      });
      const state: WorkspaceFileSyncState = {
        fileId: node.id,
        docType: 'api',
        remoteId: node.id,
        status,
        localRevision: 4,
        remoteNodeRevision: '1',
        remoteContentRevision: '1',
        updatedAt: 1,
      };
      await adapter.putFileSyncState(projectId, state);
      if (status === 'pending')
        await adapter.putOutboxRecord(projectId, {
          id: 'saved-operation',
          projectId,
          transactionId: 'transaction',
          aggregateIds: [node.id],
          state: 'pending',
          payload: { untouched: content },
          localRevisions: { [node.id]: 4 },
          attempts: 0,
          nextAttemptAt: 0,
          createdAt: 1,
          updatedAt: 1,
        });
      const queued = await adapter.listOutboxRecords(projectId);
      const db = await new Promise<IDBDatabase>((resolve, reject) => {
        const open = indexedDB.open(`shenbi-vfs-${projectId}`);
        open.onsuccess = () => resolve(open.result);
        open.onerror = () => reject(open.error);
      });
      try {
        await new Promise<void>((resolve, reject) => {
          const transaction = db.transaction(['fs_nodes', 'fs_sync_state'], 'readwrite');
          transaction.objectStore('fs_nodes').put({ ...node, docType: undefined });
          transaction.objectStore('fs_sync_state').put({ ...state, docType: undefined });
          transaction.oncomplete = () => resolve();
          transaction.onerror = () => reject(transaction.error);
        });
      } finally {
        db.close();
      }

      await adapter.applyRemoteMetadataSnapshot(projectId, [
        { node, state: { ...state, status: 'clean' } },
      ]);

      expect(await adapter.readFile(projectId, node.id)).toEqual(content);
      expect(await adapter.listOutboxRecords(projectId)).toEqual(queued);
      expect(await adapter.getNode(projectId, node.id)).toMatchObject({
        docType: status === 'clean' ? 'api' : undefined,
      });
      expect(await adapter.getFileSyncState(projectId, node.id)).toMatchObject({
        status,
        localRevision: 4,
      });
      adapter.dispose();
    },
  );

  it('tracks uncached file reordering as metadata without changing draft or publication baselines', async () => {
    const adapter = new IndexedDBFileSystemAdapter();
    await remoteFiles(adapter, 'sort-metadata', [0, 1000, 2000]);

    await adapter.move('sort-metadata', 'file-2', null, 'file-0', { trackSync: true });

    expect(await adapter.getNode('sort-metadata', 'file-2')).toMatchObject({ sortOrder: 500 });
    expect(await adapter.getFileSyncState('sort-metadata', 'file-2')).toMatchObject({
      status: 'pending',
      pendingChange: 'metadata',
      localRevision: 4,
      remoteContentRevision: '7',
      lastSyncedDigest: 'same-digest',
      lastPublishedDigest: 'same-digest',
    });
    expect(await adapter.getFileSyncState('sort-metadata', 'file-0')).toMatchObject({
      status: 'metadata-only',
      localRevision: 3,
    });
    expect(await adapter.getFileSyncState('sort-metadata', 'file-1')).toMatchObject({
      status: 'metadata-only',
      localRevision: 3,
    });
    expect((await adapter.getWorkspaceSnapshot('sort-metadata')).nodes).toEqual(
      expect.arrayContaining([expect.objectContaining({ id: 'file-2', contentCached: false })]),
    );
  });

  it('marks only changed siblings when equal sort orders require renormalization', async () => {
    const adapter = new IndexedDBFileSystemAdapter();
    await remoteFiles(adapter, 'sort-ties', [0, 0, 0, 0]);

    await adapter.move('sort-ties', 'file-3', null, 'file-0', { trackSync: true });

    const nodes = await adapter.listTree('sort-ties');
    expect(nodes.find((node) => node.id === 'file-0')).toMatchObject({
      sortOrder: 0,
      updatedAt: 1,
    });
    expect(nodes.find((node) => node.id === 'file-1')).toMatchObject({ sortOrder: 1000 });
    expect(nodes.find((node) => node.id === 'file-2')).toMatchObject({ sortOrder: 2000 });
    expect(nodes.find((node) => node.id === 'file-3')).toMatchObject({ sortOrder: 500 });
    expect(await adapter.getFileSyncState('sort-ties', 'file-0')).toMatchObject({
      status: 'metadata-only',
      localRevision: 3,
    });
    for (const id of ['file-1', 'file-2', 'file-3']) {
      expect(await adapter.getFileSyncState('sort-ties', id)).toMatchObject({
        status: 'pending',
        pendingChange: 'metadata',
        localRevision: 4,
      });
    }
  });

  it('does not dirty a no-op move or rename', async () => {
    const adapter = new IndexedDBFileSystemAdapter();
    await remoteFiles(adapter, 'sort-no-op', [0, 500, 1000]);
    const initial = await adapter.getFileSyncState('sort-no-op', 'file-1');
    await adapter.move('sort-no-op', 'file-1', null, 'file-0', { trackSync: true });
    await adapter.rename('sort-no-op', 'file-1', 'File 1', { trackSync: true });
    expect(await adapter.getFileSyncState('sort-no-op', 'file-1')).toMatchObject({
      status: 'metadata-only',
      localRevision: 3,
      updatedAt: initial?.updatedAt,
    });
    expect(await adapter.getNode('sort-no-op', 'file-1')).toMatchObject({ updatedAt: 1 });
  });

  it.each([
    ['pending', undefined, 'content'],
    ['pending', 'content', 'content'],
    ['pending', 'metadata', 'metadata'],
    ['syncing', undefined, 'content'],
    ['error', 'metadata', 'metadata'],
    ['metadata-only', undefined, 'metadata'],
    ['local-only', undefined, 'content'],
    ['conflict', undefined, 'content'],
    ['recovery', 'metadata', 'metadata'],
  ] as const)(
    'preserves %s/%s state semantics while sorting',
    async (status, pendingChange, expectedChange) => {
      const adapter = new IndexedDBFileSystemAdapter();
      await remoteFiles(adapter, 'sort-state', [0, 1000]);
      const initial = (await adapter.getFileSyncState('sort-state', 'file-1'))!;
      await adapter.putFileSyncState('sort-state', { ...initial, status, pendingChange });

      await adapter.move('sort-state', 'file-1', null, null, { trackSync: true });

      expect(await adapter.getFileSyncState('sort-state', 'file-1')).toMatchObject({
        status: status === 'conflict' || status === 'recovery' ? status : 'pending',
        pendingChange: expectedChange,
        localRevision: 4,
      });
    },
  );

  it('promotes metadata edits to content edits when a file is saved or renamed', async () => {
    const adapter = new IndexedDBFileSystemAdapter();
    await remoteFiles(adapter, 'sort-then-save', [0, 1000]);
    await adapter.move('sort-then-save', 'file-1', null, null, { trackSync: true });
    await adapter.writeFileAtomic('sort-then-save', 'file-1', { id: 'draft-1', name: 'new body' });
    expect(await adapter.getFileSyncState('sort-then-save', 'file-1')).toMatchObject({
      status: 'pending',
      pendingChange: 'content',
      localRevision: 5,
    });
    await adapter.rename('sort-then-save', 'file-0', 'Renamed API', { trackSync: true });
    expect(await adapter.getFileSyncState('sort-then-save', 'file-0')).toMatchObject({
      status: 'pending',
      pendingChange: 'content',
      localRevision: 4,
    });
  });

  it.each(['conflict', 'recovery'] as const)(
    'preserves %s protection when local content is saved',
    async (status) => {
      const adapter = new IndexedDBFileSystemAdapter();
      await remoteFiles(adapter, 'protected-save', [0]);
      const initial = (await adapter.getFileSyncState('protected-save', 'file-0'))!;
      await adapter.putFileSyncState('protected-save', {
        ...initial,
        status,
        pendingChange: 'metadata',
      });
      await adapter.writeFileAtomic('protected-save', 'file-0', { name: 'retained local edit' });
      expect(await adapter.getFileSyncState('protected-save', 'file-0')).toMatchObject({
        status,
        pendingChange: 'content',
        localRevision: 4,
      });
    },
  );

  it('updates descendant paths without dirtying their content when moving or renaming directories', async () => {
    const adapter = new IndexedDBFileSystemAdapter();
    const projectId = 'directory-metadata';
    const source = await adapter.createDirectory(projectId, null, 'Source', { id: 'source' });
    const target = await adapter.createDirectory(projectId, null, 'Target', { id: 'target' });
    const child = await adapter.createFile(
      projectId,
      source.id,
      'Child',
      'page',
      { id: 'child' },
      { id: 'child' },
    );
    for (const node of [source, child]) {
      await adapter.putFileSyncState(projectId, {
        fileId: node.id,
        status: 'clean',
        localRevision: 2,
        updatedAt: 1,
      });
    }
    await adapter.move(projectId, source.id, target.id, undefined, { trackSync: true });
    await adapter.rename(projectId, source.id, 'Renamed', { trackSync: true });
    expect(await adapter.getNode(projectId, child.id)).toMatchObject({
      path: '/Target/Renamed/Child.page.json',
    });
    expect(await adapter.getFileSyncState(projectId, child.id)).toMatchObject({
      status: 'clean',
      localRevision: 2,
    });
    expect(await adapter.getFileSyncState(projectId, source.id)).toMatchObject({
      status: 'pending',
      pendingChange: 'metadata',
      localRevision: 4,
    });
  });

  it('serializes concurrent reorder and rename without stale tree snapshots', async () => {
    const first = new IndexedDBFileSystemAdapter();
    const second = new IndexedDBFileSystemAdapter();
    await remoteFiles(first, 'sort-concurrent', [0, 0, 0]);
    await second.initialize('sort-concurrent');
    const snapshotSpy = vi.spyOn(first, 'listTree');
    await Promise.all([
      first.move('sort-concurrent', 'file-2', null, 'file-0', { trackSync: true }),
      second.rename('sort-concurrent', 'file-1', 'Concurrent rename', { trackSync: true }),
    ]);
    expect(snapshotSpy).not.toHaveBeenCalled();
    expect(await first.getNode('sort-concurrent', 'file-1')).toMatchObject({
      name: 'Concurrent rename',
      path: '/Concurrent rename.api.json',
      sortOrder: 1000,
    });
    expect(await first.getFileSyncState('sort-concurrent', 'file-1')).toMatchObject({
      status: 'pending',
      pendingChange: 'content',
      localRevision: 5,
    });
  });

  it('hydrates uncached content during metadata edits without clearing or overwriting a newer move', async () => {
    const adapter = new IndexedDBFileSystemAdapter();
    await remoteFiles(adapter, 'sort-hydrate', [0, 1000, 2000]);
    const beforeRequest = (await adapter.getFileSyncState('sort-hydrate', 'file-2'))!;
    await adapter.move('sort-hydrate', 'file-2', null, 'file-0', { trackSync: true });
    const moved = (await adapter.getNode('sort-hydrate', 'file-2'))!;
    const current = (await adapter.getFileSyncState('sort-hydrate', 'file-2'))!;
    // A metadata receipt can advance the node base without changing the body.
    await adapter.putFileSyncState('sort-hydrate', { ...current, remoteNodeRevision: '6' });
    const downloaded = await adapter.writeRemoteFileAtomic(
      'sort-hydrate',
      'file-2',
      { id: 'draft-2', name: 'Server name', nodes: [] },
      beforeRequest,
      '1',
    );
    expect(downloaded.localRevision).toBe(4);
    expect(downloaded.node).toMatchObject({
      name: moved.name,
      path: moved.path,
      parentId: moved.parentId,
      sortOrder: 500,
    });
    expect(await adapter.getFileSyncState('sort-hydrate', 'file-2')).toMatchObject({
      status: 'pending',
      pendingChange: 'metadata',
      localRevision: 4,
      remoteNodeRevision: '6',
      remoteContentRevision: '7',
      lastSyncedDigest: 'same-digest',
      lastPublishedDigest: 'same-digest',
    });
    expect(await adapter.readFile('sort-hydrate', 'file-2')).toEqual({
      id: 'draft-2',
      name: 'Server name',
      nodes: [],
    });
  });

  it.each(['pending', 'syncing', 'error'] as const)(
    'hydrates %s metadata edits while preserving their status',
    async (status) => {
      const adapter = new IndexedDBFileSystemAdapter();
      await remoteFiles(adapter, 'sort-hydrate-status', [0, 1000]);
      await adapter.move('sort-hydrate-status', 'file-1', null, null, { trackSync: true });
      const state = {
        ...(await adapter.getFileSyncState('sort-hydrate-status', 'file-1'))!,
        status,
      };
      await adapter.putFileSyncState('sort-hydrate-status', state);
      await adapter.writeRemoteFileAtomic(
        'sort-hydrate-status',
        'file-1',
        { id: 'draft-1' },
        state,
        '1',
      );
      expect(await adapter.getFileSyncState('sort-hydrate-status', 'file-1')).toMatchObject({
        status,
        pendingChange: 'metadata',
        localRevision: 4,
      });
    },
  );

  it.each(['conflict', 'recovery'] as const)(
    'rejects hydration of protected %s metadata edits',
    async (status) => {
      const adapter = new IndexedDBFileSystemAdapter();
      await remoteFiles(adapter, 'sort-hydrate-protected', [0, 1000]);
      await adapter.move('sort-hydrate-protected', 'file-1', null, null, { trackSync: true });
      const state = {
        ...(await adapter.getFileSyncState('sort-hydrate-protected', 'file-1'))!,
        status,
      };
      await adapter.putFileSyncState('sort-hydrate-protected', state);
      await expect(
        adapter.writeRemoteFileAtomic(
          'sort-hydrate-protected',
          'file-1',
          { id: 'draft-1' },
          state,
          '1',
        ),
      ).rejects.toThrow('Local file changed while remote content was loading');
      expect(await adapter.getFileSyncState('sort-hydrate-protected', 'file-1')).toMatchObject({
        status,
        pendingChange: 'metadata',
      });
    },
  );

  it('rejects hydration after metadata edits when the remote content revision has changed', async () => {
    const adapter = new IndexedDBFileSystemAdapter();
    await remoteFiles(adapter, 'sort-hydrate-version', [0, 1000]);
    await adapter.move('sort-hydrate-version', 'file-1', null, null, { trackSync: true });
    const state = (await adapter.getFileSyncState('sort-hydrate-version', 'file-1'))!;
    await adapter.putFileSyncState('sort-hydrate-version', {
      ...state,
      remoteContentRevision: '8',
    });
    await expect(
      adapter.writeRemoteFileAtomic(
        'sort-hydrate-version',
        'file-1',
        { id: 'draft-1' },
        state,
        '1',
      ),
    ).rejects.toThrow('Local file changed while remote content was loading');
    expect(
      (await adapter.getWorkspaceSnapshot('sort-hydrate-version')).nodes.find(
        (node) => node.id === 'file-1',
      ),
    ).toMatchObject({ contentCached: false, sortOrder: -1000 });
  });

  it('creates directories with a requested stable id and rejects duplicate ids', async () => {
    const adapter = new IndexedDBFileSystemAdapter();
    const created = await adapter.createDirectory('project-stable-dir', null, '共享目录', {
      id: 'dir-stable',
    });

    expect(created).toEqual(
      expect.objectContaining({
        id: 'dir-stable',
        name: '共享目录',
        type: 'directory',
      }),
    );
    await expect(
      adapter.createDirectory('project-stable-dir', null, '重复目录', { id: 'dir-stable' }),
    ).rejects.toMatchObject({
      code: 'AGENT_WRITE_CONFLICT',
      message: 'Directory id already exists: dir-stable',
    });
    await expect(adapter.listTree('project-stable-dir')).resolves.toEqual([
      expect.objectContaining({ id: 'dir-stable', name: '共享目录' }),
    ]);
  });

  it('atomically rejects concurrent case-insensitive directory creation at the same path', async () => {
    const firstAdapter = new IndexedDBFileSystemAdapter();
    const secondAdapter = new IndexedDBFileSystemAdapter();
    expect(firstAdapter.capabilities.atomicCreateDirectoryCas).toBe(true);

    const results = await Promise.allSettled([
      firstAdapter.createDirectory('project-directory-path-cas', null, 'Meetings', {
        id: 'directory-a',
        expectedPathAbsent: true,
      }),
      secondAdapter.createDirectory('project-directory-path-cas', null, 'Meetings', {
        id: 'directory-b',
        expectedPathAbsent: true,
      }),
    ]);

    expect(results.filter((result) => result.status === 'fulfilled')).toHaveLength(1);
    const rejected = results.find(
      (result): result is PromiseRejectedResult => result.status === 'rejected',
    );
    expect(rejected?.reason).toMatchObject({ code: 'AGENT_WRITE_CONFLICT' });
    await expect(
      secondAdapter.createDirectory('project-directory-path-cas', null, 'MEETINGS', {
        id: 'directory-c',
        expectedPathAbsent: true,
      }),
    ).rejects.toMatchObject({ code: 'AGENT_WRITE_CONFLICT' });
    await expect(firstAdapter.listTree('project-directory-path-cas')).resolves.toHaveLength(1);
  });

  it('atomically rejects concurrent file creation at the same workspace path', async () => {
    const firstAdapter = new IndexedDBFileSystemAdapter();
    const secondAdapter = new IndexedDBFileSystemAdapter();
    const results = await Promise.allSettled([
      firstAdapter.createFile(
        'project-create-path-cas',
        null,
        '同名页面',
        'page',
        { id: 'create-a' },
        { id: 'create-a', expectedPathAbsent: true },
      ),
      secondAdapter.createFile(
        'project-create-path-cas',
        null,
        '同名页面',
        'page',
        { id: 'create-b' },
        { id: 'create-b', expectedPathAbsent: true },
      ),
    ]);

    expect(results.filter((result) => result.status === 'fulfilled')).toHaveLength(1);
    expect(results.filter((result) => result.status === 'rejected')).toHaveLength(1);
    const rejected = results.find(
      (result): result is PromiseRejectedResult => result.status === 'rejected',
    );
    expect(rejected?.reason).toMatchObject({ code: 'AGENT_WRITE_CONFLICT' });
    await expect(firstAdapter.listTree('project-create-path-cas')).resolves.toEqual([
      expect.objectContaining({ path: '/同名页面.page.json' }),
    ]);
  });

  it('recursively copies nodes and rewrites copied JSON file identity fields', async () => {
    const adapter = new IndexedDBFileSystemAdapter();
    const dir = await adapter.createDirectory('project-copy', null, '流程目录', { id: 'dir-1' });
    const content = {
      id: 'flow-1',
      name: '审批流程',
      type: 'workflow-flow',
      attrs: {
        flowCode: 'flow-1',
        flowName: '审批流程',
        businessReference: 'flow-1',
      },
      nodes: [
        {
          id: 'child',
          type: 'child',
          x: 0,
          y: 0,
          properties: { subFlowCode: 'child-target', powerExp: "value == 'flow-1'" },
        },
      ],
      edges: [],
    };
    const original = structuredClone(content);
    const source = await adapter.createFile('project-copy', dir.id, '审批流程', 'flow', content, {
      id: 'flow-1',
    });

    const result = await adapter.copy('project-copy', dir.id, null);
    const copiedFile = result.nodes.find((node) => node.type === 'file' && node.id !== source.id);

    expect(result.root.name).toBe('流程目录 副本');
    expect(copiedFile).toEqual(
      expect.objectContaining({
        name: '审批流程',
        parentId: result.root.id,
        path: `/流程目录 副本/审批流程.flow.json`,
      }),
    );

    const copiedContent = await adapter.readFile('project-copy', copiedFile!.id);
    expect(copiedContent).toEqual(
      expect.objectContaining({
        id: copiedFile!.id,
        name: '审批流程',
        attrs: expect.objectContaining({
          flowCode: copiedFile!.id,
          flowName: '审批流程',
          businessReference: 'flow-1',
        }),
        nodes: original.nodes,
      }),
    );
    expect(assertWorkflowFlowSaveIntent(copiedContent)).toMatchObject({
      id: copiedFile!.id,
      attrs: { flowCode: copiedFile!.id },
    });
    expect(await adapter.readFile('project-copy', source.id)).toEqual(original);
    expect(content).toEqual(original);
  });

  it.each(['node', 'project'] as const)(
    'copies a published %s with fresh identity and no inherited sync metadata',
    async (kind) => {
      const adapter = new IndexedDBFileSystemAdapter();
      const projectId = 'copy-published';
      await adapter.applyRemoteMetadataSnapshot(projectId, [
        {
          node: {
            id: 'source-node',
            remoteId: 'published-artifact',
            name: 'Published API',
            type: 'file',
            docType: 'api',
            parentId: null,
            path: '/Published API.api.json',
            createdAt: 1,
            updatedAt: 1,
            apiTaskType: 'P',
            remoteNodeRevision: '5',
            remoteContentRevision: '7',
            localRevision: 3,
            syncStatus: 'clean',
            contentCached: true,
          },
          state: {
            fileId: 'source-node',
            remoteId: 'published-artifact',
            docType: 'api',
            status: 'clean',
            localRevision: 3,
            remoteNodeRevision: '5',
            remoteContentRevision: '7',
            lastSyncedDigest: 'published-digest',
            lastPublishedDigest: 'published-digest',
            updatedAt: 1,
          },
        },
      ]);
      const sourceState = (await adapter.getFileSyncState(projectId, 'source-node'))!;
      await establishGeneration(adapter, projectId);
      await adapter.writeRemoteFileAtomic(
        projectId,
        'source-node',
        {
          id: 'published-artifact',
          name: 'Published API',
          taskType: 'P',
          nodes: [],
        },
        sourceState,
        '1',
      );
      const copiedProjectId = kind === 'project' ? 'copied-project' : projectId;
      let copiedRoot;
      if (kind === 'project') {
        await adapter.copyProject(projectId, copiedProjectId);
        const copiedId = (await adapter.listTree(copiedProjectId))[0]!.id;
        copiedRoot = (await adapter.getNode(copiedProjectId, copiedId))!;
      } else {
        copiedRoot = (await adapter.copy(projectId, 'source-node', null)).root;
      }
      expect(copiedRoot.id).not.toBe('source-node');
      for (const node of [copiedRoot, (await adapter.getNode(copiedProjectId, copiedRoot.id))!]) {
        for (const field of [
          'remoteId',
          'remoteNodeRevision',
          'remoteContentRevision',
          'localRevision',
          'syncStatus',
          'contentCached',
        ] as const) {
          expect(node[field]).toBeUndefined();
        }
        expect(node.apiTaskType).toBe('P');
      }
      expect(await adapter.getFileSyncState(copiedProjectId, copiedRoot.id)).toBeUndefined();
      if (kind === 'node') {
        expect(await adapter.readFile(projectId, copiedRoot.id)).toMatchObject({
          id: copiedRoot.id,
        });
      }
      expect(await adapter.getNode(projectId, 'source-node')).toMatchObject({
        remoteId: 'published-artifact',
      });
      expect(await adapter.getFileSyncState(projectId, 'source-node')).toMatchObject({
        status: 'clean',
        lastPublishedDigest: 'published-digest',
      });
    },
  );

  it('applies a metadata-only remote snapshot and downloads content independently', async () => {
    const adapter = new IndexedDBFileSystemAdapter();
    const now = Date.now();
    const result = await adapter.applyRemoteMetadataSnapshot('project-remote', [
      {
        node: {
          id: 'remote-page',
          name: '远端页面',
          type: 'file',
          docType: 'page',
          parentId: null,
          path: '/远端页面.page.json',
          createdAt: now,
          updatedAt: now,
        },
        state: {
          fileId: 'remote-page',
          docType: 'page',
          remoteId: 'draft-page',
          status: 'clean',
          localRevision: 0,
          remoteNodeRevision: '7',
          remoteContentRevision: '7',
          updatedAt: now,
        },
      },
    ]);

    expect(result.snapshot.nodes).toEqual([
      expect.objectContaining({
        id: 'remote-page',
        syncStatus: 'metadata-only',
        contentCached: false,
      }),
    ]);
    await expect(adapter.readFile('project-remote', 'remote-page')).rejects.toThrow(
      'File content not found',
    );

    await establishGeneration(adapter, 'project-remote');
    await adapter.writeRemoteFileAtomic(
      'project-remote',
      'remote-page',
      { id: 'remote-page', title: '可搜索内容' },
      {
        fileId: 'remote-page',
        docType: 'page',
        remoteId: 'draft-page',
        status: 'metadata-only',
        localRevision: 0,
        remoteNodeRevision: '7',
        remoteContentRevision: '7',
        updatedAt: now,
      },
      '1',
    );
    await expect(
      adapter.searchWorkspace('project-remote', { kind: 'text', query: '可搜索内容' }),
    ).resolves.toEqual({
      matches: [
        expect.objectContaining({
          fileId: 'remote-page',
          path: '/远端页面.page.json',
        }),
      ],
      complete: true,
      searchedFileCount: 1,
    });
  });

  it('invalidates a legacy cached file when the first V2 snapshot provides a content revision', async () => {
    const adapter = new IndexedDBFileSystemAdapter();
    const now = Date.now();
    await adapter.createFile(
      'project-v1-cache-migration',
      null,
      '旧缓存页面',
      'page',
      { id: 'legacy-cache-page', title: '旧内容' },
      { id: 'legacy-cache-page' },
    );
    await adapter.putFileSyncState('project-v1-cache-migration', {
      fileId: 'legacy-cache-page',
      docType: 'page',
      remoteId: 'legacy-cache-draft',
      status: 'clean',
      localRevision: 0,
      updatedAt: now,
    });

    const result = await adapter.applyRemoteMetadataSnapshot(
      'project-v1-cache-migration',
      [
        {
          node: {
            id: 'legacy-cache-page',
            name: '旧缓存页面',
            type: 'file',
            docType: 'page',
            parentId: null,
            path: '/旧缓存页面.page.json',
            createdAt: now,
            updatedAt: now,
          },
          state: {
            fileId: 'legacy-cache-page',
            docType: 'page',
            remoteId: 'legacy-cache-draft',
            status: 'clean',
            localRevision: 0,
            remoteNodeRevision: '9',
            remoteContentRevision: '9',
            updatedAt: now,
          },
        },
      ],
      [],
      { invalidateUntrackedContent: true, revision: '9' },
    );

    expect(result.invalidatedContentFileIds).toEqual(['legacy-cache-page']);
    expect(result.snapshot.nodes).toEqual([
      expect.objectContaining({
        id: 'legacy-cache-page',
        contentCached: false,
        syncStatus: 'metadata-only',
      }),
    ]);
    await expect(
      adapter.readFile('project-v1-cache-migration', 'legacy-cache-page'),
    ).rejects.toThrow('File content not found');
  });

  it('updates a pending child path after a clean remote parent rename without replacing content', async () => {
    const adapter = new IndexedDBFileSystemAdapter();
    const now = Date.now();
    const directoryState = (revision: string) => ({
      fileId: 'remote-directory',
      status: 'clean' as const,
      localRevision: 0,
      remoteNodeRevision: revision,
      updatedAt: now,
    });
    const childState = {
      fileId: 'pending-child',
      docType: 'page' as const,
      remoteId: 'pending-child-draft',
      status: 'clean' as const,
      localRevision: 0,
      remoteNodeRevision: '1',
      remoteContentRevision: '1',
      updatedAt: now,
    };
    await adapter.applyRemoteMetadataSnapshot(
      'project-parent-rename',
      [
        {
          node: {
            id: 'remote-directory',
            name: '旧目录',
            type: 'directory',
            parentId: null,
            path: '/旧目录',
            createdAt: now,
            updatedAt: now,
          },
          state: directoryState('1'),
        },
        {
          node: {
            id: 'pending-child',
            name: '子页面',
            type: 'file',
            docType: 'page',
            parentId: 'remote-directory',
            path: '/旧目录/子页面.page.json',
            createdAt: now,
            updatedAt: now,
          },
          state: childState,
        },
      ],
      [],
      { revision: '1' },
    );
    await establishGeneration(adapter, 'project-parent-rename');
    await adapter.writeRemoteFileAtomic(
      'project-parent-rename',
      'pending-child',
      { id: 'pending-child', title: '远端初始内容' },
      childState,
      '1',
    );
    await adapter.writeFileAtomic('project-parent-rename', 'pending-child', {
      id: 'pending-child',
      title: '本地待同步内容',
    });

    const result = await adapter.applyRemoteMetadataSnapshot(
      'project-parent-rename',
      [
        {
          node: {
            id: 'remote-directory',
            name: '新目录',
            type: 'directory',
            parentId: null,
            path: '/新目录',
            createdAt: now,
            updatedAt: now + 1,
          },
          state: directoryState('2'),
        },
        {
          node: {
            id: 'pending-child',
            name: '子页面',
            type: 'file',
            docType: 'page',
            parentId: 'remote-directory',
            path: '/新目录/子页面.page.json',
            createdAt: now,
            updatedAt: now,
          },
          state: childState,
        },
      ],
      [],
      { revision: '2' },
    );

    expect(result.conflictedFileIds).toEqual([]);
    expect(result.snapshot.nodes).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ id: 'remote-directory', path: '/新目录' }),
        expect.objectContaining({
          id: 'pending-child',
          path: '/新目录/子页面.page.json',
          syncStatus: 'pending',
        }),
      ]),
    );
    await expect(adapter.readFile('project-parent-rename', 'pending-child')).resolves.toEqual({
      id: 'pending-child',
      title: '本地待同步内容',
    });
  });

  it('keeps local path conflicts and rejects remote descendants whose parent was skipped', async () => {
    const adapter = new IndexedDBFileSystemAdapter();
    const now = Date.now();
    await adapter.createDirectory('project-conflict', null, '同名目录', { id: 'local-dir' });

    const result = await adapter.applyRemoteMetadataSnapshot('project-conflict', [
      {
        node: {
          id: 'remote-dir',
          name: '同名目录',
          type: 'directory',
          parentId: null,
          path: '/同名目录',
          createdAt: now,
          updatedAt: now,
        },
        state: {
          fileId: 'remote-dir',
          status: 'clean',
          localRevision: 0,
          remoteNodeRevision: '2',
          updatedAt: now,
        },
      },
      {
        node: {
          id: 'remote-child',
          name: '子页面',
          type: 'file',
          docType: 'page',
          parentId: 'remote-dir',
          path: '/同名目录/子页面.page.json',
          createdAt: now,
          updatedAt: now,
        },
        state: {
          fileId: 'remote-child',
          docType: 'page',
          remoteId: 'remote-child',
          status: 'clean',
          localRevision: 0,
          remoteNodeRevision: '2',
          remoteContentRevision: '2',
          updatedAt: now,
        },
      },
    ]);

    expect(result.conflictedFileIds).toEqual(
      expect.arrayContaining(['remote-dir', 'remote-child']),
    );
    expect(result.pathConflicts).toContainEqual({
      remoteFileId: 'remote-dir',
      localFileId: 'local-dir',
    });
    expect(result.snapshot.nodes.map((node) => node.id)).toEqual(['local-dir']);
    await expect(adapter.getFileSyncState('project-conflict', 'local-dir')).resolves.toEqual(
      expect.objectContaining({ status: 'conflict', localRevision: 1 }),
    );
  });

  it('persists local revisions and outbox records in the same project cache', async () => {
    const adapter = new IndexedDBFileSystemAdapter();
    const node = await adapter.createFile(
      'project-outbox',
      null,
      '本地页面',
      'page',
      { id: 'local-page' },
      { id: 'local-page' },
    );
    await adapter.putFileSyncState('project-outbox', {
      fileId: node.id,
      docType: 'page',
      remoteId: node.id,
      status: 'clean',
      localRevision: 3,
      updatedAt: Date.now(),
    });
    const written = await adapter.writeFileAtomic('project-outbox', node.id, {
      id: node.id,
      title: '本地修改',
    });
    expect(written.localRevision).toBe(4);
    await expect(adapter.getFileSyncState('project-outbox', node.id)).resolves.toEqual(
      expect.objectContaining({ status: 'pending', localRevision: 4 }),
    );

    await adapter.putOutboxRecord('project-outbox', {
      id: 'operation-1',
      projectId: 'project-outbox',
      transactionId: 'transaction-1',
      aggregateIds: [node.id],
      state: 'pending',
      payload: { operationId: 'operation-1' },
      localRevisions: { [node.id]: 4 },
      attempts: 0,
      nextAttemptAt: 0,
      createdAt: 1,
      updatedAt: 1,
    });
    await expect(adapter.listOutboxRecords('project-outbox')).resolves.toEqual([
      expect.objectContaining({ id: 'operation-1', aggregateIds: [node.id] }),
    ]);
  });

  it('atomically rejects a stale local revision without overwriting newer content', async () => {
    const adapter = new IndexedDBFileSystemAdapter();
    const node = await adapter.createFile(
      'project-agent-write-cas',
      null,
      '并发页面',
      'page',
      { id: 'agent-cas-page', title: '初始内容' },
      { id: 'agent-cas-page' },
    );
    const initial = await adapter.readFileVersioned('project-agent-write-cas', node.id);
    const firstWrite = await adapter.writeFileAtomic(
      'project-agent-write-cas',
      node.id,
      { id: node.id, title: 'Agent A 内容' },
      { expectedLocalRevision: initial.localRevision },
    );

    await expect(
      adapter.writeFileAtomic(
        'project-agent-write-cas',
        node.id,
        { id: node.id, title: 'Agent B 过期内容' },
        { expectedLocalRevision: initial.localRevision },
      ),
    ).rejects.toMatchObject({ code: 'AGENT_WRITE_CONFLICT' });
    await expect(adapter.readFile('project-agent-write-cas', node.id)).resolves.toEqual({
      id: node.id,
      title: 'Agent A 内容',
    });
    await expect(
      adapter.readFileVersioned('project-agent-write-cas', node.id),
    ).resolves.toMatchObject({ localRevision: firstWrite.localRevision });
  });

  it('supports CAS for local-only files without adding them to workspace sync', async () => {
    const adapter = new IndexedDBFileSystemAdapter();
    const node = await adapter.createFile(
      'project-local-only-cas',
      null,
      'AGENTS',
      'requirement',
      'initial',
      { id: 'local-agents-file' },
    );
    const before = await adapter.readFileVersioned('project-local-only-cas', node.id);
    const written = await adapter.writeFileAtomic('project-local-only-cas', node.id, 'updated', {
      expectedLocalRevision: before.localRevision,
      trackSync: false,
    });

    expect(written.localRevision).toBe(written.node.updatedAt);
    await expect(adapter.readFile('project-local-only-cas', node.id)).resolves.toBe('updated');
    await expect(
      adapter.getFileSyncState('project-local-only-cas', node.id),
    ).resolves.toBeUndefined();
  });

  it('isolates the same project id by tenant and user scope', async () => {
    const tenantA = new IndexedDBFileSystemAdapter({ scopeKey: 'tenant:a|user:one' });
    const tenantB = new IndexedDBFileSystemAdapter({ scopeKey: 'tenant:b|user:one' });

    await tenantA.createFile(
      'shared-project',
      null,
      '租户 A 页面',
      'page',
      { id: 'tenant-a-page' },
      { id: 'tenant-a-page' },
    );
    await tenantB.createFile(
      'shared-project',
      null,
      '租户 B 页面',
      'page',
      { id: 'tenant-b-page' },
      { id: 'tenant-b-page' },
    );

    await expect(tenantA.listTree('shared-project')).resolves.toEqual([
      expect.objectContaining({ id: 'tenant-a-page' }),
    ]);
    await expect(tenantB.listTree('shared-project')).resolves.toEqual([
      expect.objectContaining({ id: 'tenant-b-page' }),
    ]);
    await expect(tenantA.getNode('shared-project', 'tenant-b-page')).resolves.toBeUndefined();
    await expect(tenantB.getNode('shared-project', 'tenant-a-page')).resolves.toBeUndefined();

    tenantA.dispose();
    tenantB.dispose();
  });

  it('migrates a legacy unscoped cache to only the first claimed scope', async () => {
    const legacy = new IndexedDBFileSystemAdapter();
    await legacy.createFile(
      'project-legacy-migration',
      null,
      '旧缓存页面',
      'page',
      { id: 'legacy-page' },
      { id: 'legacy-page' },
    );
    legacy.dispose();

    const claimed = new IndexedDBFileSystemAdapter({ scopeKey: 'tenant:owner|user:one' });
    const other = new IndexedDBFileSystemAdapter({ scopeKey: 'tenant:other|user:one' });
    await claimed.initialize('project-legacy-migration');
    await other.initialize('project-legacy-migration');

    await expect(claimed.listTree('project-legacy-migration')).resolves.toEqual([
      expect.objectContaining({ id: 'legacy-page' }),
    ]);
    await expect(other.listTree('project-legacy-migration')).resolves.toEqual([]);

    claimed.dispose();
    other.dispose();
  });

  it('does not resurrect legacy files after the scoped workspace is deliberately emptied', async () => {
    const projectId = 'project-legacy-empty-after-migration';
    const scopeKey = 'tenant:owner|user:empty-after-migration';
    const legacy = new IndexedDBFileSystemAdapter();
    await legacy.createFile(
      projectId,
      null,
      '只迁移一次',
      'page',
      { id: 'legacy-once-page' },
      { id: 'legacy-once-page' },
    );
    legacy.dispose();

    const firstScoped = new IndexedDBFileSystemAdapter({ scopeKey });
    await firstScoped.initialize(projectId);
    await expect(firstScoped.listTree(projectId)).resolves.toEqual([
      expect.objectContaining({ id: 'legacy-once-page' }),
    ]);
    await firstScoped.deleteNodes(projectId, ['legacy-once-page']);
    firstScoped.dispose();

    const reopenedScoped = new IndexedDBFileSystemAdapter({ scopeKey });
    await reopenedScoped.initialize(projectId);
    await expect(reopenedScoped.listTree(projectId)).resolves.toEqual([]);
    reopenedScoped.dispose();
  });

  it('rejects a delayed remote content write after a local edit and preserves local content', async () => {
    const adapter = new IndexedDBFileSystemAdapter();
    const now = Date.now();
    const remoteState = {
      fileId: 'race-page',
      docType: 'page' as const,
      remoteId: 'race-draft',
      status: 'metadata-only' as const,
      localRevision: 0,
      remoteNodeRevision: '4',
      remoteContentRevision: '4',
      updatedAt: now,
    };
    await adapter.applyRemoteMetadataSnapshot('project-content-race', [
      {
        node: {
          id: 'race-page',
          name: '竞态页面',
          type: 'file',
          docType: 'page',
          parentId: null,
          path: '/竞态页面.page.json',
          createdAt: now,
          updatedAt: now,
        },
        state: remoteState,
      },
    ]);
    await adapter.writeFileAtomic('project-content-race', 'race-page', {
      id: 'race-page',
      title: '本地编辑',
    });
    await establishGeneration(adapter, 'project-content-race');

    await expect(
      adapter.writeRemoteFileAtomic(
        'project-content-race',
        'race-page',
        { id: 'race-page', title: '延迟到达的远端内容' },
        remoteState,
        '1',
      ),
    ).rejects.toThrow('Local file changed while remote content was loading');
    await expect(adapter.readFile('project-content-race', 'race-page')).resolves.toEqual({
      id: 'race-page',
      title: '本地编辑',
    });
    await expect(adapter.getFileSyncState('project-content-race', 'race-page')).resolves.toEqual(
      expect.objectContaining({ status: 'pending', localRevision: 1 }),
    );
  });

  it('rejects a snapshot whose expected local revision is stale without partial metadata writes', async () => {
    const adapter = new IndexedDBFileSystemAdapter();
    const now = Date.now();
    const entry = (name: string, revision: string) => ({
      node: {
        id: 'revision-page',
        name,
        type: 'file' as const,
        docType: 'page' as const,
        parentId: null,
        path: `/${name}.page.json`,
        createdAt: now,
        updatedAt: now,
      },
      state: {
        fileId: 'revision-page',
        docType: 'page' as const,
        remoteId: 'revision-draft',
        status: 'clean' as const,
        localRevision: 0,
        remoteNodeRevision: revision,
        remoteContentRevision: revision,
        updatedAt: now,
      },
    });

    await adapter.applyRemoteMetadataSnapshot('project-revision-cas', [entry('版本五', '5')], [], {
      revision: '5',
      expectedRevision: '0',
    });
    const stale = await adapter.applyRemoteMetadataSnapshot(
      'project-revision-cas',
      [entry('错误覆盖', '6')],
      [],
      { revision: '6', expectedRevision: '4' },
    );

    expect(stale.applied).toBe(false);
    expect(stale.revision).toBe('5');
    await expect(adapter.listTree('project-revision-cas')).resolves.toEqual([
      expect.objectContaining({ id: 'revision-page', name: '版本五' }),
    ]);
    await expect(
      adapter.getWorkspaceMeta('project-revision-cas', 'workspace-sync:revision'),
    ).resolves.toBe('5');
  });

  it('deletes a mixed directory subtree in one batch while reporting missing ids', async () => {
    const adapter = new IndexedDBFileSystemAdapter();
    const directory = await adapter.createDirectory('project-batch-delete', null, '目录', {
      id: 'batch-dir',
    });
    await adapter.createFile(
      'project-batch-delete',
      directory.id,
      '子页面',
      'page',
      { id: 'batch-child' },
      { id: 'batch-child' },
    );
    await adapter.createFile(
      'project-batch-delete',
      null,
      '根页面',
      'page',
      { id: 'batch-root' },
      { id: 'batch-root' },
    );

    const result = await adapter.deleteNodes('project-batch-delete', [
      directory.id,
      'batch-root',
      'missing-node',
    ]);

    expect(result.deletedNodeIds).toEqual(
      expect.arrayContaining(['batch-dir', 'batch-child', 'batch-root']),
    );
    expect(result.failures).toEqual([
      { nodeId: 'missing-node', message: 'Node not found: missing-node' },
    ]);
    await expect(adapter.listTree('project-batch-delete')).resolves.toEqual([]);
    await expect(adapter.readFile('project-batch-delete', 'batch-child')).rejects.toThrow(
      'File content not found',
    );
  });

  it('preserves pending delete state when a remote snapshot still contains the deleted node', async () => {
    const adapter = new IndexedDBFileSystemAdapter();
    const now = Date.now();
    const remoteEntry = (revision: string) => ({
      node: {
        id: 'pending-delete-page',
        name: '待删除页面',
        type: 'file' as const,
        docType: 'page' as const,
        parentId: null,
        path: '/待删除页面.page.json',
        createdAt: now,
        updatedAt: now,
      },
      state: {
        fileId: 'pending-delete-page',
        docType: 'page' as const,
        remoteId: 'pending-delete-draft',
        status: 'clean' as const,
        localRevision: 0,
        remoteNodeRevision: revision,
        remoteContentRevision: revision,
        updatedAt: now,
      },
    });
    await adapter.applyRemoteMetadataSnapshot('project-pending-delete', [remoteEntry('1')], [], {
      revision: '1',
    });
    await adapter.deleteFile('project-pending-delete', 'pending-delete-page');
    await adapter.putFileSyncState('project-pending-delete', {
      ...remoteEntry('1').state,
      status: 'pending',
      localRevision: 1,
    });

    const result = await adapter.applyRemoteMetadataSnapshot(
      'project-pending-delete',
      [remoteEntry('2')],
      [],
      { revision: '2', expectedRevision: '1' },
    );

    expect(result.applied).toBe(true);
    await expect(
      adapter.getNode('project-pending-delete', 'pending-delete-page'),
    ).resolves.toBeUndefined();
    await expect(
      adapter.getFileSyncState('project-pending-delete', 'pending-delete-page'),
    ).resolves.toEqual(expect.objectContaining({ status: 'pending', localRevision: 1 }));
  });

  it('compacts sync digests in resumable batches without changing pending state', async () => {
    const projectId = 'digest-resume';
    const old = new IndexedDBFileSystemAdapter();
    for (let i = 0; i < 250; i++) {
      await old.putFileSyncState(projectId, {
        fileId: String(i).padStart(5, '0'),
        status: 'pending',
        localRevision: 7,
        updatedAt: 42,
        lastSyncedDigest: '{"old":true}',
        lastPublishedDigest: '{"old":false}',
      });
    }
    old.dispose();
    let calls = 0;
    const interrupted = new IndexedDBFileSystemAdapter({
      syncDigestMigration: {
        version: 'test-v1',
        normalize: (value) => {
          if (++calls === 299) throw new Error('migration interrupted');
          return value?.startsWith('{') ? `hashed:${value}` : value;
        },
      },
    });
    await expect(interrupted.initialize(projectId)).rejects.toThrow('migration interrupted');
    interrupted.dispose();
    calls = 0;
    const resumed = new IndexedDBFileSystemAdapter({
      syncDigestMigration: {
        version: 'test-v1',
        normalize: (value) => {
          calls++;
          return value?.startsWith('{') ? `hashed:${value}` : value;
        },
      },
    });
    await resumed.initialize(projectId);
    expect(calls).toBe(300); // 150 remaining records, two digests each
    const records = await resumed.listFileSyncStates(projectId);
    expect(records).toHaveLength(250);
    expect(
      records.every(
        (row) =>
          row.status === 'pending' &&
          row.localRevision === 7 &&
          row.lastSyncedDigest === 'hashed:{"old":true}' &&
          row.lastPublishedDigest === 'hashed:{"old":false}',
      ),
    ).toBe(true);
    resumed.dispose();
  });
});
