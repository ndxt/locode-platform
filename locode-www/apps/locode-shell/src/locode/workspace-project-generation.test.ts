import { IndexedDBFileSystemAdapter, registerWorkspaceProtection } from '@shenbi/editor-core';
import { IDBFactory, IDBKeyRange, IDBRequest } from 'fake-indexeddb';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { disposeLocodeDraftLinkStore, listLocodeDraftLinkMetadata } from './draft-link-store';
import { LocodeSyncedVfsAdapter } from './synced-vfs';
import type { LocodeApiClient } from './client';
import {
  isProjectCounter,
  LocodeWorkspaceSyncClient,
  type WorkspaceSyncCommitCommand,
} from './workspace-sync-protocol';

const adapters: LocodeSyncedVfsAdapter[] = [];
beforeEach(() => {
  vi.stubGlobal('indexedDB', new IDBFactory());
  vi.stubGlobal('IDBRequest', IDBRequest);
  vi.stubGlobal('IDBKeyRange', IDBKeyRange);
});
afterEach(() => {
  adapters.splice(0).forEach((adapter) => adapter.dispose());
  disposeLocodeDraftLinkStore();
  vi.unstubAllGlobals();
});

function fixture() {
  const projectId = crypto.randomUUID();
  const baseVfs = new IndexedDBFileSystemAdapter({ scopeKey: projectId });
  let generation = '0';
  let revision = '9';
  let projectRevision = '25';
  const node = {
    id: 'page-node',
    remoteId: 'page-native',
    type: 'file',
    docType: 'page',
    name: '申请',
    parentId: null,
    nodeRevision: '1',
    contentRevision: '1',
    createdAt: 1,
    updatedAt: 1,
  };
  let nodes = [node];
  const request = vi.fn(async (path: string) => {
    if (path === '/page/info/clearRecycle') return {};
    const counters = { generation, projectRevision };
    if (path.endsWith('/snapshot'))
      return {
        ...counters,
        applicationId: projectId,
        mode: 'v2',
        revision,
        minRetainedRevision: '0',
        fileTree: { version: 1, applicationId: projectId, nodes, tombstones: [] },
        workspaceSync: { protocolVersion: 2, mode: 'v2', revision, minRetainedRevision: '0' },
      };
    if (path.endsWith('/changes'))
      return {
        ...counters,
        applicationId: projectId,
        mode: 'v2',
        revision,
        minRetainedRevision: '0',
        resetRequired: false,
        changes: [],
      };
    throw new Error(`Unexpected write/body read: ${path}`);
  });
  const create = () => {
    const adapter = new LocodeSyncedVfsAdapter({
      applicationId: projectId,
      baseVfs,
      client: { request } as unknown as LocodeApiClient,
      scopeKey: projectId,
    });
    adapters.push(adapter);
    return adapter;
  };
  return {
    projectId,
    baseVfs,
    create,
    request,
    design: () => {
      projectRevision = '26';
      revision = '10';
      node.name = '设计更新后的页面';
    },
    restore: (removeExisting = false) => {
      generation = '1';
      revision = '2';
      if (removeExisting) nodes = [];
    },
  };
}

describe('Workspace project generation', () => {
  const noChangeReceipt = {
    dbApplied: true,
    changed: false,
    expectedGeneration: '0',
    expectedRevision: '25',
    generation: '0',
    appliedGeneration: '0',
    appliedRevision: '25',
    state: 'SUCCEEDED',
    phase: 'COMPLETED',
    operationType: 'IMPORT',
    operationId: 'original',
    result: { changed: false, appliedGeneration: '0', appliedRevision: '25' },
  };
  it.each(['IMPORT', 'RESTORE'] as const)(
    'a verified unchanged %s releases the clean guard without replacing cached content or epoch',
    async (operationType) => {
      const f = fixture();
      const adapter = f.create();
      await adapter.initialize(f.projectId);
      await adapter.captureReadyProjectGeneration(f.projectId);
      await f.baseVfs.writeFile(f.projectId, 'page-node', { marker: 'same body' });
      const state = (await f.baseVfs.getFileSyncState(f.projectId, 'page-node'))!;
      await f.baseVfs.putFileSyncState(f.projectId, {
        ...state,
        status: 'clean',
        pendingChange: undefined,
      });
      f.request.mockClear();
      const close = vi.fn(async () => {});
      const receipt = {
        ...noChangeReceipt,
        operationType,
        ...(operationType === 'RESTORE'
          ? { state: 'NEEDS_REVIEW', phase: 'DB_APPLIED', syncStatus: 'DB_APPLIED_GIT_PENDING' }
          : {}),
      };
      expect(
        await adapter.withProjectReplacement(
          f.projectId,
          '0',
          async () => {
            expect(() => adapter.captureProjectGeneration(f.projectId)).toThrow('核对目录');
            return receipt;
          },
          close,
        ),
      ).toEqual(receipt);
      expect(close).not.toHaveBeenCalled();
      expect(f.request).not.toHaveBeenCalled();
      expect(await f.baseVfs.readFile(f.projectId, 'page-node')).toEqual({ marker: 'same body' });
      expect(adapter.captureProjectGeneration(f.projectId)).toBe('0');
      expect(await f.baseVfs.getWorkspaceMeta(f.projectId, 'workspace-sync:revision')).toBe('9');
      expect(await f.baseVfs.getWorkspaceMeta(f.projectId, 'workspace-sync:project-revision')).toBe(
        '25',
      );
      expect((await adapter.getSyncSummary(f.projectId)).blocked).toBeUndefined();
    },
  );
  it.each([
    ['missing changed', { changed: undefined }],
    ['string changed', { changed: 'false' }],
    ['unknown result', { state: 'UNKNOWN' }],
    ['missing applied generation', { appliedGeneration: undefined }],
    ['advanced generation with false', { generation: '1', appliedGeneration: '1' }],
    ['wrong applied revision', { appliedRevision: '26' }],
    ['wrong original revision', { expectedRevision: '24' }],
    ['wrong original generation', { expectedGeneration: '1' }],
    [
      'contradictory nested evidence',
      { result: { changed: true, appliedRevision: '25', appliedGeneration: '0' } },
    ],
  ])('refuses %s as an unchanged receipt and freezes the old editor', async (_case, overrides) => {
    const f = fixture();
    const adapter = f.create();
    await adapter.initialize(f.projectId);
    await adapter.captureReadyProjectGeneration(f.projectId);
    f.request.mockClear();
    const close = vi.fn(async () => {});
    await expect(
      adapter.withProjectReplacement(
        f.projectId,
        '0',
        async () => ({ ...noChangeReceipt, ...(overrides as object) }),
        close,
      ),
    ).rejects.toThrow('核对原操作');
    expect(close).not.toHaveBeenCalled();
    expect(f.request).not.toHaveBeenCalled();
    expect(await f.baseVfs.getWorkspaceMeta(f.projectId, 'workspace-sync:generation')).toBe('0');
    expect(() => adapter.captureProjectGeneration(f.projectId)).toThrow('旧编辑内容');
  });
  it.each(['IMPORT', 'RESTORE'] as const)(
    'a committed clean %s replaces cache and epoch together, including Git-pending receipts',
    async (operationType) => {
      const f = fixture();
      const adapter = f.create();
      await adapter.initialize(f.projectId);
      await adapter.captureReadyProjectGeneration(f.projectId);
      await f.baseVfs.writeFile(f.projectId, 'page-node', { marker: 'old body' });
      const state = (await f.baseVfs.getFileSyncState(f.projectId, 'page-node'))!;
      await f.baseVfs.putFileSyncState(f.projectId, {
        ...state,
        status: 'clean',
        pendingChange: undefined,
      });
      f.request.mockClear();
      const close = vi.fn(async () => {
        expect(await f.baseVfs.getWorkspaceMeta(f.projectId, 'workspace-sync:generation')).toBe(
          '1',
        );
        await expect(f.baseVfs.readFile(f.projectId, 'page-node')).rejects.toThrow(
          'File content not found',
        );
        expect(() => adapter.captureProjectGeneration(f.projectId)).toThrow('核对目录');
      });
      const result = await adapter.withProjectReplacement(
        f.projectId,
        '0',
        async () => {
          expect(() => adapter.captureProjectGeneration(f.projectId)).toThrow('核对目录');
          await expect(
            adapter.writeFile(f.projectId, 'page-node', { marker: 'late write' }),
          ).rejects.toThrow('核对目录');
          expect(f.request).not.toHaveBeenCalled();
          f.restore();
          return {
            dbApplied: true,
            generation: '1',
            state: operationType === 'RESTORE' ? 'NEEDS_REVIEW' : 'SUCCEEDED',
            phase: operationType === 'RESTORE' ? 'DB_APPLIED' : 'SUCCEEDED',
            operationType,
            operationId: `${operationType}-1`,
          };
        },
        close,
      );
      expect(result.operationId).toBe(`${operationType}-1`);
      expect(close).toHaveBeenCalledOnce();
      expect(adapter.captureProjectGeneration(f.projectId)).toBe('1');
      expect(await f.baseVfs.getWorkspaceMeta(f.projectId, 'workspace-sync:revision')).toBe('2');
      expect(f.request.mock.calls.filter(([path]) => path.endsWith('/snapshot'))).toHaveLength(1);
    },
  );

  it.each(['IMPORT', 'RESTORE'] as const)(
    'a committed %s removes a cached clean mirror absent from the full snapshot without creating recovery',
    async (operationType) => {
      const f = fixture();
      const adapter = f.create();
      await adapter.initialize(f.projectId);
      await adapter.captureReadyProjectGeneration(f.projectId);
      await f.baseVfs.writeFile(f.projectId, 'page-node', { marker: 'cached clean body' });
      const state = (await f.baseVfs.getFileSyncState(f.projectId, 'page-node'))!;
      await f.baseVfs.putFileSyncState(f.projectId, {
        ...state,
        status: 'clean',
        pendingChange: undefined,
      });
      expect(await listLocodeDraftLinkMetadata(f.projectId, f.projectId)).toHaveLength(1);
      const close = vi.fn(async () => {});
      await adapter.withProjectReplacement(
        f.projectId,
        '0',
        async () => {
          f.restore(true);
          return { dbApplied: true, generation: '1', operationType, state: 'SUCCEEDED' };
        },
        close,
      );
      expect(close).toHaveBeenCalledOnce();
      expect(adapter.captureProjectGeneration(f.projectId)).toBe('1');
      expect(await f.baseVfs.listTree(f.projectId)).toEqual([]);
      expect(await f.baseVfs.listFileSyncStates(f.projectId)).toEqual([]);
      await expect(f.baseVfs.readFile(f.projectId, 'page-node')).rejects.toThrow();
      expect(await listLocodeDraftLinkMetadata(f.projectId, f.projectId)).toEqual([]);
    },
  );

  it('preserves actual recovery work that appears after the replacement request starts', async () => {
    const f = fixture();
    const adapter = f.create();
    await adapter.initialize(f.projectId);
    await adapter.captureReadyProjectGeneration(f.projectId);
    await f.baseVfs.writeFile(f.projectId, 'page-node', { marker: 'recovery body' });
    const state = (await f.baseVfs.getFileSyncState(f.projectId, 'page-node'))!;
    await f.baseVfs.putFileSyncState(f.projectId, { ...state, status: 'clean' });
    const close = vi.fn(async () => {});
    await expect(
      adapter.withProjectReplacement(
        f.projectId,
        '0',
        async () => {
          f.restore(true);
          await f.baseVfs.putFileSyncState(f.projectId, { ...state, status: 'recovery' });
          return { dbApplied: true, generation: '1', operationType: 'RESTORE', state: 'SUCCEEDED' };
        },
        close,
      ),
    ).rejects.toMatchObject({ code: 'PROJECT_GENERATION_CHANGED' });
    expect(close).not.toHaveBeenCalled();
    expect(await f.baseVfs.getWorkspaceMeta(f.projectId, 'workspace-sync:generation')).toBe('0');
    expect((await f.baseVfs.getFileSyncState(f.projectId, 'page-node'))?.status).toBe('recovery');
    expect(await f.baseVfs.readFile(f.projectId, 'page-node')).toEqual({ marker: 'recovery body' });
  });

  it('refreshes a committed import design in the same epoch and retains a writable editor', async () => {
    const f = fixture();
    const adapter = f.create();
    await adapter.initialize(f.projectId);
    await adapter.captureReadyProjectGeneration(f.projectId);
    const close = vi.fn(async () => undefined);
    const receipt = {
      ...noChangeReceipt,
      stage: 'IMPORT_DESIGN',
      changed: true,
      appliedRevision: '26',
      result: { changed: true, appliedRevision: '26' },
    };
    await expect(
      adapter.withProjectReplacement(
        f.projectId,
        '0',
        async () => {
          f.design();
          return receipt;
        },
        close,
      ),
    ).resolves.toEqual(receipt);
    expect(close).toHaveBeenCalledOnce();
    expect(adapter.captureProjectGeneration(f.projectId)).toBe('0');
    expect(await f.baseVfs.getWorkspaceMeta(f.projectId, 'workspace-sync:project-revision')).toBe(
      '26',
    );
    expect(await f.baseVfs.getWorkspaceMeta(f.projectId, 'workspace-sync:revision')).toBe('10');
  });

  it.each([
    { stage: 'IMPORT_CONTENT' },
    { operationType: 'RESTORE' },
    { appliedRevision: '25' },
    { expectedRevision: '24' },
    { checkpoint: { appliedGeneration: '1' } },
  ])('rejects an unproven same-generation content receipt %o', async (overrides) => {
    const f = fixture();
    const adapter = f.create();
    await adapter.initialize(f.projectId);
    await adapter.captureReadyProjectGeneration(f.projectId);
    const close = vi.fn(async () => undefined);
    await expect(
      adapter.withProjectReplacement(
        f.projectId,
        '0',
        async () => ({
          ...noChangeReceipt,
          stage: 'IMPORT_DESIGN',
          changed: true,
          appliedRevision: '26',
          result: { changed: true, appliedRevision: '26' },
          ...overrides,
        }),
        close,
      ),
    ).rejects.toThrow();
    expect(close).not.toHaveBeenCalled();
    expect(() => adapter.captureProjectGeneration(f.projectId)).toThrow('旧编辑内容');
  });

  it('refuses dirty inactive sessions and durable unsent operations before running the import action', async () => {
    const f = fixture();
    const adapter = f.create();
    await adapter.initialize(f.projectId);
    await adapter.captureReadyProjectGeneration(f.projectId);
    const scope = adapter.databaseDesignProtectionScope(f.projectId);
    const protection = registerWorkspaceProtection(scope, () => ({ inactive: '未保存会话' }));
    const action = vi.fn(async () => ({ dbApplied: true, generation: '1' }));
    try {
      await expect(
        adapter.withProjectReplacement(f.projectId, '0', action, async () => {}),
      ).rejects.toThrow('未保存会话');
      expect(action).not.toHaveBeenCalled();
    } finally {
      protection.dispose();
    }
    await f.baseVfs.putOutboxRecord(f.projectId, {
      id: 'unsent',
      projectId: f.projectId,
      transactionId: 'tx',
      aggregateIds: [],
      expectedGeneration: '0',
      payload: {},
      localRevisions: {},
      state: 'failed',
      attempts: 0,
      nextAttemptAt: 0,
      createdAt: 1,
      updatedAt: 1,
    });
    // Even an operation with no aggregate ids must block whole-project replacement.
    await expect(
      adapter.withProjectReplacement(f.projectId, '0', action, async () => {}),
    ).rejects.toThrow('工作区');
    expect(action).not.toHaveBeenCalled();
    expect(adapter.captureProjectGeneration(f.projectId)).toBe('0');
  });

  it('preserves the old cache after a lost import response and refuses an unrelated later generation', async () => {
    const f = fixture();
    const adapter = f.create();
    await adapter.initialize(f.projectId);
    await adapter.captureReadyProjectGeneration(f.projectId);
    const close = vi.fn(async () => {});
    await expect(
      adapter.withProjectReplacement(
        f.projectId,
        '0',
        async () => {
          f.restore();
          throw new Error('timeout');
        },
        close,
      ),
    ).rejects.toThrow('timeout');
    expect(close).not.toHaveBeenCalled();
    expect(await f.baseVfs.getWorkspaceMeta(f.projectId, 'workspace-sync:generation')).toBe('0');
    expect(() => adapter.captureProjectGeneration(f.projectId)).toThrow('旧编辑内容');
    const other = fixture();
    const editor = other.create();
    await editor.initialize(other.projectId);
    await editor.captureReadyProjectGeneration(other.projectId);
    await expect(
      editor.withProjectReplacement(
        other.projectId,
        '0',
        async () => {
          other.restore();
          return { dbApplied: true, generation: '2' };
        },
        close,
      ),
    ).rejects.toThrow('再次变化');
    expect(await other.baseVfs.getWorkspaceMeta(other.projectId, 'workspace-sync:generation')).toBe(
      '0',
    );
  });
  it('raw recycle tasks use the established editor generation without reading a new server value', async () => {
    const f = fixture();
    const adapter = f.create();
    expect(() => adapter.captureProjectGeneration(f.projectId)).toThrow();
    await adapter.initialize(f.projectId);
    await adapter.captureReadyProjectGeneration(f.projectId);
    expect(adapter.captureProjectGeneration(f.projectId)).toBe('0');
    f.restore();
    f.request.mockClear();
    await adapter.deleteRecycleFiles(f.projectId, [{ id: 'page-native', docType: 'page' }]);
    expect(f.request).toHaveBeenCalledWith('/page/info/clearRecycle', {
      method: 'POST',
      body: ['page-native'],
      headers: { 'X-Project-Generation': '0' },
    });
    expect(f.request).toHaveBeenCalledTimes(1);
  });
  it('preserves an unproven preparing database-cache request before any bootstrap cleanup', async () => {
    const f = fixture();
    const id = '__db_resource__unproven__context';
    await f.baseVfs.createFile(f.projectId, null, id, 'tableDesign', { tables: ['keep'] }, { id });
    const record = {
      id: 'original-preparing',
      projectId: f.projectId,
      transactionId: 'transaction',
      aggregateIds: [id],
      state: 'preparing' as const,
      payload: {
        operations: [{ kind: 'upsert', nodeId: id, docType: 'tableDesign', node: { name: id } }],
      },
      localRevisions: { [id]: 1 },
      attempts: 0,
      nextAttemptAt: 0,
      createdAt: 1,
      updatedAt: 1,
    };
    await f.baseVfs.putOutboxRecord(f.projectId, record);
    const adapter = f.create();
    await adapter.initialize(f.projectId);
    await adapter.captureReadyProjectGeneration(f.projectId).catch(() => undefined);
    expect((await adapter.getSyncSummary(f.projectId)).blocked?.code).toBe(
      'PROJECT_GENERATION_REQUIRED',
    );
    expect(await f.baseVfs.listOutboxRecords(f.projectId)).toEqual([record]);
    expect(await f.baseVfs.readFile(f.projectId, id)).toEqual({ tables: ['keep'] });
  });

  it('keeps decimal BIGINT counters exact and refuses invalid request counters before HTTP', async () => {
    expect(isProjectCounter('9007199254740993')).toBe(true);
    expect(isProjectCounter('9223372036854775807')).toBe(true);
    for (const invalid of [0, '00', '-1', '1.0', '', '9223372036854775808'])
      expect(isProjectCounter(invalid)).toBe(false);
    const request = vi.fn(async () => ({
      generation: '9007199254740993',
      projectRevision: '9007199254740994',
    }));
    const client = new LocodeWorkspaceSyncClient('project-1', {
      request,
    } as unknown as LocodeApiClient);
    const command = {
      operationId: 'operation',
      transactionId: 'transaction',
      clientId: 'client',
      baseRevision: '1',
      expectedGeneration: '9007199254740993',
      operations: [],
    } satisfies WorkspaceSyncCommitCommand;
    await client.commit(command);
    expect(request).toHaveBeenCalledWith(
      expect.any(String),
      expect.objectContaining({
        body: expect.objectContaining({ expectedGeneration: '9007199254740993' }),
      }),
    );
    request.mockClear();
    for (const invalid of [0, '00', '9223372036854775808'])
      expect(() =>
        client.commit({ ...command, expectedGeneration: invalid } as WorkspaceSyncCommitCommand),
      ).toThrow();
    expect(request).not.toHaveBeenCalled();
  });

  it('freezes an active editor on restore and keeps its durable epoch unchanged', async () => {
    const f = fixture();
    const adapter = f.create();
    await adapter.initialize(f.projectId);
    await adapter.captureReadyProjectGeneration(f.projectId);
    f.restore();
    await adapter.requestRemotePull(f.projectId).catch(() => undefined);
    expect((await adapter.getSyncSummary(f.projectId)).blocked?.code).toBe(
      'PROJECT_GENERATION_CHANGED',
    );
    expect(await f.baseVfs.getWorkspaceMeta(f.projectId, 'workspace-sync:generation')).toBe('0');
    expect(f.request.mock.calls.some(([path]) => path.endsWith('/commit'))).toBe(false);
  });

  it('a clean new editor replaces the old epoch, lower workspace revision and tracked body together', async () => {
    const f = fixture();
    const first = f.create();
    await first.initialize(f.projectId);
    await first.captureReadyProjectGeneration(f.projectId);
    await f.baseVfs.writeFile(f.projectId, 'page-node', { marker: 'old cached body' });
    const state = (await f.baseVfs.getFileSyncState(f.projectId, 'page-node'))!;
    await f.baseVfs.putFileSyncState(f.projectId, {
      ...state,
      status: 'clean',
      pendingChange: undefined,
    });
    first.dispose();
    f.restore();
    const restarted = f.create();
    await restarted.initialize(f.projectId);
    await restarted.captureReadyProjectGeneration(f.projectId);
    expect(await f.baseVfs.getWorkspaceMeta(f.projectId, 'workspace-sync:generation')).toBe('1');
    expect(await f.baseVfs.getWorkspaceMeta(f.projectId, 'workspace-sync:revision')).toBe('2');
    expect((await f.baseVfs.getFileSyncState(f.projectId, 'page-node'))?.status).toBe(
      'metadata-only',
    );
    await expect(f.baseVfs.readFile(f.projectId, 'page-node')).rejects.toThrow(
      'File content not found',
    );
  });

  it.each(['known', 'missing'] as const)(
    'a cold restart preserves pending %s-generation local content without assigning the current server epoch',
    async (evidence) => {
      const f = fixture();
      const first = f.create();
      await first.initialize(f.projectId);
      await first.captureReadyProjectGeneration(f.projectId);
      first.dispose();
      await f.baseVfs.writeFile(f.projectId, 'page-node', { marker: 'local pending body' });
      const state = (await f.baseVfs.getFileSyncState(f.projectId, 'page-node'))!;
      await f.baseVfs.putFileSyncState(f.projectId, {
        ...state,
        status: 'pending',
        localRevision: 1,
      });
      if (evidence === 'missing')
        await f.baseVfs.putWorkspaceMeta(f.projectId, {
          key: 'workspace-sync:generation',
          value: undefined,
          updatedAt: 1,
        });
      f.restore();
      const restarted = f.create();
      await restarted.initialize(f.projectId);
      await restarted.captureReadyProjectGeneration(f.projectId).catch(() => undefined);
      const summary = await restarted.getSyncSummary(f.projectId);
      expect(summary.blocked?.code).toBe(
        evidence === 'known' ? 'PROJECT_GENERATION_CHANGED' : 'PROJECT_GENERATION_REQUIRED',
      );
      expect(await f.baseVfs.readFile(f.projectId, 'page-node')).toEqual({
        marker: 'local pending body',
      });
      expect(await f.baseVfs.getWorkspaceMeta(f.projectId, 'workspace-sync:generation')).toBe(
        evidence === 'known' ? '0' : undefined,
      );
      expect(f.request.mock.calls.some(([path]) => path.endsWith('/commit'))).toBe(false);
    },
  );
});
