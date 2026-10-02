import { IndexedDBFileSystemAdapter, type WorkspaceOutboxRecord } from '@shenbi/editor-core';
import { IDBFactory, IDBKeyRange, IDBRequest } from 'fake-indexeddb';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { LocodeApiError } from './client';
import { WorkspaceSyncOutbox } from './workspace-sync-outbox';
import type {
  LocodeWorkspaceSyncClient,
  WorkspaceSyncCommitCommand,
} from './workspace-sync-protocol';

const outboxes: WorkspaceSyncOutbox[] = [];
beforeEach(() => {
  vi.stubGlobal('IDBRequest', IDBRequest);
  vi.stubGlobal('IDBKeyRange', IDBKeyRange);
  vi.stubGlobal('indexedDB', new IDBFactory());
  vi.stubGlobal('navigator', { onLine: true });
});
afterEach(() => {
  outboxes.splice(0).forEach((outbox) => outbox.dispose());
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

async function fixture() {
  const projectId = `rejected-replacement-${Math.random()}`;
  const persistence = new IndexedDBFileSystemAdapter({ scopeKey: projectId });
  const record = (revision: number): WorkspaceOutboxRecord => ({
    expectedGeneration: '0',
    id: `operation-${revision}`,
    projectId,
    transactionId: `transaction-${revision}`,
    aggregateIds: ['flow-1'],
    state: 'pending',
    payload: {
      expectedGeneration: '0',
      operationId: `operation-${revision}`,
      transactionId: `transaction-${revision}`,
      clientId: 'client-1',
      baseRevision: '1',
      operations: [
        {
          kind: 'upsert',
          nodeId: 'flow-1',
          remoteId: 'flow-remote',
          fileType: 'flow',
          node: { id: 'flow-1', name: '审批流程', parentId: null, fileType: 'flow' },
          draft: { flowCode: 'flow-remote', moduleId: revision < 3 ? '' : 'business-module' },
        },
      ],
    } satisfies WorkspaceSyncCommitCommand,
    localRevisions: { 'flow-1': revision },
    attempts: 0,
    nextAttemptAt: 0,
    createdAt: revision,
    updatedAt: revision,
  });
  const setRevision = async (revision: number) =>
    persistence.putFileSyncState(projectId, {
      fileId: 'flow-1',
      fileType: 'flow',
      remoteId: 'flow-remote',
      localRevision: revision,
      status: 'pending',
      updatedAt: revision,
    });
  const commit = vi.fn(async (command: WorkspaceSyncCommitCommand) => {
    if (!command.operations[0]?.draft?.moduleId)
      throw new LocodeApiError('请选择流程所属业务模块。', 611, {
        code: 611,
        data: {
          object: {
            status: 'rejected',
            code: 'WORKSPACE_ARTIFACT_VALIDATION_FAILED',
            category: 'validation',
            nodeId: 'flow-1',
          },
        },
      });
    return {
      generation: '0',
      projectRevision: '0',
      status: 'committed',
      applicationId: projectId,
      operationId: command.operationId,
      transactionId: command.transactionId,
      revision: '2',
    };
  });
  const outbox = new WorkspaceSyncOutbox(projectId, persistence, {
    commit,
  } as unknown as LocodeWorkspaceSyncClient);
  outboxes.push(outbox);
  await setRevision(1);
  await outbox.enqueue(record(1));
  outbox.configureGeneration('0');
  outbox.configure('1', Date.now(), false, false);
  await outbox.flush();
  expect(commit).toHaveBeenCalledTimes(1);
  expect((await persistence.getOutboxRecord(projectId, 'operation-1'))?.state).toBe('failed');
  await setRevision(3);
  await outbox.enqueue(record(2));
  await outbox.enqueue(record(3));
  commit.mockClear();
  return { projectId, persistence, record, setRevision, commit, outbox };
}

describe('replacement of rejected draft writes', () => {
  it('sends only the latest complete local draft and archives rejected and superseded requests', async () => {
    const f = await fixture();
    await f.outbox.flush();
    expect(f.commit).toHaveBeenCalledTimes(1);
    expect(f.commit.mock.calls[0]?.[0]).toMatchObject({
      operationId: 'operation-3',
      operations: [
        {
          nodeId: 'flow-1',
          remoteId: 'flow-remote',
          draft: { moduleId: 'business-module' },
        },
      ],
    });
    expect(await f.persistence.listOutboxRecords(f.projectId)).toEqual([]);
    const backups = await f.persistence.listSyncRecoveryBackups(f.projectId);
    expect(backups).toHaveLength(1);
    expect(backups[0]).toMatchObject({
      reason: 'rejected-replaced',
      files: [{ fileId: 'flow-1' }],
    });
    expect(backups[0]?.outbox?.map((record) => record.id)).toEqual([
      'operation-1',
      'operation-2',
      'operation-3',
    ]);
    expect(backups[0]?.outbox?.[0]?.payload).toMatchObject({
      operations: [{ draft: { moduleId: '' } }],
    });
  });

  it.each([
    'auth',
    'conflict',
    'unknown',
    'publish',
    'identity',
    'remote-version',
    'partial',
    'latest-attempted',
    'local-newer',
    'unchanged',
    'metadata',
  ])('keeps the recovery point when %s makes replacement unsafe', async (kind) => {
    const f = await fixture();
    const old = (await f.persistence.getOutboxRecord(f.projectId, 'operation-1'))!;
    const latest = (await f.persistence.getOutboxRecord(f.projectId, 'operation-3'))!;
    const operation = (latest.payload as WorkspaceSyncCommitCommand).operations[0]!;
    if (kind === 'auth') old.blockedCode = 'AUTH_REQUIRED';
    if (kind === 'conflict') old.state = 'conflict';
    if (kind === 'unknown') {
      old.state = 'retry';
      old.nextAttemptAt = Date.now() + 60_000;
    }
    if (kind === 'publish') operation.publish = true;
    if (kind === 'identity') operation.remoteId = 'different-remote';
    if (kind === 'remote-version') operation.expectedContentRevision = 'new-remote-version';
    if (kind === 'partial') old.aggregateIds.push('other-file');
    if (kind === 'latest-attempted') latest.attempts = 1;
    if (kind === 'local-newer') await f.setRevision(4);
    if (kind === 'unchanged') old.localRevisions['flow-1'] = 3;
    if (kind === 'metadata') operation.kind = 'metadata';
    await f.persistence.putOutboxRecord(f.projectId, old);
    await f.persistence.putOutboxRecord(f.projectId, latest);
    await f.outbox.flush();
    expect(f.commit).not.toHaveBeenCalled();
    expect(await f.persistence.getOutboxRecord(f.projectId, old.id)).toEqual(old);
    expect(await f.persistence.listSyncRecoveryBackups(f.projectId)).toEqual([]);
  });

  it.each(['local-change', 'remote-change', 'queue-change', 'conflict', 'backup-failure'])(
    'does not retire requests or send after a %s during the atomic recovery',
    async (kind) => {
      const f = await fixture();
      const apply = f.persistence.applyWorkspaceRecovery.bind(f.persistence);
      vi.spyOn(f.persistence, 'applyWorkspaceRecovery').mockImplementation(
        async (projectId, request) => {
          if (kind === 'local-change') await f.setRevision(4);
          if (kind === 'remote-change') {
            const state = (await f.persistence.getFileSyncState(projectId, 'flow-1'))!;
            await f.persistence.putFileSyncState(projectId, {
              ...state,
              remoteContentRevision: '4',
            });
          }
          if (kind === 'queue-change') {
            const record = f.record(4);
            await f.persistence.putOutboxRecord(projectId, record);
          }
          if (kind === 'conflict')
            await f.persistence.putWorkspaceConflict(projectId, {
              id: 'new-conflict',
              projectId,
              fileId: 'flow-1',
              operationId: 'remote-change',
              reason: 'Remote changed',
              createdAt: Date.now(),
            });
          if (kind === 'backup-failure') throw new Error('Backup storage unavailable');
          return apply(projectId, request);
        },
      );
      await expect(f.outbox.flush()).rejects.toThrow();
      expect(f.commit).not.toHaveBeenCalled();
      expect(await f.persistence.listOutboxRecords(f.projectId)).toHaveLength(
        kind === 'queue-change' ? 4 : 3,
      );
      expect(await f.persistence.listSyncRecoveryBackups(f.projectId)).toEqual([]);
      if (kind === 'conflict')
        expect(await f.persistence.listWorkspaceConflicts(f.projectId)).toHaveLength(1);
    },
  );
});
