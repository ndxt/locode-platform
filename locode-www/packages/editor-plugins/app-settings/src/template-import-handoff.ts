const HANDOFF_STORAGE_PREFIX = 'locode:template-import-handoff:';
const DEFAULT_HANDOFF_TTL_MS = 10 * 60 * 1000;

interface StoredTemplateImportHandoff {
  applicationId: string;
  templateId: string;
  source: Record<string, unknown>;
  createdAt: number;
  expiresAt: number;
}

function getStorage(): Storage | undefined {
  if (typeof window === 'undefined') return undefined;
  try {
    return window.localStorage;
  } catch {
    return undefined;
  }
}

function cleanupExpiredHandoffs(storage: Storage, now: number): void {
  const keys: string[] = [];
  for (let index = 0; index < storage.length; index += 1) {
    const key = storage.key(index);
    if (key?.startsWith(HANDOFF_STORAGE_PREFIX)) keys.push(key);
  }
  for (const key of keys) {
    try {
      const raw = storage.getItem(key);
      if (!raw) {
        storage.removeItem(key);
        continue;
      }
      const parsed = JSON.parse(raw) as Partial<StoredTemplateImportHandoff> | null;
      if (!parsed || typeof parsed.expiresAt !== 'number' || parsed.expiresAt <= now) {
        storage.removeItem(key);
      }
    } catch {
      try {
        storage.removeItem(key);
      } catch {
        /* ignore storage removal failure */
      }
    }
  }
}

function resolveExpiresAt(sourceExpiresAt: unknown, now: number): number {
  const fallback = now + DEFAULT_HANDOFF_TTL_MS;
  let parsed = Number.NaN;
  if (typeof sourceExpiresAt === 'number') {
    parsed = sourceExpiresAt;
  } else if (typeof sourceExpiresAt === 'string' && sourceExpiresAt.trim()) {
    parsed = Date.parse(sourceExpiresAt);
  }
  if (Number.isFinite(parsed) && parsed > now) {
    return Math.min(fallback, parsed);
  }
  return fallback;
}

export function saveTemplateImportHandoff(input: {
  applicationId: string;
  templateId: string;
  source: Record<string, unknown>;
}): string | undefined {
  const storage = getStorage();
  if (!storage || !input.applicationId || !input.templateId) return undefined;
  const now = Date.now();
  try {
    cleanupExpiredHandoffs(storage, now);
    const token =
      globalThis.crypto?.randomUUID?.() ?? `${now}-${Math.random().toString(36).slice(2)}`;
    const payload: StoredTemplateImportHandoff = {
      applicationId: input.applicationId,
      templateId: input.templateId,
      source: input.source,
      createdAt: now,
      expiresAt: resolveExpiresAt(input.source.expiresAt, now),
    };
    storage.setItem(`${HANDOFF_STORAGE_PREFIX}${token}`, JSON.stringify(payload));
    return token;
  } catch {
    return undefined;
  }
}

export function consumeTemplateImportHandoff(
  token: string,
  expected: { applicationId: string; templateId: string },
): Record<string, unknown> | undefined {
  const trimmed = token.trim();
  const storage = getStorage();
  if (!storage || !trimmed || !expected.applicationId || !expected.templateId) return undefined;
  const now = Date.now();
  const key = `${HANDOFF_STORAGE_PREFIX}${trimmed}`;
  try {
    const raw = storage.getItem(key);
    storage.removeItem(key);
    cleanupExpiredHandoffs(storage, now);
    if (!raw) return undefined;
    const record = JSON.parse(raw) as Partial<StoredTemplateImportHandoff> | null;
    if (
      !record ||
      record.applicationId !== expected.applicationId ||
      record.templateId !== expected.templateId ||
      typeof record.expiresAt !== 'number' ||
      record.expiresAt <= now ||
      !record.source ||
      typeof record.source !== 'object' ||
      typeof record.source.uploadId !== 'string'
    ) {
      return undefined;
    }
    return record.source;
  } catch {
    try {
      storage.removeItem(key);
    } catch {
      /* ignore storage removal failure */
    }
    return undefined;
  }
}
