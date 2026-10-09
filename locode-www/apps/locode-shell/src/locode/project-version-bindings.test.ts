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
    localStorage.setItem('locode:project-version:B', original);
    const reloadWorkspace = vi.fn(async () => undefined);
    const bindings = createProjectVersionCommandBindings({
      client: api,
      applicationId: 'B',
      reloadWorkspace,
    });
    await expect(bindings[IDS.reloadWorkspace]!()).rejects.toThrow('核对原操作');
    expect(reloadWorkspace).not.toHaveBeenCalled();
    expect(api.request).not.toHaveBeenCalled();
    expect(localStorage.getItem('locode:project-version:B')).toBe(original);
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
        localStorage.setItem('locode:project-version:B', original);
        beforeReload();
        reload();
      },
    });
    await expect(bindings[IDS.reloadWorkspace]!()).rejects.toThrow('核对原操作');
    expect(reload).not.toHaveBeenCalled();
    expect(api.request).not.toHaveBeenCalled();
    expect(localStorage.getItem('locode:project-version:B')).toBe(original);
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

  it('downloads the frozen snapshot plan through the authenticated archive reader without creating an operation', async () => {
    const api = client();
    const blob = new Blob(['frozen-development'], { type: 'application/zip' });
    const readArchive = vi.spyOn(api, 'readProjectArchive').mockResolvedValue(blob);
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
      await expect(bindings[IDS.download]!({ kind: 'snapshot', id: plan.planId })).resolves.toEqual(
        { downloaded: true },
      );
      expect(readArchive).toHaveBeenCalledExactlyOnceWith(
        `/app/git/B/snapshot-plans/${plan.planId}/archive`,
      );
      expect(createObjectURL).toHaveBeenCalledExactlyOnceWith(blob);
      expect(click).toHaveBeenCalledTimes(1);
      expect(click.mock.instances[0]).toHaveProperty('download', 'project-development-preview.zip');
      expect(api.request).not.toHaveBeenCalled();
      expect(localStorage.length).toBe(0);
      vi.advanceTimersByTime(1000);
      expect(revokeObjectURL).toHaveBeenCalledExactlyOnceWith('blob:frozen-development');
    } finally {
      vi.useRealTimers();
      vi.unstubAllGlobals();
      vi.restoreAllMocks();
    }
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
      resources: [{ kind: 'module', key: { moduleId: 'module-b' }, name: '目标模块' }],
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
    const target = await bindings[IDS.targetOptions]!();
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
        { kind: 'table', key: { tableId: 'table-native' }, name: '开发数据库 / 用户表' },
      ],
    });
    const frozen = {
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
    expect(api.request).toHaveBeenLastCalledWith('/app/version/B/import-plans', {
      method: 'POST',
      body: frozen,
    });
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
    vi.mocked(api.request).mockResolvedValue({ ...receipt, changed: undefined });
    await expect(bindings[IDS.retry]!({ operationId: 'original' })).rejects.toThrow('代数无效');
    expect(pending().command).toEqual(original);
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

  it('keeps an unknown committed restore tracked when the old workspace remains frozen', async () => {
    const api = client();
    vi.mocked(api.request).mockRejectedValueOnce(new Error('timeout'));
    const guard = vi.fn(async (_generation: string, action: () => Promise<unknown>) => action());
    const bindings = createProjectVersionCommandBindings({
      client: api,
      applicationId: 'B',
      withProjectReplacement: guard,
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
    await expect(bindings[IDS.retry]!({ operationId: 'original' })).rejects.toThrow('不要再次恢复');
    expect(pending().command).toEqual(original);
    expect(pending().workspaceReplacedGeneration).toBeUndefined();
    expect(vi.mocked(api.request).mock.calls.every(([path]) => !path.endsWith('/retries'))).toBe(
      true,
    );
    vi.mocked(api.request).mockResolvedValue({ ...receipt, state: 'SUCCEEDED', canRetry: false });
    await expect(bindings[IDS.dismiss]!()).rejects.toThrow('工作区尚未完成替换');
    expect(pending().command).toEqual(original);
  });
});
