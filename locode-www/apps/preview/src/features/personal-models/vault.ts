import type { ModelSettingsProvider } from '@shenbi/editor-plugin-admin';

export interface PersonalProvider extends Omit<ModelSettingsProvider, 'apiKeyConfigured'> {
  id: string;
  apiKey?: string | undefined;
}

interface EncryptedVaultData {
  revision: string;
  iv: Uint8Array<ArrayBuffer>;
  ciphertext: ArrayBuffer;
}

type BrowserVault = EncryptedVaultData & { key: CryptoKey; salt?: never };
type LegacyVault = EncryptedVaultData & { key?: never; salt: Uint8Array<ArrayBuffer> };
type EncryptedVault = BrowserVault | LegacyVault;

const storeName = 'vaults';
const encoder = new TextEncoder();

function openDatabase(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open('locode-personal-models', 1);
    request.onupgradeneeded = () => request.result.createObjectStore(storeName);
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

async function readVault(userCode: string): Promise<EncryptedVault | undefined> {
  const db = await openDatabase();
  try {
    return await new Promise((resolve, reject) => {
      const request = db.transaction(storeName).objectStore(storeName).get(userCode);
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
  } finally {
    db.close();
  }
}

async function commitVault(
  userCode: string,
  value: EncryptedVault,
  previous?: string,
): Promise<void> {
  const db = await openDatabase();
  try {
    await new Promise<void>((resolve, reject) => {
      const transaction = db.transaction(storeName, 'readwrite');
      const store = transaction.objectStore(storeName);
      const request = store.get(userCode);
      transaction.oncomplete = () => resolve();
      transaction.onabort = () => reject(transaction.error ?? new Error('VAULT_CHANGED'));
      request.onsuccess = () => {
        if ((request.result as EncryptedVault | undefined)?.revision !== previous) {
          transaction.abort();
          return;
        }
        store.put(value, userCode);
      };
    });
  } finally {
    db.close();
  }
}

async function deriveKey(passphrase: string, salt: Uint8Array<ArrayBuffer>) {
  const material = await crypto.subtle.importKey(
    'raw',
    encoder.encode(passphrase),
    'PBKDF2',
    false,
    ['deriveKey'],
  );
  return crypto.subtle.deriveKey(
    { name: 'PBKDF2', hash: 'SHA-256', salt, iterations: 600_000 },
    material,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt'],
  );
}

export class PersonalModelVault {
  private opened: { record: BrowserVault; rows: PersonalProvider[] } | undefined;
  private generation = 0;
  private writes = Promise.resolve();

  constructor(private readonly userCode: string) {}

  private associatedData() {
    return encoder.encode(`locode-personal-models:v1:${this.userCode}`);
  }

  private generateKey() {
    return crypto.subtle.generateKey({ name: 'AES-GCM', length: 256 }, false, [
      'encrypt',
      'decrypt',
    ]);
  }

  private async encrypt(key: CryptoKey, rows: PersonalProvider[]): Promise<BrowserVault> {
    const iv = crypto.getRandomValues(new Uint8Array(12));
    const bytes = encoder.encode(JSON.stringify(rows));
    try {
      const ciphertext = await crypto.subtle.encrypt(
        { name: 'AES-GCM', iv, additionalData: this.associatedData() },
        key,
        bytes,
      );
      return { revision: crypto.randomUUID(), key, iv, ciphertext };
    } finally {
      bytes.fill(0);
    }
  }

  private async decrypt(record: EncryptedVault, key: CryptoKey): Promise<PersonalProvider[]> {
    const bytes = await crypto.subtle.decrypt(
      { name: 'AES-GCM', iv: record.iv, additionalData: this.associatedData() },
      key,
      record.ciphertext,
    );
    try {
      return JSON.parse(new TextDecoder().decode(bytes));
    } finally {
      new Uint8Array(bytes).fill(0);
    }
  }

  async load(legacyPassphrase?: string) {
    if (!crypto.subtle || typeof indexedDB === 'undefined') throw new Error('VAULT_UNSUPPORTED');
    if (this.opened) return 'ready';
    const generation = this.generation;
    const existing = await readVault(this.userCode);
    if (this.generation !== generation) throw new Error('VAULT_LOCKED');
    if (!existing) return 'new';

    let rows: PersonalProvider[];
    let record: BrowserVault;
    if (existing.key) {
      rows = await this.decrypt(existing, existing.key);
      record = existing;
    } else {
      if (legacyPassphrase === undefined) return 'legacy';
      const legacyKey = await deriveKey(legacyPassphrase, existing.salt);
      try {
        rows = await this.decrypt(existing, legacyKey);
      } catch {
        throw new Error('PASSPHRASE_INCORRECT');
      }
      record = await this.encrypt(await this.generateKey(), rows);
      if (this.generation !== generation) throw new Error('VAULT_LOCKED');
      await commitVault(this.userCode, record, existing.revision);
    }
    if (this.generation !== generation) throw new Error('VAULT_LOCKED');
    // Another load may have completed while this one was decrypting.
    this.opened ??= { record, rows };
    return 'ready';
  }

  lock() {
    this.generation++;
    this.opened = undefined;
  }

  rows() {
    if (!this.opened) throw new Error('VAULT_LOCKED');
    return this.opened.rows;
  }

  update<T>(mutate: (rows: PersonalProvider[]) => { rows: PersonalProvider[]; result: T }) {
    const generation = this.generation;
    const write = this.writes.then(async () => {
      if (!this.opened && (await this.load()) === 'legacy') throw new Error('VAULT_LOCKED');
      if (generation !== this.generation) throw new Error('VAULT_LOCKED');
      const active = this.opened;
      const { rows, result } = mutate(active?.rows ?? []);
      const key = active ? active.record.key : await this.generateKey();
      const record = await this.encrypt(key, rows);
      if (generation !== this.generation) throw new Error('VAULT_LOCKED');
      await commitVault(this.userCode, record, active?.record.revision);
      if (generation === this.generation) this.opened = { record, rows };
      return result;
    });
    this.writes = write.then(
      () => undefined,
      () => undefined,
    );
    return write;
  }
}
