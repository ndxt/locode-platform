import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { IndexedDBFileSystemAdapter } from './indexeddb-fs';

class FakeIDBRequest<T = unknown> {
  result!: T;
  error: Error | null = null;
  onsuccess: (() => void) | null = null;
  onerror: (() => void) | null = null;
  onupgradeneeded: (() => void) | null = null;
}

class FakeIDBObjectStore {
  constructor(
    private readonly records: Map<string, unknown>,
    private readonly transaction?: FakeIDBTransaction,
  ) {}

  createIndex(): void {
    return undefined;
  }

  get(key: IDBValidKey): IDBRequest<unknown> {
    return this.resolve(this.records.get(String(key)));
  }

  getAll(): IDBRequest<unknown[]> {
    return this.resolve(Array.from(this.records.values()));
  }

  put(record: unknown): IDBRequest<IDBValidKey> {
    if (!isRecord(record) || (typeof record.id !== 'string' && typeof record.fileId !== 'string')) {
      return this.reject(new Error('FakeIDBObjectStore.put expects { id } or { fileId }'));
    }
    const key = typeof record.id === 'string' ? record.id : record.fileId;
    this.records.set(key, record);
    return this.resolve(key);
  }

  delete(key: IDBValidKey): IDBRequest<undefined> {
    this.records.delete(String(key));
    return this.resolve(undefined);
  }

  index(): { getAll: (key: IDBValidKey) => IDBRequest<unknown[]> } {
    return {
      getAll: (key: IDBValidKey) =>
        this.resolve(
          Array.from(this.records.values()).filter(
            (record) => isRecord(record) && record.parentId === key,
          ),
        ),
    };
  }

  private resolve<T>(value: T): IDBRequest<T> {
    const request = new FakeIDBRequest<T>();
    queueMicrotask(() => {
      request.result = value;
      request.onsuccess?.();
      this.transaction?.completeSoon();
    });
    return request as unknown as IDBRequest<T>;
  }

  private reject<T>(error: Error): IDBRequest<T> {
    const request = new FakeIDBRequest<T>();
    queueMicrotask(() => {
      request.error = error;
      request.onerror?.();
      this.transaction?.fail(error);
    });
    return request as unknown as IDBRequest<T>;
  }
}

class FakeIDBTransaction {
  oncomplete: (() => void) | null = null;
  onerror: (() => void) | null = null;
  onabort: (() => void) | null = null;
  error: Error | null = null;
  private completionScheduled = false;

  constructor(private readonly db: FakeIDBDatabase) {}

  objectStore(name: string): FakeIDBObjectStore {
    return new FakeIDBObjectStore(this.db.getStore(name), this);
  }

  completeSoon(): void {
    if (this.completionScheduled) {
      return;
    }
    this.completionScheduled = true;
    queueMicrotask(() => {
      queueMicrotask(() => this.oncomplete?.());
    });
  }

  fail(error: Error): void {
    this.error = error;
    queueMicrotask(() => this.onerror?.());
  }
}

class FakeIDBDatabase {
  private readonly stores = new Map<string, Map<string, unknown>>();

  readonly objectStoreNames = {
    contains: (name: string) => this.stores.has(name),
  } as DOMStringList;

  createObjectStore(name: string): FakeIDBObjectStore {
    const records = new Map<string, unknown>();
    this.stores.set(name, records);
    return new FakeIDBObjectStore(records);
  }

  transaction(): FakeIDBTransaction {
    return new FakeIDBTransaction(this);
  }

  getStore(name: string): Map<string, unknown> {
    const records = this.stores.get(name);
    if (!records) {
      throw new Error(`missing store: ${name}`);
    }
    return records;
  }
}

class FakeIDBFactory {
  private readonly databases = new Map<string, FakeIDBDatabase>();

  open(name: string): IDBOpenDBRequest {
    const request = new FakeIDBRequest<FakeIDBDatabase>();
    queueMicrotask(() => {
      let db = this.databases.get(name);
      const isNew = !db;
      if (!db) {
        db = new FakeIDBDatabase();
        this.databases.set(name, db);
      }
      request.result = db;
      if (isNew) {
        request.onupgradeneeded?.();
      }
      request.onsuccess?.();
    });
    return request as unknown as IDBOpenDBRequest;
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

describe('IndexedDBFileSystemAdapter', () => {
  beforeEach(() => {
    vi.stubGlobal('IDBRequest', FakeIDBRequest);
    vi.stubGlobal('indexedDB', new FakeIDBFactory());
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
    ).rejects.toThrow('Directory id already exists: dir-stable');
    await expect(adapter.listTree('project-stable-dir')).resolves.toEqual([
      expect.objectContaining({ id: 'dir-stable', name: '共享目录' }),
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
});
