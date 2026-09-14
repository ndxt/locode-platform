import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { IDBFactory, IDBKeyRange, IDBRequest } from 'fake-indexeddb';
import { IndexedDBFileSystemAdapter } from './indexeddb-fs';

describe('IndexedDBFileSystemAdapter', () => {
  beforeEach(() => {
    vi.stubGlobal('IDBRequest', IDBRequest);
    vi.stubGlobal('IDBKeyRange', IDBKeyRange);
    vi.stubGlobal('indexedDB', new IDBFactory());
  });

  afterEach(() => {
    vi.unstubAllGlobals();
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
    const source = await adapter.createFile(
      'project-copy',
      dir.id,
      '审批流程',
      'flow',
      {
        id: 'old-flow-id',
        name: '审批流程',
        type: 'workflow-flow',
        attrs: {
          flowName: '审批流程',
        },
        nodes: [],
      },
      { id: 'flow-1' },
    );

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
        attrs: expect.objectContaining({ flowName: '审批流程' }),
      }),
    );
  });

  it('applies a metadata-only remote snapshot and downloads content independently', async () => {
    const adapter = new IndexedDBFileSystemAdapter();
    const now = Date.now();
    const result = await adapter.applyRemoteMetadataSnapshot('project-remote', [
      {
        node: {
          id: 'remote-page',
          name: '远端页面',
          type: 'file',
          fileType: 'page',
          parentId: null,
          path: '/远端页面.page.json',
          createdAt: now,
          updatedAt: now,
        },
        state: {
          fileId: 'remote-page',
          fileType: 'page',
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

    await adapter.writeRemoteFileAtomic(
      'project-remote',
      'remote-page',
      { id: 'remote-page', title: '可搜索内容' },
      {
        fileId: 'remote-page',
        fileType: 'page',
        remoteId: 'draft-page',
        status: 'metadata-only',
        localRevision: 0,
        remoteNodeRevision: '7',
        remoteContentRevision: '7',
        updatedAt: now,
      },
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
      fileType: 'page',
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
            fileType: 'page',
            parentId: null,
            path: '/旧缓存页面.page.json',
            createdAt: now,
            updatedAt: now,
          },
          state: {
            fileId: 'legacy-cache-page',
            fileType: 'page',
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
      fileType: 'page' as const,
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
            fileType: 'page',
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
    await adapter.writeRemoteFileAtomic(
      'project-parent-rename',
      'pending-child',
      { id: 'pending-child', title: '远端初始内容' },
      childState,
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
            fileType: 'page',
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
          fileType: 'page',
          parentId: 'remote-dir',
          path: '/同名目录/子页面.page.json',
          createdAt: now,
          updatedAt: now,
        },
        state: {
          fileId: 'remote-child',
          fileType: 'page',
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
      fileType: 'page',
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
      'md',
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
      fileType: 'page' as const,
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
          fileType: 'page',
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

    await expect(
      adapter.writeRemoteFileAtomic(
        'project-content-race',
        'race-page',
        { id: 'race-page', title: '延迟到达的远端内容' },
        remoteState,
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
        fileType: 'page' as const,
        parentId: null,
        path: `/${name}.page.json`,
        createdAt: now,
        updatedAt: now,
      },
      state: {
        fileId: 'revision-page',
        fileType: 'page' as const,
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
        fileType: 'page' as const,
        parentId: null,
        path: '/待删除页面.page.json',
        createdAt: now,
        updatedAt: now,
      },
      state: {
        fileId: 'pending-delete-page',
        fileType: 'page' as const,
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
