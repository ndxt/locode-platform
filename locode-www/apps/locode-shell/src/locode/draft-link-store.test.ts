import { draftDigest } from './draft-digest';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { IDBFactory, IDBKeyRange, IDBRequest, IDBIndex, IDBObjectStore } from 'fake-indexeddb';
import {
  disposeLocodeDraftLinkStore,
  listLocodeDraftLinkMetadata,
  loadLocodeDraftLink,
  listLocodeDraftLinks,
  removeLocodeDraftLinks,
  saveLocodeDraftLink,
} from './draft-link-store';

describe('locode draft link store scope isolation', () => {
  beforeEach(() => {
    vi.stubGlobal('IDBRequest', IDBRequest);
    vi.stubGlobal('IDBKeyRange', IDBKeyRange);
    vi.stubGlobal('indexedDB', new IDBFactory());
  });

  afterEach(() => {
    disposeLocodeDraftLinkStore();
    vi.unstubAllGlobals();
  });

  it('keeps links for the same project and file isolated by explicit scope', async () => {
    const projectId = 'same-project';
    await saveLocodeDraftLink(
      {
        projectId,
        fileId: 'same-file',
        fileType: 'page',
        remoteId: 'tenant-a-draft',
        syncStatus: 'synced',
      },
      'tenant:a|user:one',
    );
    await saveLocodeDraftLink(
      {
        projectId,
        fileId: 'same-file',
        fileType: 'page',
        remoteId: 'tenant-b-draft',
        syncStatus: 'synced',
      },
      'tenant:b|user:one',
    );

    await expect(listLocodeDraftLinks(projectId, 'tenant:a|user:one')).resolves.toEqual([
      expect.objectContaining({ fileId: 'same-file', remoteId: 'tenant-a-draft' }),
    ]);
    await expect(listLocodeDraftLinks(projectId, 'tenant:b|user:one')).resolves.toEqual([
      expect.objectContaining({ fileId: 'same-file', remoteId: 'tenant-b-draft' }),
    ]);

    await removeLocodeDraftLinks(projectId, ['same-file'], 'tenant:a|user:one');

    await expect(listLocodeDraftLinks(projectId, 'tenant:a|user:one')).resolves.toEqual([]);
    await expect(listLocodeDraftLinks(projectId, 'tenant:b|user:one')).resolves.toHaveLength(1);
  });

  it('does not copy legacy links again after the scoped mapping is deliberately removed', async () => {
    const projectId = 'legacy-link-migrated-once';
    const scopeKey = 'tenant:owner|user:removed-link';
    await saveLocodeDraftLink({
      projectId,
      fileId: 'legacy-file',
      fileType: 'page',
      remoteId: 'legacy-draft',
      syncStatus: 'synced',
    });

    await expect(listLocodeDraftLinks(projectId, scopeKey)).resolves.toEqual([
      expect.objectContaining({ fileId: 'legacy-file', remoteId: 'legacy-draft' }),
    ]);
    await removeLocodeDraftLinks(projectId, ['legacy-file'], scopeKey);
    await expect(listLocodeDraftLinks(projectId, scopeKey)).resolves.toEqual([]);
  });

  it.each([true, false])('round-trips remoteExists=%s through IndexedDB', async (remoteExists) => {
    const projectId = `remote-exists-${String(remoteExists)}`;
    await saveLocodeDraftLink({
      projectId,
      fileId: 'pending-file',
      fileType: 'page',
      remoteId: 'remote-draft',
      remoteExists,
      syncStatus: 'pending',
    });

    await expect(listLocodeDraftLinks(projectId)).resolves.toEqual([
      expect.objectContaining({
        fileId: 'pending-file',
        remoteId: 'remote-draft',
        remoteExists,
        syncStatus: 'pending',
      }),
    ]);
  });
});

async function seedLegacyLinks(count: number, projectId: string) {
  const db = await new Promise<IDBDatabase>((resolve, reject) => {
    const request = indexedDB.open('locode-draft-links', 2);
    request.onupgradeneeded = () =>
      request.result
        .createObjectStore('draft_links', { keyPath: 'key' })
        .createIndex('by-project', 'projectId');
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
  const transaction = db.transaction('draft_links', 'readwrite');
  const old = JSON.stringify({
    fileType: 'page',
    name: '测试',
    content: { text: '中'.repeat(2048) },
  });
  for (let i = 0; i < count; i++) {
    const fileId = String(i).padStart(5, '0');
    transaction.objectStore('draft_links').put({
      key: `${projectId}:${fileId}`,
      projectId,
      fileId,
      fileType: 'page',
      remoteId: `remote-${fileId}`,
      syncStatus: i === 0 ? 'pending' : 'synced',
      lastSyncedDigest: old,
      lastPublishedDigest: old,
    });
  }
  await new Promise<void>((resolve, reject) => {
    transaction.oncomplete = () => resolve();
    transaction.onerror = () => reject(transaction.error);
  });
  db.close();
  return old;
}

describe('bounded draft metadata migration', () => {
  beforeEach(() => {
    vi.stubGlobal('IDBRequest', IDBRequest);
    vi.stubGlobal('IDBKeyRange', IDBKeyRange);
    vi.stubGlobal('indexedDB', new IDBFactory());
  });
  afterEach(() => {
    disposeLocodeDraftLinkStore();
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it.each([100, 1000, 3000])(
    'migrates %i old links and reads the tree without full records',
    async (count) => {
      const old = await seedLegacyLinks(count, 'large');
      const getAll = vi.spyOn(IDBIndex.prototype, 'getAll');
      const rows = await listLocodeDraftLinkMetadata('large');
      expect(rows).toHaveLength(count);
      expect(rows[0]?.syncStatus).toBe('pending');
      expect(
        rows.every((row) => !('lastSyncedDigest' in row) && !('lastPublishedDigest' in row)),
      ).toBe(true);
      expect(
        getAll.mock.instances.every(
          (index) => (index as IDBIndex).objectStore.name === 'draft_link_metadata',
        ),
      ).toBe(true);
      const full = await loadLocodeDraftLink('large', '00000');
      expect(full?.lastSyncedDigest).toBe(draftDigest(old));
      expect(full?.lastPublishedDigest).toBe(draftDigest(old));
      const cursor = vi.spyOn(IDBIndex.prototype, 'openCursor');
      await listLocodeDraftLinkMetadata('large');
      expect(cursor).not.toHaveBeenCalled();
      await removeLocodeDraftLinks('large', ['00000']);
      expect(await listLocodeDraftLinkMetadata('large')).toHaveLength(count - 1);
    },
    // Large legacy payloads exercise fake IndexedDB cursor/index updates as well as hashing.
    60000,
  );

  it('resumes after an aborted batch and keeps the previously committed batch', async () => {
    await seedLegacyLinks(250, 'resume');
    const original = IDBObjectStore.prototype.put;
    let writes = 0;
    const failure = vi.spyOn(IDBObjectStore.prototype, 'put').mockImplementation(function (
      this: IDBObjectStore,
      ...args
    ) {
      if (this.name === 'draft_links' && ++writes === 150)
        throw new Error('simulated interruption');
      return original.apply(this, args);
    });
    await expect(listLocodeDraftLinkMetadata('resume')).rejects.toThrow('simulated interruption');
    failure.mockRestore();
    disposeLocodeDraftLinkStore();
    expect(await listLocodeDraftLinkMetadata('resume')).toHaveLength(250);
    const links = await listLocodeDraftLinks('resume');
    expect(links.every((link) => link.lastSyncedDigest?.startsWith('sha256:v1:'))).toBe(true);
    expect(links[0]?.syncStatus).toBe('pending');
  });

  it('streams an old unscoped project into only its claimed scope', async () => {
    await seedLegacyLinks(250, 'scoped-large');
    expect(await listLocodeDraftLinkMetadata('scoped-large', 'owner')).toHaveLength(250);
    expect(await listLocodeDraftLinkMetadata('scoped-large', 'other')).toHaveLength(0);
    expect((await loadLocodeDraftLink('scoped-large', '00000', 'owner'))?.lastSyncedDigest).toMatch(
      /^sha256:v1:/,
    );
  });
});
