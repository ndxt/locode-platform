/** @vitest-environment jsdom */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { PROJECT_VERSION_COMMANDS as IDS } from '@shenbi/editor-plugin-app-settings';
import { LocodeApiClient } from './client';
import { createProjectVersionCommandBindings } from './project-version-bindings';

describe('version host commands', () => {
  const plan = {
    planId: '0000000000000000000001',
    fingerprint: 'a'.repeat(64),
    expectedRevision: '7',
    expectedGeneration: '2',
    expectedHead: null,
    configRevision: '1',
    canExecute: true,
  };
  beforeEach(() => localStorage.clear());
  const pending = () => JSON.parse(localStorage.getItem('locode:project-version:B')!);
  const client = () => {
    const value = new LocodeApiClient();
    vi.spyOn(value, 'request').mockResolvedValue({ state: 'SUCCEEDED', operationId: 'original' });
    return value;
  };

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
      expect(path).toBe('/app/version/B/imports');
      return { state: 'SUCCEEDED' };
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
    expect(localStorage.getItem('locode:project-version:B')).not.toBeNull();
    vi.mocked(api.request).mockResolvedValue({
      state: 'FAILED',
      operationId: 'original',
      dbApplied: false,
    });
    await bindings[IDS.dismiss]!({ acknowledgedFailure: true, operationId: 'original' });
    expect(localStorage.getItem('locode:project-version:B')).toBeNull();
    expect(
      vi
        .mocked(api.request)
        .mock.calls.slice(1)
        .every(([path, options]) => path.endsWith('/operations') && !options?.method),
    ).toBe(true);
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
    expect(await bindings[IDS.targetOptions]!()).toEqual({
      generation: '4',
      projectRevision: '9',
      directories: [{ id: 'target-dir', name: '已有功能' }],
      resources: [{ kind: 'module', id: 'module-b', name: '目标模块' }],
    });
  });
});
