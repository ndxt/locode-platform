import { IDBFactory, IDBKeyRange, IDBRequest } from 'fake-indexeddb';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { IndexedDBFileSystemAdapter } from './indexeddb-fs';

beforeEach(() => {
  vi.stubGlobal('indexedDB', new IDBFactory());
  vi.stubGlobal('IDBRequest', IDBRequest);
  vi.stubGlobal('IDBKeyRange', IDBKeyRange);
});
afterEach(() => vi.unstubAllGlobals());

describe('atomic project epoch replacement', () => {
  it.each(['pending', 'queue', 'conflict', 'epoch-race'] as const)(
    'refuses %s arriving after the shell inspected clean cache, preserving every local record',
    async (race) => {
      const adapter = new IndexedDBFileSystemAdapter();
      const projectId = crypto.randomUUID();
      await adapter.createFile(projectId, null, '计划', 'md', 'local text', { id: 'file' });
      await adapter.putFileSyncState(projectId, {
        fileId: 'file',
        status: race === 'pending' ? 'pending' : 'clean',
        localRevision: 1,
        remoteContentRevision: '1',
        updatedAt: 1,
      });
      await adapter.putWorkspaceMeta(projectId, {
        key: 'workspace-sync:generation',
        value: race === 'epoch-race' ? '2' : '0',
        updatedAt: 1,
      });
      await adapter.putWorkspaceMeta(projectId, {
        key: 'workspace-sync:revision',
        value: '9',
        updatedAt: 1,
      });
      if (race === 'queue')
        await adapter.putOutboxRecord(projectId, {
          id: 'original',
          projectId,
          transactionId: 'transaction',
          aggregateIds: ['file'],
          state: 'pending',
          expectedGeneration: '0',
          payload: { expectedGeneration: '0', original: true },
          localRevisions: { file: 1 },
          attempts: 0,
          nextAttemptAt: 0,
          createdAt: 1,
          updatedAt: 1,
        });
      if (race === 'conflict')
        await adapter.putWorkspaceConflict(projectId, {
          id: 'conflict',
          projectId,
          fileId: 'file',
          reason: 'keep local',
          createdAt: 1,
        });
      const records = await adapter.listOutboxRecords(projectId);
      await expect(
        adapter.applyRemoteMetadataSnapshot(projectId, [], [], {
          revision: '2',
          mode: 'replace',
          projectVersion: { generation: '1', projectRevision: '25' },
          replaceGeneration: { expectedGeneration: '0' },
        }),
      ).rejects.toMatchObject({ code: 'PROJECT_GENERATION_CHANGED' });
      expect(await adapter.readFile(projectId, 'file')).toBe('local text');
      expect(await adapter.getWorkspaceMeta(projectId, 'workspace-sync:revision')).toBe('9');
      expect(await adapter.getWorkspaceMeta(projectId, 'workspace-sync:generation')).toBe(
        race === 'epoch-race' ? '2' : '0',
      );
      expect(await adapter.listOutboxRecords(projectId)).toEqual(records);
      adapter.dispose();
    },
  );
});
