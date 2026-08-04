import type { FileType } from '@shenbi/editor-core';

const DB_NAME = 'locode-draft-links';
const DB_VERSION = 1;
const STORE_NAME = 'draft_links';

export type LocodeDraftSyncStatus = 'pending' | 'synced';
export type LocodeDraftVisibility = 'workspace' | 'recovery';

export interface LocodeDraftLink {
  projectId: string;
  fileId: string;
  fileType: FileType;
  remoteId: string;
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
}

let dbPromise: Promise<IDBDatabase> | null = null;

function createKey(projectId: string, fileId: string): string {
  return `${projectId}:${fileId}`;
}

function openDB(): Promise<IDBDatabase> {
  if (dbPromise) {
    return dbPromise;
  }
  dbPromise = new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, DB_VERSION);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME, { keyPath: 'key' });
      }
    };
    request.onsuccess = () => resolve(request.result);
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
  if (!link) {
    return undefined;
  }
  return {
    projectId: link.projectId,
    fileId: link.fileId,
    fileType: link.fileType,
    remoteId: link.remoteId,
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

export async function loadLocodeDraftLink(
  projectId: string,
  fileId: string,
): Promise<LocodeDraftLink | undefined> {
  const db = await openDB();
  const stored = await tx<StoredLocodeDraftLink | undefined>(db, 'readonly', (store) =>
    store.get(createKey(projectId, fileId)),
  );
  return normalizeLink(stored);
}

export async function saveLocodeDraftLink(link: LocodeDraftLink): Promise<void> {
  const db = await openDB();
  await tx<IDBValidKey>(db, 'readwrite', (store) =>
    store.put({
      key: createKey(link.projectId, link.fileId),
      ...link,
    } satisfies StoredLocodeDraftLink),
  );
}

export async function removeLocodeDraftLink(projectId: string, fileId: string): Promise<void> {
  const db = await openDB();
  await tx<undefined>(db, 'readwrite', (store) => store.delete(createKey(projectId, fileId)));
}
