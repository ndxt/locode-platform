import { createDisplayError } from '@shenbi/i18n/core';
import { previewText } from './frontend-i18n';
/**
 * Project registry backed by IndexedDB.
 *
 * Stores the project list and active-project pointer in a dedicated
 * `shenbi-project-registry` database so that clearing localStorage
 * does NOT destroy the user's project index.
 */

import type { ActiveProjectConfig } from './constants';

// ---------------------------------------------------------------------------
// Database helpers
// ---------------------------------------------------------------------------

const DB_NAME = 'shenbi-project-registry';
const DB_VERSION = 1;

const PROJECTS_STORE = 'projects';
const META_STORE = 'meta';

const ACTIVE_PROJECT_META_KEY = 'active_project';

let dbPromise: Promise<IDBDatabase> | null = null;

function openDB(): Promise<IDBDatabase> {
  if (dbPromise) return dbPromise;

  dbPromise = new Promise<IDBDatabase>((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, DB_VERSION);

    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(PROJECTS_STORE)) {
        db.createObjectStore(PROJECTS_STORE, { keyPath: 'id' });
      }
      if (!db.objectStoreNames.contains(META_STORE)) {
        db.createObjectStore(META_STORE, { keyPath: 'key' });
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
  storeNames: string | string[],
  mode: IDBTransactionMode,
  fn: (transaction: IDBTransaction) => IDBRequest<T> | Promise<T>,
): Promise<T> {
  return new Promise((resolve, reject) => {
    const transaction = db.transaction(storeNames, mode);
    let result: T;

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

    transaction.oncomplete = () => resolve(result);
    transaction.onerror = () => reject(transaction.error);
    transaction.onabort = () => reject(transaction.error ?? createDisplayError(() => previewText('transactionAborted')));
  });
}

// ---------------------------------------------------------------------------
// Project list
// ---------------------------------------------------------------------------

/** Get the canonical ID used as the IndexedDB key. */
function projectKey(p: ActiveProjectConfig): string {
  return p.id ?? p.vfsProjectId;
}

/** Ensure every project has an `id` field matching its canonical key. */
function normalizeProject(p: ActiveProjectConfig): ActiveProjectConfig {
  return {
    id: projectKey(p),
    vfsProjectId: p.vfsProjectId,
    projectName: p.projectName,
    applicationId: p.applicationId,
    topUnit: p.topUnit,
    tenantName: p.tenantName,
    displayName: p.displayName,
    createdAt: p.createdAt,
    lastOpenedAt: p.lastOpenedAt,
  };
}

export async function loadProjectList(): Promise<ActiveProjectConfig[]> {
  try {
    const db = await openDB();
    const projects = await tx<ActiveProjectConfig[]>(
      db,
      PROJECTS_STORE,
      'readonly',
      (transaction) => {
        const store = transaction.objectStore(PROJECTS_STORE);
        return store.getAll();
      },
    );
    // Only standalone preview projects belong to this ownerless registry.
    return projects.filter((project) => !project.applicationId).map(normalizeProject);
  } catch {
    return [];
  }
}

export async function upsertProjectInList(project: ActiveProjectConfig): Promise<void> {
  const db = await openDB();
  const normalized = normalizeProject({
    ...project,
    lastOpenedAt: Date.now(),
  });

  await tx<void>(db, PROJECTS_STORE, 'readwrite', (transaction) => {
    const store = transaction.objectStore(PROJECTS_STORE);
    store.put(normalized);
    return new Promise<void>((resolve) => {
      transaction.oncomplete = () => resolve();
    });
  });
}

// ---------------------------------------------------------------------------
// Active project (currently open)
// ---------------------------------------------------------------------------

export async function loadActiveProject(): Promise<ActiveProjectConfig | null> {
  try {
    const db = await openDB();
    const record = await tx<{ key: string; value: ActiveProjectConfig } | undefined>(
      db,
      META_STORE,
      'readonly',
      (transaction) => {
        const store = transaction.objectStore(META_STORE);
        return store.get(ACTIVE_PROJECT_META_KEY);
      },
    );
    return record?.value && !record.value.applicationId ? normalizeProject(record.value) : null;
  } catch {
    return null;
  }
}

export async function saveActiveProject(config: ActiveProjectConfig): Promise<void> {
  const db = await openDB();
  await tx<void>(db, META_STORE, 'readwrite', (transaction) => {
    const store = transaction.objectStore(META_STORE);
    store.put({ key: ACTIVE_PROJECT_META_KEY, value: normalizeProject(config) });
    return new Promise<void>((resolve) => {
      transaction.oncomplete = () => resolve();
    });
  });
}

function deleteDatabase(name: string): Promise<void> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.deleteDatabase(name);
    request.onsuccess = () => resolve();
    request.onerror = () => reject(request.error);
    request.onblocked = () => reject(createDisplayError(() => previewText('deleteDatabaseBlocked', { name })));
  });
}

export async function clearAllPreviewIndexedDatabases(
  knownProjectIds: string[] = [],
): Promise<void> {
  const dbFactory = indexedDB as IDBFactory & {
    databases?: () => Promise<Array<{ name?: string }>>;
  };
  const databaseNames = new Set<string>();

  if (typeof dbFactory.databases === 'function') {
    try {
      const databases = await dbFactory.databases();
      for (const database of databases) {
        if (!database.name) {
          continue;
        }
        if (database.name === DB_NAME || database.name.startsWith('shenbi-vfs-')) {
          databaseNames.add(database.name);
        }
      }
    } catch {
      // Fall back to known names below.
    }
  }

  databaseNames.add(DB_NAME);
  for (const projectId of knownProjectIds) {
    if (projectId) {
      databaseNames.add(`shenbi-vfs-${projectId}`);
    }
  }

  dbPromise = null;
  await Promise.all(
    Array.from(databaseNames).map((name) => deleteDatabase(name).catch(() => undefined)),
  );
}
