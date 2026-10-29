import { beforeEach, afterEach, describe, expect, it, vi } from 'vitest';
import { IDBFactory, IDBKeyRange, IDBRequest, IDBObjectStore } from 'fake-indexeddb';
import { buildFSTree } from './fs-tree-utils';
import { IndexedDBFileSystemAdapter } from './indexeddb-fs';

async function seed(count: number) {
  const db = await new Promise<IDBDatabase>((resolve, reject) => {
    const request = indexedDB.open('shenbi-vfs-metadata', 2);
    request.onupgradeneeded = () => {
      for (const [name, keyPath] of [
        ['fs_nodes', 'id'],
        ['fs_content', 'fileId'],
        ['fs_outbox', 'id'],
        ['fs_conflicts', 'id'],
      ]) {
        const store = request.result.createObjectStore(name!, { keyPath: keyPath! });
        if (name === 'fs_nodes') {
          store.createIndex('by-parent', 'parentId');
          store.createIndex('by-path', 'path', { unique: true });
        }
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
  const transaction = db.transaction(
    ['fs_nodes', 'fs_content', 'fs_outbox', 'fs_conflicts'],
    'readwrite',
  );
  transaction.objectStore('fs_nodes').put({
    id: 'tableDesign',
    name: 'resource',
    type: 'file',
    docType: 'tableDesign',
    parentId: null,
    path: '/resource.db.json',
    createdAt: 1,
    updatedAt: 1,
  });
  transaction
    .objectStore('fs_content')
    .put({ fileId: 'tableDesign', content: { name: '展示名称', data: 'x'.repeat(65536) } });
  transaction.objectStore('fs_nodes').put({
    id: 'legacy-api',
    name: 'Legacy API',
    type: 'file',
    docType: 'api',
    parentId: null,
    path: '/legacy.api.json',
    createdAt: 1,
    updatedAt: 1,
  });
  transaction
    .objectStore('fs_content')
    .put({ fileId: 'legacy-api', content: { meta: { taskType: 'M' } } });
  for (let i = 0; i < count; i++)
    transaction.objectStore('fs_outbox').put({
      id: `op-${String(i).padStart(4, '0')}`,
      projectId: 'metadata',
      transactionId: String(i),
      aggregateIds: ['tableDesign'],
      localRevisions: { db: 1 },
      state: 'pending',
      attempts: 0,
      nextAttemptAt: 0,
      createdAt: i,
      updatedAt: i,
      payload: { text: 'x'.repeat(65536) },
    });
  transaction.objectStore('fs_conflicts').put({
    id: 'conflict',
    projectId: 'metadata',
    fileId: 'tableDesign',
    operationId: 'op-0000',
    reason: 'conflict',
    createdAt: 0,
    local: { text: 'x'.repeat(65536) },
    remote: { text: 'y'.repeat(65536) },
  });
  await new Promise<void>((resolve, reject) => {
    transaction.oncomplete = () => resolve();
    transaction.onabort = () => reject(transaction.error);
  });
  db.close();
}

describe('derived workspace metadata', () => {
  beforeEach(() => {
    vi.stubGlobal('indexedDB', new IDBFactory());
    vi.stubGlobal('IDBKeyRange', IDBKeyRange);
    vi.stubGlobal('IDBRequest', IDBRequest);
  });
  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });
  it('keeps a table design file name independent from its database and graph names across save and reopen', async () => {
    const adapter = new IndexedDBFileSystemAdapter();
    const body = {
      type: 'database-er-module-table-design',
      format: 'unified',
      version: 2,
      resourceName: '关联数据库',
      resources: [{ resourceId: 'shared-db', resourceName: '关联数据库' }],
      graph: { id: 'design', name: '画布名称', tables: [], relations: [] },
      tables: [],
    };
    const file = await adapter.createFile(
      'table-design-names',
      null,
      '独立表结构',
      'tableDesign',
      body,
    );
    expect(file.name).toBe('独立表结构');
    expect(file.displayName).toBeUndefined();
    await adapter.rename('table-design-names', file.id, '我的表结构');
    await adapter.writeFile('table-design-names', file.id, {
      ...body,
      resourceName: '数据库新名称',
      graph: { ...body.graph, name: '画布新名称' },
    });
    const versioned = await adapter.readFileVersioned('table-design-names', file.id);
    await adapter.writeFileAtomic('table-design-names', file.id, body, {
      expectedLocalRevision: versioned.localRevision,
    });
    expect(await adapter.getNode('table-design-names', file.id)).toMatchObject({
      name: '我的表结构',
      path: '/我的表结构.db.json',
    });
    expect((await adapter.getNode('table-design-names', file.id))?.displayName).toBeUndefined();
    adapter.dispose();
    const reopened = new IndexedDBFileSystemAdapter();
    expect(await reopened.getNode('table-design-names', file.id)).toMatchObject({
      name: '我的表结构',
    });
    expect((await reopened.getNode('table-design-names', file.id))?.displayName).toBeUndefined();
    reopened.dispose();
  });

  it('projects API trigger metadata on create and save without retaining stale types', async () => {
    const adapter = new IndexedDBFileSystemAdapter();
    const node = await adapter.createFile('api-types', null, '接口', 'api', {
      meta: { taskType: 'G' },
    });
    expect(buildFSTree(await adapter.listTree('api-types'))[0]?.apiTaskType).toBe('G');
    await adapter.writeFile('api-types', node.id, { meta: { taskType: 'T' } });
    expect((await adapter.getNode('api-types', node.id))?.apiTaskType).toBe('T');
    await adapter.writeFile('api-types', node.id, { meta: { taskType: 'S' } });
    expect(buildFSTree(await adapter.listTree('api-types'))[0]?.apiTaskType).toBe('S');
    await adapter.writeFile('api-types', node.id, {});
    expect((await adapter.getNode('api-types', node.id))?.apiTaskType).toBeUndefined();
    adapter.dispose();
  });

  it.each([100, 1000])(
    'migrates %i records without bulk payload reads and maintains mirrors',
    async (count) => {
      await seed(count);
      const original = IDBObjectStore.prototype.getAll;
      vi.spyOn(IDBObjectStore.prototype, 'getAll').mockImplementation(function (
        this: IDBObjectStore,
        ...args: Parameters<IDBObjectStore['getAll']>
      ) {
        if (['fs_content', 'fs_outbox', 'fs_conflicts'].includes(this.name))
          throw new Error('Bulk payload read');
        return original.apply(this, args);
      });
      const adapter = new IndexedDBFileSystemAdapter();
      const metadata = await adapter.listOutboxMetadata('metadata');
      expect(metadata).toHaveLength(count);
      expect(metadata.every((record) => !('payload' in record))).toBe(true);
      const conflicts = await adapter.listWorkspaceConflictMetadata('metadata');
      expect(conflicts[0]).not.toHaveProperty('local');
      expect(conflicts[0]).not.toHaveProperty('remote');
      expect((await adapter.getNode('metadata', 'tableDesign'))?.displayName).toBe('展示名称');
      expect((await adapter.getNode('metadata', 'legacy-api'))?.apiTaskType).toBe('M');
      const row = (await adapter.getOutboxRecord('metadata', 'op-0000'))!;
      await adapter.putOutboxRecord('metadata', { ...row, state: 'failed' });
      expect((await adapter.listOutboxMetadata('metadata'))[0]?.state).toBe('failed');
      await adapter.deleteOutboxRecord('metadata', 'op-0000');
      await adapter.deleteWorkspaceConflict('metadata', 'conflict');
      expect(await adapter.listOutboxMetadata('metadata')).toHaveLength(count - 1);
      expect(await adapter.listWorkspaceConflictMetadata('metadata')).toEqual([]);
      await adapter.writeFile('metadata', 'tableDesign', { resourceName: '新名称' });
      expect((await adapter.getNode('metadata', 'tableDesign'))?.displayName).toBe('新名称');
      adapter.dispose();
      const get = IDBObjectStore.prototype.get;
      vi.spyOn(IDBObjectStore.prototype, 'get').mockImplementation(function (
        this: IDBObjectStore,
        key: IDBValidKey | IDBKeyRange,
      ) {
        if (this.name === 'fs_content') throw new Error('Warm tree read content');
        return get.call(this, key);
      });
      const warm = new IndexedDBFileSystemAdapter();
      expect(
        (await warm.listTree('metadata')).find((node) => node.id === 'tableDesign')?.displayName,
      ).toBe('新名称');
      warm.dispose();
    },
  );
  it('rebuilds derived records during legacy scope copy and isolates other tenants', async () => {
    await seed(120);
    const owner = new IndexedDBFileSystemAdapter({ scopeKey: 'tenant:owner|user:one' });
    const other = new IndexedDBFileSystemAdapter({ scopeKey: 'tenant:other|user:one' });
    await owner.initialize('metadata');
    await other.initialize('metadata');
    expect(await owner.listOutboxMetadata('metadata')).toHaveLength(120);
    expect(await owner.listWorkspaceConflictMetadata('metadata')).toHaveLength(1);
    expect((await owner.getNode('metadata', 'tableDesign'))?.displayName).toBe('展示名称');
    expect(await other.listOutboxMetadata('metadata')).toEqual([]);
    expect(await other.listTree('metadata')).toEqual([]);
    owner.dispose();
    other.dispose();
  });
  it('resumes a failed batch without skipping or losing queued operations', async () => {
    await seed(250);
    const put = IDBObjectStore.prototype.put;
    let projected = 0;
    const failure = vi.spyOn(IDBObjectStore.prototype, 'put').mockImplementation(function (
      this: IDBObjectStore,
      ...args: Parameters<IDBObjectStore['put']>
    ) {
      if (this.name === 'fs_outbox_metadata' && ++projected === 150) {
        this.transaction.abort();
        throw new Error('interrupt');
      }
      return put.apply(this, args);
    });
    const adapter = new IndexedDBFileSystemAdapter();
    await expect(adapter.listOutboxMetadata('metadata')).rejects.toThrow();
    failure.mockRestore();
    expect(await adapter.listOutboxMetadata('metadata')).toHaveLength(250);
    expect((await adapter.getOutboxRecord('metadata', 'op-0149'))?.payload).toBeDefined();
    adapter.dispose();
  });
});
