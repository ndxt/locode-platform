import {
  MemoryStageRepository,
  uncertainWriteScope,
  matchesUncertainWrite,
  type UncertainWriteQuery,
  type UncertainWriteScope,
  type LocodeStageRecord,
  type StageRepository,
} from '@local/claude-code-agent-locode-mcp/browser';

const DATABASE_NAME = 'locode-agent-checkpoints';
const STORE_NAME = 'stage-records';
const WRITE_CANDIDATES_INDEX = 'by-application-state';

function isProtectedDesignStage(stageId: string): boolean {
  return stageId.startsWith('locode-design-slot-') || stageId.startsWith('locode-design-stage-');
}

function requestResult<T>(request: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error('IndexedDB request failed'));
  });
}

function transactionDone(transaction: IDBTransaction): Promise<void> {
  return new Promise((resolve, reject) => {
    transaction.oncomplete = () => resolve();
    transaction.onerror = () => reject(transaction.error ?? new Error('IndexedDB failed'));
    transaction.onabort = () => reject(transaction.error ?? new Error('IndexedDB aborted'));
  });
}

/** Durable native stages. The secondary index changes no stored stage bytes. */
export class IndexedDbStageRepository implements StageRepository {
  private readonly fallback = new MemoryStageRepository();
  private readonly leases = new Map<string, Promise<unknown>>();
  private databasePromise?: Promise<IDBDatabase>;
  private readonly disabled = typeof indexedDB === 'undefined';

  private database(): Promise<IDBDatabase> {
    if (this.disabled) return Promise.reject(new Error('IndexedDB is unavailable'));
    if (!this.databasePromise) {
      this.databasePromise = new Promise<IDBDatabase>((resolve, reject) => {
        const request = indexedDB.open(DATABASE_NAME, 2);
        let blocked = false;
        request.onupgradeneeded = () => {
          if (!request.result.objectStoreNames.contains(STORE_NAME)) {
            request.result.createObjectStore(STORE_NAME, { keyPath: 'id' });
          }
          const store = request.transaction!.objectStore(STORE_NAME);
          if (!store.indexNames.contains(WRITE_CANDIDATES_INDEX))
            store.createIndex(WRITE_CANDIDATES_INDEX, ['applicationId', 'state']);
        };
        request.onsuccess = () => {
          if (blocked) {
            request.result.close();
            return;
          }
          request.result.onversionchange = () => {
            request.result.close();
            this.databasePromise = undefined;
          };
          resolve(request.result);
        };
        request.onerror = () => reject(request.error ?? new Error('Cannot open IndexedDB'));
        request.onblocked = () => {
          blocked = true;
          reject(
            new Error(
              'Native stage storage is held by another browser tab. Close that tab before writing this file.',
            ),
          );
        };
      }).catch((error) => {
        this.databasePromise = undefined;
        throw error;
      });
    }
    return this.databasePromise;
  }

  private async withStore<T>(
    mode: IDBTransactionMode,
    work: (store: IDBObjectStore) => Promise<T>,
  ): Promise<T> {
    if (this.disabled) throw new Error('IndexedDB is unavailable');
    const database = await this.database();
    const transaction = database.transaction(STORE_NAME, mode);
    const result = await work(transaction.objectStore(STORE_NAME));
    await transactionDone(transaction);
    return result;
  }

  async get<TPayload, TResult>(
    stageId: string,
  ): Promise<LocodeStageRecord<TPayload, TResult> | undefined> {
    try {
      return await this.withStore('readonly', async (store) => {
        const record = await requestResult(store.get(stageId));
        return record as LocodeStageRecord<TPayload, TResult> | undefined;
      });
    } catch (error) {
      if (isProtectedDesignStage(stageId)) throw error;
      return await this.fallback.get<TPayload, TResult>(stageId);
    }
  }

  async put(record: LocodeStageRecord): Promise<void> {
    try {
      await this.withStore('readwrite', async (store) => {
        await requestResult(store.put(record));
      });
    } catch (error) {
      if (isProtectedDesignStage(record.id)) throw error;
      await this.fallback.put(record);
    }
  }

  async update(record: LocodeStageRecord): Promise<void> {
    await this.put(record);
  }

  async delete(stageId: string): Promise<void> {
    try {
      await this.withStore('readwrite', async (store) => {
        await requestResult(store.delete(stageId));
      });
    } catch (error) {
      if (isProtectedDesignStage(stageId)) throw error;
      await this.fallback.delete(stageId);
    }
  }

  async cleanup(now = Date.now()): Promise<void> {
    try {
      await this.withStore('readwrite', async (store) => {
        const records = (await requestResult(store.getAll())) as LocodeStageRecord[];
        for (const record of records) {
          if (
            record.kind !== 'design-document-slot' &&
            record.preparedRequest?.expectedNoDesignDocuments !== true &&
            record.workspaceCommitPending !== true &&
            record.permissionWritePending !== true &&
            Date.parse(record.expiresAt) <= now
          )
            await requestResult(store.delete(record.id));
        }
      });
    } catch {
      await this.fallback.cleanup(now);
    }
  }

  async findUncertainWrites(query: UncertainWriteQuery): Promise<UncertainWriteScope[]> {
    if (typeof indexedDB === 'undefined') return this.fallback.findUncertainWrites(query);
    const scopes = await this.withStore('readonly', async (store) => {
      const index = store.index(WRITE_CANDIDATES_INDEX);
      // Completed history is never loaded. Each lookup is scoped to one native
      // application; tokens may rotate, so target matching precedes auth redaction.
      const groups = await Promise.all(
        ['pending', 'running', 'failed', 'cancelled'].map((state) =>
          requestResult<LocodeStageRecord[]>(index.getAll([query.applicationId, state])),
        ),
      );
      return groups.flat().flatMap((record) => {
        const scope = uncertainWriteScope(record);
        return scope && matchesUncertainWrite(scope, query) ? [scope] : [];
      });
    });
    const fallback = await this.fallback.findUncertainWrites(query);
    return [...new Map([...scopes, ...fallback].map((scope) => [scope.stageId, scope])).values()];
  }

  async withLease<T>(stageId: string, work: () => Promise<T>): Promise<T> {
    if (isProtectedDesignStage(stageId)) {
      if (typeof navigator === 'undefined' || !navigator.locks)
        throw new Error(
          'Durable design creation requires browser-wide locks; no stage was created or replayed.',
        );
      return navigator.locks.request(`${DATABASE_NAME}:${stageId}`, work);
    }
    const previous = this.leases.get(stageId) ?? Promise.resolve();
    let release!: () => void;
    const current = new Promise<void>((resolve) => {
      release = resolve;
    });
    const queued = previous.then(() => current);
    this.leases.set(stageId, queued);
    await previous;
    try {
      return await work();
    } finally {
      release();
      if (this.leases.get(stageId) === queued) this.leases.delete(stageId);
    }
  }
}
