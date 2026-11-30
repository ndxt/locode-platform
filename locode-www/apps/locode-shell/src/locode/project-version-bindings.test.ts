/** @vitest-environment jsdom */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  PROJECT_VERSION_COMMANDS as IDS,
  SUBMISSION_COMMANDS as SUBMISSIONS,
} from '@shenbi/editor-plugin-app-settings';
import { createEditorCoreDisplayError } from '@shenbi/editor-core';
import { LocodeApiClient, LocodeApiError } from './client';
import { webcrypto, createHash } from 'node:crypto';
import { createProjectVersionCommandBindings as createBindings } from './project-version-bindings';
import { projectVersionTrackingKey } from './project-version-receipt';
const trackingScope = {
  environment: 'http://localhost/apis/locode',
  topUnit: 'tenant',
  userCode: 'developer',
  applicationId: 'B',
  projectIdentity: 'B'.repeat(22),
};
const pendingStorageKey = projectVersionTrackingKey(trackingScope);
const createProjectVersionCommandBindings = (
  input: Omit<Parameters<typeof createBindings>[0], 'getTrackingScope'> &
    Partial<Pick<Parameters<typeof createBindings>[0], 'getTrackingScope'>>,
) => createBindings({ getTrackingScope: async () => trackingScope, ...input });

describe('version host commands', () => {
  const plan = {
    sessionId: 'session-1',
    planId: '0000000000000000000001',
    fingerprint: 'a'.repeat(64),
    expectedRevision: '7',
    expectedGeneration: '2',
    expectedHead: null,
    configRevision: '1',
    canExecute: true,
  };
  beforeEach(() => localStorage.clear());
  const pending = () => JSON.parse(localStorage.getItem(pendingStorageKey)!);
  const client = () => {
    const value = new LocodeApiClient();
    vi.spyOn(value, 'request').mockImplementation(async (path) =>
      path.endsWith('/imports') || path.endsWith('/designs')
        ? { sessionId: 'session-1', operation: { state: 'SUCCEEDED', operationId: 'original' } }
        : { state: 'SUCCEEDED', operationId: 'original' },
    );
    return value;
  };

  it('routes knowledge submission commands to the bound source application', async () => {
    const api = client();
    const bindings = createProjectVersionCommandBindings({
      client: api,
      applicationId: 'source/app',
    });
    const base = '/specialty/submissions/application/source%2Fapp';
    const body = { submissionId: 'round', expectedRevision: 1, items: [] };
    await bindings[SUBMISSIONS.status]!({ page: 2, pageSize: 20 });
    await bindings[SUBMISSIONS.linked]!({});
    await bindings[SUBMISSIONS.detail]!({ submissionId: 'one/two' });
    await bindings[SUBMISSIONS.submit]!(body);
    expect(vi.mocked(api.request).mock.calls).toEqual([
      [base, { query: { page: 2, pageSize: 20 } }],
      [base + '/linked'],
      [base + '/one%2Ftwo'],
      [base, { method: 'POST', body }],
    ]);
  });

  it('cancels only an unstarted workspace wait without persisting or sending a version write', async () => {
    const api = client();
    const guard = vi.fn(
      async (
        _generation: string,
        _action: () => Promise<unknown>,
        options?: { signal?: AbortSignal | undefined },
      ) =>
        new Promise((_resolve, reject) => {
          options!.signal!.addEventListener(
            'abort',
            () => reject(new DOMException('cancelled', 'AbortError')),
            { once: true },
          );
        }),
    );
    const bindings = createProjectVersionCommandBindings({
      client: api,
      applicationId: 'B',
      withProjectReplacement: guard,
    });
    const task = bindings[IDS.import]!({ plan });
    const rejected = expect(task).rejects.toMatchObject({ name: 'AbortError' });
    await vi.waitFor(() => expect(guard).toHaveBeenCalledTimes(1));
    expect(await bindings[IDS.cancelPendingWait]!()).toEqual({
      cancelled: true,
      requestAccepted: false,
    });
    await rejected;
    expect(localStorage.getItem(pendingStorageKey)).toBeNull();
    expect(api.request).not.toHaveBeenCalled();
    expect(await bindings[IDS.cancelPendingWait]!()).toEqual({ cancelled: false });
  });

  it('does not cancel a write after its original intent has been persisted and sent', async () => {
    const api = client();
    let finish!: (value: unknown) => void;
    vi.mocked(api.request).mockImplementation(
      async () =>
        new Promise((resolve) => {
          finish = resolve;
        }),
    );
    const guard = vi.fn(async (_generation: string, action: () => Promise<unknown>) => action());
    const bindings = createProjectVersionCommandBindings({
      client: api,
      applicationId: 'B',
      withProjectReplacement: guard,
    });
    const task = bindings[IDS.import]!({ plan });
    await vi.waitFor(() => expect(api.request).toHaveBeenCalledTimes(1));
    const original = pending().command;
    expect(await bindings[IDS.cancelPendingWait]!()).toEqual({ cancelled: false });
    expect(pending().command).toEqual(original);
    finish({
      operation: {
        operationId: 'original',
        operationType: 'IMPORT',
        state: 'FAILED',
        dbApplied: false,
      },
    });
    await task;
    expect(pending().command).toEqual(original);
  });

  it('keeps the committed restore tracked and localizes a cache replacement error without replaying it', async () => {
    const api = client();
    const operation = {
      operationId: 'restored',
      operationType: 'RESTORE',
      state: 'SUCCEEDED',
      dbApplied: true,
      generation: '3',
    };
    vi.mocked(api.request).mockResolvedValue(operation);
    const failure = Object.assign(
      createEditorCoreDisplayError('canonical cache error', 'fs.cacheReplacementBlocked'),
      { code: 'PROJECT_GENERATION_CHANGED' },
    );
    const bindings = createProjectVersionCommandBindings({
      client: api,
      applicationId: 'B',
      withProjectReplacement: async (_generation, action) => {
        await action();
        throw failure;
      },
    });
    await expect(bindings[IDS.restore]!({ plan })).rejects.toMatchObject({
      message: '工作区版本已变化或仍有本地修改，无法替换缓存。',
      code: 'PROJECT_GENERATION_CHANGED',
      cause: failure,
    });
    const original = pending();
    expect(original.kind).toBe('restore');
    expect(original.workspaceReplacedGeneration).toBeUndefined();
    expect(await bindings[IDS.pending]!()).toEqual(operation);
    expect(pending()).toEqual(original);
    expect(
      vi.mocked(api.request).mock.calls.filter(([, options]) => options?.method === 'POST'),
    ).toHaveLength(1);
  });

  it('resumes a server-owned operation with its exact original command and retries committed Git without the old workspace epoch', async () => {
    const api = client();
    const command = {
      planId: plan.planId,
      fingerprint: plan.fingerprint,
      idempotencyKey: 'original-restore-key',
      expectedRevision: '7',
      expectedGeneration: '2',
      expectedHead: null,
      configRevision: '1',
    };
    const operation = {
      operationId: 'server-original',
      operationType: 'RESTORE',
      state: 'NEEDS_REVIEW',
      phase: 'DB_APPLIED',
      dbApplied: true,
      generation: '3',
      canRetry: true,
      tracking: { kind: 'restore', command },
    };
    vi.mocked(api.request).mockImplementation(async (path, options) =>
      path.endsWith('/operations') && options?.query?.pending ? [operation] : operation,
    );
    const guard = vi.fn(async () => {
      throw new Error('new browser already has generation 3');
    });
    const bindings = createProjectVersionCommandBindings({
      client: api,
      applicationId: 'B',
      withProjectReplacement: guard,
    });
    expect(await bindings[IDS.serverOperations]!()).toEqual([operation]);
    expect(localStorage.getItem(pendingStorageKey)).toBeNull();
    await bindings[IDS.resumeTracking]!({ operationId: 'server-original' });
    expect(pending().command).toEqual(command);
    await bindings[IDS.retry]!({ operationId: 'server-original' });
    expect(guard).not.toHaveBeenCalled();
    expect(api.request).toHaveBeenCalledWith('/app/version/B/operations/server-original/retries', {
      method: 'POST',
    });
    expect(
      vi
        .mocked(api.request)
        .mock.calls.some(([, options]) => options?.method === 'POST' && options.body != null),
    ).toBe(false);
  });

  it('ends an unknown intent only after the server fences the same original key as NOT_ACCEPTED', async () => {
    const api = client();
    const command = {
      planId: plan.planId,
      fingerprint: plan.fingerprint,
      idempotencyKey: 'not-yet-accepted',
      expectedRevision: '7',
      expectedGeneration: '2',
    };
    const tracking = { scope: trackingScope, kind: 'import', command, sessionId: 'session-1' };
    localStorage.setItem(pendingStorageKey, JSON.stringify(tracking));
    vi.mocked(api.request).mockImplementation(async (path) =>
      path.endsWith('/resolutions')
        ? {
            resolution: 'NOT_ACCEPTED',
            operation: {
              operationId: 'fenced-original',
              operationType: 'IMPORT',
              state: 'ABANDONED',
              tracking: { kind: 'import', command, sessionId: 'session-1' },
            },
          }
        : null,
    );
    const bindings = createProjectVersionCommandBindings({ client: api, applicationId: 'B' });
    expect(await bindings[IDS.pending]!()).toMatchObject({ state: 'UNKNOWN', canRetry: false });
    const result = await bindings[IDS.resolveTracking]!();
    expect(result).toMatchObject({ trackingEnded: true, resolution: 'NOT_ACCEPTED' });
    expect(localStorage.getItem(pendingStorageKey)).toBeNull();
    expect(api.request).toHaveBeenCalledWith('/app/version/B/operations/resolutions', {
      method: 'POST',
      body: { kind: 'import', command, sessionId: 'session-1' },
    });
    expect(vi.mocked(api.request).mock.calls.some(([path]) => path.endsWith('/imports'))).toBe(
      false,
    );
  });

  it('preserves unknown tracking on a mismatched resolution proof', async () => {
    const api = client();
    const command = {
      planId: plan.planId,
      fingerprint: plan.fingerprint,
      idempotencyKey: 'original-key',
      expectedRevision: '7',
      expectedGeneration: '2',
    };
    const raw = JSON.stringify({ scope: trackingScope, kind: 'import', command });
    localStorage.setItem(pendingStorageKey, raw);
    vi.mocked(api.request).mockImplementation(async (path) =>
      path.endsWith('/resolutions')
        ? {
            resolution: 'NOT_ACCEPTED',
            operation: {
              state: 'ABANDONED',
              tracking: { command: { ...command, idempotencyKey: 'different-key' } },
            },
          }
        : null,
    );
    const bindings = createProjectVersionCommandBindings({ client: api, applicationId: 'B' });
    await expect(bindings[IDS.resolveTracking]!()).rejects.toThrow();
    expect(localStorage.getItem(pendingStorageKey)).toBe(raw);
  });

  it('quarantines damaged evidence and retries the identical reviewed reset before a clean reload', async () => {
    const api = client();
    const raw = '{broken-operation';
    localStorage.setItem(pendingStorageKey, raw);
    const originalCrypto = globalThis.crypto;
    vi.stubGlobal('crypto', webcrypto);
    try {
      const digest = createHash('sha256').update(raw).digest('hex');
      const quarantineKey = `locode:project-version-quarantine:${pendingStorageKey}`;
      let first = true;
      vi.mocked(api.request).mockImplementation(async (path) => {
        if (path.endsWith('/snapshot')) return { projectRevision: '7', generation: '2' };
        if (path.endsWith('/tracking-resets')) {
          if (first) {
            first = false;
            throw new Error('lost reply');
          }
          return {
            resolution: 'TRACKING_RESET',
            projectRevision: '8',
            generation: '3',
            operationId: 'reset-op',
            evidenceDigest: digest,
          };
        }
        return [];
      });
      const reloaded = vi.fn();
      const reload = vi.fn(async (before: () => void | Promise<void>) => {
        await before();
        reloaded();
      });
      const bindings = createProjectVersionCommandBindings({
        client: api,
        applicationId: 'B',
        reloadWorkspace: reload,
      });
      expect(await bindings[IDS.pending]!()).toMatchObject({ state: 'LOCAL_CORRUPT', raw });
      expect(
        await bindings[IDS.isolateCorruptTracking]!({ raw, confirmIsolate: true }),
      ).toMatchObject({ state: 'LOCAL_QUARANTINED', evidence: { raw, evidenceDigest: digest } });
      expect(localStorage.getItem(pendingStorageKey)).toBeNull();
      await expect(bindings[IDS.snapshot]!({ plan })).rejects.toThrow();
      await expect(
        bindings[IDS.resetTracking]!({ reason: 'Reviewed server operations' }),
      ).rejects.toThrow('lost reply');
      expect(reloaded).not.toHaveBeenCalled();
      expect(localStorage.getItem(quarantineKey)).not.toBeNull();
      await bindings[IDS.resetTracking]!({ reason: 'Reviewed server operations' });
      const writes = vi
        .mocked(api.request)
        .mock.calls.filter(([path]) => path.endsWith('/tracking-resets'));
      expect(writes).toHaveLength(2);
      expect(writes[0]![1]!.body).toEqual(writes[1]![1]!.body);
      expect(
        vi.mocked(api.request).mock.calls.filter(([path]) => path.endsWith('/snapshot')),
      ).toHaveLength(1);
      expect(localStorage.getItem(quarantineKey)).toBeNull();
      expect(reloaded).toHaveBeenCalledTimes(1);
    } finally {
      vi.stubGlobal('crypto', originalCrypto);
    }
  });

  it('finishes a checked committed operation inside the clean reload boundary without replaying replacement', async () => {
    const api = client();
    const raw = JSON.stringify({
      scope: trackingScope,
      kind: 'restore',
      command: { idempotencyKey: 'original-key', expectedGeneration: '2' },
    });
    localStorage.setItem(pendingStorageKey, raw);
    vi.mocked(api.request).mockResolvedValue({
      operationId: 'original',
      operationType: 'RESTORE',
      state: 'SUCCEEDED',
      dbApplied: true,
      generation: '3',
    });
    const guard = vi.fn();
    const reload = vi.fn(async (before: () => void | Promise<void>) => {
      expect(localStorage.getItem(pendingStorageKey)).toBe(raw);
      await before();
      expect(localStorage.getItem(pendingStorageKey)).toBeNull();
    });
    const bindings = createProjectVersionCommandBindings({
      client: api,
      applicationId: 'B',
      reloadWorkspace: reload,
      withProjectReplacement: guard,
    });
    await bindings[IDS.finishAndReload]!();
    expect(guard).not.toHaveBeenCalled();
    expect(reload).toHaveBeenCalledTimes(1);
    expect(
      vi.mocked(api.request).mock.calls.some(([, options]) => options?.method === 'POST'),
    ).toBe(false);
  });

  it('reads publish attempts independently of SQL preview and reconciles only the frozen attempt fingerprint', async () => {
    const api = client();
    vi.mocked(api.request).mockResolvedValue([]);
    const bindings = createProjectVersionCommandBindings({ client: api, applicationId: 'B' });
    await bindings[IDS.publishAttempts]!({ tableId: 'draft-id' });
    await bindings[IDS.reconcilePublishAttempt]!({
      tableId: 'draft-id',
      attemptId: 'original-attempt',
      receiptFingerprint: 'f'.repeat(64),
    });
    expect(api.request).toHaveBeenNthCalledWith(1, '/res/table/draft-id', {
      captureDatabaseGeneration: 'table-owner',
    });
    expect(api.request).toHaveBeenNthCalledWith(2, '/res/table/publish/attempts/draft-id');
    expect(api.request).toHaveBeenNthCalledWith(
      3,
      '/res/table/publish/draft-id/attempts/original-attempt/reconciliation',
      { method: 'POST', body: { receiptFingerprint: 'f'.repeat(64) } },
    );
    expect(vi.mocked(api.request).mock.calls.some(([path]) => path.includes('/sql/'))).toBe(false);
  });

  it('isolates actors, API environments and stable project identities', async () => {
    for (const difference of [
      { userCode: 'another-user' },
      { topUnit: 'another-tenant' },
      { environment: 'https://another.example/api' },
      { projectIdentity: 'C'.repeat(22) },
    ]) {
      localStorage.clear();
      const other = { ...trackingScope, ...difference };
      const original = JSON.stringify({
        scope: other,
        kind: 'restore',
        command: { idempotencyKey: 'other-original' },
      });
      localStorage.setItem(projectVersionTrackingKey(other), original);
      const api = client();
      const bindings = createProjectVersionCommandBindings({ client: api, applicationId: 'B' });
      await expect(bindings[IDS.pending]!()).resolves.toBeNull();
      expect(api.request).not.toHaveBeenCalled();
      expect(localStorage.getItem(projectVersionTrackingKey(other))).toBe(original);
    }
  });

  const unavailable = () =>
    new LocodeApiError(
      '版本操作不存在或不属于当前项目身份及原用户。',
      701,
      { code: 701 },
      { httpStatus: 200, businessCode: 701 },
    );

  it('explicitly isolates inaccessible scoped evidence after rechecking the original key without server writes or workspace mutation', async () => {
    const original = JSON.stringify({
      scope: trackingScope,
      kind: 'restore',
      command: { idempotencyKey: 'inaccessible-original' },
    });
    localStorage.setItem(pendingStorageKey, original);
    const api = client();
    vi.mocked(api.request).mockRejectedValue(unavailable());
    const reload = vi.fn(async (beforeReload: () => void) => beforeReload()),
      replacement = vi.fn();
    const bindings = createProjectVersionCommandBindings({
      client: api,
      applicationId: 'B',
      reloadWorkspace: reload,
      withProjectReplacement: replacement,
    });
    await expect(bindings[IDS.pending]!()).resolves.toMatchObject({
      state: 'LOCAL_INACCESSIBLE',
      canEndLocalTracking: true,
    });
    expect(localStorage.getItem(pendingStorageKey)).toBe(original);
    await expect(
      bindings[IDS.endLocalTracking]!({
        idempotencyKey: 'inaccessible-original',
        confirmEndLocalTracking: true,
      }),
    ).resolves.toMatchObject({ trackingEnded: true });
    expect(localStorage.getItem(pendingStorageKey)).toBeNull();
    const evidenceKeys = Object.keys(localStorage).filter((key) =>
      key.startsWith('locode:project-version-detached:'),
    );
    expect(evidenceKeys).toHaveLength(1);
    expect(JSON.parse(localStorage.getItem(evidenceKeys[0]!)!).original).toEqual(
      JSON.parse(original),
    );
    expect(
      vi
        .mocked(api.request)
        .mock.calls.every(
          ([path, options]) =>
            path === '/app/version/B/operations' &&
            !options?.method &&
            options?.query?.idempotencyKey === 'inaccessible-original',
        ),
    ).toBe(true);
    expect(replacement).not.toHaveBeenCalled();
    expect(reload).not.toHaveBeenCalled();
    await expect(bindings[IDS.reloadWorkspace]!()).resolves.toEqual({ reloading: true });
    expect(reload).toHaveBeenCalledOnce();
  });

  it('retains evidence for transport, auth, unrelated validation and unknown outcomes', async () => {
    for (const failure of [
      new TypeError('Failed to fetch'),
      new Error('版本操作不存在或不属于当前项目身份及原用户。'),
      new LocodeApiError('版本操作不存在或不属于当前项目身份及原用户。', 503),
      new LocodeApiError('登录已过期', 401),
      new LocodeApiError('另一项校验错误', 701, {}, { httpStatus: 200, businessCode: 701 }),
      null,
    ]) {
      localStorage.clear();
      const original = JSON.stringify({
        scope: trackingScope,
        kind: 'restore',
        command: { idempotencyKey: 'unknown-original' },
      });
      localStorage.setItem(pendingStorageKey, original);
      const api = client();
      if (failure) vi.mocked(api.request).mockRejectedValue(failure);
      else vi.mocked(api.request).mockResolvedValue(null);
      const bindings = createProjectVersionCommandBindings({ client: api, applicationId: 'B' });
      await expect(
        bindings[IDS.endLocalTracking]!({
          idempotencyKey: 'unknown-original',
          confirmEndLocalTracking: true,
        }),
      ).rejects.toThrow();
      expect(localStorage.getItem(pendingStorageKey)).toBe(original);
      expect(
        Object.keys(localStorage).some((key) => key.startsWith('locode:project-version-detached:')),
      ).toBe(false);
    }
  });

  it('retains a newer tracker created during the inaccessible-result recheck', async () => {
    localStorage.setItem(
      pendingStorageKey,
      JSON.stringify({ kind: 'snapshot', command: { idempotencyKey: 'first' } }),
    );
    const newer = JSON.stringify({ kind: 'snapshot', command: { idempotencyKey: 'newer' } });
    const api = client();
    vi.mocked(api.request).mockImplementation(async () => {
      localStorage.setItem(pendingStorageKey, newer);
      throw unavailable();
    });
    const bindings = createProjectVersionCommandBindings({ client: api, applicationId: 'B' });
    await expect(
      bindings[IDS.endLocalTracking]!({ idempotencyKey: 'first', confirmEndLocalTracking: true }),
    ).rejects.toThrow();
    expect(localStorage.getItem(pendingStorageKey)).toBe(newer);
  });

  it('previews manual ref skips and freezes only six sync fields without replacing the workspace', async () => {
    const api = client(),
      replacement = vi.fn();
    const bindings = createProjectVersionCommandBindings({
      client: api,
      applicationId: 'B',
      withProjectReplacement: replacement,
    });
    await bindings[IDS.syncPlan]!();
    expect(api.request).toHaveBeenLastCalledWith('/app/git/B/sync-plans', {
      method: 'POST',
      body: {},
    });
    await bindings[IDS.syncPlan]!({ skippedRefs: ['refs/tags/v1'] });
    expect(api.request).toHaveBeenLastCalledWith('/app/git/B/sync-plans', {
      method: 'POST',
      body: { skippedRefs: ['refs/tags/v1'] },
    });
    expect(() => bindings[IDS.syncPlan]!({ skippedRefs: 'refs/tags/v1' })).toThrow();
    expect(() =>
      bindings[IDS.syncPlan]!({ skippedRefs: ['refs/tags/v1', 'refs/tags/v1'] }),
    ).toThrow();
    await bindings[IDS.sync]!({ plan });
    expect(pending().kind).toBe('sync');
    expect(pending().scope).toEqual(trackingScope);
    expect(Object.keys(pending().command).sort()).toEqual(
      [
        'planId',
        'fingerprint',
        'expectedRevision',
        'expectedGeneration',
        'configRevision',
        'idempotencyKey',
      ].sort(),
    );
    expect(api.request).toHaveBeenLastCalledWith('/app/git/B/syncs', {
      method: 'POST',
      body: pending().command,
    });
    expect(replacement).not.toHaveBeenCalled();
  });

  it('stops only the original manual sync with durable proof and never dismisses a partial Git result as an unapplied database failure', async () => {
    localStorage.setItem(
      pendingStorageKey,
      JSON.stringify({
        scope: trackingScope,
        kind: 'sync',
        command: { idempotencyKey: 'sync-original' },
      }),
    );
    const api = client();
    vi.mocked(api.request).mockImplementation(async (path) =>
      path.endsWith('/sync-abandonments')
        ? {
            operationId: 'sync-op',
            operationType: 'GIT_SYNC',
            state: 'ABANDONED',
            dbApplied: false,
            checkpoint: { manualSyncAbandoned: true },
          }
        : {
            operationId: 'sync-op',
            operationType: 'GIT_SYNC',
            state: 'FAILED',
            phase: 'PREPARED',
            dbApplied: false,
            canAbandonManualSync: true,
          },
    );
    const replacement = vi.fn();
    const bindings = createProjectVersionCommandBindings({
      client: api,
      applicationId: 'B',
      withProjectReplacement: replacement,
    });
    await expect(
      bindings[IDS.dismiss]!({ operationId: 'sync-op', acknowledgedFailure: true }),
    ).rejects.toThrow();
    await bindings[IDS.abandonManualSync]!({ operationId: 'sync-op', confirmStopSync: true });
    expect(api.request).toHaveBeenLastCalledWith(
      '/app/version/B/operations/sync-op/sync-abandonments',
      {
        method: 'POST',
        body: { expectedState: 'FAILED', expectedPhase: 'PREPARED', confirmStopSync: true },
      },
    );
    expect(localStorage.getItem(pendingStorageKey)).toBeNull();
    expect(replacement).not.toHaveBeenCalled();
  });

  it('retries the original timed-out manual sync without a new sync request or VFS replacement', async () => {
    const api = client(),
      replacement = vi.fn();
    vi.mocked(api.request).mockImplementation(async (path) => {
      if (path.endsWith('/syncs')) throw new TypeError('Connection lost');
      return path.endsWith('/retries')
        ? { operationId: 'sync-op', operationType: 'GIT_SYNC', state: 'SUCCEEDED' }
        : {
            operationId: 'sync-op',
            operationType: 'GIT_SYNC',
            state: 'NEEDS_REVIEW',
            phase: 'PREPARED',
            dbApplied: false,
            canRetry: true,
          };
    });
    const bindings = createProjectVersionCommandBindings({
      client: api,
      applicationId: 'B',
      withProjectReplacement: replacement,
    });
    await expect(bindings[IDS.sync]!({ plan })).rejects.toThrow('Connection lost');
    const original = pending().command;
    await bindings[IDS.retry]!({ operationId: 'sync-op' });
    expect(pending().command).toEqual(original);
    expect(
      vi.mocked(api.request).mock.calls.filter(([path]) => path.endsWith('/syncs')),
    ).toHaveLength(1);
    expect(api.request).toHaveBeenLastCalledWith('/app/version/B/operations/sync-op/retries', {
      method: 'POST',
    });
    expect(replacement).not.toHaveBeenCalled();
  });

  it('reopens a clean editor through the host without writing project counters or Git', async () => {
    const api = client();
    const reloadWorkspace = vi.fn(async (beforeReload: () => void) => beforeReload());
    const bindings = createProjectVersionCommandBindings({
      client: api,
      applicationId: 'B',
      reloadWorkspace,
    });
    await expect(bindings[IDS.reloadWorkspace]!()).resolves.toEqual({ reloading: true });
    expect(reloadWorkspace).toHaveBeenCalledExactlyOnceWith(expect.any(Function));
    expect(api.request).not.toHaveBeenCalled();
    expect(localStorage.length).toBe(0);
  });

  it('refuses reload when the host has no clean-workspace reload capability', async () => {
    const api = client();
    const bindings = createProjectVersionCommandBindings({ client: api, applicationId: 'B' });
    await expect(bindings[IDS.reloadWorkspace]!()).rejects.toThrow('不支持重新加载工作区');
    expect(api.request).not.toHaveBeenCalled();
  });

  it('keeps an unfinished version operation and refuses reload before asking the host', async () => {
    const api = client();
    const original = JSON.stringify({ kind: 'restore', command: { idempotencyKey: 'original' } });
    localStorage.setItem(pendingStorageKey, original);
    const reloadWorkspace = vi.fn(async () => undefined);
    const bindings = createProjectVersionCommandBindings({
      client: api,
      applicationId: 'B',
      reloadWorkspace,
    });
    await expect(bindings[IDS.reloadWorkspace]!()).rejects.toThrow('核对原操作');
    expect(reloadWorkspace).not.toHaveBeenCalled();
    expect(api.request).not.toHaveBeenCalled();
    expect(localStorage.getItem(pendingStorageKey)).toBe(original);
  });

  it('rechecks the operation tracker immediately before reload and preserves a newly started request', async () => {
    const api = client();
    const original = JSON.stringify({
      kind: 'snapshot',
      command: { idempotencyKey: 'new-original' },
    });
    const reload = vi.fn();
    const bindings = createProjectVersionCommandBindings({
      client: api,
      applicationId: 'B',
      reloadWorkspace: async (beforeReload) => {
        localStorage.setItem(pendingStorageKey, original);
        beforeReload();
        reload();
      },
    });
    await expect(bindings[IDS.reloadWorkspace]!()).rejects.toThrow('核对原操作');
    expect(reload).not.toHaveBeenCalled();
    expect(api.request).not.toHaveBeenCalled();
    expect(localStorage.getItem(pendingStorageKey)).toBe(original);
  });

  it('persists the exact command before transport and recovers the original key after timeout', async () => {
    const api = client();
    vi.mocked(api.request).mockImplementation(async () => {
      expect(pending().command.planId).toBe(plan.planId);
      throw new Error('timeout');
    });
    const first = createProjectVersionCommandBindings({ client: api, applicationId: 'B' });
    await expect(first[IDS.snapshot]!({ plan, note: '保存模块' })).rejects.toThrow('timeout');
    const original = pending();
    expect(Object.keys(original.command).sort()).toEqual(
      [
        'configRevision',
        'expectedGeneration',
        'expectedHead',
        'expectedRevision',
        'fingerprint',
        'idempotencyKey',
        'note',
        'planId',
      ].sort(),
    );
    vi.mocked(api.request).mockResolvedValue({ state: 'RUNNING', operationId: 'original' });
    const reopened = createProjectVersionCommandBindings({ client: api, applicationId: 'B' });
    await reopened[IDS.recover]!();
    expect(api.request).toHaveBeenLastCalledWith('/app/version/B/operations', {
      query: { idempotencyKey: original.command.idempotencyKey },
    });
    await expect(reopened[IDS.snapshot]!({ plan })).rejects.toThrow('原操作');
    expect(api.request).toHaveBeenCalledTimes(2);
  });

  it('refuses unguarded or dirty imports without recording an unsent intent', async () => {
    const api = client();
    const absent = createProjectVersionCommandBindings({ client: api, applicationId: 'B' });
    await expect(absent[IDS.import]!({ plan })).rejects.toThrow('冻结能力');
    expect(localStorage.length).toBe(0);
    const dirty = createProjectVersionCommandBindings({
      client: api,
      applicationId: 'B',
      withProjectReplacement: async () => {
        throw new Error('存在未保存内容');
      },
    });
    await expect(dirty[IDS.import]!({ plan })).rejects.toThrow('未保存');
    expect(localStorage.length).toBe(0);
    expect(api.request).not.toHaveBeenCalled();
  });

  it('sends only frozen import fields inside the actual clean-workspace guard', async () => {
    const api = client();
    let inside = false;
    vi.mocked(api.request).mockImplementation(async (path, options) => {
      expect(inside).toBe(true);
      expect(pending().command).toEqual(options?.body);
      expect(path).toBe('/app/version/B/import-sessions/session-1/imports');
      return { sessionId: 'session-1', operation: { state: 'SUCCEEDED' } };
    });
    const bindings = createProjectVersionCommandBindings({
      client: api,
      applicationId: 'B',
      withProjectReplacement: async (generation, action) => {
        expect(generation).toBe('2');
        inside = true;
        try {
          return await action();
        } finally {
          inside = false;
        }
      },
    });
    await bindings[IDS.import]!({
      plan: { ...plan, actions: ['not-an-http-command'], targetProjectIdentity: 'server-fact' },
    });
    expect(Object.keys(pending().command).sort()).toEqual(
      ['expectedGeneration', 'expectedRevision', 'fingerprint', 'idempotencyKey', 'planId'].sort(),
    );
  });

  it('retries a committed import by receipt only and keeps an uncommitted retry on the original generation', async () => {
    const api = client();
    const guard = vi.fn(async (_generation: string, action: () => Promise<unknown>) => action());
    const bindings = createProjectVersionCommandBindings({
      client: api,
      applicationId: 'B',
      withProjectReplacement: guard,
    });
    await bindings[IDS.import]!({ plan });
    guard.mockClear();
    vi.mocked(api.request).mockResolvedValue({
      operationId: 'original',
      state: 'NEEDS_REVIEW',
      canRetry: true,
      dbApplied: true,
    });
    await bindings[IDS.retry]!({ operationId: 'original' });
    expect(guard).not.toHaveBeenCalled();
    vi.mocked(api.request).mockResolvedValue({
      operationId: 'original',
      state: 'FAILED',
      canRetry: true,
      dbApplied: false,
    });
    await bindings[IDS.retry]!({ operationId: 'original' });
    expect(guard).toHaveBeenCalledWith('2', expect.any(Function));
    expect(api.request).toHaveBeenLastCalledWith('/app/version/B/operations/original/retries', {
      method: 'POST',
    });
  });

  it('selects current-directory exports without writing Git or adding execution envelope fields', async () => {
    const api = client();
    const bindings = createProjectVersionCommandBindings({ client: api, applicationId: 'B' });
    const body = {
      sourceType: 'CURRENT',
      sourceRevision: '7',
      selection: { mode: 'SELECTED', nodeIds: ['folder-oa'], objectKeys: [] },
    };
    await bindings[IDS.exportPlan]!(body);
    expect(api.request).toHaveBeenCalledExactlyOnceWith('/app/version/B/export-plans', {
      method: 'POST',
      body,
    });
    expect(localStorage.length).toBe(0);
  });

  it.each([
    {
      kind: 'snapshot',
      id: plan.planId,
      path: `/app/git/B/snapshot-plans/${plan.planId}/archive`,
      filename: 'project-development-preview.zip',
    },
    {
      kind: 'release-preview',
      id: plan.planId,
      path: `/app/version/B/release-plans/${plan.planId}/archive`,
      filename: 'project-release-preview.zip',
    },
    {
      kind: 'commit',
      id: 'abc0123456789012345678901234567890123456',
      path: '/app/git/B/commits/abc0123456789012345678901234567890123456/archive',
      filename: 'B-abc0123456.zip',
    },
    {
      kind: 'release',
      id: 'version-row-id',
      path: '/app/version/B/releases/version-row-id/archive',
      filename: 'B-0.0.1.zip',
    },
  ])(
    'downloads the $kind archive without creating an operation',
    async ({ kind, id, path, filename }) => {
      const api = client();
      const blob = new Blob(['preview'], { type: 'application/zip' });
      const readArchive = vi.spyOn(api, 'readProjectArchive').mockResolvedValue({
        blob,
        filename: kind === 'snapshot' ? 'development-B.zip' : filename,
      });
      const createObjectURL = vi.fn(() => 'blob:frozen-development');
      const revokeObjectURL = vi.fn();
      vi.stubGlobal(
        'URL',
        class extends URL {
          static createObjectURL = createObjectURL;
          static revokeObjectURL = revokeObjectURL;
        },
      );
      const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});
      vi.useFakeTimers();
      try {
        const bindings = createProjectVersionCommandBindings({ client: api, applicationId: 'B' });
        await expect(bindings[IDS.download]!({ kind, id })).resolves.toEqual({ downloaded: true });
        expect(readArchive).toHaveBeenCalledExactlyOnceWith(path);
        expect(createObjectURL).toHaveBeenCalledExactlyOnceWith(blob);
        expect(click).toHaveBeenCalledTimes(1);
        expect(click.mock.instances[0]).toHaveProperty('download', filename);
        expect(api.request).not.toHaveBeenCalled();
        expect(localStorage.length).toBe(0);
        vi.advanceTimersByTime(1000);
        expect(revokeObjectURL).toHaveBeenCalledExactlyOnceWith('blob:frozen-development');
      } finally {
        vi.useRealTimers();
        vi.unstubAllGlobals();
        vi.restoreAllMocks();
      }
    },
  );

  it('ends only a rechecked failed unapplied operation with an explicit acknowledgement', async () => {
    const api = client();
    const bindings = createProjectVersionCommandBindings({ client: api, applicationId: 'B' });
    await bindings[IDS.snapshot]!({ plan });
    vi.mocked(api.request).mockResolvedValue({
      state: 'FAILED',
      operationId: 'original',
      dbApplied: false,
    });
    await expect(bindings[IDS.dismiss]!()).rejects.toThrow('核对');
    await expect(
      bindings[IDS.dismiss]!({ acknowledgedFailure: true, operationId: 'other' }),
    ).rejects.toThrow('核对');
    vi.mocked(api.request).mockResolvedValue({
      state: 'NEEDS_REVIEW',
      operationId: 'original',
      dbApplied: true,
    });
    await expect(
      bindings[IDS.dismiss]!({ acknowledgedFailure: true, operationId: 'original' }),
    ).rejects.toThrow('核对');
    expect(localStorage.getItem(pendingStorageKey)).not.toBeNull();
    vi.mocked(api.request).mockResolvedValue({
      state: 'FAILED',
      operationId: 'original',
      dbApplied: false,
    });
    await bindings[IDS.dismiss]!({ acknowledgedFailure: true, operationId: 'original' });
    expect(localStorage.getItem(pendingStorageKey)).toBeNull();
    expect(
      vi
        .mocked(api.request)
        .mock.calls.slice(1)
        .every(([path, options]) => path.endsWith('/operations') && !options?.method),
    ).toBe(true);
  });

  it('persists import choices and retries publication against the selected session revision', async () => {
    const api = client();
    const onPublicationChanged = vi.fn(async () => undefined);
    const bindings = createProjectVersionCommandBindings({
      client: api,
      applicationId: 'B',
      onPublicationChanged,
    });
    const decisions = {
      sessionId: 'session-1',
      expectedSessionRevision: '6',
      moduleBindings: [],
      resourceBindings: [
        {
          source: { kind: 'role', portableKey: 'source-role' },
          target: { roleCode: 'tenant-role' },
        },
      ],
      skippedObjectKeys: [],
    };
    await bindings[IDS.saveImportDecisions]!(decisions);
    const { sessionId, ...body } = decisions;
    expect(api.request).toHaveBeenLastCalledWith(
      `/app/version/B/import-sessions/${sessionId}/decisions`,
      {
        method: 'POST',
        body,
      },
    );
    await bindings[IDS.retryImportPublication]!({
      sessionId: 'session-1',
      expectedSessionRevision: '7',
    });
    expect(api.request).toHaveBeenLastCalledWith(
      '/app/version/B/import-sessions/session-1/publication-retries',
      {
        method: 'POST',
        body: { expectedSessionRevision: '7' },
      },
    );
    expect(localStorage.length).toBe(0);
    expect(onPublicationChanged).toHaveBeenCalledOnce();
  });

  it('preserves a publication retry receipt when indicator refresh fails and never replays the request', async () => {
    const api = client();
    const receipt = { sessionId: 'session-1', publication: { state: 'PARTIAL' } };
    vi.mocked(api.request).mockResolvedValue(receipt);
    const onPublicationChanged = vi.fn(async () => {
      throw new Error('status refresh unavailable');
    });
    const bindings = createProjectVersionCommandBindings({
      client: api,
      applicationId: 'B',
      onPublicationChanged,
    });
    await expect(
      bindings[IDS.retryImportPublication]!({
        sessionId: 'session-1',
        expectedSessionRevision: '7',
      }),
    ).resolves.toBe(receipt);
    expect(api.request).toHaveBeenCalledOnce();
    expect(onPublicationChanged).toHaveBeenCalledOnce();
    expect(localStorage.length).toBe(0);
  });

  it('refreshes indicators after an uncertain retry response without hiding the original failure', async () => {
    const api = client();
    const failure = new Error('publication reply lost');
    vi.mocked(api.request).mockRejectedValue(failure);
    const onPublicationChanged = vi.fn(async () => {
      throw new Error('status refresh unavailable');
    });
    const bindings = createProjectVersionCommandBindings({
      client: api,
      applicationId: 'B',
      onPublicationChanged,
    });
    await expect(
      bindings[IDS.retryImportPublication]!({
        sessionId: 'session-1',
        expectedSessionRevision: '7',
      }),
    ).rejects.toBe(failure);
    expect(api.request).toHaveBeenCalledOnce();
    expect(onPublicationChanged).toHaveBeenCalledOnce();
  });

  it('uses actual snapshot fileTree directories and project counters for import targets', async () => {
    const api = client();
    vi.mocked(api.request).mockImplementation(async (path) => {
      if (path.endsWith('/snapshot'))
        return {
          projectRevision: '9',
          generation: '4',
          fileTree: {
            nodes: [
              { id: 'target-dir', name: '已有功能', type: 'directory' },
              { id: 'file', type: 'file' },
            ],
          },
        };
      if (path.includes('/module/list')) return [{ moduleId: 'module-b', moduleName: '目标模块' }];
      return { objList: [] };
    });
    const bindings = createProjectVersionCommandBindings({ client: api, applicationId: 'B' });
    expect(await bindings[IDS.targetOptions]!({ stage: 'content', kinds: ['module'] })).toEqual({
      generation: '4',
      projectRevision: '9',
      directories: [{ id: 'target-dir', name: '已有功能' }],
      resources: [{ kind: 'module', key: { moduleId: 'module-b' }, name: '目标模块' }],
    });
  });

  it('loads only databases for design and the authorized role directory when content needs roles', async () => {
    const api = client();
    vi.mocked(api.request).mockImplementation(async (path) => {
      if (path.endsWith('/snapshot'))
        return { generation: '4', projectRevision: '9', fileTree: { nodes: [] } };
      if (path === '/sys/power/application/B/roles')
        return [
          { roleCode: 'tenant-role', roleName: '租户角色', roleType: 'D' },
          { roleCode: 'project-role', roleName: '应用角色', roleType: 'S', applicationId: 'B' },
          { roleCode: 'anonymous', roleName: '匿名角色', roleType: 'F', topUnit: 'system' },
          { roleCode: 'public', roleName: '公共角色', roleType: 'F', topUnit: 'system' },
          {
            roleCode: 'other-project',
            roleName: '其他项目角色',
            roleType: 'S',
            applicationId: 'A',
          },
          { roleCode: 'unscoped', roleName: '未绑定应用的角色', roleType: 'S' },
          { roleCode: 'global-role', roleName: '全局角色', roleType: 'G' },
        ];
      if (path.includes('/services/'))
        return [{ serviceId: 'db', serviceName: '目标数据库', serviceType: 'D' }];
      throw new Error(`Unexpected candidate read: ${path}`);
    });
    const bindings = createProjectVersionCommandBindings({ client: api, applicationId: 'B' });
    await bindings[IDS.targetOptions]!({ stage: 'design' });
    expect(api.request).toHaveBeenCalledTimes(2);
    expect(api.request).not.toHaveBeenCalledWith(
      '/sys/power/application/B/roles',
      expect.anything(),
    );
    vi.mocked(api.request).mockClear();
    const target = await bindings[IDS.targetOptions]!({ stage: 'content', kinds: ['role'] });
    expect(api.request).toHaveBeenCalledTimes(3);
    expect(target).toMatchObject({
      resources: [
        { kind: 'service', key: { serviceId: 'db' } },
        { kind: 'role', key: { roleCode: 'tenant-role' }, name: '租户角色' },
        { kind: 'role', key: { roleCode: 'project-role' }, name: '应用角色' },
      ],
    });
  });

  it('projects real authorized native resource keys without guessing ruleCode or refreshing generation at send', async () => {
    const api = client();
    vi.mocked(api.request).mockImplementation(async (path) => {
      if (path.endsWith('/snapshot'))
        return { generation: '4', projectRevision: '9', fileTree: { nodes: [] } };
      if (path.includes('/checkRules/'))
        return {
          objList: [{ ruleId: 'rule-native', ruleCode: 'display-code', ruleName: '姓名校验' }],
        };
      if (path.includes('/services/'))
        return {
          objList: [{ serviceId: 'service-native', serviceName: '开发数据库', serviceType: 'D' }],
        };
      if (path === '/res/meta/tables/service-native')
        return [{ tableId: 'table-native', tableLabelName: '用户表' }];
      return [];
    });
    const bindings = createProjectVersionCommandBindings({ client: api, applicationId: 'B' });
    const target = await bindings[IDS.targetOptions]!({ stage: 'content', kinds: ['rule'] });
    expect(target).toMatchObject({
      generation: '4',
      projectRevision: '9',
      resources: [
        {
          kind: 'service',
          key: { serviceId: 'service-native' },
          name: '开发数据库',
          serviceType: 'D',
        },
        { kind: 'rule', key: { ruleId: 'rule-native' }, name: '姓名校验' },
      ],
    });
    expect(api.request).not.toHaveBeenCalledWith(
      '/res/meta/tables/service-native',
      expect.anything(),
    );
    const frozen = {
      sessionId: 'session-1',
      uploadId: 'upload',
      selection: { mode: 'ALL', nodeIds: [], objectKeys: [] },
      targetDirectoryId: null,
      moduleBindings: [],
      resourceBindings: [
        { source: { kind: 'rule', portableKey: 'source-rule' }, target: { ruleId: 'rule-native' } },
      ],
      confirmedUpdateKeys: [],
      expectedRevision: '9',
      expectedGeneration: '4',
    };
    await bindings[IDS.importPlan]!(frozen);
    const { sessionId, ...body } = frozen;
    expect(api.request).toHaveBeenLastCalledWith(
      `/app/version/B/import-sessions/${sessionId}/import-plans`,
      {
        method: 'POST',
        body,
      },
    );
    expect(
      vi.mocked(api.request).mock.calls.filter(([path]) => path.endsWith('/snapshot')),
    ).toHaveLength(1);
  });

  it('previews only a fixed full source commit and compares two fixed commits without writes', async () => {
    const api = client();
    const bindings = createProjectVersionCommandBindings({ client: api, applicationId: 'B' });
    const sourceCommitId = 'a'.repeat(40);
    await bindings[IDS.restorePlan]!({ sourceCommitId });
    expect(api.request).toHaveBeenLastCalledWith('/app/version/B/restore-plans', {
      method: 'POST',
      body: { sourceCommitId },
    });
    await bindings[IDS.diff]!({ oldCommit: sourceCommitId, newCommit: 'b'.repeat(40) });
    expect(api.request).toHaveBeenLastCalledWith('/app/git/B/diffs', {
      query: { oldCommit: sourceCommitId, newCommit: 'b'.repeat(40) },
    });
    await expect(bindings[IDS.restorePlan]!({ sourceCommitId: 'HEAD' })).rejects.toThrow('40');
    await expect(
      bindings[IDS.restorePlan]!({ sourceCommitId, selection: { mode: 'ALL' } }),
    ).rejects.toThrow('来源提交');
    await expect(
      bindings[IDS.diff]!({ oldCommit: 'a'.repeat(10), newCommit: 'HEAD' }),
    ).rejects.toThrow('40');
    expect(api.request).toHaveBeenCalledTimes(2);
    expect(localStorage.length).toBe(0);
  });

  it('persists the seven frozen restore fields only after the actual clean-workspace check', async () => {
    const api = client();
    let inside = false;
    const receipt = {
      state: 'NEEDS_REVIEW',
      operationType: 'RESTORE',
      phase: 'DB_APPLIED',
      dbApplied: true,
      generation: '3',
      operationId: 'original',
      canRetry: true,
    };
    vi.mocked(api.request).mockImplementation(async (path, options) => {
      expect(inside).toBe(true);
      expect(path).toBe('/app/version/B/restores');
      expect(pending().command).toEqual(options?.body);
      return receipt;
    });
    const bindings = createProjectVersionCommandBindings({
      client: api,
      applicationId: 'B',
      withProjectReplacement: async (generation, action) => {
        expect(generation).toBe('2');
        expect(localStorage.length).toBe(0);
        inside = true;
        try {
          return await action();
        } finally {
          inside = false;
        }
      },
    });
    await bindings[IDS.restore]!({
      plan: { ...plan, expectedHead: 'b'.repeat(40), sourceCommitId: 'a'.repeat(40), changes: [] },
      note: 'not sent',
    });
    expect(Object.keys(pending().command).sort()).toEqual(
      [
        'planId',
        'fingerprint',
        'idempotencyKey',
        'expectedRevision',
        'expectedGeneration',
        'expectedHead',
        'configRevision',
      ].sort(),
    );
    expect(pending().command).toMatchObject({
      expectedGeneration: '2',
      expectedRevision: '7',
      expectedHead: 'b'.repeat(40),
      configRevision: '1',
    });
    expect(pending().workspaceReplacedGeneration).toBe('3');
  });

  it('creates a release plan without a label and sends the final label and note only on confirmation', async () => {
    const api = client();
    const frozen = { ...plan, counts: { objects: 3, files: 4 } };
    vi.mocked(api.request).mockResolvedValueOnce(frozen);
    const bindings = createProjectVersionCommandBindings({ client: api, applicationId: 'B' });
    expect(await bindings[IDS.releasePlan]!()).toEqual(frozen);
    expect(api.request).toHaveBeenCalledExactlyOnceWith('/app/version/B/release-plans', {
      method: 'POST',
    });
    expect(localStorage.length).toBe(0);
    await bindings[IDS.release]!({ plan: frozen, versionLabel: '1.2', note: '发布说明' });
    expect(pending().command).toMatchObject({
      planId: plan.planId,
      versionLabel: '1.2',
      note: '发布说明',
    });
    expect(api.request).toHaveBeenLastCalledWith('/app/version/B/releases', {
      method: 'POST',
      body: pending().command,
    });
  });

  it.each(['RELEASE_VERSION_REJECTED', 'RELEASE_PLAN_STALE'])(
    'clears only the rejected release on %s',
    async (reason) => {
      const api = client();
      vi.mocked(api.request).mockRejectedValueOnce(
        new LocodeApiError('拒绝受理', 700, { data: { object: reason } }),
      );
      const bindings = createProjectVersionCommandBindings({ client: api, applicationId: 'B' });
      await expect(bindings[IDS.release]!({ plan, versionLabel: '1.0' })).rejects.toThrow(
        '拒绝受理',
      );
      expect(localStorage.getItem(pendingStorageKey)).toBeNull();
      await bindings[IDS.release]!({ plan, versionLabel: '1.1' });
      expect(pending().command.versionLabel).toBe('1.1');
    },
  );

  it('retains the release intent when the confirmation result is unknown', async () => {
    const api = client();
    vi.mocked(api.request).mockRejectedValueOnce(new Error('timeout'));
    const bindings = createProjectVersionCommandBindings({ client: api, applicationId: 'B' });
    await expect(bindings[IDS.release]!({ plan, versionLabel: '1.0' })).rejects.toThrow('timeout');
    expect(pending().command.versionLabel).toBe('1.0');
    await expect(bindings[IDS.release]!({ plan, versionLabel: '1.1' })).rejects.toThrow();
    expect(api.request).toHaveBeenCalledTimes(1);
  });

  it('previews a released tag by version identity and rejects ambiguous restore sources', async () => {
    const api = client();
    const bindings = createProjectVersionCommandBindings({ client: api, applicationId: 'B' });
    await bindings[IDS.restorePlan]!({ versionId: 'release-v2' });
    expect(api.request).toHaveBeenLastCalledWith('/app/version/B/restore-plans', {
      method: 'POST',
      body: { versionId: 'release-v2' },
    });
    await expect(
      bindings[IDS.restorePlan]!({ versionId: 'release-v2', sourceCommitId: 'a'.repeat(40) }),
    ).rejects.toThrow();
    await expect(bindings[IDS.restorePlan]!({ tag: 'v2' })).rejects.toThrow();
    expect(api.request).toHaveBeenCalledTimes(1);
    expect(localStorage.length).toBe(0);
  });

  it('tracks design writes inside the real workspace guard and recovers the original operation', async () => {
    const api = client();
    const guard = vi.fn(async (_generation: string, action: () => Promise<unknown>) => action());
    const bindings = createProjectVersionCommandBindings({
      client: api,
      applicationId: 'B',
      withProjectReplacement: guard,
    });
    await bindings[IDS.importDesign]!({ plan });
    expect(guard).toHaveBeenCalledWith('2', expect.any(Function), {
      signal: expect.any(AbortSignal),
    });
    expect(pending().kind).toBe('import-design');
    expect(pending().sessionId).toBe('session-1');
    expect(api.request).toHaveBeenCalledWith('/app/version/B/import-sessions/session-1/designs', {
      method: 'POST',
      body: pending().command,
    });
    const originalKey = pending().command.idempotencyKey;
    await bindings[IDS.recover]!();
    expect(api.request).toHaveBeenLastCalledWith('/app/version/B/operations', {
      query: { idempotencyKey: originalKey },
    });
    expect(guard).toHaveBeenCalledTimes(1);
  });

  it.each([
    ['FAILED', false, true, true],
    ['SUCCEEDED', true, true, true],
    ['NEEDS_REVIEW', true, true, false],
    ['FAILED', false, false, false],
  ])(
    'clears abandoned original tracking only with durable proof: %s/%s/%s',
    async (state, dbApplied, proven, cleared) => {
      const api = client();
      localStorage.setItem(
        pendingStorageKey,
        JSON.stringify({
          kind: 'import-design',
          sessionId: 'session-1',
          command: { idempotencyKey: 'original-key' },
        }),
      );
      vi.mocked(api.request).mockImplementation(async (path) =>
        path.endsWith('/abandon')
          ? {
              sessionId: 'session-1',
              state: 'ABANDONED',
              abandonmentVerified: proven,
              abandonedOperationId: 'original',
            }
          : { operationId: 'original', state, dbApplied },
      );
      const bindings = createProjectVersionCommandBindings({ client: api, applicationId: 'B' });
      await bindings[IDS.abandonImportSession]!({
        sessionId: 'session-1',
        expectedSessionRevision: '4',
      });
      expect(api.request).toHaveBeenCalledWith('/app/version/B/import-sessions/session-1/abandon', {
        method: 'POST',
        body: { expectedSessionRevision: '4' },
      });
      expect(localStorage.getItem(pendingStorageKey) === null).toBe(cleared);
    },
  );

  it.each(['restore', 'snapshot', 'release'] as const)(
    'explicitly stops only the original %s automatic push and retains local evidence unless the server proves abandonment',
    async (kind) => {
      const api = client();
      localStorage.setItem(
        pendingStorageKey,
        JSON.stringify({
          kind,
          command: { idempotencyKey: 'original-key', expectedGeneration: '2' },
        }),
      );
      const original = {
        operationId: 'restore-original',
        operationType: kind.toUpperCase(),
        state: 'NEEDS_REVIEW',
        phase: kind === 'restore' ? 'DB_APPLIED' : 'LOCAL_COMMITTED',
        dbApplied: kind === 'restore',
        canAbandonGitSync: true,
      };
      const stopped = {
        ...original,
        state: 'ABANDONED',
        canAbandonGitSync: false,
        canRetry: false,
        checkpoint: { gitSyncAbandoned: true },
      };
      vi.mocked(api.request).mockImplementation(async (path) =>
        path.endsWith('/abandon') ? stopped : original,
      );
      const guard = vi.fn(async () => {
        throw new Error('old editor frozen');
      });
      const reload = vi.fn(async (check: () => void) => check());
      const bindings = createProjectVersionCommandBindings({
        client: api,
        applicationId: 'B',
        withProjectReplacement: guard,
        reloadWorkspace: reload,
      });
      await expect(
        bindings[IDS.abandonGitSync]!({ operationId: 'restore-original' }),
      ).rejects.toThrow();
      expect(localStorage.length).toBe(1);
      expect(vi.mocked(api.request).mock.calls.every(([, options]) => !options?.method)).toBe(true);
      await expect(
        bindings[IDS.dismiss]!({ operationId: 'restore-original', acknowledgedFailure: true }),
      ).rejects.toThrow();
      for (const invalid of [
        { ...stopped, checkpoint: {} },
        { ...stopped, operationType: 'IMPORT' },
        { ...stopped, dbApplied: kind !== 'restore' },
      ]) {
        vi.mocked(api.request).mockImplementation(async (path) =>
          path.endsWith('/abandon') ? invalid : original,
        );
        await expect(
          bindings[IDS.abandonGitSync]!({
            operationId: 'restore-original',
            confirmStopGitSync: true,
          }),
        ).rejects.toThrow();
        expect(localStorage.length).toBe(1);
        vi.mocked(api.request).mockResolvedValue(invalid);
        await expect(bindings[IDS.dismiss]!()).rejects.toThrow();
        expect(localStorage.length).toBe(1);
      }
      vi.mocked(api.request).mockImplementation(async (path) =>
        path.endsWith('/abandon') ? stopped : original,
      );
      await expect(
        bindings[IDS.abandonGitSync]!({
          operationId: 'restore-original',
          confirmStopGitSync: true,
        }),
      ).resolves.toEqual(stopped);
      expect(api.request).toHaveBeenLastCalledWith(
        '/app/version/B/operations/restore-original/abandon',
        {
          method: 'POST',
          body: {
            expectedState: 'NEEDS_REVIEW',
            expectedPhase: original.phase,
            confirmStopGitSync: true,
          },
        },
      );
      expect(localStorage.length).toBe(0);
      expect(guard).not.toHaveBeenCalled();
      localStorage.setItem(
        pendingStorageKey,
        JSON.stringify({
          kind,
          command: { idempotencyKey: 'original-key', expectedGeneration: '2' },
        }),
      );
      vi.mocked(api.request).mockResolvedValue(stopped);
      await expect(bindings[IDS.dismiss]!()).resolves.toEqual({ dismissed: true });
      expect(localStorage.length).toBe(0);
      expect(guard).not.toHaveBeenCalled();
      await expect(bindings[IDS.reloadWorkspace]!()).resolves.toEqual({ reloading: true });
      expect(reload).toHaveBeenCalledOnce();
    },
  );

  it('refuses dirty or incomplete restore plans before recording any intent', async () => {
    const api = client();
    const bindings = createProjectVersionCommandBindings({
      client: api,
      applicationId: 'B',
      withProjectReplacement: async () => {
        throw new Error('存在未保存内容');
      },
    });
    await expect(bindings[IDS.restore]!({ plan })).rejects.toThrow('未保存');
    const missingHead: Partial<typeof plan> = { ...plan };
    delete missingHead.expectedHead;
    await expect(bindings[IDS.restore]!({ plan: missingHead })).rejects.toThrow('HEAD');
    const missingConfig: Partial<typeof plan> = { ...plan };
    delete missingConfig.configRevision;
    await expect(bindings[IDS.restore]!({ plan: missingConfig })).rejects.toThrow('标识');
    await expect(
      bindings[IDS.restore]!({ plan: { ...plan, expectedHead: 'HEAD' } }),
    ).rejects.toThrow('40');
    expect(localStorage.length).toBe(0);
    expect(api.request).not.toHaveBeenCalled();
  });

  it('replaces once for the committed restore receipt then retries Git only with the original operation', async () => {
    const api = client();
    const receipt = {
      state: 'NEEDS_REVIEW',
      operationType: 'RESTORE',
      phase: 'DB_APPLIED',
      dbApplied: true,
      generation: '3',
      operationId: 'original',
      canRetry: true,
    };
    vi.mocked(api.request).mockResolvedValue(receipt);
    const guard = vi.fn(async (_generation: string, action: () => Promise<unknown>) => action());
    const bindings = createProjectVersionCommandBindings({
      client: api,
      applicationId: 'B',
      withProjectReplacement: guard,
    });
    await bindings[IDS.restore]!({ plan });
    const original = pending().command;
    await bindings[IDS.retry]!({ operationId: 'original' });
    const reopened = createProjectVersionCommandBindings({
      client: api,
      applicationId: 'B',
      withProjectReplacement: guard,
    });
    await reopened[IDS.retry]!({ operationId: 'original' });
    expect(guard).toHaveBeenCalledTimes(1);
    expect(pending().command).toEqual(original);
    expect(vi.mocked(api.request).mock.calls.map(([path]) => path)).toEqual([
      '/app/version/B/restores',
      '/app/version/B/operations',
      '/app/version/B/operations/original/retries',
      '/app/version/B/operations',
      '/app/version/B/operations/original/retries',
    ]);
  });

  it('marks the original unchanged restore receipt and retries Git without a second replacement or generation read', async () => {
    const api = client();
    const receipt = {
      state: 'NEEDS_REVIEW',
      operationType: 'RESTORE',
      phase: 'DB_APPLIED',
      dbApplied: true,
      changed: false,
      generation: '2',
      appliedGeneration: '2',
      appliedRevision: '7',
      expectedGeneration: '2',
      expectedRevision: '7',
      operationId: 'original',
      canRetry: true,
      result: { changed: false, appliedGeneration: '2', appliedRevision: '7' },
    };
    vi.mocked(api.request).mockResolvedValue(receipt);
    const guard = vi.fn(async (_generation: string, action: () => Promise<unknown>) => action());
    const bindings = createProjectVersionCommandBindings({
      client: api,
      applicationId: 'B',
      withProjectReplacement: guard,
    });
    await bindings[IDS.restore]!({ plan });
    expect(pending().workspaceReplacedGeneration).toBe('2');
    const original = pending().command;
    await bindings[IDS.retry]!({ operationId: 'original' });
    await bindings[IDS.retry]!({ operationId: 'original' });
    expect(guard).toHaveBeenCalledTimes(1);
    expect(pending().command).toEqual(original);
    expect(vi.mocked(api.request).mock.calls.map(([path]) => path)).toEqual([
      '/app/version/B/restores',
      '/app/version/B/operations',
      '/app/version/B/operations/original/retries',
      '/app/version/B/operations',
      '/app/version/B/operations/original/retries',
    ]);
    vi.mocked(api.request).mockResolvedValue({
      ...receipt,
      state: 'SUCCEEDED',
      phase: 'COMPLETED',
      canRetry: false,
    });
    await bindings[IDS.dismiss]!();
    expect(localStorage.length).toBe(0);
    expect(guard).toHaveBeenCalledTimes(1);
  });

  it.each([
    ['missing false', { changed: undefined }],
    ['string false', { changed: 'false' }],
    ['wrong revision', { appliedRevision: '8' }],
    ['wrong generation', { appliedGeneration: '3' }],
    ['unknown result', { state: 'UNKNOWN' }],
    ['wrong operation', { operationType: 'IMPORT' }],
  ])(
    'keeps %s restore evidence unmarked and preserves the original intent',
    async (_case, overrides) => {
      const api = client();
      vi.mocked(api.request).mockResolvedValue({
        state: 'NEEDS_REVIEW',
        operationType: 'RESTORE',
        phase: 'DB_APPLIED',
        dbApplied: true,
        changed: false,
        generation: '2',
        appliedGeneration: '2',
        appliedRevision: '7',
        expectedGeneration: '2',
        expectedRevision: '7',
        operationId: 'original',
        ...(overrides as object),
      });
      const bindings = createProjectVersionCommandBindings({
        client: api,
        applicationId: 'B',
        withProjectReplacement: async (_generation, action) => action(),
      });
      await expect(bindings[IDS.restore]!({ plan })).rejects.toThrow('代数无效');
      expect(pending().command.expectedGeneration).toBe('2');
      expect(pending().workspaceReplacedGeneration).toBeUndefined();
      expect(api.request).toHaveBeenCalledTimes(1);
    },
  );

  it('keeps a committed restore tracked while Git-only retries do not require an obsolete editor generation', async () => {
    const api = client();
    vi.mocked(api.request).mockRejectedValueOnce(new Error('timeout'));
    const guard = vi.fn(async (_generation: string, action: () => Promise<unknown>) => action());
    const bindings = createProjectVersionCommandBindings({
      client: api,
      applicationId: 'B',
      withProjectReplacement: guard,
      reloadWorkspace: async (beforeReload) => {
        await beforeReload();
      },
    });
    await expect(bindings[IDS.restore]!({ plan })).rejects.toThrow('timeout');
    const original = pending().command;
    const receipt = {
      operationType: 'RESTORE',
      phase: 'DB_APPLIED',
      state: 'NEEDS_REVIEW',
      canRetry: true,
      dbApplied: true,
      generation: '3',
      operationId: 'original',
    };
    vi.mocked(api.request).mockResolvedValue(receipt);
    expect(await bindings[IDS.recover]!()).toEqual(receipt);
    expect(guard).toHaveBeenCalledTimes(1);
    guard.mockImplementation(async () => {
      throw new Error('旧工作区已冻结');
    });
    await expect(bindings[IDS.retry]!({ operationId: 'original' })).resolves.toMatchObject(receipt);
    expect(pending().command).toEqual(original);
    expect(pending().workspaceReplacedGeneration).toBeUndefined();
    expect(
      vi.mocked(api.request).mock.calls.filter(([path]) => path.endsWith('/retries')),
    ).toHaveLength(1);
    vi.mocked(api.request).mockResolvedValue({ ...receipt, state: 'SUCCEEDED', canRetry: false });
    await bindings[IDS.finishAndReload]!();
    expect(localStorage.getItem(pendingStorageKey)).toBeNull();
    expect(guard).toHaveBeenCalledTimes(1);
  });
});
