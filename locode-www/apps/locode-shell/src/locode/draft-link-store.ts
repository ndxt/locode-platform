import type { FileType } from '@shenbi/editor-core';

const DB_NAME = 'locode-draft-links';
const DB_VERSION = 2;
const STORE_NAME = 'draft_links';
const LEGACY_MIGRATION_MARKER_FILE_ID = '__locode_legacy_scope_migration_v1__';

export type LocodeDraftSyncStatus = 'pending' | 'synced';
export type LocodeDraftVisibility = 'workspace' | 'recovery';

export interface LocodeDraftLink {
  projectId: string;
  fileId: string;
  fileType: FileType;
  remoteId: string;
  remoteExists?: boolean | undefined;
  syncStatus: LocodeDraftSyncStatus;
  visibility?: LocodeDraftVisibility | undefined;
  orphanReason?: string | undefined;
  lastSyncedDigest?: string | undefined;
  lastPublishedDigest?: string | undefined;
  lastRemoteUpdateTime?: string | undefined;
  lastRemoteUpdatedAt?: number | undefined;
  createdAt?: string | undefined;
  updatedAt?: string | undefined;
}

interface StoredLocodeDraftLink extends LocodeDraftLink {
  key: string;
  logicalProjectId?: string | undefined;
}

interface StoredMigrationMarker {
  key: string;
  projectId: string;
  logicalProjectId: string;
  fileId: typeof LEGACY_MIGRATION_MARKER_FILE_ID;
  recordType: 'migration';
  owner: string;
  scopeKey: string;
  updatedAt: string;
}

let dbPromise: Promise<IDBDatabase> | null = null;
const migrationPromises = new Map<string, Promise<void>>();
const fallbackMigrationLocks = new Map<string, Promise<void>>();
const fallbackLegacyOwners = new Map<string, string>();

function resolveScope(_projectId: string, scopeKey?: string): string | undefined {
  return scopeKey?.trim();
}

function stableScopeHash(value: string): string {
  let hash = 2166136261;
  for (let index = 0; index < value.length; index += 1) {
    hash ^= value.charCodeAt(index);
    hash = Math.imul(hash, 16777619);
  }
  return (hash >>> 0).toString(36);
}

function storageProjectId(projectId: string, scopeKey?: string): string {
  const scope = resolveScope(projectId, scopeKey);
  return scope ? `${stableScopeHash(scope)}:${projectId}` : projectId;
}

function createKey(projectId: string, fileId: string, scopeKey?: string): string {
  return `${storageProjectId(projectId, scopeKey)}:${fileId}`;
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
      return localStorage.getItem(`shenbi-vfs-legacy-owner:${projectId}`) ?? undefined;
    } catch {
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
      localStorage.setItem(`shenbi-vfs-legacy-owner:${projectId}`, owner);
      return true;
    } catch {
      // Fall back to process-local ownership in sandboxed/private contexts.
    }
  }
  fallbackLegacyOwners.set(projectId, owner);
  return true;
}

function openDB(): Promise<IDBDatabase> {
  if (dbPromise) {
    return dbPromise;
  }
  dbPromise = new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, DB_VERSION);
    request.onupgradeneeded = () => {
      const db = request.result;
      let store: IDBObjectStore;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        store = db.createObjectStore(STORE_NAME, { keyPath: 'key' });
      } else {
        store = request.transaction!.objectStore(STORE_NAME);
      }
      if (!store.indexNames.contains('by-project')) {
        store.createIndex('by-project', 'projectId', { unique: false });
      }
    };
    request.onblocked = () => {
      console.warn('[Locode Draft Links] 数据库升级被旧页面阻塞');
    };
    request.onsuccess = () => {
      const db = request.result;
      db.onversionchange = () => {
        db.close();
        dbPromise = null;
      };
      resolve(db);
    };
    request.onerror = () => {
      dbPromise = null;
      reject(request.error);
    };
  });
  return dbPromise;
}

function tx<T>(
  db: IDBDatabase,
  mode: IDBTransactionMode,
  fn: (store: IDBObjectStore) => IDBRequest<T>,
): Promise<T> {
  return new Promise((resolve, reject) => {
    const transaction = db.transaction(STORE_NAME, mode);
    const store = transaction.objectStore(STORE_NAME);
    const request = fn(store);
    let result: T;
    request.onsuccess = () => {
      result = request.result;
    };
    request.onerror = () => reject(request.error);
    transaction.oncomplete = () => resolve(result);
    transaction.onerror = () => reject(transaction.error);
    transaction.onabort = () => reject(transaction.error ?? new Error('Transaction aborted'));
  });
}

function normalizeLink(link: StoredLocodeDraftLink | undefined): LocodeDraftLink | undefined {
  if (!link || link.fileId === LEGACY_MIGRATION_MARKER_FILE_ID) {
    return undefined;
  }
  return {
    projectId: link.logicalProjectId ?? link.projectId,
    fileId: link.fileId,
    fileType: link.fileType,
    remoteId: link.remoteId,
    ...(typeof link.remoteExists === 'boolean' ? { remoteExists: link.remoteExists } : {}),
    syncStatus: link.syncStatus,
    ...(link.visibility === 'recovery' ? { visibility: link.visibility } : {}),
    ...(typeof link.orphanReason === 'string' && link.orphanReason.trim()
      ? { orphanReason: link.orphanReason.trim() }
      : {}),
    ...(link.lastSyncedDigest ? { lastSyncedDigest: link.lastSyncedDigest } : {}),
    ...(link.lastPublishedDigest ? { lastPublishedDigest: link.lastPublishedDigest } : {}),
    ...(typeof link.lastRemoteUpdateTime === 'string' && link.lastRemoteUpdateTime.trim()
      ? { lastRemoteUpdateTime: link.lastRemoteUpdateTime.trim() }
      : {}),
    ...(typeof link.lastRemoteUpdatedAt === 'number' && Number.isFinite(link.lastRemoteUpdatedAt)
      ? { lastRemoteUpdatedAt: link.lastRemoteUpdatedAt }
      : {}),
    ...(link.createdAt ? { createdAt: link.createdAt } : {}),
    ...(link.updatedAt ? { updatedAt: link.updatedAt } : {}),
  };
}

async function ensureScopedMigration(projectId: string, scopeKey?: string): Promise<void> {
  const scope = resolveScope(projectId, scopeKey);
  if (!scope) return;
  const owner = stableScopeHash(scope);
  const migrationKey = `${owner}:${projectId}`;
  let migration = migrationPromises.get(migrationKey);
  if (!migration) {
    migration = withMigrationLock(projectId, async () => {
      if (!claimLegacyOwner(projectId, owner)) return;
      const db = await openDB();
      const scopedProjectId = storageProjectId(projectId, scope);
      const markerKey = `${scopedProjectId}:${LEGACY_MIGRATION_MARKER_FILE_ID}`;
      const marker = await tx<StoredMigrationMarker | undefined>(db, 'readonly', (store) =>
        store.get(markerKey),
      );
      if (marker?.recordType === 'migration') {
        if (marker.scopeKey !== scope) {
          throw new Error('Draft link cache scope collision detected');
        }
        return;
      }
      const existingRecords = await tx<Array<StoredLocodeDraftLink | StoredMigrationMarker>>(
        db,
        'readonly',
        (store) => store.index('by-project').getAll(scopedProjectId),
      );
      const existing = existingRecords.filter(
        (record): record is StoredLocodeDraftLink =>
          !('recordType' in record) && record.fileId !== LEGACY_MIGRATION_MARKER_FILE_ID,
      );
      const legacyRecords = await tx<Array<StoredLocodeDraftLink | StoredMigrationMarker>>(
        db,
        'readonly',
        (store) => store.index('by-project').getAll(projectId),
      );
      const legacy = legacyRecords.filter(
        (record): record is StoredLocodeDraftLink =>
          !('recordType' in record) && record.fileId !== LEGACY_MIGRATION_MARKER_FILE_ID,
      );
      const migrationMarker: StoredMigrationMarker = {
        key: markerKey,
        projectId: scopedProjectId,
        logicalProjectId: projectId,
        fileId: LEGACY_MIGRATION_MARKER_FILE_ID,
        recordType: 'migration',
        owner,
        scopeKey: scope,
        updatedAt: new Date().toISOString(),
      };
      await new Promise<void>((resolve, reject) => {
        const transaction = db.transaction(STORE_NAME, 'readwrite');
        const store = transaction.objectStore(STORE_NAME);
        if (existing.length === 0) {
          for (const link of legacy) {
            store.put({
              ...link,
              key: createKey(projectId, link.fileId, scope),
              projectId: scopedProjectId,
              logicalProjectId: projectId,
            } satisfies StoredLocodeDraftLink);
          }
        }
        store.put(migrationMarker);
        transaction.oncomplete = () => resolve();
        transaction.onerror = () => reject(transaction.error);
        transaction.onabort = () => reject(transaction.error ?? new Error('Transaction aborted'));
      });
    }).finally(() => {
      if (migrationPromises.get(migrationKey) === migration) migrationPromises.delete(migrationKey);
    });
    migrationPromises.set(migrationKey, migration);
  }
  await migration;
}

export async function loadLocodeDraftLink(
  projectId: string,
  fileId: string,
  scopeKey?: string,
): Promise<LocodeDraftLink | undefined> {
  await ensureScopedMigration(projectId, scopeKey);
  const db = await openDB();
  const stored = await tx<StoredLocodeDraftLink | undefined>(db, 'readonly', (store) =>
    store.get(createKey(projectId, fileId, scopeKey)),
  );
  return normalizeLink(stored);
}

export async function listLocodeDraftLinks(
  projectId: string,
  scopeKey?: string,
): Promise<LocodeDraftLink[]> {
  await ensureScopedMigration(projectId, scopeKey);
  const db = await openDB();
  const stored = await tx<Array<StoredLocodeDraftLink | StoredMigrationMarker>>(
    db,
    'readonly',
    (store) => store.index('by-project').getAll(storageProjectId(projectId, scopeKey)),
  );
  return stored.flatMap((link) => {
    const normalized = 'recordType' in link ? undefined : normalizeLink(link);
    return normalized ? [normalized] : [];
  });
}

export async function saveLocodeDraftLink(link: LocodeDraftLink, scopeKey?: string): Promise<void> {
  await ensureScopedMigration(link.projectId, scopeKey);
  const db = await openDB();
  const scopedProjectId = storageProjectId(link.projectId, scopeKey);
  await tx<IDBValidKey>(db, 'readwrite', (store) =>
    store.put({
      key: createKey(link.projectId, link.fileId, scopeKey),
      ...link,
      projectId: scopedProjectId,
      ...(scopeKey ? { logicalProjectId: link.projectId } : {}),
    } satisfies StoredLocodeDraftLink),
  );
}

export async function saveLocodeDraftLinks(
  links: LocodeDraftLink[],
  scopeKey?: string,
): Promise<void> {
  if (links.length === 0) return;
  await Promise.all(
    Array.from(new Set(links.map((link) => link.projectId))).map((projectId) =>
      ensureScopedMigration(projectId, scopeKey),
    ),
  );
  const db = await openDB();
  await new Promise<void>((resolve, reject) => {
    const transaction = db.transaction(STORE_NAME, 'readwrite');
    const store = transaction.objectStore(STORE_NAME);
    for (const link of links) {
      const scopedProjectId = storageProjectId(link.projectId, scopeKey);
      store.put({
        key: createKey(link.projectId, link.fileId, scopeKey),
        ...link,
        projectId: scopedProjectId,
        ...(scopeKey ? { logicalProjectId: link.projectId } : {}),
      } satisfies StoredLocodeDraftLink);
    }
    transaction.oncomplete = () => resolve();
    transaction.onerror = () => reject(transaction.error);
    transaction.onabort = () => reject(transaction.error ?? new Error('Transaction aborted'));
  });
}

export async function removeLocodeDraftLink(
  projectId: string,
  fileId: string,
  scopeKey?: string,
): Promise<void> {
  await ensureScopedMigration(projectId, scopeKey);
  const db = await openDB();
  await tx<undefined>(db, 'readwrite', (store) =>
    store.delete(createKey(projectId, fileId, scopeKey)),
  );
}

export async function removeLocodeDraftLinks(
  projectId: string,
  fileIds: string[],
  scopeKey?: string,
): Promise<void> {
  if (fileIds.length === 0) return;
  await ensureScopedMigration(projectId, scopeKey);
  const db = await openDB();
  await new Promise<void>((resolve, reject) => {
    const transaction = db.transaction(STORE_NAME, 'readwrite');
    const store = transaction.objectStore(STORE_NAME);
    for (const fileId of new Set(fileIds)) {
      store.delete(createKey(projectId, fileId, scopeKey));
    }
    transaction.oncomplete = () => resolve();
    transaction.onerror = () => reject(transaction.error);
    transaction.onabort = () => reject(transaction.error ?? new Error('Transaction aborted'));
  });
}

export function disposeLocodeDraftLinkStore(): void {
  void dbPromise?.then((db) => db.close()).catch(() => undefined);
  dbPromise = null;
}
