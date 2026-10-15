// @vitest-environment node
import { describe, expect, it, vi } from 'vitest';
import type { PluginPersistenceService } from '@shenbi/editor-plugin-api';
import {
  createMarkdownViewPreferences,
  MARKDOWN_VIEW_PREFERENCES_TTL_MS,
  type MarkdownViewMode,
  type MarkdownViewPreferencesScope,
} from './markdown-view-preferences';

const scope = { topUnit: 'tenant', userCode: 'developer', applicationId: 'app' };
const storageKey = 'preferences:markdown-view-modes';

function entryKey(documentId: string, owner: MarkdownViewPreferencesScope = scope): string {
  return JSON.stringify([
    owner.topUnit ?? null,
    owner.userCode ?? null,
    owner.applicationId ?? null,
    documentId,
  ]);
}

function memoryPersistence() {
  const records = new Map<string, unknown>();
  const getJSON = vi.fn(
    async <T>(namespace: string, key: string) =>
      structuredClone(records.get(`${namespace}:${key}`)) as T | undefined,
  );
  const setJSON = vi.fn(async (namespace: string, key: string, value: unknown) => {
    records.set(`${namespace}:${key}`, structuredClone(value));
  });
  const remove = vi.fn(async (namespace: string, key: string) => {
    records.delete(`${namespace}:${key}`);
  });
  const persistence: PluginPersistenceService = { getJSON, setJSON, remove };
  const stored = () =>
    records.get(storageKey) as Record<string, { mode: MarkdownViewMode; expiresAt: number }>;
  return { persistence, records, getJSON, setJSON, remove, stored };
}

describe('Markdown document view preferences', () => {
  it('defaults each new document to source and stores its one-week expiry centrally', async () => {
    const memory = memoryPersistence();
    const store = createMarkdownViewPreferences(memory.persistence, scope, () => 1000);
    expect(await store.openDocument('doc-a')).toBe('source');
    expect(await store.openDocument('doc-b')).toBe('source');
    expect(memory.records.size).toBe(1);
    expect(memory.stored()).toEqual({
      [entryKey('doc-a')]: { mode: 'source', expiresAt: 1000 + 7 * 24 * 60 * 60 * 1000 },
      [entryKey('doc-b')]: { mode: 'source', expiresAt: 1000 + 7 * 24 * 60 * 60 * 1000 },
    });
    expect(memory.setJSON).toHaveBeenLastCalledWith(
      'preferences',
      'markdown-view-modes',
      expect.anything(),
    );
  });

  it.each(['source', 'split', 'preview'] as const)(
    'remembers %s for its document ID after recreating the preference service',
    async (mode) => {
      const memory = memoryPersistence();
      await createMarkdownViewPreferences(memory.persistence, scope).setMode('doc-a', mode);
      const reopened = createMarkdownViewPreferences(memory.persistence, scope);
      expect(await reopened.openDocument('doc-b')).toBe('source');
      expect(await reopened.openDocument('doc-a')).toBe(mode);
    },
  );

  it('renews on every open and falls back to source at the exact expired boundary', async () => {
    const memory = memoryPersistence();
    let timestamp = 1000;
    const store = createMarkdownViewPreferences(memory.persistence, scope, () => timestamp);
    await store.setMode('doc', 'preview');
    timestamp += MARKDOWN_VIEW_PREFERENCES_TTL_MS - 1;
    expect(await store.openDocument('doc')).toBe('preview');
    const renewedExpiry = timestamp + MARKDOWN_VIEW_PREFERENCES_TTL_MS;
    expect(memory.stored()[entryKey('doc')].expiresAt).toBe(renewedExpiry);
    timestamp = renewedExpiry;
    expect(await store.openDocument('doc')).toBe('source');
    expect(memory.stored()[entryKey('doc')].expiresAt).toBe(
      timestamp + MARKDOWN_VIEW_PREFERENCES_TTL_MS,
    );
  });

  it('renews when the user changes mode without opening another document', async () => {
    const memory = memoryPersistence();
    let timestamp = 1000;
    const store = createMarkdownViewPreferences(memory.persistence, scope, () => timestamp);
    await store.openDocument('doc');
    timestamp += MARKDOWN_VIEW_PREFERENCES_TTL_MS - 1;
    await store.setMode('doc', 'split');
    expect(memory.stored()[entryKey('doc')]).toEqual({
      mode: 'split',
      expiresAt: timestamp + MARKDOWN_VIEW_PREFERENCES_TTL_MS,
    });
  });

  it('isolates the same document ID by tenant, user and application within one index', async () => {
    const memory = memoryPersistence();
    const owners = [
      scope,
      { ...scope, topUnit: 'other-tenant' },
      { ...scope, userCode: 'other-user' },
      { ...scope, applicationId: 'other-app' },
    ];
    await createMarkdownViewPreferences(memory.persistence, scope).setMode('same-doc', 'preview');
    for (const owner of owners.slice(1)) {
      expect(
        await createMarkdownViewPreferences(memory.persistence, owner).openDocument('same-doc'),
      ).toBe('source');
    }
    expect(
      await createMarkdownViewPreferences(memory.persistence, scope).openDocument('same-doc'),
    ).toBe('preview');
    expect(memory.records.size).toBe(1);
    expect(Object.keys(memory.stored())).toHaveLength(4);
  });

  it('cleans expired records from another application while keeping its valid records', async () => {
    const memory = memoryPersistence();
    const otherScope = { ...scope, applicationId: 'other-app' };
    let timestamp = 1000;
    const store = createMarkdownViewPreferences(memory.persistence, scope, () => timestamp);
    const other = createMarkdownViewPreferences(memory.persistence, otherScope, () => timestamp);
    await other.setMode('old', 'preview');
    timestamp += MARKDOWN_VIEW_PREFERENCES_TTL_MS / 2;
    await other.setMode('recent', 'split');
    timestamp += MARKDOWN_VIEW_PREFERENCES_TTL_MS / 2;
    await store.pruneExpired();
    expect(memory.stored()).toEqual({
      [entryKey('recent', otherScope)]: {
        mode: 'split',
        expiresAt: 1000 + MARKDOWN_VIEW_PREFERENCES_TTL_MS * 1.5,
      },
    });
    expect(await other.openDocument('recent')).toBe('split');
    expect(await other.openDocument('old')).toBe('source');
  });

  it('removes expired and invalid entries during an ordinary mode change', async () => {
    const memory = memoryPersistence();
    memory.records.set(storageKey, {
      [entryKey('expired')]: { mode: 'split', expiresAt: 1000 },
      [entryKey('invalid-mode')]: { mode: 'editor', expiresAt: 2000 },
      [entryKey('invalid-expiry')]: { mode: 'preview', expiresAt: '2000' },
      [entryKey('infinite-expiry')]: { mode: 'preview', expiresAt: Number.POSITIVE_INFINITY },
      [entryKey('missing-expiry')]: { mode: 'preview' },
      [entryKey('array')]: ['preview', 2000],
      [entryKey('null')]: null,
      'unscoped-document': { mode: 'preview', expiresAt: 2000 },
      '[]': { mode: 'preview', expiresAt: 2000 },
      [entryKey('valid')]: { mode: 'preview', expiresAt: 2000 },
    });
    const store = createMarkdownViewPreferences(memory.persistence, scope, () => 1000);
    await store.setMode('current', 'split');
    expect(memory.stored()).toEqual({
      [entryKey('valid')]: { mode: 'preview', expiresAt: 2000 },
      [entryKey('current')]: { mode: 'split', expiresAt: 1000 + MARKDOWN_VIEW_PREFERENCES_TTL_MS },
    });
  });

  it('removes an empty index without changing unrelated centralized preferences', async () => {
    const memory = memoryPersistence();
    memory.records.set('preferences:workbench', { locale: 'zh-CN' });
    memory.records.set(storageKey, {
      [entryKey('expired')]: { mode: 'preview', expiresAt: 1000 },
    });
    await createMarkdownViewPreferences(memory.persistence, scope, () => 1000).pruneExpired();
    expect(memory.remove).toHaveBeenCalledWith('preferences', 'markdown-view-modes');
    expect(memory.records.has(storageKey)).toBe(false);
    expect(memory.records.get('preferences:workbench')).toEqual({ locale: 'zh-CN' });
  });

  it('drops malformed aggregate values instead of retaining unusable records', async () => {
    const memory = memoryPersistence();
    const store = createMarkdownViewPreferences(memory.persistence, scope);
    for (const value of [undefined, null, 'preview', ['source'], 123]) {
      memory.records.set(storageKey, value);
      await store.pruneExpired();
      expect(memory.records.has(storageKey)).toBe(false);
    }
  });

  it('serializes concurrent documents and recreated scopes sharing the same persistence service', async () => {
    const memory = memoryPersistence();
    let release!: () => void;
    const heldRead = new Promise<void>((resolve) => {
      release = resolve;
    });
    memory.getJSON.mockImplementationOnce(async () => {
      await heldRead;
      return undefined;
    });
    const first = createMarkdownViewPreferences(memory.persistence, scope, () => 1000);
    const recreated = createMarkdownViewPreferences(memory.persistence, { ...scope }, () => 1000);
    const other = createMarkdownViewPreferences(
      memory.persistence,
      { ...scope, applicationId: 'other-app' },
      () => 1000,
    );
    const pending = [
      first.setMode('doc-a', 'preview'),
      recreated.setMode('doc-b', 'split'),
      other.setMode('doc-c', 'source'),
    ];
    await Promise.resolve();
    expect(memory.getJSON).toHaveBeenCalledOnce();
    release();
    await Promise.all(pending);
    expect(Object.keys(memory.stored())).toHaveLength(3);
    expect(await first.openDocument('doc-a')).toBe('preview');
    expect(await recreated.openDocument('doc-b')).toBe('split');
    expect(await other.openDocument('doc-c')).toBe('source');
  });

  it('rejects read and write failures while allowing later interactions to recover', async () => {
    const memory = memoryPersistence();
    const store = createMarkdownViewPreferences(memory.persistence, scope);
    memory.getJSON.mockRejectedValueOnce(new Error('read unavailable'));
    await expect(store.openDocument('doc')).rejects.toThrow('read unavailable');
    memory.setJSON.mockRejectedValueOnce(new Error('write unavailable'));
    await expect(store.setMode('doc', 'preview')).rejects.toThrow('write unavailable');
    await store.setMode('doc', 'split');
    expect(await store.openDocument('doc')).toBe('split');
  });

  it('rejects cleanup failures without leaving the persistence queue unusable', async () => {
    const memory = memoryPersistence();
    const store = createMarkdownViewPreferences(memory.persistence, scope);
    memory.remove.mockRejectedValueOnce(new Error('remove unavailable'));
    await expect(store.pruneExpired()).rejects.toThrow('remove unavailable');
    expect(await store.openDocument('doc')).toBe('source');
  });
});
