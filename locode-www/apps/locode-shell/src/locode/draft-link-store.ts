import { shellText, shellError } from './i18n';
import type { FileType } from '@shenbi/editor-core';
import { compactDraftDigests } from './draft-digest';

const DB_NAME = 'locode-draft-links';
const DB_VERSION = 3;
const METADATA_STORE = 'draft_link_metadata';
const PROGRESS_STORE = 'draft_link_migrations';
const BATCH_SIZE = 100;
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

export type LocodeDraftLinkMetadata = Pick<
  LocodeDraftLink,
  'projectId' | 'fileId' | 'fileType' | 'remoteId' | 'remoteExists' | 'syncStatus' | 'visibility'
>;

function metadata(link: StoredLocodeDraftLink) {
  return {
    key: link.key,
    projectId: link.projectId,
    logicalProjectId: link.logicalProjectId,
    fileId: link.fileId,
    fileType: link.fileType,
    remoteId: link.remoteId,
    remoteExists: link.remoteExists,
    syncStatus: link.syncStatus,
    visibility: link.visibility,
  };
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
      if (!db.objectStoreNames.contains(METADATA_STORE)) {
        db.createObjectStore(METADATA_STORE, { keyPath: 'key' }).createIndex(
          'by-project',
          'projectId',
        );
      }
      if (!db.objectStoreNames.contains(PROGRESS_STORE)) {
        db.createObjectStore(PROGRESS_STORE, { keyPath: 'key' });
      }
      if (!store.indexNames.contains('by-project-key')) {
        store.createIndex('by-project-key', ['projectId', 'key']);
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
    const transaction = db.transaction(
      mode === 'readwrite' ? [STORE_NAME, METADATA_STORE] : STORE_NAME,
      mode,
    );
    const store = transaction.objectStore(STORE_NAME);
    const request = fn(store);
    let result: T;
    request.onsuccess = () => {
      result = request.result;
    };
    request.onerror = () => reject(request.error);
    transaction.oncomplete = () => resolve(result);
    transaction.onerror = () => reject(transaction.error);
    transaction.onabort = () =>
      reject(transaction.error ?? shellError(() => shellText('messages.transactionAborted')));
  });
}

function normalizeLink(link: StoredLocodeDraftLink | undefined): LocodeDraftLink | undefined {
  if (!link || link.fileId === LEGACY_MIGRATION_MARKER_FILE_ID) {
    return undefined;
  }
  link = compactDraftDigests(link);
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

interface MigrationProgress {
  key: string;
  lastKey?: string;
  done?: boolean;
}

/** Each cursor transaction retains at most one full record and commits at most 100. */
async function runProjectBatches(
  db: IDBDatabase,
  projectId: string,
  progressKey: string,
  visit: (transaction: IDBTransaction, link: StoredLocodeDraftLink) => void,
  shouldStart?: () => Promise<boolean>,
): Promise<void> {
  let initial: MigrationProgress | undefined = await new Promise((resolve, reject) => {
    const request = db.transaction(PROGRESS_STORE).objectStore(PROGRESS_STORE).get(progressKey);
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
  if (initial?.done) return;
  if (!initial && shouldStart && !(await shouldStart())) {
    initial = { key: progressKey, done: true };
  }
  let done = false;
  while (!done) {
    await new Promise<void>((resolve, reject) => {
      const transaction = db.transaction([STORE_NAME, METADATA_STORE, PROGRESS_STORE], 'readwrite');
      const progressStore = transaction.objectStore(PROGRESS_STORE);
      const progressRequest = progressStore.get(progressKey);
      progressRequest.onsuccess = () => {
        const progress: MigrationProgress | undefined = progressRequest.result ?? initial;
        if (progress?.done) {
          done = true;
          progressStore.put(progress);
          return;
        }
        const range = IDBKeyRange.bound(
          progress?.lastKey ? [projectId, progress.lastKey] : [projectId],
          [projectId, []],
          Boolean(progress?.lastKey),
          true,
        );
        const request = transaction
          .objectStore(STORE_NAME)
          .index('by-project-key')
          .openCursor(range);
        let count = 0;
        request.onsuccess = () => {
          const cursor = request.result;
          if (!cursor) {
            done = true;
            progressStore.put({ key: progressKey, done: true });
            return;
          }
          const link = cursor.value as StoredLocodeDraftLink;
          try {
            if (link.fileId !== LEGACY_MIGRATION_MARKER_FILE_ID) visit(transaction, link);
            progressStore.put({ key: progressKey, lastKey: link.key });
            if (++count < BATCH_SIZE) cursor.continue();
          } catch (error) {
            transaction.abort();
            reject(error);
          }
        };
      };
      transaction.oncomplete = () => resolve();
      transaction.onerror = () => reject(transaction.error);
      transaction.onabort = () =>
        reject(
          transaction.error ?? shellError(() => shellText('messages.draftLinkMigrationAborted')),
        );
    });
  }
}

async function prepareLinks(projectId: string, scopeKey?: string): Promise<IDBDatabase> {
  await ensureScopedMigration(projectId, scopeKey);
  const db = await openDB();
  const id = storageProjectId(projectId, scopeKey);
  await runProjectBatches(db, id, `digest:${id}`, (transaction, link) => {
    const compact = compactDraftDigests(link);
    transaction.objectStore(STORE_NAME).put(compact);
    transaction.objectStore(METADATA_STORE).put(metadata(compact));
  });
  return db;
}

export async function listLocodeDraftLinkMetadata(
  projectId: string,
  scopeKey?: string,
): Promise<LocodeDraftLinkMetadata[]> {
  const db = await prepareLinks(projectId, scopeKey);
  return await new Promise((resolve, reject) => {
    const request = db
      .transaction(METADATA_STORE)
      .objectStore(METADATA_STORE)
      .index('by-project')
      .getAll(storageProjectId(projectId, scopeKey));
    request.onsuccess = () =>
      resolve(
        request.result.map((link) => ({
          projectId: link.logicalProjectId ?? link.projectId,
          fileId: link.fileId,
          fileType: link.fileType,
          remoteId: link.remoteId,
          remoteExists: link.remoteExists,
          syncStatus: link.syncStatus,
          ...(link.visibility ? { visibility: link.visibility } : {}),
        })),
      );
    request.onerror = () => reject(request.error);
  });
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
          throw shellError(() => shellText('messages.draftLinkCacheScopeCollisionDetected'));
        }
        return;
      }
      const progressKey = `scope:${scopedProjectId}`;
      await runProjectBatches(
        db,
        projectId,
        progressKey,
        (transaction, link) => {
          const copied = compactDraftDigests({
            ...link,
            key: createKey(projectId, link.fileId, scope),
            projectId: scopedProjectId,
            logicalProjectId: projectId,
          });
          transaction.objectStore(STORE_NAME).put(copied);
          transaction.objectStore(METADATA_STORE).put(metadata(copied));
        },
        async () => {
          // Preserve the existing rule: a populated scoped cache wins over legacy data.
          const count = await tx<number>(db, 'readonly', (store) =>
            store.index('by-project').count(scopedProjectId),
          );
          return count === 0;
        },
      );
      await tx<IDBValidKey>(db, 'readwrite', (store) =>
        store.put({
          key: markerKey,
          projectId: scopedProjectId,
          logicalProjectId: projectId,
          fileId: LEGACY_MIGRATION_MARKER_FILE_ID,
          recordType: 'migration',
          owner,
          scopeKey: scope,
          updatedAt: new Date().toISOString(),
        } satisfies StoredMigrationMarker),
      );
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
  const db = await prepareLinks(projectId, scopeKey);
  const stored = await tx<StoredLocodeDraftLink | undefined>(db, 'readonly', (store) =>
    store.get(createKey(projectId, fileId, scopeKey)),
  );
  return normalizeLink(stored);
}

export async function listLocodeDraftLinks(
  projectId: string,
  scopeKey?: string,
): Promise<LocodeDraftLink[]> {
  const db = await prepareLinks(projectId, scopeKey);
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
  await saveLocodeDraftLinks([link], scopeKey);
}

export async function saveLocodeDraftLinks(
  links: LocodeDraftLink[],
  scopeKey?: string,
): Promise<void> {
  if (links.length === 0) return;
  await Promise.all(
    Array.from(new Set(links.map((link) => link.projectId))).map((projectId) =>
      prepareLinks(projectId, scopeKey),
    ),
  );
  const db = await openDB();
  await new Promise<void>((resolve, reject) => {
    const transaction = db.transaction([STORE_NAME, METADATA_STORE], 'readwrite');
    const store = transaction.objectStore(STORE_NAME);
    for (const link of links) {
      const scopedProjectId = storageProjectId(link.projectId, scopeKey);
      const stored = {
        key: createKey(link.projectId, link.fileId, scopeKey),
        ...compactDraftDigests(link),
        projectId: scopedProjectId,
        ...(scopeKey ? { logicalProjectId: link.projectId } : {}),
      } satisfies StoredLocodeDraftLink;
      store.put(stored);
      transaction.objectStore(METADATA_STORE).put(metadata(stored));
    }
    transaction.oncomplete = () => resolve();
    transaction.onerror = () => reject(transaction.error);
    transaction.onabort = () =>
      reject(transaction.error ?? shellError(() => shellText('messages.transactionAborted')));
  });
}

export async function removeLocodeDraftLink(
  projectId: string,
  fileId: string,
  scopeKey?: string,
): Promise<void> {
  await removeLocodeDraftLinks(projectId, [fileId], scopeKey);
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
    const transaction = db.transaction([STORE_NAME, METADATA_STORE], 'readwrite');
    const store = transaction.objectStore(STORE_NAME);
    for (const fileId of new Set(fileIds)) {
      store.delete(createKey(projectId, fileId, scopeKey));
      transaction.objectStore(METADATA_STORE).delete(createKey(projectId, fileId, scopeKey));
    }
    transaction.oncomplete = () => resolve();
    transaction.onerror = () => reject(transaction.error);
    transaction.onabort = () =>
      reject(transaction.error ?? shellError(() => shellText('messages.transactionAborted')));
  });
}

export function disposeLocodeDraftLinkStore(): void {
  void dbPromise?.then((db) => db.close()).catch(() => undefined);
  dbPromise = null;
}
