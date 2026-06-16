import type { PluginPersistenceService } from '@shenbi/editor-plugin-api';
import { isSupportedLocale, type SupportedLocale } from '@shenbi/i18n';

export interface WorkspacePersistenceAdapter {
  getJSON: <T>(workspaceId: string, namespace: string, key: string) => Promise<T | undefined>;
  setJSON: <T>(workspaceId: string, namespace: string, key: string, value: T) => Promise<void>;
  remove: (workspaceId: string, namespace: string, key: string) => Promise<void>;
}

const STORAGE_PREFIX = 'shenbi:workspace';
const WORKSPACE_PERSISTENCE_DB_NAME = 'shenbi-workspace-persistence';
const WORKSPACE_PERSISTENCE_DB_VERSION = 1;
const WORKSPACE_PERSISTENCE_STORE_NAME = 'records';
const LOCODE_CACHE_KEY = 'locode2_store';
const LOCODE_PERSISTENCE_DEBUG_KEY = 'locode.persistenceDebug';
const LOCODE_WORKSPACE_PERSISTENCE_KEY = 'workspacePersistence';
const LOCODE_COMPACT_CACHE_KEYS = [
  'accessToken',
  'user',
  'userInfo',
  'loginInfo',
  'bootstrapAuth',
  'lastRoute',
  'lastDirectoryId',
  'saveMe',
  'appState',
  'dark',
] as const;
const LOCODE_CURRENT_APPLICATION_KEYS = [
  'applicationId',
  'appName',
  'topUnit',
  'tenantName',
  'appType',
  'appStatus',
] as const;
export const WORKSPACE_LAYOUT_NAMESPACE = 'layout';
export const WORKSPACE_PREFERENCES_NAMESPACE = 'preferences';
export const WORKSPACE_WORKBENCH_KEY = 'workbench';

export type WorkbenchPreferencesSnapshotSource = 'local-storage' | 'locode-cache';

const LEGACY_KEY_MAP: Record<string, string[]> = {
  [`${WORKSPACE_LAYOUT_NAMESPACE}:${WORKSPACE_WORKBENCH_KEY}`]: ['shenbi:app-shell:layout'],
  [`${WORKSPACE_PREFERENCES_NAMESPACE}:${WORKSPACE_WORKBENCH_KEY}`]: ['shenbi-locale'],
  'ai-chat:model-selection': ['shenbi:ai-chat:model-selection'],
  'ai-chat:session': ['shenbi:ai-chat:session'],
  'ai-chat:ui': ['shenbi:ai-chat:ui'],
  'ai-chat:prompt-history': ['shenbi:ai-chat:prompt-history'],
  'preview-debug:active-scenario': ['shenbi:preview:active-scenario'],
};

const LOCODE_CACHE_PERSISTENCE_KEYS = new Set([
  `${WORKSPACE_LAYOUT_NAMESPACE}:${WORKSPACE_WORKBENCH_KEY}`,
  `${WORKSPACE_PREFERENCES_NAMESPACE}:${WORKSPACE_WORKBENCH_KEY}`,
  'ai-agents:runtime-preferences',
  'preview-debug:canvas-render-mode',
  'preview-debug:active-scenario',
]);

interface IndexedDBWorkspacePersistenceRecord {
  id: string;
  workspaceId: string;
  namespace: string;
  key: string;
  value: unknown;
  updatedAt: number;
}

function getScopedStorageKey(workspaceId: string, namespace: string, key: string): string {
  return `${STORAGE_PREFIX}:${workspaceId}:${namespace}:${key}`;
}

function isPersistenceDebugEnabled(): boolean {
  if (typeof localStorage === 'undefined') {
    return false;
  }
  try {
    return localStorage.getItem(LOCODE_PERSISTENCE_DEBUG_KEY) === '1';
  } catch {
    return false;
  }
}

function debugPersistence(message: string, details: Record<string, unknown>): void {
  if (typeof console === 'undefined' || !isPersistenceDebugEnabled()) {
    return;
  }
  console.info(`[LocodePersistence] ${message}`, details);
}

function warnPersistence(message: string, details: Record<string, unknown>): void {
  if (typeof console === 'undefined') {
    return;
  }
  console.warn(`[LocodePersistence] ${message}`, details);
}

function getWorkspacePersistenceRecordKey(
  workspaceId: string,
  namespace: string,
  key: string,
): string {
  return `${workspaceId}:${namespace}:${key}`;
}

function getPersistenceKey(namespace: string, key: string): string {
  return `${namespace}:${key}`;
}

function shouldUseLocodeCache(namespace: string, key: string): boolean {
  return LOCODE_CACHE_PERSISTENCE_KEYS.has(getPersistenceKey(namespace, key));
}

function shouldKeepLocodeCacheRecord(recordKey: string): boolean {
  const parts = recordKey.split(':');
  if (parts.length < 3) {
    return false;
  }
  const namespace = parts[parts.length - 2];
  const key = parts[parts.length - 1];
  if (!namespace || !key) {
    return false;
  }
  return shouldUseLocodeCache(namespace, key);
}

function filterLocodeWorkspacePersistence(
  workspacePersistence: Record<string, unknown>,
): Record<string, unknown> {
  const filtered: Record<string, unknown> = {};
  for (const [recordKey, value] of Object.entries(workspacePersistence)) {
    if (shouldKeepLocodeCacheRecord(recordKey)) {
      filtered[recordKey] = value;
    }
  }
  return filtered;
}

function getLegacyStorageKeys(namespace: string, key: string): string[] {
  return LEGACY_KEY_MAP[`${namespace}:${key}`] ?? [];
}

function parseStoredJSON<T>(rawValue: string | null): T | undefined {
  if (!rawValue) {
    return undefined;
  }

  try {
    return JSON.parse(rawValue) as T;
  } catch {
    return undefined;
  }
}

function parseStorageRecord(rawValue: string | null): Record<string, unknown> {
  const parsedValue = parseStoredJSON<unknown>(rawValue);
  return isPlainRecord(parsedValue) ? parsedValue : {};
}

function isPlainRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

function pickDefinedFields(
  source: Record<string, unknown>,
  keys: readonly string[],
): Record<string, unknown> {
  const picked: Record<string, unknown> = {};
  for (const key of keys) {
    if (source[key] !== undefined) {
      picked[key] = source[key];
    }
  }
  return picked;
}

function compactCurrentApplication(value: unknown): Record<string, unknown> | undefined {
  if (!isPlainRecord(value)) {
    return undefined;
  }
  const compacted = pickDefinedFields(value, LOCODE_CURRENT_APPLICATION_KEYS);
  return Object.keys(compacted).length > 0 ? compacted : undefined;
}

function compactLocodeCache(
  cache: Record<string, unknown>,
  workspacePersistence: Record<string, unknown>,
): Record<string, unknown> {
  const compacted = pickDefinedFields(cache, LOCODE_COMPACT_CACHE_KEYS);
  const currentApplication = compactCurrentApplication(cache.currentApplication);
  if (currentApplication) {
    compacted.currentApplication = currentApplication;
  }
  compacted[LOCODE_WORKSPACE_PERSISTENCE_KEY] =
    filterLocodeWorkspacePersistence(workspacePersistence);
  return compacted;
}

function writeLocodeCacheWithFallback(
  storage: Storage,
  cache: Record<string, unknown>,
  workspacePersistence: Record<string, unknown>,
): { compacted: boolean } {
  const fullCache = {
    ...cache,
    [LOCODE_WORKSPACE_PERSISTENCE_KEY]: filterLocodeWorkspacePersistence(workspacePersistence),
  };
  const compactCache = compactLocodeCache(cache, workspacePersistence);
  const workspaceOnlyCache = {
    [LOCODE_WORKSPACE_PERSISTENCE_KEY]: workspacePersistence,
  };
  const writeErrors: unknown[] = [];

  for (const [index, candidate] of [fullCache, compactCache].entries()) {
    try {
      storage.setItem(LOCODE_CACHE_KEY, JSON.stringify(candidate));
      return { compacted: index > 0 };
    } catch (error) {
      writeErrors.push(error);
    }
  }

  try {
    storage.removeItem(LOCODE_CACHE_KEY);
    storage.setItem(LOCODE_CACHE_KEY, JSON.stringify(workspaceOnlyCache));
    return { compacted: true };
  } catch (error) {
    writeErrors.push(error);
  }

  throw writeErrors.at(-1);
}

function openWorkspacePersistenceDB(indexedDBFactory: IDBFactory): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDBFactory.open(
      WORKSPACE_PERSISTENCE_DB_NAME,
      WORKSPACE_PERSISTENCE_DB_VERSION,
    );
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(WORKSPACE_PERSISTENCE_STORE_NAME)) {
        const store = db.createObjectStore(WORKSPACE_PERSISTENCE_STORE_NAME, { keyPath: 'id' });
        store.createIndex('by-workspace', 'workspaceId', { unique: false });
        store.createIndex('by-namespace', ['workspaceId', 'namespace'], { unique: false });
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

function idbRequestToPromise<T>(request: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

function parseLegacyLocalePreference(
  rawValue: string | null,
): { locale: SupportedLocale } | undefined {
  if (!rawValue) {
    return undefined;
  }

  if (isSupportedLocale(rawValue)) {
    return { locale: rawValue };
  }

  const parsedValue = parseStoredJSON<unknown>(rawValue);
  if (isSupportedLocale(parsedValue)) {
    return { locale: parsedValue };
  }

  return undefined;
}

function parseLegacyValue<T>(
  namespace: string,
  key: string,
  legacyKey: string,
  rawValue: string | null,
): T | undefined {
  if (
    namespace === WORKSPACE_PREFERENCES_NAMESPACE &&
    key === WORKSPACE_WORKBENCH_KEY &&
    legacyKey === 'shenbi-locale'
  ) {
    return parseLegacyLocalePreference(rawValue) as T | undefined;
  }

  return parseStoredJSON<T>(rawValue);
}

function readLocalWorkbenchPreferencesSnapshot(
  workspaceId: string,
  storage: Storage,
): Record<string, unknown> | undefined {
  const storedValue = parseStoredJSON<unknown>(
    storage.getItem(
      getScopedStorageKey(workspaceId, WORKSPACE_PREFERENCES_NAMESPACE, WORKSPACE_WORKBENCH_KEY),
    ),
  );
  if (isPlainRecord(storedValue)) {
    return storedValue;
  }

  const legacyPreferences: Record<string, unknown> = {};
  for (const legacyKey of getLegacyStorageKeys(
    WORKSPACE_PREFERENCES_NAMESPACE,
    WORKSPACE_WORKBENCH_KEY,
  )) {
    const legacyValue = parseLegacyValue<unknown>(
      WORKSPACE_PREFERENCES_NAMESPACE,
      WORKSPACE_WORKBENCH_KEY,
      legacyKey,
      storage.getItem(legacyKey),
    );
    if (isPlainRecord(legacyValue)) {
      Object.assign(legacyPreferences, legacyValue);
    }
  }
  return Object.keys(legacyPreferences).length > 0 ? legacyPreferences : undefined;
}

function readLocalWorkbenchLayoutSnapshot(
  workspaceId: string,
  storage: Storage,
): Record<string, unknown> | undefined {
  const storedValue = parseStoredJSON<unknown>(
    storage.getItem(
      getScopedStorageKey(workspaceId, WORKSPACE_LAYOUT_NAMESPACE, WORKSPACE_WORKBENCH_KEY),
    ),
  );
  if (isPlainRecord(storedValue)) {
    return storedValue;
  }

  const legacyLayout: Record<string, unknown> = {};
  for (const legacyKey of getLegacyStorageKeys(WORKSPACE_LAYOUT_NAMESPACE, WORKSPACE_WORKBENCH_KEY)) {
    const legacyValue = parseLegacyValue<unknown>(
      WORKSPACE_LAYOUT_NAMESPACE,
      WORKSPACE_WORKBENCH_KEY,
      legacyKey,
      storage.getItem(legacyKey),
    );
    if (isPlainRecord(legacyValue)) {
      Object.assign(legacyLayout, legacyValue);
    }
  }
  return Object.keys(legacyLayout).length > 0 ? legacyLayout : undefined;
}

function readLocodeWorkbenchPreferencesSnapshot(
  workspaceId: string,
  storage: Storage,
): Record<string, unknown> | undefined {
  const cache = parseStorageRecord(storage.getItem(LOCODE_CACHE_KEY));
  const workspacePersistence = cache[LOCODE_WORKSPACE_PERSISTENCE_KEY];
  if (!isPlainRecord(workspacePersistence)) {
    return undefined;
  }

  const record =
    workspacePersistence[
      getWorkspacePersistenceRecordKey(
        workspaceId,
        WORKSPACE_PREFERENCES_NAMESPACE,
        WORKSPACE_WORKBENCH_KEY,
      )
    ];
  return isPlainRecord(record) ? record : undefined;
}

function readLocodeWorkbenchLayoutSnapshot(
  workspaceId: string,
  storage: Storage,
): Record<string, unknown> | undefined {
  const cache = parseStorageRecord(storage.getItem(LOCODE_CACHE_KEY));
  const workspacePersistence = cache[LOCODE_WORKSPACE_PERSISTENCE_KEY];
  if (!isPlainRecord(workspacePersistence)) {
    return undefined;
  }

  const record =
    workspacePersistence[
      getWorkspacePersistenceRecordKey(
        workspaceId,
        WORKSPACE_LAYOUT_NAMESPACE,
        WORKSPACE_WORKBENCH_KEY,
      )
    ];
  return isPlainRecord(record) ? record : undefined;
}

export function readWorkbenchLayoutSnapshot(
  workspaceId: string,
  options: {
    storage?: Storage | undefined;
    preferredSource?: WorkbenchPreferencesSnapshotSource | undefined;
  } = {},
): Record<string, unknown> | undefined {
  const storage =
    options.storage ?? (typeof window !== 'undefined' ? window.localStorage : undefined);
  if (!storage) {
    return undefined;
  }

  const localLayout = readLocalWorkbenchLayoutSnapshot(workspaceId, storage);
  const locodeLayout = readLocodeWorkbenchLayoutSnapshot(workspaceId, storage);
  const mergedLayout =
    options.preferredSource === 'locode-cache'
      ? { ...(localLayout ?? {}), ...(locodeLayout ?? {}) }
      : { ...(locodeLayout ?? {}), ...(localLayout ?? {}) };

  return Object.keys(mergedLayout).length > 0 ? mergedLayout : undefined;
}

export function readWorkbenchPreferencesSnapshot(
  workspaceId: string,
  options: {
    storage?: Storage | undefined;
    preferredSource?: WorkbenchPreferencesSnapshotSource | undefined;
  } = {},
): Record<string, unknown> | undefined {
  const storage =
    options.storage ?? (typeof window !== 'undefined' ? window.localStorage : undefined);
  if (!storage) {
    return undefined;
  }

  const localPreferences = readLocalWorkbenchPreferencesSnapshot(workspaceId, storage);
  const locodePreferences = readLocodeWorkbenchPreferencesSnapshot(workspaceId, storage);
  const mergedPreferences =
    options.preferredSource === 'locode-cache'
      ? { ...(localPreferences ?? {}), ...(locodePreferences ?? {}) }
      : { ...(locodePreferences ?? {}), ...(localPreferences ?? {}) };

  return Object.keys(mergedPreferences).length > 0 ? mergedPreferences : undefined;
}

export class LocalWorkspacePersistenceAdapter implements WorkspacePersistenceAdapter {
  private readonly storage: Storage | undefined;

  constructor(storage?: Storage) {
    this.storage = storage ?? (typeof window !== 'undefined' ? window.localStorage : undefined);
  }

  async getJSON<T>(workspaceId: string, namespace: string, key: string): Promise<T | undefined> {
    if (!this.storage) {
      return undefined;
    }

    const scopedKey = getScopedStorageKey(workspaceId, namespace, key);
    const storedValue = parseStoredJSON<T>(this.storage.getItem(scopedKey));
    if (storedValue !== undefined) {
      return storedValue;
    }

    for (const legacyKey of getLegacyStorageKeys(namespace, key)) {
      const legacyValue = parseLegacyValue<T>(
        namespace,
        key,
        legacyKey,
        this.storage.getItem(legacyKey),
      );
      if (legacyValue === undefined) {
        continue;
      }

      await this.setJSON(workspaceId, namespace, key, legacyValue);
      this.storage.removeItem(legacyKey);
      return legacyValue;
    }

    return undefined;
  }

  async setJSON<T>(workspaceId: string, namespace: string, key: string, value: T): Promise<void> {
    if (!this.storage) {
      return;
    }

    try {
      this.storage.setItem(getScopedStorageKey(workspaceId, namespace, key), JSON.stringify(value));
    } catch {
      // Ignore storage failures and keep the workspace usable.
    }
  }

  async remove(workspaceId: string, namespace: string, key: string): Promise<void> {
    if (!this.storage) {
      return;
    }

    this.storage.removeItem(getScopedStorageKey(workspaceId, namespace, key));
    for (const legacyKey of getLegacyStorageKeys(namespace, key)) {
      this.storage.removeItem(legacyKey);
    }
  }
}

export class IndexedDBWorkspacePersistenceAdapter implements WorkspacePersistenceAdapter {
  private readonly indexedDBFactory: IDBFactory | undefined;
  private dbPromise: Promise<IDBDatabase> | undefined;

  constructor(indexedDBFactory?: IDBFactory) {
    this.indexedDBFactory =
      indexedDBFactory ?? (typeof indexedDB !== 'undefined' ? indexedDB : undefined);
  }

  private async getDB(): Promise<IDBDatabase> {
    if (!this.indexedDBFactory) {
      throw new Error('IndexedDB is not available');
    }
    if (!this.dbPromise) {
      this.dbPromise = openWorkspacePersistenceDB(this.indexedDBFactory);
    }
    return this.dbPromise;
  }

  async getJSON<T>(workspaceId: string, namespace: string, key: string): Promise<T | undefined> {
    if (!this.indexedDBFactory) {
      return undefined;
    }

    const db = await this.getDB();
    const recordKey = getWorkspacePersistenceRecordKey(workspaceId, namespace, key);
    const transaction = db.transaction(WORKSPACE_PERSISTENCE_STORE_NAME, 'readonly');
    const record = await idbRequestToPromise<IndexedDBWorkspacePersistenceRecord | undefined>(
      transaction.objectStore(WORKSPACE_PERSISTENCE_STORE_NAME).get(recordKey),
    );
    return record?.value as T | undefined;
  }

  async setJSON<T>(workspaceId: string, namespace: string, key: string, value: T): Promise<void> {
    const db = await this.getDB();
    const recordKey = getWorkspacePersistenceRecordKey(workspaceId, namespace, key);
    const record: IndexedDBWorkspacePersistenceRecord = {
      id: recordKey,
      workspaceId,
      namespace,
      key,
      value,
      updatedAt: Date.now(),
    };
    const transaction = db.transaction(WORKSPACE_PERSISTENCE_STORE_NAME, 'readwrite');
    await idbRequestToPromise(
      transaction.objectStore(WORKSPACE_PERSISTENCE_STORE_NAME).put(record),
    );
  }

  async remove(workspaceId: string, namespace: string, key: string): Promise<void> {
    if (!this.indexedDBFactory) {
      return;
    }

    const db = await this.getDB();
    const recordKey = getWorkspacePersistenceRecordKey(workspaceId, namespace, key);
    const transaction = db.transaction(WORKSPACE_PERSISTENCE_STORE_NAME, 'readwrite');
    await idbRequestToPromise(
      transaction.objectStore(WORKSPACE_PERSISTENCE_STORE_NAME).delete(recordKey),
    );
  }
}

export class LocodeCacheWorkspacePersistenceAdapter implements WorkspacePersistenceAdapter {
  private readonly storage: Storage | undefined;
  private readonly localStorageAdapter: WorkspacePersistenceAdapter | undefined;
  private readonly indexedDBAdapter: WorkspacePersistenceAdapter | undefined;

  constructor(
    storage?: Storage,
    localStorageAdapter?: WorkspacePersistenceAdapter,
    indexedDBAdapter?: WorkspacePersistenceAdapter,
  ) {
    this.storage = storage ?? (typeof window !== 'undefined' ? window.localStorage : undefined);
    this.localStorageAdapter =
      localStorageAdapter ??
      (this.storage ? new LocalWorkspacePersistenceAdapter(this.storage) : undefined);
    this.indexedDBAdapter = indexedDBAdapter ?? new IndexedDBWorkspacePersistenceAdapter();
  }

  async getJSON<T>(workspaceId: string, namespace: string, key: string): Promise<T | undefined> {
    if (!shouldUseLocodeCache(namespace, key)) {
      const indexedDBValue = await this.indexedDBAdapter?.getJSON<T>(workspaceId, namespace, key);
      if (indexedDBValue !== undefined) {
        debugPersistence('get hit indexeddb', { workspaceId, namespace, key });
        return indexedDBValue;
      }

      const fallbackValue = await this.localStorageAdapter?.getJSON<T>(workspaceId, namespace, key);
      if (fallbackValue !== undefined) {
        debugPersistence('get hit localStorage fallback, migrating to indexeddb', {
          workspaceId,
          namespace,
          key,
          value: fallbackValue,
        });
        try {
          await this.indexedDBAdapter?.setJSON(workspaceId, namespace, key, fallbackValue);
          await this.localStorageAdapter?.remove(workspaceId, namespace, key);
        } catch (error) {
          warnPersistence('indexeddb migration failed', {
            workspaceId,
            namespace,
            key,
            value: fallbackValue,
            error,
          });
        }
        return fallbackValue;
      }

      debugPersistence('get indexeddb miss', { workspaceId, namespace, key });
      return undefined;
    }

    if (!this.storage) {
      debugPersistence('get skipped: storage unavailable', { workspaceId, namespace, key });
      return undefined;
    }

    const cache = parseStorageRecord(this.storage.getItem(LOCODE_CACHE_KEY));
    const workspacePersistence = cache[LOCODE_WORKSPACE_PERSISTENCE_KEY];
    const record = isPlainRecord(workspacePersistence) ? workspacePersistence : {};
    const recordKey = getWorkspacePersistenceRecordKey(workspaceId, namespace, key);
    if (record[recordKey] !== undefined) {
      debugPersistence('get hit locode2_store', {
        workspaceId,
        namespace,
        key,
        recordKey,
        value: record[recordKey],
      });
      return record[recordKey] as T;
    }

    const indexedDBValue = await this.indexedDBAdapter?.getJSON<T>(workspaceId, namespace, key);
    if (indexedDBValue !== undefined) {
      debugPersistence('get hit indexeddb locode-cache fallback', {
        workspaceId,
        namespace,
        key,
      });
      return indexedDBValue;
    }

    const fallbackValue = await this.localStorageAdapter?.getJSON<T>(workspaceId, namespace, key);
    if (fallbackValue !== undefined) {
      debugPersistence('get hit fallback, migrating to locode2_store', {
        workspaceId,
        namespace,
        key,
        recordKey,
        value: fallbackValue,
      });
      let migratedToLocodeCache = false;
      try {
        await this.setJSON(workspaceId, namespace, key, fallbackValue);
        migratedToLocodeCache = true;
      } catch (error) {
        warnPersistence('fallback migration failed', {
          workspaceId,
          namespace,
          key,
          recordKey,
          value: fallbackValue,
          error,
        });
      }
      if (!migratedToLocodeCache) {
        try {
          await this.indexedDBAdapter?.setJSON(workspaceId, namespace, key, fallbackValue);
        } catch (error) {
          warnPersistence('indexeddb fallback migration failed', {
            workspaceId,
            namespace,
            key,
            recordKey,
            value: fallbackValue,
            error,
          });
        }
      }
      return fallbackValue;
    }

    debugPersistence('get miss', { workspaceId, namespace, key, recordKey });
    return undefined;
  }

  async setJSON<T>(workspaceId: string, namespace: string, key: string, value: T): Promise<void> {
    if (!shouldUseLocodeCache(namespace, key)) {
      try {
        await this.indexedDBAdapter?.setJSON(workspaceId, namespace, key, value);
        debugPersistence('set indexeddb', { workspaceId, namespace, key, value });
        return;
      } catch (error) {
        warnPersistence('set indexeddb failed', { workspaceId, namespace, key, value, error });
        throw error;
      }
    }

    if (!this.storage) {
      debugPersistence('set skipped: storage unavailable', { workspaceId, namespace, key, value });
      return;
    }

    const cache = parseStorageRecord(this.storage.getItem(LOCODE_CACHE_KEY));
    const currentWorkspacePersistence = cache[LOCODE_WORKSPACE_PERSISTENCE_KEY];
    const workspacePersistence = isPlainRecord(currentWorkspacePersistence)
      ? filterLocodeWorkspacePersistence(currentWorkspacePersistence)
      : {};
    const recordKey = getWorkspacePersistenceRecordKey(workspaceId, namespace, key);
    const nextWorkspacePersistence = {
      ...workspacePersistence,
      [recordKey]: value,
    };

    try {
      const result = writeLocodeCacheWithFallback(this.storage, cache, nextWorkspacePersistence);
      const details = { workspaceId, namespace, key, recordKey, value };
      if (result.compacted) {
        warnPersistence('set locode2_store compacted', details);
      } else {
        debugPersistence('set locode2_store', details);
      }
    } catch (error) {
      warnPersistence('set locode2_store failed, using indexeddb fallback', {
        workspaceId,
        namespace,
        key,
        recordKey,
        value,
        error,
      });
      await this.indexedDBAdapter?.setJSON(workspaceId, namespace, key, value);
    }
  }

  async remove(workspaceId: string, namespace: string, key: string): Promise<void> {
    if (!shouldUseLocodeCache(namespace, key)) {
      try {
        await this.indexedDBAdapter?.remove(workspaceId, namespace, key);
        await this.localStorageAdapter?.remove(workspaceId, namespace, key);
        debugPersistence('remove indexeddb', { workspaceId, namespace, key });
        return;
      } catch (error) {
        warnPersistence('remove indexeddb failed', { workspaceId, namespace, key, error });
        throw error;
      }
    }

    if (!this.storage) {
      debugPersistence('remove skipped: storage unavailable', { workspaceId, namespace, key });
      return;
    }

    const cache = parseStorageRecord(this.storage.getItem(LOCODE_CACHE_KEY));
    const currentWorkspacePersistence = cache[LOCODE_WORKSPACE_PERSISTENCE_KEY];
    const workspacePersistence = isPlainRecord(currentWorkspacePersistence)
      ? filterLocodeWorkspacePersistence(currentWorkspacePersistence)
      : {};
    delete workspacePersistence[getWorkspacePersistenceRecordKey(workspaceId, namespace, key)];

    try {
      const result = writeLocodeCacheWithFallback(this.storage, cache, workspacePersistence);
      const details = { workspaceId, namespace, key };
      if (result.compacted) {
        warnPersistence('remove locode2_store compacted', details);
      } else {
        debugPersistence('remove locode2_store', details);
      }
    } catch (error) {
      warnPersistence('remove locode2_store failed, removing fallback only', {
        workspaceId,
        namespace,
        key,
        error,
      });
    }

    await this.indexedDBAdapter?.remove(workspaceId, namespace, key);
    await this.localStorageAdapter?.remove(workspaceId, namespace, key);
  }
}

export function createWorkspacePersistenceService(
  workspaceId: string,
  adapter: WorkspacePersistenceAdapter,
): PluginPersistenceService {
  return {
    getJSON: (namespace, key) => adapter.getJSON(workspaceId, namespace, key),
    setJSON: (namespace, key, value) => adapter.setJSON(workspaceId, namespace, key, value),
    remove: (namespace, key) => adapter.remove(workspaceId, namespace, key),
  };
}
