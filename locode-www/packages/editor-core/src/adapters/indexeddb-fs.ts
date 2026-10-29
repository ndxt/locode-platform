import {
  createEditorCoreDisplayError,
  withEditorCoreDisplayMessage,
  type EditorCoreTextKey,
} from '../i18n';
import type {
  VersionedFileContent,
  WorkspaceArchivedAliasMarker,
  WorkspaceConflictRecord,
  WorkspaceFileSyncState,
  WorkspaceCleanRemoteFileReplacement,
  WorkspaceDerivedFilesCacheRequest,
  WorkspaceDerivedFilesCacheResult,
  WorkspaceMetaRecord,
  WorkspaceMetadataAliasArchiveRequest,
  WorkspaceOutboxRecord,
  WorkspaceRemoteMetadataApplyOptions,
  WorkspaceRemoteMetadataApplyResult,
  WorkspaceRemoteMetadataEntry,
  WorkspaceSearchQuery,
  WorkspaceSearchResult,
  WorkspaceSnapshot,
  WorkspaceSyncPersistenceCapability,
  WorkspaceRecoveryTransaction,
  WorkspaceSyncRecoveryBackup,
} from '../workspace-sync';
import {
  conflictMetadata,
  outboxMetadata,
  workspaceArchivedAliasKey,
  type WorkspaceConflictMetadata,
  type WorkspaceOutboxMetadata,
} from '../workspace-sync';
import type { FileContent, DocType, FSNodeMetadata } from './file-storage';
import { DOC_TYPE_EXTENSIONS as EXTENSIONS } from './file-storage';
import { createWorkspaceMetadataConflict } from '../workspace-conflicts';
import { fileContentToSearchText, findWorkspaceTextMatches } from '../workspace-text-search';
import type {
  CopyNodeOptions,
  CopyNodeResult,
  CreateDirectoryOptions,
  CreateFileOptions,
  DeleteNodesResult,
  VirtualFileSystemAdapter,
  WorkspaceTrackedMutationOptions,
} from './virtual-fs';

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

export function createWorkspaceArtifactId(): string {
  const timePart = Date.now().toString(36);
  const randomPart = Math.random().toString(36).slice(2, 8);
  return `${timePart}${randomPart}`;
}

function cloneJsonValue<T>(value: T): T {
  if (typeof structuredClone === 'function') {
    return structuredClone(value);
  }
  return JSON.parse(JSON.stringify(value)) as T;
}

function isPlainRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

export function normalizeCopiedFileContent(
  content: FileContent | undefined,
  node: FSNodeMetadata,
): FileContent | undefined {
  if (!isPlainRecord(content)) {
    return content;
  }
  const nextContent = cloneJsonValue(content);
  nextContent.id = node.id;
  nextContent.name = node.name;
  if (node.docType === 'flow' && isPlainRecord(nextContent.attrs)) {
    nextContent.attrs = {
      ...nextContent.attrs,
      flowCode: node.id,
      flowName: node.name,
    };
  }
  return nextContent;
}

function clearCopiedSyncMetadata(node: FSNodeMetadata): void {
  // A copy is a new resource, not another reference to the source artifact.
  delete node.remoteId;
  delete node.remoteNodeRevision;
  delete node.remoteContentRevision;
  delete node.localRevision;
  delete node.syncStatus;
  delete node.contentCached;
}

function getNodePathSegment(node: Pick<FSNodeMetadata, 'type' | 'docType'>, name: string): string {
  if (node.type === 'file' && node.docType) {
    return `${name}${EXTENSIONS[node.docType] ?? EXTENSIONS.page}`;
  }
  return name;
}

function getCopyName(baseName: string, siblingNames: Set<string>): string {
  const first = `${baseName} 副本`;
  if (!siblingNames.has(first)) {
    return first;
  }
  for (let index = 2; ; index += 1) {
    const candidate = `${first} ${index}`;
    if (!siblingNames.has(candidate)) {
      return candidate;
    }
  }
}

function idMapHasValue(map: Map<string, string>, value: string): boolean {
  for (const existingValue of map.values()) {
    if (existingValue === value) {
      return true;
    }
  }
  return false;
}

function collectNodeSubtree(nodes: FSNodeMetadata[], rootId: string): FSNodeMetadata[] {
  const result: FSNodeMetadata[] = [];
  const collect = (parentId: string) => {
    const node = nodes.find((candidate) => candidate.id === parentId);
    if (!node) {
      return;
    }
    result.push(node);
    const children = nodes
      .filter((candidate) => candidate.parentId === parentId)
      .sort((left, right) => {
        const leftOrder = left.sortOrder ?? 0;
        const rightOrder = right.sortOrder ?? 0;
        return leftOrder === rightOrder
          ? left.name.localeCompare(right.name)
          : leftOrder - rightOrder;
      });
    for (const child of children) {
      collect(child.id);
    }
  };
  collect(rootId);
  return result;
}

const DB_VERSION = 3;
const OUTBOX_METADATA_STORE = 'fs_outbox_metadata';
const CONFLICT_METADATA_STORE = 'fs_conflict_metadata';
const SYNC_STATE_STORE = 'fs_sync_state';
const SYNC_BASE_STORE = 'fs_sync_base';
const OUTBOX_STORE = 'fs_outbox';
const CONFLICT_STORE = 'fs_conflicts';
const WORKSPACE_META_STORE = 'fs_workspace_meta';
const SEARCH_INDEX_STORE = 'fs_search_index';
const RECOVERY_BACKUP_KEY_PREFIX = 'workspace-sync:recovery-backup:';
const MAX_RECOVERY_BACKUPS = 3;
const LEGACY_SCOPE_OWNER_PREFIX = 'shenbi-vfs-legacy-owner:';
const LEGACY_SCOPE_MIGRATION_META_KEY = 'legacy-scope-migration:v1';
const SCOPE_IDENTITY_META_KEY = 'workspace-scope-identity:v1';
const fallbackMigrationLocks = new Map<string, Promise<void>>();
const fallbackLegacyOwners = new Map<string, string>();
const ALL_STORE_NAMES = [
  'fs_nodes',
  'fs_content',
  SYNC_STATE_STORE,
  SYNC_BASE_STORE,
  OUTBOX_STORE,
  CONFLICT_STORE,
  WORKSPACE_META_STORE,
  SEARCH_INDEX_STORE,
  OUTBOX_METADATA_STORE,
  CONFLICT_METADATA_STORE,
] as const;

async function readCursorBatch(
  db: IDBDatabase,
  storeName: string,
  after?: IDBValidKey,
): Promise<Array<{ key: IDBValidKey; value: unknown }>> {
  return await tx(
    db,
    storeName,
    'readonly',
    (transaction) =>
      new Promise((resolve, reject) => {
        const batch: Array<{ key: IDBValidKey; value: unknown }> = [];
        const request = transaction
          .objectStore(storeName)
          .openCursor(after === undefined ? undefined : IDBKeyRange.lowerBound(after, true));
        request.onsuccess = () => {
          const cursor = request.result;
          if (!cursor) {
            resolve(batch);
            return;
          }
          batch.push({ key: cursor.primaryKey, value: cursor.value });
          if (batch.length === 100) resolve(batch);
          else cursor.continue();
        };
        request.onerror = () => reject(request.error);
      }),
  );
}

export interface IndexedDBFileSystemAdapterOptions {
  /** Optional host-owned digest format migration; runs in bounded cursor transactions. */
  syncDigestMigration?: {
    version: string;
    normalize: (value: string | undefined) => string | undefined;
  };
  /** Tenant/user scope. It is hashed before becoming part of the browser database name. */
  scopeKey?: string | undefined;
}

function stableScopeHash(value: string): string {
  let hash = 2166136261;
  for (let index = 0; index < value.length; index += 1) {
    hash ^= value.charCodeAt(index);
    hash = Math.imul(hash, 16777619);
  }
  return (hash >>> 0).toString(36);
}

function dbName(projectId: string, scopeKey?: string): string {
  const scope = scopeKey?.trim();
  return scope ? `shenbi-vfs-${stableScopeHash(scope)}-${projectId}` : `shenbi-vfs-${projectId}`;
}

function compareRevision(left: string, right: string): number {
  try {
    const leftValue = BigInt(left);
    const rightValue = BigInt(right);
    return leftValue < rightValue ? -1 : leftValue > rightValue ? 1 : 0;
  } catch {
    return left.localeCompare(right, undefined, { numeric: true });
  }
}

function isWorkspaceCounter(value: unknown): value is string {
  return (
    typeof value === 'string' &&
    /^(0|[1-9]\d*)$/.test(value) &&
    BigInt(value) <= 9223372036854775807n
  );
}

async function withMigrationLock<T>(projectId: string, task: () => Promise<T>): Promise<T> {
  const lockManager =
    typeof navigator !== 'undefined'
      ? (
          navigator as Navigator & {
            locks?: { request: <R>(name: string, callback: () => Promise<R>) => Promise<R> };
          }
        ).locks
      : undefined;
  if (lockManager) {
    return await lockManager.request(`locode-vfs-legacy-migration:${projectId}`, task);
  }
  const previous = fallbackMigrationLocks.get(projectId) ?? Promise.resolve();
  let release!: () => void;
  const gate = new Promise<void>((resolve) => {
    release = resolve;
  });
  const tail = previous.catch(() => undefined).then(() => gate);
  fallbackMigrationLocks.set(projectId, tail);
  await previous.catch(() => undefined);
  try {
    return await task();
  } finally {
    release();
    if (fallbackMigrationLocks.get(projectId) === tail) fallbackMigrationLocks.delete(projectId);
  }
}

function readLegacyOwner(projectId: string): string | undefined {
  if (typeof localStorage !== 'undefined') {
    try {
      return localStorage.getItem(`${LEGACY_SCOPE_OWNER_PREFIX}${projectId}`) ?? undefined;
    } catch {
      // Storage can be blocked in private/sandboxed browser contexts.
      return fallbackLegacyOwners.get(projectId);
    }
  }
  return fallbackLegacyOwners.get(projectId);
}

function claimLegacyOwner(projectId: string, owner: string): boolean {
  const current = readLegacyOwner(projectId);
  if (current && current !== owner) return false;
  if (typeof localStorage !== 'undefined') {
    try {
      localStorage.setItem(`${LEGACY_SCOPE_OWNER_PREFIX}${projectId}`, owner);
      return true;
    } catch {
      // Fall back to process-local ownership when persistent storage is unavailable.
    }
  }
  fallbackLegacyOwners.set(projectId, owner);
  return true;
}

function openDB(name: string, version = DB_VERSION): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(name, version);
    request.onupgradeneeded = () => {
      const db = request.result;
      for (const name of [OUTBOX_METADATA_STORE, CONFLICT_METADATA_STORE]) {
        if (!db.objectStoreNames.contains(name)) db.createObjectStore(name, { keyPath: 'id' });
      }
      if (!db.objectStoreNames.contains('fs_nodes')) {
        const nodeStore = db.createObjectStore('fs_nodes', { keyPath: 'id' });
        nodeStore.createIndex('by-parent', 'parentId', { unique: false });
        nodeStore.createIndex('by-path', 'path', { unique: true });
      }
      if (!db.objectStoreNames.contains('fs_content')) {
        db.createObjectStore('fs_content', { keyPath: 'fileId' });
      }
      if (!db.objectStoreNames.contains(SYNC_STATE_STORE)) {
        const store = db.createObjectStore(SYNC_STATE_STORE, { keyPath: 'fileId' });
        store.createIndex('by-status', 'status', { unique: false });
      }
      if (!db.objectStoreNames.contains(SYNC_BASE_STORE)) {
        db.createObjectStore(SYNC_BASE_STORE, { keyPath: 'fileId' });
      }
      if (!db.objectStoreNames.contains(OUTBOX_STORE)) {
        const store = db.createObjectStore(OUTBOX_STORE, { keyPath: 'id' });
        store.createIndex('by-state', 'state', { unique: false });
        store.createIndex('by-next-attempt', 'nextAttemptAt', { unique: false });
      }
      if (!db.objectStoreNames.contains(CONFLICT_STORE)) {
        const store = db.createObjectStore(CONFLICT_STORE, { keyPath: 'id' });
        store.createIndex('by-file', 'fileId', { unique: false });
      }
      if (!db.objectStoreNames.contains(WORKSPACE_META_STORE)) {
        db.createObjectStore(WORKSPACE_META_STORE, { keyPath: 'key' });
      }
      if (!db.objectStoreNames.contains(SEARCH_INDEX_STORE)) {
        db.createObjectStore(SEARCH_INDEX_STORE, { keyPath: 'fileId' });
      }
    };
    request.onblocked = () => {
      console.warn(`[IndexedDB VFS] 数据库升级被旧页面阻塞: ${name}`);
    };
    request.onsuccess = () => {
      const db = request.result;
      db.onversionchange = () => db.close();
      resolve(db);
    };
    request.onerror = () => reject(request.error);
  });
}

function tx<T>(
  db: IDBDatabase,
  storeNames: string | string[],
  mode: IDBTransactionMode,
  fn: (tx: IDBTransaction) => IDBRequest<T> | Promise<T>,
): Promise<T> {
  return new Promise((resolve, reject) => {
    const transaction = db.transaction(
      [...new Set(typeof storeNames === 'string' ? [storeNames] : storeNames)],
      mode,
    );
    let result: T;
    let resolved = false;

    const maybeResult = fn(transaction);

    if (maybeResult instanceof IDBRequest) {
      maybeResult.onsuccess = () => {
        result = maybeResult.result;
      };
      maybeResult.onerror = () => reject(maybeResult.error);
    } else {
      void (maybeResult as Promise<T>)
        .then((value) => {
          result = value;
        })
        .catch(reject);
    }

    transaction.oncomplete = () => {
      resolved = true;
      resolve(result);
    };
    transaction.onerror = () => {
      if (!resolved) reject(transaction.error);
    };
    transaction.onabort = () => {
      if (!resolved) reject(transaction.error ?? new Error('Transaction aborted'));
    };
  });
}

function getAll<T>(store: IDBObjectStore, range?: IDBKeyRange): Promise<T[]> {
  return new Promise((resolve, reject) => {
    const request = store.getAll(range);
    request.onsuccess = () => resolve(request.result as T[]);
    request.onerror = () => reject(request.error);
  });
}

function getRecoveryBackupRecords(store: IDBObjectStore): Promise<WorkspaceMetaRecord[]> {
  return getAll(
    store,
    IDBKeyRange.bound(RECOVERY_BACKUP_KEY_PREFIX, `${RECOVERY_BACKUP_KEY_PREFIX}\uffff`),
  );
}

function retainLatestRecoveryBackups(
  store: IDBObjectStore,
  records: WorkspaceMetaRecord[],
): WorkspaceSyncRecoveryBackup[] {
  const backups = records
    .filter((record) => record.key.startsWith(RECOVERY_BACKUP_KEY_PREFIX))
    .sort((a, b) => {
      const timeDifference =
        (b.value as WorkspaceSyncRecoveryBackup).createdAt -
        (a.value as WorkspaceSyncRecoveryBackup).createdAt;
      return timeDifference || (a.key < b.key ? -1 : a.key > b.key ? 1 : 0);
    });
  for (const record of backups.slice(MAX_RECOVERY_BACKUPS)) store.delete(record.key);
  return backups
    .slice(0, MAX_RECOVERY_BACKUPS)
    .map((record) => record.value as WorkspaceSyncRecoveryBackup);
}

function putRecoveryBackup(
  store: IDBObjectStore,
  backup: WorkspaceSyncRecoveryBackup,
  records: WorkspaceMetaRecord[],
): void {
  const record = {
    key: `${RECOVERY_BACKUP_KEY_PREFIX}${backup.id}`,
    value: backup,
    updatedAt: Date.now(),
  };
  store.put(record);
  retainLatestRecoveryBackups(store, [
    ...records.filter((existing) => existing.key !== record.key),
    record,
  ]);
}

function waitForTransaction(transaction: IDBTransaction, message: string): Promise<void> {
  return new Promise((resolve, reject) => {
    transaction.oncomplete = () => resolve();
    transaction.onerror = () => reject(transaction.error ?? new Error(message));
    transaction.onabort = () => reject(transaction.error ?? new Error(message));
  });
}

function getAllKeys(store: IDBObjectStore): Promise<IDBValidKey[]> {
  return new Promise((resolve, reject) => {
    const request = store.getAllKeys();
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

function getAllByIndex<T>(
  store: IDBObjectStore,
  indexName: string,
  key: IDBValidKey,
): Promise<T[]> {
  return new Promise((resolve, reject) => {
    const request = store.index(indexName).getAll(key);
    request.onsuccess = () => resolve(request.result as T[]);
    request.onerror = () => reject(request.error);
  });
}

function getByKey<T>(store: IDBObjectStore, key: IDBValidKey): Promise<T | undefined> {
  return new Promise((resolve, reject) => {
    const request = store.get(key);
    request.onsuccess = () => resolve(request.result as T | undefined);
    request.onerror = () => reject(request.error);
  });
}

function getByIndex<T>(
  store: IDBObjectStore,
  indexName: string,
  key: IDBValidKey,
): Promise<T | undefined> {
  return new Promise((resolve, reject) => {
    const request = store.index(indexName).get(key);
    request.onsuccess = () => resolve(request.result as T | undefined);
    request.onerror = () => reject(request.error);
  });
}

function putRecord(store: IDBObjectStore, record: unknown): Promise<void> {
  return new Promise((resolve, reject) => {
    const request = store.put(record);
    request.onsuccess = () => resolve();
    request.onerror = () => reject(request.error);
  });
}

function deleteRecord(store: IDBObjectStore, key: IDBValidKey): Promise<void> {
  return new Promise((resolve, reject) => {
    const request = store.delete(key);
    request.onsuccess = () => resolve();
    request.onerror = () => reject(request.error);
  });
}

// ---------------------------------------------------------------------------
// Legacy localStorage cleanup
// ---------------------------------------------------------------------------

function removeLegacyFiles(): void {
  if (typeof localStorage === 'undefined') return;
  const keysToRemove: string[] = [];
  for (let index = 0; index < localStorage.length; index += 1) {
    const key = localStorage.key(index);
    if (!key) {
      continue;
    }
    if (key === 'shenbi-editor-files' || key.startsWith('shenbi-editor-file:')) {
      keysToRemove.push(key);
    }
  }
  for (const key of keysToRemove) {
    localStorage.removeItem(key);
  }
}

// ---------------------------------------------------------------------------
// IndexedDBFileSystemAdapter
// ---------------------------------------------------------------------------

export class IndexedDBFileSystemAdapter
  implements VirtualFileSystemAdapter, WorkspaceSyncPersistenceCapability
{
  readonly capabilities = { atomicCreateDirectoryCas: true, localRuntimeIdentity: true } as const;

  private readonly dbCache = new Map<string, Promise<IDBDatabase>>();

  private readonly dbInstances = new Set<IDBDatabase>();

  private readonly legacyMigrationByProject = new Map<string, Promise<void>>();

  constructor(private readonly options: IndexedDBFileSystemAdapterOptions = {}) {}

  private async getDB(projectId: string): Promise<IDBDatabase> {
    const name = dbName(projectId, this.options.scopeKey);
    const cached = this.dbCache.get(name);
    if (cached) return await cached;
    const promise = openDB(name)
      .then(async (db) => {
        this.dbInstances.add(db);
        try {
          if (this.options.scopeKey?.trim())
            await this.ensureScopeIdentity(db, this.options.scopeKey.trim());
          await this.compactSyncDigests(db);
          await this.projectDerivedMetadata(db);
          return db;
        } catch (error) {
          db.close();
          this.dbInstances.delete(db);
          throw error;
        }
      })
      .catch((error) => {
        this.dbCache.delete(name);
        throw error;
      });
    this.dbCache.set(name, promise);
    return await promise;
  }

  private async projectDerivedMetadata(db: IDBDatabase): Promise<void> {
    for (const source of [OUTBOX_STORE, CONFLICT_STORE, 'fs_nodes']) {
      const key = `derived-metadata:${source === 'fs_nodes' ? 'v2' : 'v1'}:${source}`;
      let done = false;
      while (!done) {
        await tx<void>(
          db,
          [
            source,
            WORKSPACE_META_STORE,
            OUTBOX_METADATA_STORE,
            CONFLICT_METADATA_STORE,
            'fs_content',
          ],
          'readwrite',
          (transaction) =>
            new Promise<void>((resolve, reject) => {
              const meta = transaction.objectStore(WORKSPACE_META_STORE);
              const progress = meta.get(key);
              progress.onerror = () => reject(progress.error);
              progress.onsuccess = () => {
                const saved = progress.result?.value as
                  | { done?: boolean; lastKey?: IDBValidKey }
                  | undefined;
                if (saved?.done) {
                  done = true;
                  resolve();
                  return;
                }
                const request = transaction
                  .objectStore(source)
                  .openCursor(
                    saved?.lastKey !== undefined
                      ? IDBKeyRange.lowerBound(saved.lastKey, true)
                      : undefined,
                  );
                let count = 0;
                request.onerror = () => reject(request.error);
                request.onsuccess = () => {
                  const cursor = request.result;
                  if (!cursor) {
                    done = true;
                    meta.put({ key, value: { done: true }, updatedAt: Date.now() });
                    resolve();
                    return;
                  }
                  void (async () => {
                    if (source === OUTBOX_STORE)
                      transaction
                        .objectStore(OUTBOX_METADATA_STORE)
                        .put(outboxMetadata(cursor.value));
                    else if (source === CONFLICT_STORE)
                      transaction
                        .objectStore(CONFLICT_METADATA_STORE)
                        .put(conflictMetadata(cursor.value));
                    else if (
                      ['tableDesign', 'api'].includes(
                        (cursor.value as FSNodeMetadata).docType ?? '',
                      )
                    ) {
                      const row = await getByKey<{ content: FileContent }>(
                        transaction.objectStore('fs_content'),
                        cursor.primaryKey,
                      );
                      if (row)
                        cursor.update({
                          ...cursor.value,
                          ...contentDerivedMetadata(cursor.value.docType, row.content),
                        });
                    }
                    meta.put({ key, value: { lastKey: cursor.primaryKey }, updatedAt: Date.now() });
                    if (++count < 100) cursor.continue();
                    else resolve();
                  })().catch((error) => {
                    try {
                      transaction.abort();
                    } catch {
                      /* already aborted */
                    }
                    reject(error);
                  });
                };
              };
            }),
        );
      }
    }
  }

  private normalizeSyncState(state: WorkspaceFileSyncState): WorkspaceFileSyncState {
    const migration = this.options.syncDigestMigration;
    if (!migration) return state;
    return {
      ...state,
      ...(state.lastSyncedDigest
        ? { lastSyncedDigest: migration.normalize(state.lastSyncedDigest) }
        : {}),
      ...(state.lastPublishedDigest
        ? { lastPublishedDigest: migration.normalize(state.lastPublishedDigest) }
        : {}),
    };
  }

  private async compactSyncDigests(db: IDBDatabase): Promise<void> {
    const migration = this.options.syncDigestMigration;
    if (!migration) return;
    const key = `sync-digest-migration:${migration.version}`;
    let done = false;
    while (!done) {
      await tx<void>(
        db,
        [SYNC_STATE_STORE, WORKSPACE_META_STORE],
        'readwrite',
        (transaction) =>
          new Promise<void>((resolve, reject) => {
            const meta = transaction.objectStore(WORKSPACE_META_STORE);
            const progress = meta.get(key);
            progress.onsuccess = () => {
              const value = progress.result?.value as
                | { done?: boolean; lastKey?: IDBValidKey }
                | undefined;
              if (value?.done) {
                done = true;
                resolve();
                return;
              }
              const request = transaction
                .objectStore(SYNC_STATE_STORE)
                .openCursor(
                  value?.lastKey !== undefined
                    ? IDBKeyRange.lowerBound(value.lastKey, true)
                    : undefined,
                );
              let count = 0;
              request.onsuccess = () => {
                const cursor = request.result;
                if (!cursor) {
                  done = true;
                  meta.put({ key, value: { done: true }, updatedAt: Date.now() });
                  resolve();
                  return;
                }
                try {
                  cursor.update(this.normalizeSyncState(cursor.value));
                  meta.put({ key, value: { lastKey: cursor.primaryKey }, updatedAt: Date.now() });
                  if (++count < 100) cursor.continue();
                  else resolve();
                } catch (error) {
                  transaction.abort();
                  reject(error);
                }
              };
              request.onerror = () => reject(request.error);
            };
            progress.onerror = () => reject(progress.error);
          }),
      );
    }
  }

  async initialize(projectId: string): Promise<void> {
    const db = await this.getDB(projectId);
    const scope = this.options.scopeKey?.trim();
    if (scope) {
      await this.ensureScopeIdentity(db, scope);
      let migration = this.legacyMigrationByProject.get(projectId);
      if (!migration) {
        migration = this.migrateLegacyWorkspace(projectId, db).finally(() => {
          if (this.legacyMigrationByProject.get(projectId) === migration) {
            this.legacyMigrationByProject.delete(projectId);
          }
        });
        this.legacyMigrationByProject.set(projectId, migration);
      }
      await migration;
    }

    // Check if there are any nodes already
    const existingNodes = await tx<FSNodeMetadata[]>(db, 'fs_nodes', 'readonly', (transaction) => {
      const store = transaction.objectStore('fs_nodes');
      return getAll(store);
    });

    if (existingNodes.length > 0) {
      removeLegacyFiles();
      return; // already initialized
    }
    removeLegacyFiles();
  }

  private async ensureScopeIdentity(db: IDBDatabase, scope: string): Promise<void> {
    await tx<void>(db, WORKSPACE_META_STORE, 'readwrite', async (transaction) => {
      const store = transaction.objectStore(WORKSPACE_META_STORE);
      const current = await getByKey<WorkspaceMetaRecord>(store, SCOPE_IDENTITY_META_KEY);
      if (current !== undefined && current.value !== scope) {
        throw createEditorCoreDisplayError(
          'Workspace cache scope collision detected',
          'fs.cacheScopeCollision',
          {},
        );
      }
      if (current === undefined) {
        store.put({
          key: SCOPE_IDENTITY_META_KEY,
          value: scope,
          updatedAt: Date.now(),
        } satisfies WorkspaceMetaRecord);
      }
    });
  }

  private async migrateLegacyWorkspace(projectId: string, targetDb: IDBDatabase): Promise<void> {
    const scope = this.options.scopeKey?.trim();
    if (!scope) return;
    const owner = stableScopeHash(scope);
    await withMigrationLock(projectId, async () => {
      if (!claimLegacyOwner(projectId, owner)) return;
      const [targetNodes, migrationRecord] = await tx<
        [FSNodeMetadata[], WorkspaceMetaRecord | undefined]
      >(
        targetDb,
        ['fs_nodes', WORKSPACE_META_STORE],
        'readonly',
        async (transaction) =>
          await Promise.all([
            getAll<FSNodeMetadata>(transaction.objectStore('fs_nodes')),
            getByKey<WorkspaceMetaRecord>(
              transaction.objectStore(WORKSPACE_META_STORE),
              LEGACY_SCOPE_MIGRATION_META_KEY,
            ),
          ]),
      );
      if (migrationRecord?.value === owner) return;

      const markMigrationComplete = async () => {
        await tx<void>(targetDb, WORKSPACE_META_STORE, 'readwrite', (transaction) =>
          putRecord(transaction.objectStore(WORKSPACE_META_STORE), {
            key: LEGACY_SCOPE_MIGRATION_META_KEY,
            value: owner,
            updatedAt: Date.now(),
          } satisfies WorkspaceMetaRecord),
        );
      };
      const copying = await tx<WorkspaceMetaRecord | undefined>(
        targetDb,
        WORKSPACE_META_STORE,
        'readonly',
        (transaction) =>
          getByKey(
            transaction.objectStore(WORKSPACE_META_STORE),
            `${LEGACY_SCOPE_MIGRATION_META_KEY}:progress`,
          ),
      );
      if (targetNodes.length > 0 && !copying) {
        await markMigrationComplete();
        return;
      }

      const legacyDb = await openDB(dbName(projectId));
      try {
        // Persist progress with each batch, so partial copies can resume after reload.
        const progressKey = `${LEGACY_SCOPE_MIGRATION_META_KEY}:progress`;
        const progress = await tx<WorkspaceMetaRecord | undefined>(
          targetDb,
          WORKSPACE_META_STORE,
          'readonly',
          (transaction) => getByKey(transaction.objectStore(WORKSPACE_META_STORE), progressKey),
        );
        const saved = progress?.value as { storeIndex: number; lastKey?: IDBValidKey } | undefined;
        for (
          let storeIndex = saved?.storeIndex ?? 0;
          storeIndex < ALL_STORE_NAMES.length;
          storeIndex++
        ) {
          const storeName = ALL_STORE_NAMES[storeIndex]!;
          if (
            !legacyDb.objectStoreNames.contains(storeName) ||
            storeName === OUTBOX_METADATA_STORE ||
            storeName === CONFLICT_METADATA_STORE
          )
            continue;
          let lastKey = storeIndex === saved?.storeIndex ? saved.lastKey : undefined;
          while (true) {
            const batch = await readCursorBatch(legacyDb, storeName, lastKey);
            if (batch.length === 0) break;
            const transaction = targetDb.transaction(
              [
                ...new Set([
                  storeName,
                  WORKSPACE_META_STORE,
                  OUTBOX_METADATA_STORE,
                  CONFLICT_METADATA_STORE,
                  'fs_nodes',
                  'fs_content',
                ]),
              ],
              'readwrite',
            );
            const store = transaction.objectStore(storeName);
            for (const entry of batch) {
              if (
                storeName === WORKSPACE_META_STORE &&
                (entry.key === SCOPE_IDENTITY_META_KEY ||
                  String(entry.key).startsWith('legacy-scope-migration:') ||
                  String(entry.key).startsWith('sync-digest-migration:') ||
                  String(entry.key).startsWith('derived-metadata:'))
              )
                continue;
              store.put(
                storeName === SYNC_STATE_STORE
                  ? this.normalizeSyncState(entry.value as WorkspaceFileSyncState)
                  : entry.value,
              );
              if (storeName === OUTBOX_STORE)
                transaction
                  .objectStore(OUTBOX_METADATA_STORE)
                  .put(outboxMetadata(entry.value as WorkspaceOutboxRecord));
              if (storeName === CONFLICT_STORE)
                transaction
                  .objectStore(CONFLICT_METADATA_STORE)
                  .put(conflictMetadata(entry.value as WorkspaceConflictRecord));
              if (storeName === 'fs_content') {
                const row = entry.value as { fileId: string; content: FileContent };
                const request = transaction.objectStore('fs_nodes').get(row.fileId);
                request.onsuccess = () => {
                  if (['tableDesign', 'api'].includes(request.result?.docType ?? ''))
                    transaction.objectStore('fs_nodes').put({
                      ...request.result,
                      ...contentDerivedMetadata(request.result.docType, row.content),
                    });
                };
              }
            }
            lastKey = batch[batch.length - 1]!.key;
            transaction
              .objectStore(WORKSPACE_META_STORE)
              .put({ key: progressKey, value: { storeIndex, lastKey }, updatedAt: Date.now() });
            await waitForTransaction(transaction, 'IndexedDB legacy workspace migration failed');
          }
        }
        await markMigrationComplete();
      } finally {
        legacyDb.close();
      }
    });
  }

  async listTree(projectId: string): Promise<FSNodeMetadata[]> {
    return (await this.getWorkspaceSnapshot(projectId)).nodes;
  }

  async createFile(
    projectId: string,
    parentId: string | null,
    name: string,
    docType: DocType,
    content: FileContent,
    options?: CreateFileOptions,
  ): Promise<FSNodeMetadata> {
    const db = await this.getDB(projectId);
    const now = Date.now();
    const requestedId = normalizeRequestedNodeId(options?.id);
    let nodeId = requestedId ?? createWorkspaceArtifactId();
    while (!requestedId && (await this.getNode(projectId, nodeId))) {
      nodeId = createWorkspaceArtifactId();
    }
    if (requestedId && (await this.getNode(projectId, requestedId))) {
      throw createEditorCoreDisplayError(
        `File id already exists: ${requestedId}`,
        'fs.fileIdExists',
        { fileId: requestedId },
      );
    }
    const parentPath = parentId ? await this.getNodePath(db, parentId) : '';
    const ext = EXTENSIONS[docType] ?? EXTENSIONS.page;
    const path = `${parentPath}/${name}${ext}`;
    const size = JSON.stringify(content).length;

    const node: FSNodeMetadata = {
      id: nodeId,
      name,
      type: 'file',
      docType,
      parentId,
      path,
      createdAt: now,
      updatedAt: now,
      size,
    };

    const transaction = db.transaction(['fs_nodes', 'fs_content', SEARCH_INDEX_STORE], 'readwrite');
    const nodeStore = transaction.objectStore('fs_nodes');
    let createConflict: (Error & { code: string }) | undefined;
    const existingRequest = nodeStore.getAll();
    existingRequest.onsuccess = () => {
      const existingNodes = existingRequest.result as FSNodeMetadata[];
      if (existingNodes.some((existing) => existing.id === nodeId)) {
        createConflict = Object.assign(
          createEditorCoreDisplayError(`File id already exists: ${nodeId}`, 'fs.fileIdExists', {
            fileId: nodeId,
          }),
          {
            code: 'AGENT_WRITE_CONFLICT',
          },
        );
        transaction.abort();
        return;
      }
      if (
        options?.expectedPathAbsent === true &&
        existingNodes.some(
          (existing) => existing.path.toLocaleLowerCase() === path.toLocaleLowerCase(),
        )
      ) {
        createConflict = Object.assign(
          createEditorCoreDisplayError(`File path already exists: ${path}`, 'fs.filePathExists', {
            path: path,
          }),
          {
            code: 'AGENT_WRITE_CONFLICT',
          },
        );
        transaction.abort();
        return;
      }
      Object.assign(node, contentDerivedMetadata(docType, content));
      nodeStore.put(node);
      transaction.objectStore('fs_content').put({
        fileId: nodeId,
        content,
        updatedAt: now,
      });
      transaction.objectStore(SEARCH_INDEX_STORE).put({
        fileId: nodeId,
        text: fileContentToSearchText(content),
        updatedAt: now,
      });
    };

    await new Promise<void>((resolve, reject) => {
      transaction.oncomplete = () => resolve();
      transaction.onerror = () =>
        reject(transaction.error ?? new Error('IndexedDB createFile transaction error'));
      transaction.onabort = () => {
        const fallback = new Error(
          requestedId
            ? `File id already exists: ${requestedId}`
            : 'IndexedDB createFile transaction aborted',
        );
        reject(
          createConflict ??
            transaction.error ??
            (requestedId
              ? withEditorCoreDisplayMessage(fallback, 'fs.fileIdExists', { fileId: requestedId })
              : fallback),
        );
      };
    });

    return node;
  }

  async readFile(projectId: string, fileId: string): Promise<FileContent> {
    const db = await this.getDB(projectId);
    const record = await tx<{ fileId: string; content: FileContent } | undefined>(
      db,
      'fs_content',
      'readonly',
      (transaction) => {
        const store = transaction.objectStore('fs_content');
        return getByKey(store, fileId);
      },
    );
    if (!record) {
      throw Object.assign(
        createEditorCoreDisplayError(`File content not found: ${fileId}`, 'fs.contentNotFound', {
          fileId: fileId,
        }),
        {
          code: 'FILE_CONTENT_MISSING',
        },
      );
    }
    return record.content;
  }

  async writeFile(projectId: string, fileId: string, content: FileContent): Promise<void> {
    await this.writeFileTransaction(projectId, fileId, content, false);
  }

  async deleteFile(projectId: string, fileId: string): Promise<void> {
    const db = await this.getDB(projectId);
    const transaction = db.transaction(['fs_nodes', 'fs_content', SEARCH_INDEX_STORE], 'readwrite');
    transaction.objectStore('fs_nodes').delete(fileId);
    transaction.objectStore('fs_content').delete(fileId);
    transaction.objectStore(SEARCH_INDEX_STORE).delete(fileId);
    await new Promise<void>((resolve, reject) => {
      transaction.oncomplete = () => resolve();
      transaction.onerror = () => reject(transaction.error);
    });
  }

  async deleteNodes(projectId: string, nodeIds: string[]): Promise<DeleteNodesResult> {
    const requestedIds = [...new Set(nodeIds.map((nodeId) => nodeId.trim()).filter(Boolean))];
    if (requestedIds.length === 0) return { deletedNodeIds: [], failures: [] };
    const db = await this.getDB(projectId);
    const allNodes = await tx<FSNodeMetadata[]>(db, 'fs_nodes', 'readonly', (transaction) =>
      getAll<FSNodeMetadata>(transaction.objectStore('fs_nodes')),
    );
    const nodeById = new Map(allNodes.map((node) => [node.id, node]));
    const childrenByParentId = new Map<string, string[]>();
    for (const node of allNodes) {
      if (!node.parentId) continue;
      const children = childrenByParentId.get(node.parentId) ?? [];
      children.push(node.id);
      childrenByParentId.set(node.parentId, children);
    }
    const failures: DeleteNodesResult['failures'] = requestedIds
      .filter((nodeId) => !nodeById.has(nodeId))
      .map((nodeId) =>
        withEditorCoreDisplayMessage(
          { nodeId, message: `Node not found: ${nodeId}` },
          'fs.nodeNotFound',
          { nodeId },
        ),
      );
    const toDelete = new Set<string>();
    const collect = (nodeId: string): void => {
      if (toDelete.has(nodeId) || !nodeById.has(nodeId)) return;
      toDelete.add(nodeId);
      for (const childId of childrenByParentId.get(nodeId) ?? []) collect(childId);
    };
    for (const nodeId of requestedIds) collect(nodeId);
    if (toDelete.size === 0) return { deletedNodeIds: [], failures };

    const transaction = db.transaction(['fs_nodes', 'fs_content', SEARCH_INDEX_STORE], 'readwrite');
    const nodeStore = transaction.objectStore('fs_nodes');
    const contentStore = transaction.objectStore('fs_content');
    const searchStore = transaction.objectStore(SEARCH_INDEX_STORE);
    for (const nodeId of toDelete) {
      nodeStore.delete(nodeId);
      contentStore.delete(nodeId);
      searchStore.delete(nodeId);
    }
    await waitForTransaction(transaction, 'IndexedDB batch delete failed');
    return { deletedNodeIds: [...toDelete], failures };
  }

  async createDirectory(
    projectId: string,
    parentId: string | null,
    name: string,
    options?: CreateDirectoryOptions,
  ): Promise<FSNodeMetadata> {
    const db = await this.getDB(projectId);
    const now = Date.now();
    const requestedId = normalizeRequestedNodeId(options?.id);
    let nodeId = requestedId ?? createWorkspaceArtifactId();
    while (!requestedId && (await this.getNode(projectId, nodeId))) {
      nodeId = createWorkspaceArtifactId();
    }
    const parentPath = parentId ? await this.getNodePath(db, parentId) : '';
    const path = `${parentPath}/${name}`;

    const node: FSNodeMetadata = {
      id: nodeId,
      name,
      type: 'directory',
      parentId,
      path,
      createdAt: now,
      updatedAt: now,
    };

    const transaction = db.transaction('fs_nodes', 'readwrite');
    const store = transaction.objectStore('fs_nodes');
    let createConflict: (Error & { code: string }) | undefined;
    const existingRequest = store.getAll();
    existingRequest.onsuccess = () => {
      const existingNodes = existingRequest.result as FSNodeMetadata[];
      if (existingNodes.some((existing) => existing.id === nodeId)) {
        createConflict = Object.assign(
          createEditorCoreDisplayError(
            `Directory id already exists: ${nodeId}`,
            'fs.directoryIdExists',
            { nodeId: nodeId },
          ),
          {
            code: 'AGENT_WRITE_CONFLICT',
          },
        );
        transaction.abort();
        return;
      }
      if (
        options?.expectedPathAbsent === true &&
        existingNodes.some(
          (existing) => existing.path.toLocaleLowerCase() === path.toLocaleLowerCase(),
        )
      ) {
        createConflict = Object.assign(
          createEditorCoreDisplayError(
            `Directory path already exists: ${path}`,
            'fs.directoryPathExists',
            { path: path },
          ),
          {
            code: 'AGENT_WRITE_CONFLICT',
          },
        );
        transaction.abort();
        return;
      }
      store.put(node);
    };
    await new Promise<void>((resolve, reject) => {
      transaction.oncomplete = () => resolve();
      transaction.onerror = () =>
        reject(transaction.error ?? new Error('IndexedDB createDirectory transaction error'));
      transaction.onabort = () => {
        const fallback = new Error(
          requestedId
            ? `Directory id already exists: ${requestedId}`
            : 'IndexedDB createDirectory transaction aborted',
        );
        reject(
          createConflict ??
            transaction.error ??
            (requestedId
              ? withEditorCoreDisplayMessage(fallback, 'fs.directoryIdExists', {
                  nodeId: requestedId,
                })
              : fallback),
        );
      };
    });

    return node;
  }

  async deleteDirectory(projectId: string, dirId: string, recursive = false): Promise<void> {
    const db = await this.getDB(projectId);

    if (!recursive) {
      // Check if directory has children
      const children = await tx<FSNodeMetadata[]>(db, 'fs_nodes', 'readonly', (transaction) => {
        const store = transaction.objectStore('fs_nodes');
        return getAllByIndex(store, 'by-parent', dirId);
      });
      if (children.length > 0) {
        throw createEditorCoreDisplayError(
          'Directory is not empty. Use recursive=true to delete.',
          'fs.directoryNotEmpty',
          {},
        );
      }
      await tx(db, 'fs_nodes', 'readwrite', (transaction) => {
        return deleteRecord(transaction.objectStore('fs_nodes'), dirId);
      });
      return;
    }

    // Recursive delete: collect all descendant IDs
    const allNodes = await this.listTree(projectId);
    const childrenByParentId = new Map<string, string[]>();
    for (const node of allNodes) {
      if (!node.parentId) continue;
      const children = childrenByParentId.get(node.parentId) ?? [];
      children.push(node.id);
      childrenByParentId.set(node.parentId, children);
    }
    const toDelete = new Set<string>();
    const collectDescendants = (parentId: string) => {
      toDelete.add(parentId);
      for (const childId of childrenByParentId.get(parentId) ?? []) {
        if (!toDelete.has(childId)) {
          collectDescendants(childId);
        }
      }
    };
    collectDescendants(dirId);

    const transaction = db.transaction(['fs_nodes', 'fs_content', SEARCH_INDEX_STORE], 'readwrite');
    const nodeStore = transaction.objectStore('fs_nodes');
    const contentStore = transaction.objectStore('fs_content');
    const searchStore = transaction.objectStore(SEARCH_INDEX_STORE);

    for (const id of toDelete) {
      nodeStore.delete(id);
      contentStore.delete(id); // safe even if no content exists
      searchStore.delete(id);
    }

    await new Promise<void>((resolve, reject) => {
      transaction.oncomplete = () => resolve();
      transaction.onerror = () => reject(transaction.error);
    });
  }

  async rename(
    projectId: string,
    nodeId: string,
    newName: string,
    options?: WorkspaceTrackedMutationOptions,
  ): Promise<FSNodeMetadata> {
    const db = await this.getDB(projectId);
    return tx(
      db,
      options?.trackSync ? ['fs_nodes', SYNC_STATE_STORE] : 'fs_nodes',
      'readwrite',
      async (transaction) => {
        const store = transaction.objectStore('fs_nodes');
        const allNodes = await getAll<FSNodeMetadata>(store);
        const node = allNodes.find((candidate) => candidate.id === nodeId);
        if (!node)
          throw createEditorCoreDisplayError(`Node not found: ${nodeId}`, 'fs.nodeNotFound', {
            nodeId: nodeId,
          });
        if (node.name === newName) return node;

        const oldPath = node.path;
        const parentPath = oldPath.slice(0, oldPath.lastIndexOf('/'));
        const newPath = `${parentPath}/${getNodePathSegment(node, newName)}`;
        const now = Date.now();
        node.name = newName;
        node.path = newPath;
        node.updatedAt = now;
        store.put(node);
        if (node.type === 'directory') {
          this.updateDescendantPathsSync(store, allNodes, nodeId, oldPath, newPath);
        }
        if (options?.trackSync) {
          this.markSyncStatesPending(
            transaction,
            [nodeId],
            now,
            node.type === 'file' ? 'content' : 'metadata',
          );
        }
        return node;
      },
    );
  }

  async move(
    projectId: string,
    nodeId: string,
    newParentId: string | null,
    afterNodeId?: string | null,
    options?: WorkspaceTrackedMutationOptions,
  ): Promise<FSNodeMetadata> {
    const db = await this.getDB(projectId);
    // Read and update the tree under one lock. A snapshot read before this
    // transaction could overwrite a concurrent rename or content-derived metadata.
    return tx(
      db,
      options?.trackSync ? ['fs_nodes', SYNC_STATE_STORE] : 'fs_nodes',
      'readwrite',
      async (transaction) => {
        const store = transaction.objectStore('fs_nodes');
        const allNodes = await getAll<FSNodeMetadata>(store);
        const node = allNodes.find((candidate) => candidate.id === nodeId);
        if (!node)
          throw createEditorCoreDisplayError(`Node not found: ${nodeId}`, 'fs.nodeNotFound', {
            nodeId: nodeId,
          });

        let newParentPath = '';
        if (newParentId !== null) {
          const parentNode = allNodes.find((candidate) => candidate.id === newParentId);
          if (!parentNode)
            throw createEditorCoreDisplayError(
              `Target parent not found: ${newParentId}`,
              'fs.parentNotFound',
              { parentId: newParentId },
            );
          if (parentNode.type !== 'directory') {
            throw createEditorCoreDisplayError(
              `Target parent is not a directory: ${newParentId}`,
              'fs.parentNotDirectory',
              { parentId: newParentId },
            );
          }
          newParentPath = parentNode.path;
        }
        if (node.type === 'directory' && newParentId !== null) {
          let cursor: string | null = newParentId;
          const visited = new Set<string>();
          while (cursor !== null) {
            if (cursor === nodeId || visited.has(cursor)) {
              throw createEditorCoreDisplayError(
                'Cannot move a directory into its own descendant',
                'fs.moveIntoDescendant',
                {},
              );
            }
            visited.add(cursor);
            cursor = allNodes.find((candidate) => candidate.id === cursor)?.parentId ?? null;
          }
        }

        const previousSortOrder = node.sortOrder;
        const changedSiblings: FSNodeMetadata[] = [];
        if (afterNodeId !== undefined) {
          const siblings = allNodes
            .filter((candidate) => candidate.parentId === newParentId && candidate.id !== nodeId)
            .sort((left, right) => (left.sortOrder ?? 0) - (right.sortOrder ?? 0));
          if (afterNodeId === null) {
            node.sortOrder = siblings.length === 0 ? 0 : (siblings[0]!.sortOrder ?? 0) - 1000;
          } else {
            const afterIndex = siblings.findIndex((candidate) => candidate.id === afterNodeId);
            if (afterIndex === -1) {
              throw new Error(`afterNodeId not found among siblings: ${afterNodeId}`);
            }
            const after = siblings[afterIndex]!;
            const next = siblings[afterIndex + 1];
            if (!next) {
              node.sortOrder = (after.sortOrder ?? 0) + 1000;
            } else {
              const afterOrder = after.sortOrder ?? 0;
              const nextOrder = next.sortOrder ?? 0;
              const midpoint = (afterOrder + nextOrder) / 2;
              if (midpoint === afterOrder || midpoint === nextOrder) {
                for (let index = 0; index < siblings.length; index++) {
                  const sibling = siblings[index]!;
                  const sortOrder = index * 1000;
                  if ((sibling.sortOrder ?? 0) === sortOrder) continue;
                  sibling.sortOrder = sortOrder;
                  changedSiblings.push(sibling);
                }
                node.sortOrder = afterIndex * 1000 + 500;
              } else {
                node.sortOrder = midpoint;
              }
            }
          }
        }

        const oldPath = node.path;
        const newPath = `${newParentPath}/${getNodePathSegment(node, node.name)}`;
        const changed =
          node.parentId !== newParentId ||
          oldPath !== newPath ||
          (previousSortOrder ?? 0) !== (node.sortOrder ?? 0);
        // Preserve an absent/default order on a no-op, too.
        if (!changed) node.sortOrder = previousSortOrder;
        const now = Date.now();
        if (changed) {
          node.parentId = newParentId;
          node.path = newPath;
          node.updatedAt = now;
          store.put(node);
        }
        for (const sibling of changedSiblings) {
          sibling.updatedAt = now;
          store.put(sibling);
        }
        if (node.type === 'directory' && oldPath !== newPath) {
          this.updateDescendantPathsSync(store, allNodes, nodeId, oldPath, newPath);
        }
        if (options?.trackSync) {
          this.markSyncStatesPending(
            transaction,
            [...(changed ? [nodeId] : []), ...changedSiblings.map((sibling) => sibling.id)],
            now,
            'metadata',
          );
        }
        return node;
      },
    );
  }

  async copy(
    projectId: string,
    nodeId: string,
    targetParentId: string | null,
    options?: CopyNodeOptions,
  ): Promise<CopyNodeResult> {
    const db = await this.getDB(projectId);
    const allNodes = await this.listTree(projectId);
    const sourceNode = allNodes.find((node) => node.id === nodeId);
    if (!sourceNode) {
      throw createEditorCoreDisplayError(`Node not found: ${nodeId}`, 'fs.nodeNotFound', {
        nodeId: nodeId,
      });
    }

    let targetParentPath = '';
    if (targetParentId !== null) {
      const targetParent = allNodes.find((node) => node.id === targetParentId);
      if (!targetParent) {
        throw createEditorCoreDisplayError(
          `Target parent not found: ${targetParentId}`,
          'fs.parentNotFound',
          { parentId: targetParentId },
        );
      }
      if (targetParent.type !== 'directory') {
        throw createEditorCoreDisplayError(
          `Target parent is not a directory: ${targetParentId}`,
          'fs.parentNotDirectory',
          { parentId: targetParentId },
        );
      }
      targetParentPath = targetParent.path;
    }

    if (sourceNode.type === 'directory' && targetParentId !== null) {
      let cursor: string | null = targetParentId;
      while (cursor !== null) {
        if (cursor === nodeId) {
          throw createEditorCoreDisplayError(
            'Cannot copy a directory into its own descendant',
            'fs.copyIntoDescendant',
            {},
          );
        }
        const cursorNode = allNodes.find((node) => node.id === cursor);
        cursor = cursorNode?.parentId ?? null;
      }
    }

    const sourceNodes = collectNodeSubtree(allNodes, nodeId);
    const existingIds = new Set(allNodes.map((node) => node.id));
    const idMap = new Map<string, string>();
    for (const source of sourceNodes) {
      let copiedId = createWorkspaceArtifactId();
      while (existingIds.has(copiedId) || idMapHasValue(idMap, copiedId)) {
        copiedId = createWorkspaceArtifactId();
      }
      idMap.set(source.id, copiedId);
    }

    const siblingNames = new Set(
      allNodes
        .filter((node) => node.parentId === targetParentId && node.id !== sourceNode.id)
        .map((node) => node.name),
    );
    const requestedName = options?.newName?.trim();
    const copiedRootName = requestedName || getCopyName(sourceNode.name, siblingNames);
    if (requestedName && siblingNames.has(requestedName)) {
      throw createEditorCoreDisplayError(
        `Target already contains a node named ${requestedName}`,
        'fs.nameExists',
        { name: requestedName },
      );
    }

    const sourceFileIds = sourceNodes.filter((node) => node.type === 'file').map((node) => node.id);
    const contentRecords = await tx<Array<{ fileId: string; content: FileContent } | undefined>>(
      db,
      'fs_content',
      'readonly',
      async (transaction) => {
        const store = transaction.objectStore('fs_content');
        return await Promise.all(
          sourceFileIds.map((fileId) =>
            getByKey<{ fileId: string; content: FileContent }>(store, fileId),
          ),
        );
      },
    );
    const contentByFileId = new Map(
      contentRecords
        .filter(
          (record): record is { fileId: string; content: FileContent } => record !== undefined,
        )
        .map((record) => [record.fileId, record.content]),
    );
    const now = Date.now();
    const copiedNodes: FSNodeMetadata[] = [];
    const copiedNodeBySourceId = new Map<string, FSNodeMetadata>();

    for (const source of sourceNodes) {
      const isRoot = source.id === nodeId;
      const copiedParentId = isRoot
        ? targetParentId
        : (idMap.get(source.parentId ?? '') ?? targetParentId);
      const copiedName = isRoot ? copiedRootName : source.name;
      const parentPath = isRoot
        ? targetParentPath
        : (copiedNodeBySourceId.get(source.parentId ?? '')?.path ?? targetParentPath);
      const copiedNode: FSNodeMetadata = {
        ...source,
        id: idMap.get(source.id)!,
        name: copiedName,
        parentId: copiedParentId,
        path: `${parentPath}/${getNodePathSegment(source, copiedName)}`,
        createdAt: now,
        updatedAt: now,
      };
      clearCopiedSyncMetadata(copiedNode);
      copiedNodes.push(copiedNode);
      copiedNodeBySourceId.set(source.id, copiedNode);
    }

    const sourceByCopiedId = new Map(sourceNodes.map((source) => [idMap.get(source.id)!, source]));
    const transaction = db.transaction(['fs_nodes', 'fs_content', SEARCH_INDEX_STORE], 'readwrite');
    const nodeStore = transaction.objectStore('fs_nodes');
    const contentStore = transaction.objectStore('fs_content');
    const searchStore = transaction.objectStore(SEARCH_INDEX_STORE);
    for (const copiedNode of copiedNodes) {
      nodeStore.put(copiedNode);
      if (copiedNode.type === 'file') {
        const source = sourceByCopiedId.get(copiedNode.id);
        const sourceContent = source ? contentByFileId.get(source.id) : undefined;
        const copiedContent = normalizeCopiedFileContent(sourceContent, copiedNode);
        if (copiedContent !== undefined) {
          Object.assign(copiedNode, contentDerivedMetadata(copiedNode.docType, copiedContent));
          nodeStore.put(copiedNode);
          contentStore.put({
            fileId: copiedNode.id,
            content: copiedContent,
            updatedAt: now,
          });
          searchStore.put({
            fileId: copiedNode.id,
            text: fileContentToSearchText(copiedContent),
            updatedAt: now,
          });
        }
      }
    }

    await new Promise<void>((resolve, reject) => {
      transaction.oncomplete = () => resolve();
      transaction.onerror = () => reject(transaction.error);
      transaction.onabort = () =>
        reject(transaction.error ?? new Error('IndexedDB copy transaction aborted'));
    });

    return {
      root: copiedNodes[0]!,
      nodes: copiedNodes,
    };
  }

  async getNode(projectId: string, nodeId: string): Promise<FSNodeMetadata | undefined> {
    const db = await this.getDB(projectId);
    return tx<FSNodeMetadata | undefined>(db, 'fs_nodes', 'readonly', (transaction) => {
      const store = transaction.objectStore('fs_nodes');
      return getByKey(store, nodeId);
    });
  }

  async getNodeByPath(projectId: string, path: string): Promise<FSNodeMetadata | undefined> {
    const db = await this.getDB(projectId);
    return tx<FSNodeMetadata | undefined>(db, 'fs_nodes', 'readonly', (transaction) => {
      const store = transaction.objectStore('fs_nodes');
      return getByIndex(store, 'by-path', path);
    });
  }

  async getSnapshot(projectId: string): Promise<WorkspaceSnapshot> {
    return await this.getWorkspaceSnapshot(projectId);
  }

  async getWorkspaceSnapshot(projectId: string): Promise<WorkspaceSnapshot> {
    const db = await this.getDB(projectId);
    const [nodes, syncStates, contentKeys] = await tx<
      [FSNodeMetadata[], WorkspaceFileSyncState[], IDBValidKey[]]
    >(
      db,
      ['fs_nodes', 'fs_content', SYNC_STATE_STORE],
      'readonly',
      async (transaction) =>
        await Promise.all([
          getAll<FSNodeMetadata>(transaction.objectStore('fs_nodes')),
          getAll<WorkspaceFileSyncState>(transaction.objectStore(SYNC_STATE_STORE)),
          getAllKeys(transaction.objectStore('fs_content')),
        ]),
    );
    const syncStateByFileId = new Map(syncStates.map((state) => [state.fileId, state]));
    const cachedContentIds = new Set(contentKeys.map(String));
    let version = 2166136261;
    const mixVersion = (value: unknown): void => {
      const text = String(value ?? '');
      for (let index = 0; index < text.length; index += 1) {
        version ^= text.charCodeAt(index);
        version = Math.imul(version, 16777619);
      }
    };
    const decoratedNodes = nodes.map((node) => {
      const state = syncStateByFileId.get(node.id);
      const contentCached = cachedContentIds.has(node.id);
      mixVersion(node.id);
      mixVersion(node.path);
      mixVersion(node.parentId);
      mixVersion(node.name);
      mixVersion(node.type);
      mixVersion(node.docType);
      mixVersion(
        node.remoteModuleId === undefined ? 'unknown-module' : JSON.stringify(node.remoteModuleId),
      );
      mixVersion(node.sortOrder);
      mixVersion(node.updatedAt);
      mixVersion(contentCached);
      mixVersion(state?.status);
      mixVersion(state?.localRevision);
      mixVersion(state?.remoteNodeRevision);
      mixVersion(state?.remoteContentRevision);
      if (!state) {
        return node.type === 'file' ? { ...node, contentCached } : node;
      }
      return {
        ...node,
        syncStatus: state.status,
        localRevision: state.localRevision,
        ...(state.remoteNodeRevision ? { remoteNodeRevision: state.remoteNodeRevision } : {}),
        ...(state.remoteContentRevision
          ? { remoteContentRevision: state.remoteContentRevision }
          : {}),
        ...(node.type === 'file' ? { contentCached } : {}),
      };
    });
    return {
      projectId,
      version: version >>> 0,
      nodes: decoratedNodes,
      createdAt: Date.now(),
    };
  }

  async readFileVersioned(projectId: string, fileId: string): Promise<VersionedFileContent> {
    const db = await this.getDB(projectId);
    const [node, contentRow, state, normalization, base] = await tx<
      [
        FSNodeMetadata | undefined,
        { fileId: string; content: FileContent; updatedAt: number } | undefined,
        WorkspaceFileSyncState | undefined,
        WorkspaceMetaRecord | undefined,
        WorkspaceMetaRecord | undefined,
      ]
    >(
      db,
      ['fs_nodes', 'fs_content', SYNC_STATE_STORE, WORKSPACE_META_STORE],
      'readonly',
      async (transaction) =>
        await Promise.all([
          getByKey<FSNodeMetadata>(transaction.objectStore('fs_nodes'), fileId),
          getByKey<{ fileId: string; content: FileContent; updatedAt: number }>(
            transaction.objectStore('fs_content'),
            fileId,
          ),
          getByKey<WorkspaceFileSyncState>(transaction.objectStore(SYNC_STATE_STORE), fileId),
          getByKey<WorkspaceMetaRecord>(
            transaction.objectStore(WORKSPACE_META_STORE),
            `workspace-sync:normalization:${fileId}`,
          ),
          getByKey<WorkspaceMetaRecord>(
            transaction.objectStore(WORKSPACE_META_STORE),
            `workspace-sync:base:${fileId}`,
          ),
        ]),
    );
    if (!node || node.type !== 'file') {
      throw createEditorCoreDisplayError(`File not found: ${fileId}`, 'fs.fileNotFound', {
        fileId: fileId,
      });
    }
    if (!contentRow)
      throw Object.assign(
        createEditorCoreDisplayError(`File content not found: ${fileId}`, 'fs.contentNotFound', {
          fileId: fileId,
        }),
        {
          code: 'FILE_CONTENT_MISSING',
        },
      );
    const confirmation = normalization?.value;
    const acknowledgedNormalization =
      isPlainRecord(confirmation) &&
      state &&
      confirmation.docType === state.docType &&
      confirmation.remoteId === state.remoteId &&
      confirmation.localRevision === state.localRevision &&
      confirmation.remoteNodeRevision === state.remoteNodeRevision &&
      confirmation.remoteContentRevision === state.remoteContentRevision &&
      confirmation.submittedContent !== undefined &&
      JSON.stringify(base?.value) === JSON.stringify(contentRow.content)
        ? { submittedContent: confirmation.submittedContent as FileContent }
        : undefined;
    return {
      // Bind identity and remote versions to the same transaction as the content.
      node: {
        ...node,
        ...(state
          ? {
              syncStatus: state.status,
              localRevision: state.localRevision,
              remoteId: state.remoteId,
              remoteNodeRevision: state.remoteNodeRevision,
              remoteContentRevision: state.remoteContentRevision,
            }
          : {}),
      },
      content: contentRow.content,
      localRevision: state?.localRevision ?? node.updatedAt,
      ...(acknowledgedNormalization ? { acknowledgedNormalization } : {}),
    };
  }

  async writeFileAtomic(
    projectId: string,
    fileId: string,
    content: FileContent,
    options?: { expectedLocalRevision?: number | undefined; trackSync?: boolean | undefined },
  ): Promise<VersionedFileContent> {
    return await this.writeFileTransaction(
      projectId,
      fileId,
      content,
      options?.trackSync !== false,
      options,
    );
  }

  async writeRemoteFileAtomic(
    projectId: string,
    fileId: string,
    content: FileContent,
    state: WorkspaceFileSyncState,
    expectedGeneration: string,
    baseContent?: FileContent,
  ): Promise<VersionedFileContent> {
    const generationError = (storedGeneration?: unknown) =>
      Object.assign(
        createEditorCoreDisplayError(
          'Project generation changed or local work prevents cache replacement',
          'fs.cacheReplacementBlocked',
          {},
        ),
        {
          code:
            !isWorkspaceCounter(expectedGeneration) || !isWorkspaceCounter(storedGeneration)
              ? 'PROJECT_GENERATION_REQUIRED'
              : 'PROJECT_GENERATION_CHANGED',
        },
      );
    if (!isWorkspaceCounter(expectedGeneration)) throw generationError();
    const db = await this.getDB(projectId);
    const now = Date.now();
    const transaction = db.transaction(
      ['fs_nodes', 'fs_content', SYNC_STATE_STORE, SEARCH_INDEX_STORE, WORKSPACE_META_STORE],
      'readwrite',
    );
    const nodeStore = transaction.objectStore('fs_nodes');
    const contentStore = transaction.objectStore('fs_content');
    const syncStore = transaction.objectStore(SYNC_STATE_STORE);
    const searchStore = transaction.objectStore(SEARCH_INDEX_STORE);
    let updatedNode: FSNodeMetadata | undefined;
    let currentNode: FSNodeMetadata | undefined;
    let currentState: WorkspaceFileSyncState | undefined;
    let currentGeneration: unknown;
    let nodeLoaded = false;
    let stateLoaded = false;
    let generationLoaded = false;
    let generationBlocked = false;
    let writeBlocked = false;
    let applied = false;
    const applyWhenReady = () => {
      if (!nodeLoaded || !stateLoaded || !generationLoaded || applied) return;
      if (currentGeneration !== expectedGeneration) {
        generationBlocked = true;
        transaction.abort();
        return;
      }
      if (!currentNode || currentNode.type !== 'file' || !currentState) {
        transaction.abort();
        return;
      }
      const metadataPending =
        currentState.pendingChange === 'metadata' &&
        ['pending', 'syncing', 'error'].includes(currentState.status);
      const metadataRead =
        state.pendingChange === 'metadata' &&
        ['pending', 'syncing', 'error'].includes(state.status);
      const revisionChanged =
        currentState.remoteId !== state.remoteId ||
        currentState.docType !== state.docType ||
        (!metadataPending && currentState.localRevision !== state.localRevision) ||
        (!metadataPending &&
          !metadataRead &&
          currentState.remoteNodeRevision !== state.remoteNodeRevision) ||
        currentState.remoteContentRevision !== state.remoteContentRevision;
      if (
        revisionChanged ||
        (!metadataPending && !['metadata-only', 'clean'].includes(currentState.status))
      ) {
        writeBlocked = true;
        transaction.abort();
        return;
      }
      applied = true;
      updatedNode = {
        ...currentNode,
        contentCached: true,
        updatedAt: Math.max(currentNode.updatedAt, now),
        size: JSON.stringify(content).length,
      };
      Object.assign(updatedNode, contentDerivedMetadata(updatedNode.docType, content));
      nodeStore.put(updatedNode);
      contentStore.put({ fileId, content, updatedAt: now });
      transaction.objectStore(WORKSPACE_META_STORE).put({
        key: `workspace-sync:base:${fileId}`,
        value: baseContent ?? content,
        updatedAt: now,
      });
      searchStore.put({ fileId, text: fileContentToSearchText(content), updatedAt: now });
      syncStore.put({
        ...currentState,
        // Hydration confirms a content base only. Directory edits can advance
        // while the request is in flight and must retain their own sync state.
        ...(!metadataPending ? state : {}),
        fileId,
        status: metadataPending ? currentState.status : 'clean',
        pendingChange: metadataPending ? 'metadata' : undefined,
        localRevision: currentState.localRevision,
        remoteNodeRevision: currentState.remoteNodeRevision,
        updatedAt: now,
      } satisfies WorkspaceFileSyncState);
    };
    const nodeRequest = nodeStore.get(fileId);
    nodeRequest.onsuccess = () => {
      currentNode = nodeRequest.result as FSNodeMetadata | undefined;
      nodeLoaded = true;
      applyWhenReady();
    };
    const stateRequest = syncStore.get(fileId);
    stateRequest.onsuccess = () => {
      currentState = stateRequest.result as WorkspaceFileSyncState | undefined;
      stateLoaded = true;
      applyWhenReady();
    };
    const generationRequest = transaction
      .objectStore(WORKSPACE_META_STORE)
      .get('workspace-sync:generation');
    generationRequest.onsuccess = () => {
      currentGeneration = (generationRequest.result as WorkspaceMetaRecord | undefined)?.value;
      generationLoaded = true;
      applyWhenReady();
    };
    try {
      await waitForTransaction(transaction, `IndexedDB remote content write failed: ${fileId}`);
    } catch (error) {
      if (generationBlocked) throw generationError(currentGeneration);
      if (writeBlocked) {
        throw createEditorCoreDisplayError(
          `Local file changed while remote content was loading: ${fileId}`,
          'fs.remoteLoadingLocalChanged',
          { fileId: fileId },
          {
            cause: error,
          },
        );
      }
      throw error;
    }
    if (!updatedNode) {
      throw createEditorCoreDisplayError(`File not found: ${fileId}`, 'fs.fileNotFound', {
        fileId: fileId,
      });
    }
    return {
      node: updatedNode,
      content,
      localRevision: currentState!.localRevision,
    };
  }

  async cacheDerivedFilesAtomic(
    projectId: string,
    request: WorkspaceDerivedFilesCacheRequest,
  ): Promise<WorkspaceDerivedFilesCacheResult> {
    const reject = (code: string): never => {
      throw Object.assign(
        createEditorCoreDisplayError(
          'Local file changed while remote content was loading: ' + request.ownerId,
          'fs.remoteLoadingLocalChanged',
          { fileId: request.ownerId },
        ),
        { code },
      );
    };
    if (!isWorkspaceCounter(request.expectedGeneration)) reject('PROJECT_GENERATION_REQUIRED');
    if (
      request.expectedOwnerState.fileId !== request.ownerId ||
      request.expectedOwnerNode.id !== request.ownerId ||
      !request.expectedOwnerState.remoteId ||
      !request.expectedOwnerState.docType ||
      request.entries.some(
        ({ node, content }) =>
          node.id === request.ownerId ||
          !node.id ||
          !node.path.startsWith('/') ||
          (node.type === 'directory' && content !== undefined) ||
          (node.type === 'file' && !node.docType),
      ) ||
      new Set(request.entries.map(({ node }) => node.id)).size !== request.entries.length
    )
      reject('WORKSPACE_DERIVED_CACHE_CHANGED');
    const db = await this.getDB(projectId);
    const transaction = db.transaction(
      ['fs_nodes', 'fs_content', SYNC_STATE_STORE, SEARCH_INDEX_STORE, WORKSPACE_META_STORE],
      'readwrite',
    );
    const completed = waitForTransaction(transaction, 'IndexedDB derived file cache failed');
    void completed.catch(() => undefined);
    try {
      const [nodes, contentKeys, states, generation] = await Promise.all([
        getAll<FSNodeMetadata>(transaction.objectStore('fs_nodes')),
        getAllKeys(transaction.objectStore('fs_content')),
        getAll<WorkspaceFileSyncState>(transaction.objectStore(SYNC_STATE_STORE)),
        getByKey<WorkspaceMetaRecord>(
          transaction.objectStore(WORKSPACE_META_STORE),
          'workspace-sync:generation',
        ),
      ]);
      const currentGeneration = generation?.value;
      if (!isWorkspaceCounter(currentGeneration)) reject('PROJECT_GENERATION_REQUIRED');
      if (currentGeneration !== request.expectedGeneration) reject('PROJECT_GENERATION_CHANGED');
      const nodesById = new Map(nodes.map((node) => [node.id, node]));
      const statesById = new Map(states.map((state) => [state.fileId, state]));
      const owner = nodesById.get(request.ownerId);
      const ownerState = statesById.get(request.ownerId);
      const ownerFields = (state: WorkspaceFileSyncState) => [
        state.fileId,
        state.docType,
        state.remoteId,
        state.localRevision,
        state.remoteNodeRevision,
        state.remoteContentRevision,
      ];
      const ownerMetadataPending =
        ownerState?.pendingChange === 'metadata' &&
        ['pending', 'syncing', 'error'].includes(ownerState.status);
      if (
        owner?.type !== 'file' ||
        owner.type !== request.expectedOwnerNode.type ||
        owner.docType !== request.expectedOwnerNode.docType ||
        owner.path !== request.expectedOwnerNode.path ||
        owner.parentId !== request.expectedOwnerNode.parentId ||
        owner.name !== request.expectedOwnerNode.name ||
        !ownerState ||
        owner.docType !== request.expectedOwnerState.docType ||
        JSON.stringify(ownerFields(ownerState)) !==
          JSON.stringify(ownerFields(request.expectedOwnerState)) ||
        (!ownerMetadataPending && !['clean', 'metadata-only'].includes(ownerState.status))
      )
        reject('WORKSPACE_DERIVED_CACHE_CHANGED');
      const occupiedPaths = new Map(nodes.map((node) => [node.path.toLocaleLowerCase(), node.id]));
      const cachedIds = new Set(contentKeys.map(String));
      const result: WorkspaceDerivedFilesCacheResult = { hydratedFileIds: [], skippedFileIds: [] };
      const skippedIds = new Set<string>();
      const nodeStore = transaction.objectStore('fs_nodes');
      for (const { node, content } of [...request.entries].sort(
        (left, right) => left.node.path.split('/').length - right.node.path.split('/').length,
      )) {
        const existing = nodesById.get(node.id);
        const state = statesById.get(node.id);
        const parent = node.parentId ? nodesById.get(node.parentId) : undefined;
        const parentPath = parent?.path ?? '';
        const occupied = occupiedPaths.get(node.path.toLocaleLowerCase());
        if (
          (node.parentId && (skippedIds.has(node.parentId) || parent?.type !== 'directory')) ||
          node.path !== `${parentPath}/${getNodePathSegment(node, node.name)}` ||
          (occupied !== undefined && occupied !== node.id) ||
          (existing &&
            (existing.type !== node.type ||
              existing.docType !== node.docType ||
              existing.path !== node.path ||
              existing.parentId !== node.parentId ||
              existing.name !== node.name)) ||
          (state && !['clean', 'metadata-only'].includes(state.status)) ||
          (node.type === 'file' && cachedIds.has(node.id))
        ) {
          result.skippedFileIds.push(node.id);
          skippedIds.add(node.id);
          continue;
        }
        if (!existing) {
          nodeStore.put(node);
          nodesById.set(node.id, node);
          occupiedPaths.set(node.path.toLocaleLowerCase(), node.id);
        }
        if (node.type !== 'file' || content === undefined) continue;
        const now = Date.now();
        const cachedNode = {
          ...(existing ?? node),
          contentCached: true,
          size: JSON.stringify(content).length,
          updatedAt: Math.max((existing ?? node).updatedAt, now),
          ...contentDerivedMetadata(node.docType, content),
        };
        nodeStore.put(cachedNode);
        transaction.objectStore('fs_content').put({ fileId: node.id, content, updatedAt: now });
        transaction.objectStore(SEARCH_INDEX_STORE).put({
          fileId: node.id,
          text: fileContentToSearchText(content),
          updatedAt: now,
        });
        nodesById.set(node.id, cachedNode);
        cachedIds.add(node.id);
        result.hydratedFileIds.push(node.id);
      }
      await completed;
      return result;
    } catch (error) {
      try {
        transaction.abort();
      } catch {
        /* already aborted */
      }
      await completed.catch(() => undefined);
      throw error;
    }
  }

  async replaceCleanRemoteFileAtomic(
    projectId: string,
    fileId: string,
    content: FileContent,
    replacement: WorkspaceCleanRemoteFileReplacement,
  ): Promise<VersionedFileContent> {
    const db = await this.getDB(projectId);
    const transaction = db.transaction(
      [
        'fs_nodes',
        'fs_content',
        SYNC_STATE_STORE,
        SEARCH_INDEX_STORE,
        WORKSPACE_META_STORE,
        OUTBOX_STORE,
        CONFLICT_STORE,
      ],
      'readwrite',
    );
    const completed = waitForTransaction(transaction, 'IndexedDB clean remote reload failed');
    void completed.catch(() => undefined);
    try {
      const [node, current, generation, queued, conflicts] = await Promise.all([
        getByKey<FSNodeMetadata>(transaction.objectStore('fs_nodes'), fileId),
        getByKey<WorkspaceFileSyncState>(transaction.objectStore(SYNC_STATE_STORE), fileId),
        getByKey<WorkspaceMetaRecord>(
          transaction.objectStore(WORKSPACE_META_STORE),
          'workspace-sync:generation',
        ),
        getAll<WorkspaceOutboxRecord>(transaction.objectStore(OUTBOX_STORE)),
        getAll<WorkspaceConflictRecord>(transaction.objectStore(CONFLICT_STORE)),
      ]);
      const expected = replacement.expectedState;
      const identities = new Set([fileId, expected.remoteId]);
      if (
        !node ||
        node.type !== 'file' ||
        !current ||
        current.fileId !== fileId ||
        expected.fileId !== fileId ||
        node.docType !== current.docType ||
        !current.remoteId ||
        !['clean', 'metadata-only'].includes(current.status) ||
        current.pendingChange ||
        JSON.stringify(current) !== JSON.stringify(expected) ||
        generation?.value !== replacement.expectedGeneration ||
        !replacement.remoteNodeRevision ||
        !replacement.remoteContentRevision ||
        queued.some((record) =>
          [...record.aggregateIds, ...(record.blockedFileIds ?? [])].some(
            (id) => id === '*' || identities.has(id),
          ),
        ) ||
        conflicts.some(
          (record) => identities.has(record.fileId) || identities.has(record.remoteFileId),
        )
      ) {
        throw Object.assign(
          createEditorCoreDisplayError(
            'The local file changed or has unresolved synchronization; its content was preserved.',
            'fs.remoteLoadingLocalChanged',
            { fileId },
          ),
          { code: 'WORKSPACE_RELOAD_LOCAL_CHANGED' },
        );
      }
      replacement.beforeApply?.();
      const now = Date.now();
      const nextState: WorkspaceFileSyncState = {
        ...current,
        status: 'clean',
        pendingChange: undefined,
        lastError: undefined,
        localRevision: current.localRevision + 1,
        remoteNodeRevision: replacement.remoteNodeRevision,
        remoteContentRevision: replacement.remoteContentRevision,
        lastSyncedDigest: replacement.lastSyncedDigest,
        updatedAt: now,
      };
      const updatedNode: FSNodeMetadata = {
        ...node,
        ...contentDerivedMetadata(node.docType, content),
        contentCached: true,
        remoteNodeRevision: replacement.remoteNodeRevision,
        remoteContentRevision: replacement.remoteContentRevision,
        updatedAt: Math.max(node.updatedAt, now),
        size: JSON.stringify(content).length,
      };
      transaction.objectStore('fs_nodes').put(updatedNode);
      transaction.objectStore('fs_content').put({ fileId, content, updatedAt: now });
      transaction.objectStore(SYNC_STATE_STORE).put(nextState);
      transaction.objectStore(SEARCH_INDEX_STORE).put({
        fileId,
        text: fileContentToSearchText(content),
        updatedAt: now,
      });
      transaction.objectStore(WORKSPACE_META_STORE).put({
        key: `workspace-sync:base:${fileId}`,
        value: content,
        updatedAt: now,
      });
      transaction
        .objectStore(WORKSPACE_META_STORE)
        .delete(`workspace-sync:normalization:${fileId}`);
      if (replacement.repairMarker)
        transaction.objectStore(WORKSPACE_META_STORE).put(replacement.repairMarker);
      await completed;
      return { node: updatedNode, content, localRevision: nextState.localRevision };
    } catch (error) {
      try {
        transaction.abort();
      } catch {
        /* Preserve the original failure. */
      }
      await completed.catch(() => undefined);
      throw error;
    }
  }

  async applyRemoteMetadataSnapshot(
    projectId: string,
    entries: WorkspaceRemoteMetadataEntry[],
    tombstonedFileIds: string[] = [],
    options: WorkspaceRemoteMetadataApplyOptions = {},
  ): Promise<WorkspaceRemoteMetadataApplyResult> {
    const db = await this.getDB(projectId);
    const mode = options.mode ?? 'replace';
    const transaction = db.transaction(
      [
        'fs_nodes',
        'fs_content',
        SYNC_STATE_STORE,
        SEARCH_INDEX_STORE,
        WORKSPACE_META_STORE,
        CONFLICT_STORE,
        CONFLICT_METADATA_STORE,
        OUTBOX_METADATA_STORE,
        OUTBOX_STORE,
      ],
      'readwrite',
    );
    const completion = waitForTransaction(transaction, 'IndexedDB remote metadata apply failed');
    const nodeStore = transaction.objectStore('fs_nodes');
    const contentStore = transaction.objectStore('fs_content');
    const stateStore = transaction.objectStore(SYNC_STATE_STORE);
    const searchStore = transaction.objectStore(SEARCH_INDEX_STORE);
    const metaStore = transaction.objectStore(WORKSPACE_META_STORE);
    const [
      currentNodes,
      currentStates,
      contentKeys,
      revisionRecord,
      generationRecord,
      queued,
      conflicts,
    ] = await Promise.all([
      getAll<FSNodeMetadata>(nodeStore),
      getAll<WorkspaceFileSyncState>(stateStore),
      getAllKeys(contentStore),
      getByKey<WorkspaceMetaRecord>(metaStore, 'workspace-sync:revision'),
      getByKey<WorkspaceMetaRecord>(metaStore, 'workspace-sync:generation'),
      getAll<WorkspaceOutboxMetadata>(transaction.objectStore(OUTBOX_METADATA_STORE)),
      getAll<WorkspaceConflictMetadata>(transaction.objectStore(CONFLICT_METADATA_STORE)),
    ]);
    const currentGeneration = generationRecord?.value;
    const generationReplacement = options.replaceGeneration !== undefined;
    const pendingLocal =
      currentStates.some((state) => !['clean', 'metadata-only'].includes(state.status)) ||
      queued.length > 0 ||
      conflicts.length > 0;
    if (
      (generationReplacement &&
        (mode !== 'replace' ||
          !options.projectVersion ||
          currentGeneration !== options.replaceGeneration?.expectedGeneration ||
          pendingLocal)) ||
      (!generationReplacement &&
        options.projectVersion &&
        currentGeneration !== undefined &&
        currentGeneration !== options.projectVersion.generation)
    ) {
      await completion;
      throw Object.assign(
        createEditorCoreDisplayError(
          'Project generation changed or local work prevents cache replacement',
          'fs.cacheReplacementBlocked',
          {},
        ),
        { code: 'PROJECT_GENERATION_CHANGED' },
      );
    }
    const currentRevision = typeof revisionRecord?.value === 'string' ? revisionRecord.value : '0';
    const incomingRevision = options.revision ?? currentRevision;
    const expectedMatches =
      options.expectedRevision === undefined || options.expectedRevision === currentRevision;
    const isStale =
      !generationReplacement && compareRevision(incomingRevision, currentRevision) < 0;
    if (!expectedMatches || isStale) {
      await completion;
      return {
        snapshot: await this.getWorkspaceSnapshot(projectId),
        conflictedFileIds: [],
        pathConflicts: [],
        removedFileIds: [],
        invalidatedContentFileIds: [],
        applied: false,
        revision: currentRevision,
      };
    }
    const remoteById = new Map(entries.map((entry) => [entry.node.id, entry]));
    const currentNodeById = new Map(currentNodes.map((node) => [node.id, node]));
    const currentStateById = new Map(currentStates.map((state) => [state.fileId, state]));
    const cachedContentIds = new Set(contentKeys.map(String));
    const tombstones = new Set(tombstonedFileIds);
    const protectedStatuses = new Set<WorkspaceFileSyncState['status']>([
      'local-only',
      'pending',
      'syncing',
      'conflict',
      'error',
      'recovery',
    ]);
    const nextNodes = new Map<string, FSNodeMetadata>();
    const nextStates = new Map<string, WorkspaceFileSyncState>();
    const occupiedPaths = new Map<string, string>();
    const removedFileIds: string[] = [];
    const invalidatedContentFileIds: string[] = [];
    const conflictedFileIds: string[] = [];
    const pathConflicts: Array<{ remoteFileId: string; localFileId: string }> = [];
    const pathConflictLocalIds = new Set<string>();
    const appliedRemoteIds = new Set<string>();
    const entryDepthById = new Map<string, number>();
    const entryDepth = (fileId: string, visiting = new Set<string>()): number => {
      const cached = entryDepthById.get(fileId);
      if (cached !== undefined) return cached;
      const entry = remoteById.get(fileId);
      if (!entry?.node.parentId || visiting.has(fileId)) return 0;
      visiting.add(fileId);
      const depth = 1 + entryDepth(entry.node.parentId, visiting);
      visiting.delete(fileId);
      entryDepthById.set(fileId, depth);
      return depth;
    };
    const orderedEntries = [...entries].sort(
      (left, right) => entryDepth(left.node.id) - entryDepth(right.node.id),
    );
    const protectLocalPathConflict = (localFileId: string): void => {
      const localNode = nextNodes.get(localFileId) ?? currentNodeById.get(localFileId);
      if (!localNode) return;
      const state = nextStates.get(localFileId) ?? currentStateById.get(localFileId);
      nextStates.set(localFileId, {
        ...(state ?? {}),
        fileId: localFileId,
        ...(localNode.type === 'file' ? { docType: localNode.docType } : {}),
        status: 'conflict',
        localRevision: Math.max(1, state?.localRevision ?? 0),
        updatedAt: Date.now(),
      });
      pathConflictLocalIds.add(localFileId);
    };

    // A pending local delete intentionally has sync state without a local node.
    // Keep that durable state while applying a remote snapshot so the outbox can
    // still be retried or resolved as an entire transaction.
    for (const state of currentStates) {
      if (!currentNodeById.has(state.fileId) && protectedStatuses.has(state.status)) {
        nextStates.set(state.fileId, state);
      }
    }

    for (const node of currentNodes) {
      const state = currentStateById.get(node.id);
      const isProtected = Boolean(state && protectedStatuses.has(state.status));
      const isKnownRemote =
        Boolean(state?.remoteId) || ['clean', 'metadata-only'].includes(state?.status ?? '');
      if (tombstones.has(node.id) && !isProtected) {
        removedFileIds.push(node.id);
        continue;
      }
      if (mode === 'replace' && isKnownRemote && !remoteById.has(node.id) && !isProtected) {
        removedFileIds.push(node.id);
        continue;
      }
      if (mode === 'merge' || !remoteById.has(node.id) || isProtected) {
        nextNodes.set(node.id, node);
        occupiedPaths.set(node.path.toLocaleLowerCase(), node.id);
        if (state) nextStates.set(node.id, state);
      }
    }

    for (const entry of orderedEntries) {
      const currentNode = currentNodeById.get(entry.node.id);
      const currentState = currentStateById.get(entry.node.id);
      if (currentState && protectedStatuses.has(currentState.status)) {
        const remoteVersionChanged =
          currentState.remoteNodeRevision !== entry.state.remoteNodeRevision ||
          currentState.remoteContentRevision !== entry.state.remoteContentRevision;
        if (remoteVersionChanged) {
          conflictedFileIds.push(entry.node.id);
          continue;
        }
        const identityUnchanged = Boolean(
          currentNode &&
          currentNode.type === entry.node.type &&
          currentNode.docType === entry.node.docType &&
          currentNode.name === entry.node.name &&
          currentNode.parentId === entry.node.parentId,
        );
        if (currentNode && identityUnchanged && currentNode.path !== entry.node.path) {
          const parentPath = entry.node.parentId ? nextNodes.get(entry.node.parentId)?.path : '';
          const expectedPath =
            parentPath === undefined
              ? undefined
              : `${parentPath}/${getNodePathSegment(entry.node, entry.node.name)}`;
          if (expectedPath === entry.node.path) {
            const currentPathKey = currentNode.path.toLocaleLowerCase();
            const nextPathKey = entry.node.path.toLocaleLowerCase();
            occupiedPaths.delete(currentPathKey);
            const occupiedBy = occupiedPaths.get(nextPathKey);
            if (occupiedBy && occupiedBy !== entry.node.id) {
              occupiedPaths.set(currentPathKey, entry.node.id);
              conflictedFileIds.push(entry.node.id);
              pathConflicts.push({
                remoteFileId: entry.node.id,
                localFileId: occupiedBy,
              });
              protectLocalPathConflict(occupiedBy);
              continue;
            }
            nextNodes.set(entry.node.id, { ...currentNode, path: entry.node.path });
            occupiedPaths.set(nextPathKey, entry.node.id);
          }
        }
        continue;
      }
      if (currentNode) occupiedPaths.delete(currentNode.path.toLocaleLowerCase());
      const pathKey = entry.node.path.toLocaleLowerCase();
      const occupiedBy = occupiedPaths.get(pathKey);
      if (occupiedBy && occupiedBy !== entry.node.id) {
        conflictedFileIds.push(entry.node.id);
        pathConflicts.push({ remoteFileId: entry.node.id, localFileId: occupiedBy });
        protectLocalPathConflict(occupiedBy);
        continue;
      }
      const contentRevisionChanged = Boolean(
        currentState?.remoteContentRevision &&
        entry.state.remoteContentRevision &&
        currentState.remoteContentRevision !== entry.state.remoteContentRevision,
      );
      const invalidateUntracked = Boolean(
        options.invalidateUntrackedContent &&
        cachedContentIds.has(entry.node.id) &&
        (!currentState ||
          (!currentState.remoteContentRevision && Boolean(entry.state.remoteContentRevision))),
      );
      const hasCachedContent =
        cachedContentIds.has(entry.node.id) &&
        !contentRevisionChanged &&
        !invalidateUntracked &&
        !generationReplacement;
      const nextState: WorkspaceFileSyncState = {
        ...entry.state,
        localRevision: currentState?.localRevision ?? entry.state.localRevision,
        status:
          entry.node.type === 'file' && !hasCachedContent ? 'metadata-only' : entry.state.status,
        updatedAt: Date.now(),
      };
      nextNodes.set(entry.node.id, {
        ...(currentNode ?? {}),
        ...entry.node,
        ...(entry.node.type === 'file' ? { contentCached: hasCachedContent } : {}),
      });
      nextStates.set(entry.node.id, nextState);
      occupiedPaths.set(pathKey, entry.node.id);
      appliedRemoteIds.add(entry.node.id);
      if (contentRevisionChanged || invalidateUntracked || generationReplacement) {
        invalidatedContentFileIds.push(entry.node.id);
      }
    }

    let removedInvalidRemoteParent = true;
    while (removedInvalidRemoteParent) {
      removedInvalidRemoteParent = false;
      for (const fileId of [...appliedRemoteIds]) {
        const node = nextNodes.get(fileId);
        if (!node?.parentId || nextNodes.has(node.parentId)) continue;
        nextNodes.delete(fileId);
        nextStates.delete(fileId);
        appliedRemoteIds.delete(fileId);
        if (!conflictedFileIds.includes(fileId)) conflictedFileIds.push(fileId);
        if (node.type === 'file' && !invalidatedContentFileIds.includes(fileId)) {
          invalidatedContentFileIds.push(fileId);
        }
        removedInvalidRemoteParent = true;
      }
    }

    if (options.recordConflicts) {
      const pathRemoteIds = new Set(pathConflicts.map((conflict) => conflict.remoteFileId));
      const observations = [
        ...pathConflicts.map(({ localFileId, remoteFileId }) => ({
          kind: 'path' as const,
          localFileId,
          remoteFileId,
        })),
        ...conflictedFileIds
          .filter((id) => !pathRemoteIds.has(id))
          .map((id) => ({
            kind: 'version' as const,
            localFileId: id,
            remoteFileId: id,
          })),
      ];
      for (const { kind, localFileId, remoteFileId } of observations) {
        const local = currentNodeById.get(localFileId);
        const remote = remoteById.get(remoteFileId);
        if (!local || !remote) continue;
        const conflict = createWorkspaceMetadataConflict(
          projectId,
          kind,
          local,
          kind === 'path' ? nextStates.get(localFileId) : currentStateById.get(localFileId),
          remote,
          incomingRevision,
        );
        const store = transaction.objectStore(CONFLICT_STORE);
        if (await getByKey<WorkspaceConflictRecord>(store, conflict.id)) continue;
        const [content, base] = await Promise.all([
          getByKey<{ content: FileContent }>(contentStore, localFileId),
          getByKey<WorkspaceMetaRecord>(metaStore, `workspace-sync:base:${localFileId}`),
        ]);
        if (content) conflict.local = content.content;
        if (base) conflict.base = base.value as FileContent;
        store.put(conflict);
        transaction.objectStore(CONFLICT_METADATA_STORE).put(conflictMetadata(conflict));
      }
    }

    if (mode === 'replace') {
      nodeStore.clear();
      stateStore.clear();
      for (const node of nextNodes.values()) nodeStore.put(node);
      for (const state of nextStates.values()) stateStore.put(state);
    } else {
      const changedIds = new Set([
        ...entries.map((entry) => entry.node.id),
        ...pathConflictLocalIds,
      ]);
      for (const fileId of [...removedFileIds, ...changedIds]) {
        nodeStore.delete(fileId);
        stateStore.delete(fileId);
      }
      for (const fileId of changedIds) {
        const node = nextNodes.get(fileId);
        const state = nextStates.get(fileId);
        if (node) nodeStore.put(node);
        if (state) stateStore.put(state);
      }
    }
    for (const fileId of [...removedFileIds, ...invalidatedContentFileIds]) {
      contentStore.delete(fileId);
      searchStore.delete(fileId);
      metaStore.delete(`workspace-sync:normalization:${fileId}`);
    }
    if (
      mode === 'replace' &&
      options.projectVersion &&
      isWorkspaceCounter(options.projectVersion.generation) &&
      (generationReplacement || currentGeneration === options.projectVersion.generation)
    ) {
      let fullQueued: WorkspaceOutboxRecord[] | undefined;
      for (const fileId of appliedRemoteIds) {
        const state = currentStateById.get(fileId);
        if (
          tombstones.has(fileId) ||
          cachedContentIds.has(fileId) ||
          (state && (protectedStatuses.has(state.status) || state.pendingChange !== undefined)) ||
          conflicts.some(
            (conflict) => conflict.fileId === fileId || conflict.remoteFileId === fileId,
          ) ||
          !(await getByKey<WorkspaceMetaRecord>(metaStore, workspaceArchivedAliasKey(fileId)))
        )
          continue;
        // Legacy payload references are checked only when retiring a real marker, not on ordinary pulls.
        fullQueued ??= queued.length
          ? await getAll<WorkspaceOutboxRecord>(transaction.objectStore(OUTBOX_STORE))
          : [];
        if (
          fullQueued.some((record) => {
            const operations = isPlainRecord(record.payload)
              ? record.payload.operations
              : undefined;
            return (
              (Array.isArray(record.aggregateIds) && record.aggregateIds.includes(fileId)) ||
              Object.hasOwn(record.localRevisions ?? {}, fileId) ||
              (Array.isArray(operations) &&
                operations.some(
                  (operation: unknown) =>
                    isPlainRecord(operation) &&
                    (operation.nodeId === fileId ||
                      (isPlainRecord(operation.node) && operation.node.id === fileId)),
                ))
            );
          })
        )
          continue;
        metaStore.delete(workspaceArchivedAliasKey(fileId));
      }
    }
    metaStore.put({
      key: 'workspace-sync:revision',
      value: incomingRevision,
      updatedAt: Date.now(),
    } satisfies WorkspaceMetaRecord);
    if (options.projectVersion) {
      metaStore.put({
        key: 'workspace-sync:generation',
        value: options.projectVersion.generation,
        updatedAt: Date.now(),
      } satisfies WorkspaceMetaRecord);
      metaStore.put({
        key: 'workspace-sync:project-revision',
        value: options.projectVersion.projectRevision,
        updatedAt: Date.now(),
      } satisfies WorkspaceMetaRecord);
    }
    await completion;
    return {
      snapshot: await this.getWorkspaceSnapshot(projectId),
      conflictedFileIds,
      pathConflicts,
      removedFileIds,
      invalidatedContentFileIds,
      applied: true,
      revision: incomingRevision,
    };
  }

  async advanceWorkspaceRevision(projectId: string, revision: string): Promise<string> {
    const db = await this.getDB(projectId);
    const transaction = db.transaction(WORKSPACE_META_STORE, 'readwrite');
    const completion = waitForTransaction(transaction, 'IndexedDB revision update failed');
    const store = transaction.objectStore(WORKSPACE_META_STORE);
    const current = await getByKey<WorkspaceMetaRecord>(store, 'workspace-sync:revision');
    const currentRevision = typeof current?.value === 'string' ? current.value : '0';
    const nextRevision =
      compareRevision(revision, currentRevision) >= 0 ? revision : currentRevision;
    if (nextRevision !== currentRevision) {
      store.put({
        key: 'workspace-sync:revision',
        value: nextRevision,
        updatedAt: Date.now(),
      } satisfies WorkspaceMetaRecord);
    }
    await completion;
    return nextRevision;
  }

  async listFileSyncStates(projectId: string): Promise<WorkspaceFileSyncState[]> {
    const db = await this.getDB(projectId);
    return await tx<WorkspaceFileSyncState[]>(db, SYNC_STATE_STORE, 'readonly', (transaction) =>
      getAll<WorkspaceFileSyncState>(transaction.objectStore(SYNC_STATE_STORE)),
    );
  }

  async getFileSyncState(
    projectId: string,
    fileId: string,
  ): Promise<WorkspaceFileSyncState | undefined> {
    const db = await this.getDB(projectId);
    return await tx<WorkspaceFileSyncState | undefined>(
      db,
      SYNC_STATE_STORE,
      'readonly',
      (transaction) => getByKey(transaction.objectStore(SYNC_STATE_STORE), fileId),
    );
  }

  async putFileSyncState(projectId: string, state: WorkspaceFileSyncState): Promise<void> {
    const db = await this.getDB(projectId);
    await tx<void>(db, SYNC_STATE_STORE, 'readwrite', (transaction) =>
      putRecord(transaction.objectStore(SYNC_STATE_STORE), this.normalizeSyncState(state)),
    );
  }

  async setFileSyncStatusIfRevision(
    projectId: string,
    fileId: string,
    expectedLocalRevision: number,
    status: WorkspaceFileSyncState['status'],
    lastError?: string,
  ): Promise<void> {
    const db = await this.getDB(projectId);
    const transaction = db.transaction(SYNC_STATE_STORE, 'readwrite');
    const store = transaction.objectStore(SYNC_STATE_STORE);
    const request = store.get(fileId);
    request.onsuccess = () => {
      const current = request.result as WorkspaceFileSyncState | undefined;
      if (!current || current.localRevision !== expectedLocalRevision) return;
      if (
        (current.status === 'conflict' || current.status === 'recovery') &&
        status !== current.status
      )
        return;
      const next = { ...current, status, updatedAt: Date.now() };
      if (status === 'clean' || status === 'metadata-only') delete next.pendingChange;
      if (lastError) next.lastError = lastError;
      else delete next.lastError;
      store.put(next);
    };
    await waitForTransaction(transaction, '同步状态更新失败');
  }

  async deleteFileSyncState(projectId: string, fileId: string): Promise<void> {
    const db = await this.getDB(projectId);
    await tx<void>(db, SYNC_STATE_STORE, 'readwrite', (transaction) =>
      deleteRecord(transaction.objectStore(SYNC_STATE_STORE), fileId),
    );
  }

  async listOutboxMetadata(projectId: string): Promise<WorkspaceOutboxMetadata[]> {
    const db = await this.getDB(projectId);
    return tx(db, OUTBOX_METADATA_STORE, 'readonly', (transaction) =>
      getAll<WorkspaceOutboxMetadata>(transaction.objectStore(OUTBOX_METADATA_STORE)),
    );
  }
  async getOutboxRecord(projectId: string, id: string): Promise<WorkspaceOutboxRecord | undefined> {
    const db = await this.getDB(projectId);
    return tx(db, OUTBOX_STORE, 'readonly', (transaction) =>
      getByKey<WorkspaceOutboxRecord>(transaction.objectStore(OUTBOX_STORE), id),
    );
  }
  async listWorkspaceConflictMetadata(projectId: string): Promise<WorkspaceConflictMetadata[]> {
    const db = await this.getDB(projectId);
    return tx(db, CONFLICT_METADATA_STORE, 'readonly', (transaction) =>
      getAll<WorkspaceConflictMetadata>(transaction.objectStore(CONFLICT_METADATA_STORE)),
    );
  }
  async getWorkspaceConflict(
    projectId: string,
    id: string,
  ): Promise<WorkspaceConflictRecord | undefined> {
    const db = await this.getDB(projectId);
    return tx(db, CONFLICT_STORE, 'readonly', (transaction) =>
      getByKey<WorkspaceConflictRecord>(transaction.objectStore(CONFLICT_STORE), id),
    );
  }

  async listOutboxRecords(projectId: string): Promise<WorkspaceOutboxRecord[]> {
    const db = await this.getDB(projectId);
    return await tx<WorkspaceOutboxRecord[]>(db, OUTBOX_STORE, 'readonly', (transaction) =>
      getAll<WorkspaceOutboxRecord>(transaction.objectStore(OUTBOX_STORE)),
    );
  }

  async putOutboxRecord(projectId: string, record: WorkspaceOutboxRecord): Promise<void> {
    const db = await this.getDB(projectId);
    await tx<void>(db, [OUTBOX_STORE, OUTBOX_METADATA_STORE], 'readwrite', async (transaction) => {
      await Promise.all([
        putRecord(transaction.objectStore(OUTBOX_STORE), record),
        putRecord(transaction.objectStore(OUTBOX_METADATA_STORE), outboxMetadata(record)),
      ]);
    });
  }

  async putOutboxRecordIfCurrent(
    projectId: string,
    record: WorkspaceOutboxRecord,
  ): Promise<boolean> {
    const db = await this.getDB(projectId);
    return tx(
      db,
      [SYNC_STATE_STORE, OUTBOX_STORE, OUTBOX_METADATA_STORE],
      'readwrite',
      async (transaction) => {
        const revisions = Object.entries(record.localRevisions);
        const [states, queued] = await Promise.all([
          Promise.all(
            revisions.map(([fileId]) =>
              getByKey<WorkspaceFileSyncState>(transaction.objectStore(SYNC_STATE_STORE), fileId),
            ),
          ),
          getAll<WorkspaceOutboxMetadata>(transaction.objectStore(OUTBOX_METADATA_STORE)),
        ]);
        if (
          record.projectId !== projectId ||
          revisions.some(([, revision], index) => {
            const state = states[index];
            return (
              !state ||
              state.localRevision !== revision ||
              !['local-only', 'pending', 'syncing', 'error'].includes(state.status)
            );
          }) ||
          queued.some(
            (existing) =>
              existing.id === record.id ||
              revisions.some(
                ([fileId, revision]) => (existing.localRevisions[fileId] ?? -1) >= revision,
              ),
          )
        ) {
          return false;
        }
        await Promise.all([
          putRecord(transaction.objectStore(OUTBOX_STORE), record),
          putRecord(transaction.objectStore(OUTBOX_METADATA_STORE), outboxMetadata(record)),
        ]);
        return true;
      },
    );
  }

  async deleteOutboxRecord(projectId: string, operationId: string): Promise<void> {
    const db = await this.getDB(projectId);
    await tx<void>(db, [OUTBOX_STORE, OUTBOX_METADATA_STORE], 'readwrite', async (transaction) => {
      await Promise.all([
        deleteRecord(transaction.objectStore(OUTBOX_STORE), operationId),
        deleteRecord(transaction.objectStore(OUTBOX_METADATA_STORE), operationId),
      ]);
    });
  }

  async listWorkspaceConflicts(projectId: string): Promise<WorkspaceConflictRecord[]> {
    const db = await this.getDB(projectId);
    return await tx<WorkspaceConflictRecord[]>(db, CONFLICT_STORE, 'readonly', (transaction) =>
      getAll<WorkspaceConflictRecord>(transaction.objectStore(CONFLICT_STORE)),
    );
  }

  async putWorkspaceConflict(projectId: string, conflict: WorkspaceConflictRecord): Promise<void> {
    const db = await this.getDB(projectId);
    await tx<void>(
      db,
      [CONFLICT_STORE, CONFLICT_METADATA_STORE],
      'readwrite',
      async (transaction) => {
        await Promise.all([
          putRecord(transaction.objectStore(CONFLICT_STORE), conflict),
          putRecord(transaction.objectStore(CONFLICT_METADATA_STORE), conflictMetadata(conflict)),
        ]);
      },
    );
  }

  async deleteWorkspaceConflict(projectId: string, conflictId: string): Promise<void> {
    const db = await this.getDB(projectId);
    await tx<void>(
      db,
      [CONFLICT_STORE, CONFLICT_METADATA_STORE],
      'readwrite',
      async (transaction) => {
        await Promise.all([
          deleteRecord(transaction.objectStore(CONFLICT_STORE), conflictId),
          deleteRecord(transaction.objectStore(CONFLICT_METADATA_STORE), conflictId),
        ]);
      },
    );
  }

  async getWorkspaceMeta<T>(projectId: string, key: string): Promise<T | undefined> {
    const db = await this.getDB(projectId);
    const record = await tx<WorkspaceMetaRecord | undefined>(
      db,
      WORKSPACE_META_STORE,
      'readonly',
      (transaction) => getByKey(transaction.objectStore(WORKSPACE_META_STORE), key),
    );
    return record?.value as T | undefined;
  }

  async listSyncRecoveryBackups(projectId: string): Promise<WorkspaceSyncRecoveryBackup[]> {
    const db = await this.getDB(projectId);
    const transaction = db.transaction(WORKSPACE_META_STORE, 'readwrite');
    const completed = waitForTransaction(transaction, '读取本地恢复备份失败');
    void completed.catch(() => undefined);
    try {
      const store = transaction.objectStore(WORKSPACE_META_STORE);
      const backups = retainLatestRecoveryBackups(store, await getRecoveryBackupRecords(store));
      await completed;
      return backups;
    } catch (error) {
      try {
        transaction.abort();
      } catch {
        /* already aborted */
      }
      await completed.catch(() => undefined);
      throw error;
    }
  }

  async acknowledgeWorkspaceCommit(
    projectId: string,
    acknowledged: WorkspaceOutboxRecord,
    revisions: Array<{ fileId: string; nodeRevision?: string; contentRevision?: string }>,
    bases: Record<string, FileContent>,
    workspaceRevision?: string,
    options?: {
      deletedFileIds?: string[];
      modules?: Record<string, string>;
      committedContents?: Record<
        string,
        {
          content: FileContent;
          submittedContent: FileContent;
          lastSyncedDigest: string;
        }
      >;
    },
  ): Promise<void> {
    const db = await this.getDB(projectId);
    const transaction = db.transaction(
      [
        'fs_nodes',
        'fs_content',
        SEARCH_INDEX_STORE,
        SYNC_STATE_STORE,
        OUTBOX_STORE,
        OUTBOX_METADATA_STORE,
        WORKSPACE_META_STORE,
        CONFLICT_STORE,
        CONFLICT_METADATA_STORE,
      ],
      'readwrite',
    );
    const completed = waitForTransaction(transaction, '同步确认写入失败');
    void completed.catch(() => undefined);
    try {
      const [states, queued, conflicts] = await Promise.all([
        getAll<WorkspaceFileSyncState>(transaction.objectStore(SYNC_STATE_STORE)),
        getAll<WorkspaceOutboxRecord>(transaction.objectStore(OUTBOX_STORE)),
        getAll<WorkspaceConflictMetadata>(transaction.objectStore(CONFLICT_METADATA_STORE)),
      ]);
      const command = acknowledged.payload as {
        operations?: Array<{
          nodeId: string;
          kind?: string;
          docType?: string;
          draft?: Record<string, unknown>;
          expectedNodeRevision?: string;
          expectedContentRevision?: string;
        }>;
      };
      const deleted = new Set(options?.deletedFileIds ?? []);
      const newerRemote = (current: string | undefined, next: string | undefined) =>
        Boolean(
          current &&
          next &&
          /^\d+$/.test(current) &&
          /^\d+$/.test(next) &&
          BigInt(current) > BigInt(next),
        );
      for (const state of states) {
        if (state.localRevision !== acknowledged.localRevisions[state.fileId]) continue;
        const received = revisions.find((revision) => revision.fileId === state.fileId);
        if (
          received &&
          (newerRemote(state.remoteNodeRevision, received.nodeRevision) ||
            newerRemote(state.remoteContentRevision, received.contentRevision))
        )
          continue;
        if (deleted.has(state.fileId))
          transaction.objectStore(SYNC_STATE_STORE).delete(state.fileId);
        else
          transaction
            .objectStore(SYNC_STATE_STORE)
            .put({ ...state, status: 'clean', pendingChange: undefined, updatedAt: Date.now() });
      }
      for (const revision of revisions) {
        const predecessor = command.operations?.find(
          (operation) => operation.nodeId === revision.fileId,
        );
        if (!predecessor) continue;
        const state = states.find((item) => item.fileId === revision.fileId);
        // A delayed receipt must not move a later remote base backwards.
        const staleReceipt =
          newerRemote(state?.remoteNodeRevision, revision.nodeRevision) ||
          newerRemote(state?.remoteContentRevision, revision.contentRevision);
        const committedContent = options?.committedContents?.[revision.fileId];
        if (state && !deleted.has(state.fileId) && !staleReceipt) {
          // An acknowledged local predecessor is causally before newer local edits.
          // Advance their base without marking those edits clean or replacing their body.
          transaction.objectStore(SYNC_STATE_STORE).put({
            ...state,
            status:
              state.localRevision === acknowledged.localRevisions[revision.fileId]
                ? 'clean'
                : state.status,
            pendingChange:
              state.localRevision === acknowledged.localRevisions[revision.fileId]
                ? undefined
                : state.pendingChange,
            ...(revision.nodeRevision ? { remoteNodeRevision: revision.nodeRevision } : {}),
            ...(revision.contentRevision
              ? { remoteContentRevision: revision.contentRevision }
              : {}),
            ...(committedContent ? { lastSyncedDigest: committedContent.lastSyncedDigest } : {}),
          });
        }
        const moduleId = options?.modules?.[revision.fileId];
        if ((moduleId !== undefined || committedContent) && !staleReceipt) {
          const node = await getByKey<FSNodeMetadata>(
            transaction.objectStore('fs_nodes'),
            revision.fileId,
          );
          if (node) {
            const nextNode = {
              ...node,
              ...(moduleId !== undefined ? { remoteModuleId: moduleId } : {}),
            };
            if (
              committedContent &&
              state &&
              node.type === 'file' &&
              !deleted.has(node.id) &&
              state.localRevision === acknowledged.localRevisions[node.id]
            ) {
              const { content } = committedContent;
              const updatedAt = Date.now();
              Object.assign(nextNode, {
                contentCached: true,
                updatedAt,
                size: JSON.stringify(content).length,
                ...contentDerivedMetadata(node.docType, content),
              });
              transaction.objectStore('fs_content').put({ fileId: node.id, content, updatedAt });
              transaction.objectStore(SEARCH_INDEX_STORE).put({
                fileId: node.id,
                text: fileContentToSearchText(content),
                updatedAt,
              });
              transaction.objectStore(WORKSPACE_META_STORE).put({
                key: `workspace-sync:normalization:${node.id}`,
                value: {
                  submittedContent: committedContent.submittedContent,
                  docType: state.docType,
                  remoteId: state.remoteId,
                  localRevision: state.localRevision,
                  remoteNodeRevision: revision.nodeRevision,
                  remoteContentRevision: revision.contentRevision,
                },
                updatedAt,
              });
            }
            transaction.objectStore('fs_nodes').put(nextNode);
          }
        }
        const originalModuleId = String(predecessor.draft?.moduleId ?? '');
        if (moduleId && !staleReceipt && moduleId !== originalModuleId)
          transaction.objectStore(WORKSPACE_META_STORE).put({
            key: `workspace-sync:module:${revision.fileId}`,
            value: { from: originalModuleId, to: moduleId },
            updatedAt: Date.now(),
          });
        if (!staleReceipt && bases[revision.fileId] !== undefined)
          transaction.objectStore(WORKSPACE_META_STORE).put({
            key: `workspace-sync:base:${revision.fileId}`,
            value: bases[revision.fileId],
            updatedAt: Date.now(),
          });
        if (staleReceipt) continue;
        if (
          !committedContent ||
          state?.localRevision !== acknowledged.localRevisions[revision.fileId]
        )
          transaction
            .objectStore(WORKSPACE_META_STORE)
            .delete(`workspace-sync:normalization:${revision.fileId}`);
        // Structured observations also remain intact when an older receipt arrives.
        // For a current receipt, require its exact predecessor and confirmed versions.
        for (const conflict of conflicts) {
          if (
            conflict.fileId !== revision.fileId ||
            conflict.observation?.kind !== 'version' ||
            conflict.remoteNodeRevision !== revision.nodeRevision ||
            conflict.remoteContentRevision !== revision.contentRevision ||
            conflict.observation.baseNodeRevision !== predecessor.expectedNodeRevision ||
            conflict.observation.baseContentRevision !== predecessor.expectedContentRevision
          )
            continue;
          transaction.objectStore(CONFLICT_STORE).delete(conflict.id);
          transaction.objectStore(CONFLICT_METADATA_STORE).delete(conflict.id);
        }
        // A pull can observe our committed version before its acknowledgment arrives.
        // Match the observed file versions, not the conflict ID encoding or pull revision.
        for (const conflict of conflicts) {
          if (
            conflict.projectId !== projectId ||
            conflict.fileId !== revision.fileId ||
            !conflict.id.startsWith('metadata-version:') ||
            !/^(snapshot|changes):/.test(conflict.operationId) ||
            (conflict.remoteFileId !== undefined && conflict.remoteFileId !== revision.fileId)
          )
            continue;
          const observedVersionMatches =
            (conflict.remoteNodeRevision !== undefined ||
              conflict.remoteContentRevision !== undefined) &&
            conflict.remoteNodeRevision === revision.nodeRevision &&
            conflict.remoteContentRevision === revision.contentRevision;
          const legacyObservationMatches =
            workspaceRevision !== undefined &&
            conflict.id === `metadata-version:${workspaceRevision}:${revision.fileId}` &&
            conflict.operationId.endsWith(`:${workspaceRevision}`) &&
            conflict.remoteNodeRevision === undefined &&
            conflict.remoteContentRevision === undefined;
          if (!observedVersionMatches && !legacyObservationMatches) continue;
          const original = await getByKey<WorkspaceConflictRecord>(
            transaction.objectStore(CONFLICT_STORE),
            conflict.id,
          );
          if (
            !original ||
            original.base !== undefined ||
            original.local !== undefined ||
            original.remote !== undefined
          )
            continue;
          transaction.objectStore(CONFLICT_STORE).delete(conflict.id);
          transaction.objectStore(CONFLICT_METADATA_STORE).delete(conflict.id);
        }
        for (const record of queued) {
          if (
            record.id === acknowledged.id ||
            record.state !== 'pending' ||
            record.attempts !== 0 ||
            (record.localRevisions[revision.fileId] ?? -1) <=
              (acknowledged.localRevisions[revision.fileId] ?? -1)
          )
            continue;
          const payload = record.payload as {
            operations?: Array<{
              nodeId: string;
              draft?: Record<string, unknown>;
              expectedNodeRevision?: string;
              expectedContentRevision?: string;
            }>;
          };
          let changed = false;
          for (const operation of payload.operations ?? []) {
            if (operation.nodeId !== revision.fileId) continue;
            if (
              moduleId &&
              operation.draft &&
              String(operation.draft.moduleId ?? '') === originalModuleId
            ) {
              operation.draft.moduleId = moduleId;
              changed = true;
            }
            if (
              operation.expectedNodeRevision === predecessor.expectedNodeRevision &&
              revision.nodeRevision
            ) {
              operation.expectedNodeRevision = revision.nodeRevision;
              changed = true;
            }
            if (
              operation.expectedContentRevision === predecessor.expectedContentRevision &&
              revision.contentRevision
            ) {
              operation.expectedContentRevision = revision.contentRevision;
              changed = true;
            }
          }
          if (changed) {
            transaction.objectStore(OUTBOX_STORE).put(record);
            transaction.objectStore(OUTBOX_METADATA_STORE).put(outboxMetadata(record));
          }
        }
      }
      await completed;
    } catch (error) {
      try {
        transaction.abort();
      } catch {
        // A completed transaction cannot be aborted; preserve the original failure.
      }
      await completed.catch(() => undefined);
      throw error;
    }
  }

  private async applyWorkspaceGenerationRecovery(
    projectId: string,
    request: WorkspaceRecoveryTransaction,
  ): Promise<void> {
    const generation = request.generationRecovery!;
    const rejectChanged = (): never => {
      throw Object.assign(
        createEditorCoreDisplayError(
          '恢复期间本地修改或同步任务发生变化，请重新核对版本',
          'recovery.localWorkChanged',
          {},
        ),
        { code: 'WORKSPACE_RECOVERY_LOCAL_CHANGED' },
      );
    };
    if (
      request.backup.reason !== 'generation-recovery' ||
      request.backup.generation !== generation.expectedGeneration ||
      !request.expectedNodes ||
      !request.expectedFileStates ||
      !request.expectedConflicts ||
      request.expectedWorkspaceRevision === undefined ||
      request.workspaceRevision === undefined ||
      !isWorkspaceCounter(generation.generation) ||
      !isWorkspaceCounter(generation.projectRevision) ||
      !isWorkspaceCounter(request.workspaceRevision) ||
      request.replacementOutbox.length !== 0 ||
      request.files.some((file) => {
        if (
          !file.node ||
          file.node.id !== file.fileId ||
          file.remove ||
          (file.state && file.state.fileId !== file.fileId)
        )
          return true;
        if (!file.localCopy)
          return (
            !file.state ||
            file.derivedFrom !== undefined ||
            file.content !== undefined ||
            file.state.localRevision !== 0 ||
            file.state.status !== (file.node.type === 'file' ? 'metadata-only' : 'clean') ||
            (file.node.type === 'file' && file.node.contentCached !== false)
          );
        if (
          file.node.remoteId !== undefined ||
          file.state?.remoteId !== undefined ||
          file.node.remoteNodeRevision !== undefined ||
          file.node.remoteContentRevision !== undefined ||
          file.state?.remoteNodeRevision !== undefined ||
          file.state?.remoteContentRevision !== undefined
        )
          return true;
        if (file.derivedFrom === undefined)
          return (
            !file.state ||
            file.node.type !== 'file' ||
            file.content === undefined ||
            file.state.status !== 'local-only' ||
            file.state.localRevision !== 1 ||
            file.node.contentCached !== true ||
            !file.node.docType ||
            file.state.docType !== file.node.docType
          );
        const owner = request.files.find((entry) => entry.fileId === file.derivedFrom);
        return (
          file.state !== undefined ||
          !owner?.localCopy ||
          owner.derivedFrom !== undefined ||
          owner.node?.type !== 'file' ||
          owner.node.docType !== 'react-page' ||
          owner.content === undefined ||
          owner.state?.status !== 'local-only' ||
          owner.state.localRevision !== 1 ||
          (file.node.type === 'directory'
            ? file.content !== undefined || file.node.docType !== undefined
            : file.node.docType !== 'react-page-module' ||
              typeof file.content !== 'string' ||
              file.node.contentCached !== true)
        );
      }) ||
      new Set(request.files.map((file) => file.fileId)).size !== request.files.length
    )
      rejectChanged();
    const db = await this.getDB(projectId);
    const transaction = db.transaction([...ALL_STORE_NAMES], 'readwrite');
    const completed = waitForTransaction(transaction, '工作区恢复事务失败');
    void completed.catch(() => undefined);
    try {
      const [nodes, contents, states, queued, conflicts, metadata, baselineRecords] =
        await Promise.all([
          getAll<FSNodeMetadata>(transaction.objectStore('fs_nodes')),
          getAll<{ fileId: string; content: FileContent }>(transaction.objectStore('fs_content')),
          getAll<WorkspaceFileSyncState>(transaction.objectStore(SYNC_STATE_STORE)),
          getAll<WorkspaceOutboxRecord>(transaction.objectStore(OUTBOX_STORE)),
          getAll<WorkspaceConflictRecord>(transaction.objectStore(CONFLICT_STORE)),
          getAll<WorkspaceMetaRecord>(transaction.objectStore(WORKSPACE_META_STORE)),
          getAll<unknown>(transaction.objectStore(SYNC_BASE_STORE)),
        ]);
      const currentMetadata = new Map(metadata.map((record) => [record.key, record]));
      const sameRecords = <T>(
        current: T[],
        expected: T[] | undefined,
        key: (record: T) => string,
      ): boolean => {
        if (!expected || current.length !== expected.length) return false;
        const byId = new Map(expected.map((record) => [key(record), JSON.stringify(record)]));
        return (
          byId.size === current.length &&
          current.every((record) => byId.get(key(record)) === JSON.stringify(record))
        );
      };
      const statesById = new Map(states.map((state) => [state.fileId, state]));
      const contentsById = new Map(contents.map((record) => [record.fileId, record.content]));
      const originalIds = new Set([
        ...nodes.map((node) => node.id),
        ...states.map((state) => state.fileId),
        ...contents.map((record) => record.fileId),
        ...queued.flatMap((record) => [
          ...(record.aggregateIds ?? []),
          ...Object.keys(record.localRevisions ?? {}),
        ]),
        ...conflicts.flatMap((conflict) => [
          conflict.fileId,
          ...(conflict.remoteFileId ? [conflict.remoteFileId] : []),
        ]),
      ]);
      if (request.files.some((file) => file.localCopy && originalIds.has(file.fileId)))
        rejectChanged();
      // Snapshot callers see state/cache projections rather than raw node-store records.
      const projectedNodes = nodes.map((node) => {
        const state = statesById.get(node.id);
        if (!state)
          return node.type === 'file'
            ? { ...node, contentCached: contentsById.has(node.id) }
            : node;
        return {
          ...node,
          syncStatus: state.status,
          localRevision: state.localRevision,
          ...(state.remoteNodeRevision ? { remoteNodeRevision: state.remoteNodeRevision } : {}),
          ...(state.remoteContentRevision
            ? { remoteContentRevision: state.remoteContentRevision }
            : {}),
          ...(node.type === 'file' ? { contentCached: contentsById.has(node.id) } : {}),
        };
      });
      if (
        currentMetadata.get('workspace-sync:generation')?.value !== generation.expectedGeneration ||
        (currentMetadata.get('workspace-sync:revision')?.value ?? '0') !==
          request.expectedWorkspaceRevision ||
        currentMetadata.has(`workspace-sync:recovery-backup:${request.backup.id}`) ||
        !sameRecords(projectedNodes, request.expectedNodes, (node) => node.id) ||
        !sameRecords(states, request.expectedFileStates, (state) => state.fileId) ||
        !sameRecords(queued, request.expectedOutbox, (record) => record.id) ||
        !sameRecords(conflicts, request.expectedConflicts, (conflict) => conflict.id)
      )
        rejectChanged();

      // Full state CAS includes every local revision; archive the verified raw queue evidence.
      const backup = cloneJsonValue({ ...request.backup, outbox: queued, conflicts });
      const filesById = new Map(backup.files.map((file) => [file.fileId, file]));
      if (filesById.size !== backup.files.length) rejectChanged();
      const nodesById = new Map(nodes.map((node) => [node.id, node]));
      for (const file of backup.files) {
        // Revisions also guard normal writes; compare bodies to catch untracked cache writes.
        if (
          (nodesById.has(file.fileId) || file.local !== undefined) &&
          JSON.stringify(file.local) !== JSON.stringify(contentsById.get(file.fileId))
        )
          rejectChanged();
        if (
          JSON.stringify(file.base) !==
          JSON.stringify(currentMetadata.get(`workspace-sync:base:${file.fileId}`)?.value)
        )
          rejectChanged();
      }
      const archiveFile = (fileId: string) => {
        let file = filesById.get(fileId);
        if (!file) {
          file = { fileId };
          filesById.set(fileId, file);
          backup.files.push(file);
        }
        return file;
      };
      // Archive authoritative records, including orphan bodies/bases invisible to the file tree.
      for (const node of nodes) archiveFile(node.id).node = node;
      for (const state of states) archiveFile(state.fileId).state = state;
      for (const content of contents) archiveFile(content.fileId).local = content.content;
      for (const record of metadata) {
        if (record.key.startsWith('workspace-sync:base:'))
          archiveFile(record.key.slice('workspace-sync:base:'.length)).base =
            record.value as FileContent;
      }
      backup.workspaceMeta = metadata.filter(
        (record) => !record.key.startsWith('workspace-sync:recovery-backup:'),
      );
      if (baselineRecords.length) backup.baselineRecords = baselineRecords;
      request.beforeApply?.();
      const metaStore = transaction.objectStore(WORKSPACE_META_STORE);
      putRecoveryBackup(metaStore, backup, metadata);
      for (const name of ALL_STORE_NAMES) {
        if (name !== WORKSPACE_META_STORE) transaction.objectStore(name).clear();
      }
      for (const record of metadata) {
        if (
          record.key.startsWith('workspace-sync:base:') ||
          record.key.startsWith('workspace-sync:normalization:') ||
          record.key.startsWith('workspace-sync:module:') ||
          record.key.startsWith('workspace-sync:reload-link:') ||
          record.key.startsWith('workspace-reconciliation:') ||
          record.key === 'workspace-sync:copy-confirmation' ||
          record.key === 'workspace-sync:last-error'
        )
          metaStore.delete(record.key);
      }
      for (const file of request.files) {
        metaStore.delete(workspaceArchivedAliasKey(file.fileId));
        transaction.objectStore('fs_nodes').put(file.node!);
        if (file.state) transaction.objectStore(SYNC_STATE_STORE).put(file.state);
        if (file.localCopy && file.content !== undefined) {
          transaction.objectStore('fs_content').put({
            fileId: file.fileId,
            content: file.content,
            updatedAt: Date.now(),
          });
          transaction.objectStore(SEARCH_INDEX_STORE).put({
            fileId: file.fileId,
            text: fileContentToSearchText(file.content),
            updatedAt: Date.now(),
          });
        }
      }
      metaStore.put({
        key: 'workspace-sync:generation-recovery-links',
        value: { generation: generation.generation },
        updatedAt: Date.now(),
      });
      for (const [key, value] of [
        ['workspace-sync:generation', generation.generation],
        ['workspace-sync:project-revision', generation.projectRevision],
        ['workspace-sync:revision', request.workspaceRevision!],
      ])
        metaStore.put({ key, value, updatedAt: Date.now() });
      await completed;
    } catch (error) {
      try {
        transaction.abort();
      } catch {
        /* already aborted */
      }
      await completed.catch(() => undefined);
      throw error;
    }
  }

  async applyWorkspaceRecovery(
    projectId: string,
    request: WorkspaceRecoveryTransaction,
  ): Promise<void> {
    if (request.generationRecovery)
      return this.applyWorkspaceGenerationRecovery(projectId, request);
    const db = await this.getDB(projectId);
    const transaction = db.transaction(
      [
        'fs_nodes',
        'fs_content',
        SEARCH_INDEX_STORE,
        SYNC_STATE_STORE,
        OUTBOX_STORE,
        OUTBOX_METADATA_STORE,
        CONFLICT_STORE,
        CONFLICT_METADATA_STORE,
        WORKSPACE_META_STORE,
      ],
      'readwrite',
    );
    const completed = waitForTransaction(transaction, '工作区恢复事务失败');
    void completed.catch(() => undefined);
    try {
      const affected = new Set(Object.keys(request.expectedLocalRevisions));
      const [states, queued, conflicts, unavailableRecord, backupRecords] = await Promise.all([
        getAll<WorkspaceFileSyncState>(transaction.objectStore(SYNC_STATE_STORE)),
        getAll<WorkspaceOutboxRecord>(transaction.objectStore(OUTBOX_STORE)),
        getAll<WorkspaceConflictRecord>(transaction.objectStore(CONFLICT_STORE)),
        getByKey<WorkspaceMetaRecord>(
          transaction.objectStore(WORKSPACE_META_STORE),
          'workspace-reconciliation:unavailable',
        ),
        getRecoveryBackupRecords(transaction.objectStore(WORKSPACE_META_STORE)),
      ]);
      if (request.workspaceRevision !== undefined) {
        const revision = await getByKey<WorkspaceMetaRecord>(
          transaction.objectStore(WORKSPACE_META_STORE),
          'workspace-sync:revision',
        );
        if (
          request.expectedWorkspaceRevision === undefined ||
          (revision?.value ?? '0') !== request.expectedWorkspaceRevision
        )
          throw Object.assign(
            createEditorCoreDisplayError(
              '恢复期间工作区版本发生变化，请重新核对',
              'recovery.versionChanged',
              {},
            ),
            {
              code: 'WORKSPACE_RECOVERY_LOCAL_CHANGED',
            },
          );
      }
      const currentStates = new Map(states.map((state) => [state.fileId, state]));
      if (request.expectedNodes) {
        const nodes = await getAll<FSNodeMetadata>(transaction.objectStore('fs_nodes'));
        const identity = (node: FSNodeMetadata) =>
          JSON.stringify([
            node.id,
            node.type,
            node.docType,
            node.name,
            node.parentId,
            node.path,
            node.sortOrder,
            node.remoteId,
            node.apiTaskType,
            node.updatedAt,
          ]);
        const expectedNodes = new Map(
          request.expectedNodes.map((node) => [node.id, identity(node)]),
        );
        if (
          nodes.length !== expectedNodes.size ||
          nodes.some((node) => identity(node) !== expectedNodes.get(node.id))
        )
          throw Object.assign(
            createEditorCoreDisplayError(
              '恢复期间目录或文件发生变化，请重新核对',
              'recovery.treeChanged',
              {},
            ),
            {
              code: 'WORKSPACE_RECOVERY_LOCAL_CHANGED',
            },
          );
      }
      const changed =
        Object.entries(request.expectedLocalRevisions).some(
          ([id, revision]) => (currentStates.get(id)?.localRevision ?? -1) !== revision,
        ) ||
        request.expectedFileStates?.some(
          (state) => JSON.stringify(currentStates.get(state.fileId)) !== JSON.stringify(state),
        );
      const relevant = queued.filter((record) =>
        record.aggregateIds.some((id) => affected.has(id)),
      );
      const expected = new Map(
        request.expectedOutbox.map((record) => [record.id, JSON.stringify(record)]),
      );
      const relevantConflicts = conflicts.filter((conflict) => affected.has(conflict.fileId));
      const expectedConflicts =
        request.expectedConflicts &&
        new Map(
          request.expectedConflicts.map((conflict) => [conflict.id, JSON.stringify(conflict)]),
        );
      if (
        changed ||
        relevant.length !== expected.size ||
        relevant.some((record) => JSON.stringify(record) !== expected.get(record.id)) ||
        (expectedConflicts &&
          (relevantConflicts.length !== expectedConflicts.size ||
            relevantConflicts.some(
              (conflict) => JSON.stringify(conflict) !== expectedConflicts.get(conflict.id),
            )))
      ) {
        throw Object.assign(
          createEditorCoreDisplayError(
            '恢复期间本地修改或同步任务发生变化，请重新核对版本',
            'recovery.localWorkChanged',
            {},
          ),
          {
            code: 'WORKSPACE_RECOVERY_LOCAL_CHANGED',
          },
        );
      }
      request.beforeApply?.();
      putRecoveryBackup(
        transaction.objectStore(WORKSPACE_META_STORE),
        request.backup,
        backupRecords,
      );
      const unavailable = { ...((unavailableRecord?.value as Record<string, string>) ?? {}) };
      for (const file of request.files) {
        if (file.remove) {
          for (const name of ['fs_nodes', 'fs_content', SEARCH_INDEX_STORE, SYNC_STATE_STORE])
            transaction.objectStore(name).delete(file.fileId);
          transaction
            .objectStore(WORKSPACE_META_STORE)
            .delete(`workspace-sync:base:${file.fileId}`);
          if (request.removedAtRevision !== undefined)
            unavailable[file.fileId] = request.removedAtRevision;
          continue;
        }
        if (file.node)
          transaction.objectStore('fs_nodes').put({
            ...file.node,
            ...(file.node.type === 'file' && file.content !== undefined
              ? { contentCached: true }
              : {}),
          });
        if (file.content !== undefined) {
          transaction
            .objectStore('fs_content')
            .put({ fileId: file.fileId, content: file.content, updatedAt: Date.now() });
          transaction.objectStore(SEARCH_INDEX_STORE).put({
            fileId: file.fileId,
            text: fileContentToSearchText(file.content),
            updatedAt: Date.now(),
          });
        }
        if (file.state) transaction.objectStore(SYNC_STATE_STORE).put(file.state);
        const remoteBase =
          request.acknowledgedBases?.[file.fileId] ??
          request.backup.files.find((entry) => entry.fileId === file.fileId)?.remote;
        if (remoteBase !== undefined)
          transaction.objectStore(WORKSPACE_META_STORE).put({
            key: `workspace-sync:base:${file.fileId}`,
            value: remoteBase,
            updatedAt: Date.now(),
          });
      }
      if (request.removedAtRevision !== undefined)
        transaction.objectStore(WORKSPACE_META_STORE).put({
          key: 'workspace-reconciliation:unavailable',
          value: unavailable,
          updatedAt: Date.now(),
        });
      for (const record of request.expectedOutbox) {
        transaction.objectStore(OUTBOX_STORE).delete(record.id);
        transaction.objectStore(OUTBOX_METADATA_STORE).delete(record.id);
      }
      for (const record of request.replacementOutbox) {
        transaction.objectStore(OUTBOX_STORE).put(record);
        transaction.objectStore(OUTBOX_METADATA_STORE).put(outboxMetadata(record));
      }
      for (const conflict of conflicts) {
        if (affected.has(conflict.fileId)) {
          transaction.objectStore(CONFLICT_STORE).delete(conflict.id);
          transaction.objectStore(CONFLICT_METADATA_STORE).delete(conflict.id);
        }
      }
      for (const marker of request.archiveAliases ?? [])
        transaction.objectStore(WORKSPACE_META_STORE).put({
          key: workspaceArchivedAliasKey(marker.fileId),
          value: marker,
          updatedAt: Date.now(),
        });
      if (request.workspaceRevision !== undefined)
        transaction.objectStore(WORKSPACE_META_STORE).put({
          key: 'workspace-sync:revision',
          value: request.workspaceRevision,
          updatedAt: Date.now(),
        });
      await completed;
    } catch (error) {
      try {
        transaction.abort();
      } catch {
        /* already aborted */
      }
      await completed.catch(() => undefined);
      throw error;
    }
  }

  async archiveEmptyMetadataAlias(
    projectId: string,
    request: WorkspaceMetadataAliasArchiveRequest,
  ): Promise<void> {
    const { fileId, conflictId, remoteFileId, remoteId, docType } = request;
    function rejectArchive(message: string, key: EditorCoreTextKey): never {
      throw Object.assign(createEditorCoreDisplayError(message, key), {
        code: 'WORKSPACE_ALIAS_ARCHIVE_CONFLICT',
      });
    }
    if (
      !fileId ||
      !remoteFileId ||
      fileId === remoteFileId ||
      !remoteId ||
      conflictId !== `metadata-alias:${remoteFileId}:${fileId}`
    )
      rejectArchive('本地副本身份不一致，请刷新后重试', 'alias.identityMismatch');
    const db = await this.getDB(projectId);
    const transaction = db.transaction(
      [
        'fs_nodes',
        'fs_content',
        SYNC_STATE_STORE,
        OUTBOX_STORE,
        CONFLICT_STORE,
        WORKSPACE_META_STORE,
      ],
      'readwrite',
    );
    const completed = waitForTransaction(transaction, 'IndexedDB alias archive failed');
    // Observe aborts immediately while the read/check phase is still pending.
    void completed.catch(() => undefined);
    try {
      const nodes = transaction.objectStore('fs_nodes');
      const states = transaction.objectStore(SYNC_STATE_STORE);
      const meta = transaction.objectStore(WORKSPACE_META_STORE);
      const [alias, canonical, state, canonicalState, contentKey, conflicts, queued, previous] =
        await Promise.all([
          getByKey<FSNodeMetadata>(nodes, fileId),
          getByKey<FSNodeMetadata>(nodes, remoteFileId),
          getByKey<WorkspaceFileSyncState>(states, fileId),
          getByKey<WorkspaceFileSyncState>(states, remoteFileId),
          new Promise<IDBValidKey | undefined>((resolve, reject) => {
            const read = transaction.objectStore('fs_content').getKey(fileId);
            read.onsuccess = () => resolve(read.result);
            read.onerror = () => reject(read.error);
          }),
          getAll<WorkspaceConflictRecord>(transaction.objectStore(CONFLICT_STORE)),
          new Promise<boolean>((resolve, reject) => {
            const cursor = transaction.objectStore(OUTBOX_STORE).openCursor();
            cursor.onerror = () => reject(cursor.error);
            cursor.onsuccess = () => {
              const current = cursor.result;
              if (!current) return resolve(false);
              const record = current.value as WorkspaceOutboxRecord;
              const operations = isPlainRecord(record.payload)
                ? record.payload.operations
                : undefined;
              if (
                record.aggregateIds?.includes(fileId) ||
                Object.hasOwn(record.localRevisions ?? {}, fileId) ||
                (Array.isArray(operations) &&
                  operations.some(
                    (operation: unknown) =>
                      isPlainRecord(operation) &&
                      (operation.nodeId === fileId ||
                        (isPlainRecord(operation.node) && operation.node.id === fileId)),
                  ))
              )
                return resolve(true);
              current.continue();
            };
          }),
          getByKey<WorkspaceMetaRecord>(meta, workspaceArchivedAliasKey(fileId)),
        ]);
      const conflict = conflicts.find((item) => item.id === conflictId);
      if (
        alias?.type !== 'file' ||
        canonical?.type !== 'file' ||
        alias.docType !== docType ||
        canonical.docType !== docType ||
        !state ||
        state.docType !== docType ||
        state.remoteId !== remoteId ||
        canonicalState?.docType !== docType ||
        canonicalState.remoteId !== remoteId ||
        !conflict ||
        conflict.fileId !== fileId ||
        conflict.remoteFileId !== remoteFileId ||
        conflict.projectId !== projectId
      )
        rejectArchive('本地副本或后台文件身份已变化，请刷新后重试', 'alias.identityChanged');
      if (
        (request.expectedLocalRevision !== undefined &&
          state.localRevision !== request.expectedLocalRevision) ||
        (request.expectedCanonicalNodeRevision !== undefined &&
          canonicalState.remoteNodeRevision !== request.expectedCanonicalNodeRevision)
      )
        rejectArchive('本地副本版本已变化，请刷新后重试', 'alias.versionChanged');
      if (contentKey !== undefined || conflict.local !== undefined)
        rejectArchive('本地副本仍有正文，请先查看并处理本地修改', 'alias.contentRemains');
      if (queued) rejectArchive('本地副本仍有同步任务，请先处理同步任务', 'alias.tasksRemain');
      if (
        conflicts.some(
          (item) =>
            item.id !== conflictId && (item.fileId === fileId || item.remoteFileId === fileId),
        )
      )
        rejectArchive('本地副本仍有其他冲突，请先处理相关冲突', 'alias.conflictsRemain');
      if (!['conflict', 'recovery'].includes(state.status))
        rejectArchive('本地副本同步状态已变化，请刷新后重试', 'alias.stateChanged');
      const previousMarker = previous?.value;
      if (
        previous &&
        (!isPlainRecord(previousMarker) ||
          previousMarker.conflictId !== conflictId ||
          previousMarker.fileId !== fileId ||
          previousMarker.remoteFileId !== remoteFileId ||
          previousMarker.remoteId !== remoteId ||
          previousMarker.docType !== docType)
      )
        rejectArchive('本地副本已存在不同的归档记录，请刷新后重试', 'alias.archiveMismatch');
      const archivedAt =
        isPlainRecord(previousMarker) && typeof previousMarker.archivedAt === 'number'
          ? previousMarker.archivedAt
          : Date.now();
      const marker: WorkspaceArchivedAliasMarker = {
        conflictId,
        fileId,
        remoteFileId,
        remoteId,
        docType,
        archivedAt,
      };
      await Promise.all([
        putRecord(meta, {
          key: workspaceArchivedAliasKey(fileId),
          value: marker,
          updatedAt: archivedAt,
        }),
        putRecord(states, {
          ...state,
          status: 'recovery',
          updatedAt: archivedAt,
        } satisfies WorkspaceFileSyncState),
      ]);
      // Keep the conflict and its metadata mirror: old clients still consult this write guard.
      await completed;
    } catch (error) {
      try {
        transaction.abort();
      } catch {
        /* The transaction may already have aborted. */
      }
      await completed.catch(() => undefined);
      throw error;
    }
  }

  async putWorkspaceMeta(projectId: string, record: WorkspaceMetaRecord): Promise<void> {
    const db = await this.getDB(projectId);
    await tx<void>(db, WORKSPACE_META_STORE, 'readwrite', (transaction) =>
      putRecord(transaction.objectStore(WORKSPACE_META_STORE), record),
    );
  }

  async searchWorkspace(
    projectId: string,
    query: WorkspaceSearchQuery,
    signal?: AbortSignal,
  ): Promise<WorkspaceSearchResult> {
    const throwIfSearchAborted = () => {
      if (signal?.aborted)
        throw new DOMException('The workspace search was aborted.', 'AbortError');
    };
    throwIfSearchAborted();
    if (query.kind === 'text' && !query.query.trim()) {
      return { matches: [], complete: true, searchedFileCount: 0 };
    }
    const db = await this.getDB(projectId);
    throwIfSearchAborted();
    const [nodes, indexRows] = await tx<
      [FSNodeMetadata[], Array<{ fileId: string; text: string; updatedAt: number }>]
    >(
      db,
      ['fs_nodes', SEARCH_INDEX_STORE],
      'readonly',
      async (transaction) =>
        await Promise.all([
          getAll<FSNodeMetadata>(transaction.objectStore('fs_nodes')),
          getAll<{ fileId: string; text: string; updatedAt: number }>(
            transaction.objectStore(SEARCH_INDEX_STORE),
          ),
        ]),
    );
    throwIfSearchAborted();
    const allowedTypes = query.docTypes ? new Set(query.docTypes) : undefined;
    const allowedIds = query.fileIds ? new Set(query.fileIds) : undefined;
    const files = nodes
      .filter(
        (node) =>
          node.type === 'file' &&
          (!allowedIds || allowedIds.has(node.id)) &&
          (!allowedTypes || (node.docType && allowedTypes.has(node.docType))),
      )
      .sort((left, right) => left.path.localeCompare(right.path));
    const offset = Math.max(0, Number.parseInt(query.cursor ?? '0', 10) || 0);
    const limit = Math.min(1_000, Math.max(1, query.limit ?? 100));
    const matches: WorkspaceSearchResult['matches'] = [];
    if (query.kind === 'path') {
      const needle = query.query.toLocaleLowerCase();
      for (const node of files) {
        if (node.path.toLocaleLowerCase().includes(needle)) {
          matches.push({ fileId: node.id, path: node.path });
        }
      }
      const page = matches.slice(offset, offset + limit);
      return {
        matches: page,
        ...(offset + page.length < matches.length
          ? { nextCursor: String(offset + page.length) }
          : {}),
        complete: true,
        searchedFileCount: files.length,
      };
    }

    const indexById = new Map(indexRows.map((row) => [row.fileId, row]));
    const hasWorkingContent = (fileId: string) =>
      Boolean(query.workingContents) &&
      Object.prototype.hasOwnProperty.call(query.workingContents, fileId);
    const workingTexts = new Map<string, string>();
    for (const node of files) {
      if (!hasWorkingContent(node.id)) continue;
      try {
        const text = fileContentToSearchText(query.workingContents![node.id]!);
        if (typeof text === 'string') workingTexts.set(node.id, text);
      } catch {
        // An invalid working copy cannot fall back to a stale saved index.
      }
    }
    const missingIndexIds = files
      .filter((node) => !hasWorkingContent(node.id) && !indexById.has(node.id))
      .map((node) => node.id);
    if (missingIndexIds.length > 0) {
      // Recheck and hydrate within one transaction so a concurrent save's newer index wins.
      const resolvedRows = await tx<
        Array<{ fileId: string; text: string; updatedAt: number } | undefined>
      >(db, ['fs_content', SEARCH_INDEX_STORE], 'readwrite', async (transaction) => {
        const contentStore = transaction.objectStore('fs_content');
        const searchStore = transaction.objectStore(SEARCH_INDEX_STORE);
        return await Promise.all(
          missingIndexIds.map(async (fileId) => {
            const existing = await getByKey<{ fileId: string; text: string; updatedAt: number }>(
              searchStore,
              fileId,
            );
            if (existing) return existing;
            const row = await getByKey<{
              fileId: string;
              content: FileContent;
              updatedAt: number;
            }>(contentStore, fileId);
            if (!row) return undefined;
            const indexed = {
              fileId,
              text: fileContentToSearchText(row.content),
              updatedAt: row.updatedAt,
            };
            searchStore.put(indexed);
            return indexed;
          }),
        );
      });
      for (const row of resolvedRows) if (row) indexById.set(row.fileId, row);
    }
    throwIfSearchAborted();
    const availableText = (fileId: string) =>
      hasWorkingContent(fileId) ? workingTexts.get(fileId) : indexById.get(fileId)?.text;
    const unavailableFileIds = files
      .filter((node) => availableText(node.id) === undefined)
      .map((node) => node.id);
    const expression = query.kind === 'regex' ? new RegExp(query.query, 'i') : undefined;
    let searchedFileCount = 0;
    for (const node of files) {
      throwIfSearchAborted();
      const text = availableText(node.id);
      if (text === undefined) continue;
      searchedFileCount += 1;
      if (query.kind === 'text') {
        const remaining = offset + limit + 1 - matches.length;
        const textMatches = findWorkspaceTextMatches(node.id, text, query.query, remaining);
        matches.push(
          ...textMatches.map((match) => ({
            fileId: node.id,
            path: node.path,
            line: match.lineNumber,
            column: match.columnNumber,
            preview: match.text,
            matchStart: match.matchStart,
            matchLength: match.matchLength,
          })),
        );
        if (matches.length >= offset + limit + 1) break;
        continue;
      }
      const lines = text.split(/\r\n|\n|\r/);
      for (let index = 0; index < lines.length; index += 1) {
        const line = lines[index] ?? '';
        const matched = expression?.test(line);
        if (expression) expression.lastIndex = 0;
        if (!matched) continue;
        matches.push({
          fileId: node.id,
          path: node.path,
          line: index + 1,
          preview: line.trim().slice(0, 240),
        });
      }
    }
    const page = matches.slice(offset, offset + limit);
    return {
      matches: page,
      ...(offset + page.length < matches.length
        ? { nextCursor: String(offset + page.length) }
        : {}),
      complete: unavailableFileIds.length === 0,
      searchedFileCount,
      ...(unavailableFileIds.length > 0 ? { unavailableFileIds } : {}),
    };
  }

  dispose(): void {
    for (const db of this.dbInstances) {
      db.close();
    }
    this.dbInstances.clear();
    this.dbCache.clear();
  }

  // -----------------------------------------------------------------------
  // Private helpers
  // -----------------------------------------------------------------------

  private markSyncStatesPending(
    transaction: IDBTransaction,
    fileIds: string[],
    updatedAt: number,
    change: NonNullable<WorkspaceFileSyncState['pendingChange']>,
  ): void {
    const store = transaction.objectStore(SYNC_STATE_STORE);
    for (const fileId of new Set(fileIds)) {
      const request = store.get(fileId);
      request.onsuccess = () => {
        const state = request.result as WorkspaceFileSyncState | undefined;
        if (!state) return;
        store.put({
          ...state,
          status:
            state.status === 'conflict' || state.status === 'recovery' ? state.status : 'pending',
          pendingChange:
            change === 'content' ||
            (state.status !== 'clean' &&
              state.status !== 'metadata-only' &&
              state.pendingChange !== 'metadata')
              ? 'content'
              : 'metadata',
          localRevision: state.localRevision + 1,
          updatedAt,
        } satisfies WorkspaceFileSyncState);
      };
    }
  }

  private async writeFileTransaction(
    projectId: string,
    fileId: string,
    content: FileContent,
    markPending: boolean,
    options?: { expectedLocalRevision?: number | undefined; trackSync?: boolean | undefined },
  ): Promise<VersionedFileContent> {
    const db = await this.getDB(projectId);
    const now = Date.now();
    const size = JSON.stringify(content).length;
    const stores = markPending
      ? ['fs_nodes', 'fs_content', SYNC_STATE_STORE, SEARCH_INDEX_STORE, WORKSPACE_META_STORE]
      : ['fs_nodes', 'fs_content', SEARCH_INDEX_STORE, WORKSPACE_META_STORE];
    const transaction = db.transaction(stores, 'readwrite');
    const nodeStore = transaction.objectStore('fs_nodes');
    const contentStore = transaction.objectStore('fs_content');
    const searchStore = transaction.objectStore(SEARCH_INDEX_STORE);
    let updatedNode: FSNodeMetadata | undefined;
    let localRevision = now;
    let existingNode: FSNodeMetadata | undefined;
    let existingState: WorkspaceFileSyncState | undefined;
    let nodeLoaded = false;
    let stateLoaded = !markPending;
    let conflictError: (Error & { code: string }) | undefined;

    const applyWhenReady = () => {
      if (!nodeLoaded || !stateLoaded) return;
      if (!existingNode || existingNode.type !== 'file') {
        transaction.abort();
        return;
      }
      const currentRevision = existingState?.localRevision ?? existingNode.updatedAt;
      if (
        options?.expectedLocalRevision !== undefined &&
        currentRevision !== options.expectedLocalRevision
      ) {
        conflictError = Object.assign(
          createEditorCoreDisplayError(
            `File revision changed: expected ${options.expectedLocalRevision}, received ${currentRevision}`,
            'fs.revisionChanged',
            { expected: options.expectedLocalRevision, actual: currentRevision },
          ),
          { code: 'AGENT_WRITE_CONFLICT' },
        );
        transaction.abort();
        return;
      }
      updatedNode = {
        ...existingNode,
        contentCached: true,
        updatedAt: now,
        size,
      };
      Object.assign(updatedNode, contentDerivedMetadata(updatedNode.docType, content));
      nodeStore.put(updatedNode);
      contentStore.put({ fileId, content, updatedAt: now });
      searchStore.put({ fileId, text: fileContentToSearchText(content), updatedAt: now });
      transaction
        .objectStore(WORKSPACE_META_STORE)
        .delete(`workspace-sync:normalization:${fileId}`);
      if (markPending) {
        const syncStore = transaction.objectStore(SYNC_STATE_STORE);
        localRevision = (existingState?.localRevision ?? 0) + 1;
        syncStore.put({
          ...(existingState ?? {}),
          fileId,
          ...(existingNode.docType ? { docType: existingNode.docType } : {}),
          status:
            existingState?.status === 'conflict' || existingState?.status === 'recovery'
              ? existingState.status
              : 'pending',
          pendingChange: 'content',
          localRevision,
          updatedAt: now,
        } satisfies WorkspaceFileSyncState);
      }
    };

    const nodeRequest = nodeStore.get(fileId);
    nodeRequest.onsuccess = () => {
      existingNode = nodeRequest.result as FSNodeMetadata | undefined;
      nodeLoaded = true;
      applyWhenReady();
    };
    if (markPending) {
      const syncRequest = transaction.objectStore(SYNC_STATE_STORE).get(fileId);
      syncRequest.onsuccess = () => {
        existingState = syncRequest.result as WorkspaceFileSyncState | undefined;
        stateLoaded = true;
        applyWhenReady();
      };
    }

    await new Promise<void>((resolve, reject) => {
      transaction.oncomplete = () => resolve();
      transaction.onerror = () =>
        reject(transaction.error ?? new Error(`IndexedDB write transaction failed: ${fileId}`));
      transaction.onabort = () => {
        const fallback = new Error(
          updatedNode ? `IndexedDB write aborted: ${fileId}` : `File not found: ${fileId}`,
        );
        reject(
          conflictError ??
            transaction.error ??
            (updatedNode
              ? fallback
              : withEditorCoreDisplayMessage(fallback, 'fs.fileNotFound', { fileId })),
        );
      };
    });
    if (!updatedNode) {
      throw createEditorCoreDisplayError(`File not found: ${fileId}`, 'fs.fileNotFound', {
        fileId: fileId,
      });
    }
    return { node: updatedNode, content, localRevision };
  }

  private async getNodePath(db: IDBDatabase, nodeId: string): Promise<string> {
    const node = await tx<FSNodeMetadata | undefined>(db, 'fs_nodes', 'readonly', (transaction) => {
      return getByKey(transaction.objectStore('fs_nodes'), nodeId);
    });
    if (!node || node.type !== 'directory') {
      throw createEditorCoreDisplayError(
        `Parent directory not found: ${nodeId}`,
        'fs.parentNotFound',
        { parentId: nodeId },
      );
    }
    return node.path;
  }

  private updateDescendantPathsSync(
    store: IDBObjectStore,
    allNodes: FSNodeMetadata[],
    parentId: string,
    oldParentPath: string,
    newParentPath: string,
  ): void {
    const descendants = allNodes.filter(
      (n) => n.path.startsWith(oldParentPath + '/') && n.id !== parentId,
    );
    for (const desc of descendants) {
      desc.path = newParentPath + desc.path.slice(oldParentPath.length);
      store.put(desc);
    }
  }

  // ── Project-level utilities ──

  /**
   * Check whether a project VFS has any files/directories.
   */
  async hasFiles(projectId: string): Promise<boolean> {
    const db = await this.getDB(projectId);
    return tx<boolean>(db, 'fs_nodes', 'readonly', (transaction) => {
      const store = transaction.objectStore('fs_nodes');
      const countReq = store.count();
      return new Promise<boolean>((resolve, reject) => {
        countReq.onsuccess = () => resolve(countReq.result > 0);
        countReq.onerror = () => reject(countReq.error);
      });
    });
  }

  /**
   * Copy all nodes and file contents from one project VFS to another.
   * Generates new IDs for all nodes and remaps parent references.
   * Skips if the target project already has files.
   */
  async copyProject(sourceProjectId: string, targetProjectId: string): Promise<void> {
    // Read all nodes and content from source
    const sourceDb = await this.getDB(sourceProjectId);

    const allNodes = await tx<FSNodeMetadata[]>(sourceDb, 'fs_nodes', 'readonly', (transaction) => {
      return getAll<FSNodeMetadata>(transaction.objectStore('fs_nodes'));
    });

    if (allNodes.length === 0) return;

    const allContent = await tx<{ fileId: string; content: FileContent }[]>(
      sourceDb,
      'fs_content',
      'readonly',
      (transaction) => {
        return getAll<{ fileId: string; content: FileContent }>(
          transaction.objectStore('fs_content'),
        );
      },
    );

    // Build old-ID → new-ID mapping
    const idMap = new Map<string, string>();
    for (const node of allNodes) {
      idMap.set(node.id, createWorkspaceArtifactId());
    }

    // Build content lookup
    const contentMap = new Map<string, FileContent>();
    for (const c of allContent) {
      contentMap.set(c.fileId, c.content);
    }

    // Write to target
    const targetDb = await this.getDB(targetProjectId);

    await tx<void>(targetDb, ['fs_nodes', 'fs_content'], 'readwrite', (transaction) => {
      const nodeStore = transaction.objectStore('fs_nodes');
      const contentStore = transaction.objectStore('fs_content');

      for (const node of allNodes) {
        const newId = idMap.get(node.id)!;
        const newParentId = node.parentId ? (idMap.get(node.parentId) ?? null) : null;
        const newNode: FSNodeMetadata = {
          ...node,
          id: newId,
          parentId: newParentId,
        };
        clearCopiedSyncMetadata(newNode);
        nodeStore.put(newNode);

        // Copy file content if exists
        const content = contentMap.get(node.id);
        if (content) {
          Object.assign(newNode, contentDerivedMetadata(newNode.docType, content));
          nodeStore.put(newNode);
          contentStore.put({ fileId: newId, content });
        }
      }

      return new Promise<void>((resolve) => {
        transaction.oncomplete = () => resolve();
      });
    });
  }
}

function normalizeRequestedNodeId(id: string | undefined): string | undefined {
  const normalized = id?.trim();
  return normalized ? normalized : undefined;
}

function contentDerivedMetadata(
  docType: DocType | undefined,
  content: FileContent,
): Pick<FSNodeMetadata, 'displayName' | 'apiTaskType'> {
  if (docType === 'api') {
    const record = isPlainRecord(content) ? content : {};
    const meta = isPlainRecord(record.meta) ? record.meta : {};
    const taskType = meta.taskType ?? record.taskType;
    return {
      apiTaskType: typeof taskType === 'string' ? taskType.trim().toUpperCase() : undefined,
    };
  }
  if (docType !== 'tableDesign') return {};
  const record =
    typeof content === 'object' && content !== null ? (content as Record<string, unknown>) : {};
  if (record.type === 'database-er-module-table-design') return { displayName: undefined };
  const name = typeof record.name === 'string' ? record.name.trim() : '';
  const resourceName = typeof record.resourceName === 'string' ? record.resourceName.trim() : '';
  return { displayName: name || resourceName || undefined };
}
