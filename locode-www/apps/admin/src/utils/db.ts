import { useStore } from '@/store';
import type { DbRow } from './types';

let dbInstance: IDBDatabase | null = null;

function getConfig() {
  return useStore.getState().config.db;
}

function openDB(): Promise<IDBDatabase> {
  if (dbInstance) return Promise.resolve(dbInstance);
  const { name, version, store } = getConfig();

  return new Promise((resolve, reject) => {
    const request = indexedDB.open(name, version);

    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(store)) {
        db.createObjectStore(store, { keyPath: 'key' });
      }
    };

    request.onsuccess = () => {
      dbInstance = request.result;
      dbInstance.onclose = () => {
        dbInstance = null;
      };
      resolve(dbInstance);
    };

    request.onerror = () => reject(request.error);
  });
}

async function getStore(mode: IDBTransactionMode = 'readonly'): Promise<IDBObjectStore> {
  const { store } = getConfig();
  const db = await openDB();
  return db.transaction(store, mode).objectStore(store);
}

function promisify<T = unknown>(request: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

export async function getDB<T = unknown>(key: string): Promise<T | undefined> {
  const store = await getStore();
  const row = await promisify<DbRow<T> | undefined>(store.get(key));
  return row?.value;
}

export async function setDB(key: string, value: unknown): Promise<void> {
  const store = await getStore('readwrite');
  await promisify(store.put({ key, value }));
}

export async function delDB(key: string): Promise<void> {
  const store = await getStore('readwrite');
  await promisify(store.delete(key));
}

export async function keysDB(): Promise<IDBValidKey[]> {
  const store = await getStore();
  return promisify(store.getAllKeys());
}

export async function clearDB(): Promise<void> {
  const store = await getStore('readwrite');
  await promisify(store.clear());
}
