import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { IDBFactory, IDBRequest } from 'fake-indexeddb';
import {
  disposeLocodeDraftLinkStore,
  listLocodeDraftLinks,
  removeLocodeDraftLinks,
  saveLocodeDraftLink,
} from './draft-link-store';

describe('locode draft link store scope isolation', () => {
  beforeEach(() => {
    vi.stubGlobal('IDBRequest', IDBRequest);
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
