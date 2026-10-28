import { describe, expect, it, vi } from 'vitest';
import type {
  PluginBackendService,
  PluginFileSystemService,
  PluginFSTreeNode,
} from '@shenbi/editor-plugin-api';
import { OntologySessionStore } from './session-store';
import {
  createOntologyValidationProvider,
  diagnosticOwners,
  OntologyValidationController,
  type OntologyValidationState,
} from './validation-report';

const content = {
  $schema: 'locode.business-ontology/v1',
  ontologyId: 'orders',
  displayName: 'Orders',
  scope: { applicationId: 'app', moduleId: 'module', topUnit: 'tenant' },
  version: { number: 1, state: 'draft', baseVersion: 0 },
  objects: [],
};
const file = { id: 'file', type: 'ontology', name: '模型' };
const nativeFile: PluginFSTreeNode = {
  id: 'file',
  type: 'file',
  fileType: 'ontology',
  name: '模型',
  path: '/model.ontology.json',
  remoteModuleId: 'module',
};
function setup() {
  const backend: PluginBackendService = {
    applicationId: 'app',
    topUnit: 'tenant',
    userCode: 'user',
    captureProjectGeneration: () => '7',
    request: vi.fn(),
  };
  const nodes: PluginFSTreeNode[] = [];
  const filesystem: PluginFileSystemService = {
    listTree: vi.fn(async () => [nativeFile, ...nodes]),
    readFile: vi.fn(async () => ({})),
    createFile: vi.fn(),
    writeFile: vi.fn(),
    deleteFile: vi.fn(),
  };
  const controller = new OntologyValidationController();
  controller.configure({ file, content, backend, filesystem });
  return { controller, backend, filesystem, nodes };
}

describe('local ontology validation report', () => {
  it('checks the current raw overlay with shared rules and makes no validation/network or save call', async () => {
    const { controller, backend, filesystem } = setup();
    const raw = JSON.stringify({ ...content, displayName: '未保存修改' });
    controller.configure({ file, content: raw, backend, filesystem });
    const first = controller.check();
    expect(controller.check()).toBe(first);
    const report = await first;
    expect(report?.definition.displayName).toBe('未保存修改');
    expect(report?.diagnostics).toEqual([]);
    expect(controller.getSnapshot()).toMatchObject({
      status: 'complete',
      artifactStatus: 'unchecked',
    });
    await controller.check();
    expect(filesystem.listTree).toHaveBeenCalledTimes(2);
    expect(filesystem.readFile).not.toHaveBeenCalled();
    expect(filesystem.writeFile).not.toHaveBeenCalled();
    expect(backend.request).not.toHaveBeenCalled();
  });
  it('checks invalid raw JSON directly, without reading an old saved body or initializing the backend', async () => {
    const { controller, backend, filesystem } = setup();
    backend.captureProjectGeneration = () => {
      throw Object.assign(new Error('not ready'), { code: 'PROJECT_GENERATION_REQUIRED' });
    };
    controller.configure({ file, content: '{broken', backend, filesystem });
    await controller.check();
    expect(controller.getSnapshot().status).toBe('complete');
    expect(controller.getSnapshot().report?.diagnostics).toEqual(
      expect.arrayContaining([expect.objectContaining({ code: 'ONT-SCH-101', fileId: 'file' })]),
    );
    expect(filesystem.listTree).not.toHaveBeenCalled();
    expect(filesystem.readFile).not.toHaveBeenCalled();
    expect(backend.request).not.toHaveBeenCalled();
  });
  it('checks pure requirements without an implementation association or backend connection', async () => {
    const { controller, filesystem } = setup();
    controller.configure({ file, content, filesystem });
    await controller.check();
    expect(controller.getSnapshot().report?.diagnostics).toEqual([]);
    expect(controller.getSnapshot().status).toBe('complete');
  });
  it('never reads an API body during an ordinary document check; explicit verification reuses the VFS', async () => {
    const { controller, backend, filesystem, nodes } = setup();
    nodes.push({
      id: 'api-file',
      remoteId: 'api-runtime',
      type: 'file',
      fileType: 'api',
      path: '/create.api.json',
      name: 'Create',
      remoteContentRevision: '4',
      syncStatus: 'clean',
      contentCached: true,
    });
    const tracking = {
      ...content,
      actions: [
        {
          id: 'create',
          displayName: 'Create',
          kind: 'command',
          target: 'missing',
          implementation: { kind: 'dde-api', optApiId: 'api-runtime', nodeId: 'not-there' },
        },
      ],
    };
    controller.configure({ file, content: tracking, backend, filesystem });
    vi.mocked(filesystem.readFile).mockResolvedValue({ nodes: [{ id: 'start' }], params: [] });
    await controller.check();
    expect(filesystem.readFile).not.toHaveBeenCalled();
    await controller.checkArtifacts();
    expect(filesystem.readFile).toHaveBeenCalledExactlyOnceWith('api-file');
    expect(controller.getSnapshot().artifactStatus).toBe('complete');
    expect(controller.getSnapshot().report?.diagnostics).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          code: 'ONT-IMPL-408',
          localPath: '$.actions[0].implementation.nodeId',
        }),
      ]),
    );
    expect(backend.request).not.toHaveBeenCalled();
    expect(tracking.actions[0]?.implementation.nodeId).toBe('not-there');
  });
  it('preserves pending associations and does not claim a missing visible option proves deletion', async () => {
    const { controller, backend, filesystem } = setup();
    controller.configure({
      file,
      backend,
      filesystem,
      content: { ...content, projections: [{ kind: 'api', optApiId: 'unseen' }] },
    });
    await controller.checkArtifacts();
    const diagnostic = controller
      .getSnapshot()
      .report?.diagnostics.find((item) => item.code === 'ONT-REF-201');
    expect(diagnostic).toMatchObject({
      severity: 'warning',
      source: { verification: 'unverified' },
    });
    expect(diagnostic?.message).toContain('不表示工件不存在');
    expect(filesystem.readFile).not.toHaveBeenCalled();
  });
  it('retains the last report on an incomplete workspace read without retry loops or false clean success', async () => {
    const { controller, backend, filesystem } = setup();
    await controller.check();
    vi.mocked(filesystem.listTree!).mockRejectedValueOnce(new Error('workspace unavailable'));
    controller.configure({
      file,
      content: { ...content, displayName: '修改' },
      backend,
      filesystem,
    });
    await controller.check();
    expect(controller.getSnapshot()).toMatchObject({
      status: 'failed',
      error: { message: 'workspace unavailable' },
    });
    expect(controller.getSnapshot().report?.definition.displayName).toBe('Orders');
    const calls = vi.mocked(filesystem.listTree!).mock.calls.length;
    await controller.check();
    expect(filesystem.listTree).toHaveBeenCalledTimes(calls);
    expect(backend.request).not.toHaveBeenCalled();
  });
  it('discards a slow old source read when the current editor text changes', async () => {
    const { controller, backend, filesystem } = setup();
    let finish!: (value: PluginFSTreeNode[]) => void;
    vi.mocked(filesystem.listTree!).mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          finish = resolve;
        }),
    );
    const old = controller.check();
    await Promise.resolve();
    controller.configure({ file, content: { ...content, displayName: '新' }, backend, filesystem });
    await controller.check();
    finish([nativeFile]);
    await old;
    expect(controller.getSnapshot().report?.definition.displayName).toBe('新');
  });
  it('invalidates local reports through existing workspace notifications and disconnects on disposal', async () => {
    const { controller, backend, filesystem, nodes } = setup();
    let changed!: () => void;
    const unsubscribe = vi.fn();
    filesystem.subscribe = (listener) => {
      changed = listener;
      return unsubscribe;
    };
    controller.configure({ file, content, backend, filesystem: { ...filesystem } });
    await controller.check();
    nodes.push({
      id: 'new-group',
      type: 'file',
      fileType: 'ontology',
      path: '/new',
      name: 'Group',
    });
    changed();
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(controller.getSnapshot().status).toBe('stale');
    controller.dispose();
    expect(unsubscribe).toHaveBeenCalledOnce();
  });
  it('does not reload ontology bodies for unrelated API cache or synchronization events', async () => {
    const { controller, backend, filesystem, nodes } = setup();
    let changed!: () => void;
    const fs = {
      ...filesystem,
      subscribe: (listener: () => void) => {
        changed = listener;
        return () => {};
      },
    };
    controller.configure({ file, content, backend, filesystem: fs });
    await controller.check();
    const report = controller.getSnapshot().report;
    nodes.push({
      id: 'api',
      type: 'file',
      fileType: 'api',
      path: '/api',
      name: 'API',
      remoteContentRevision: '2',
    });
    changed();
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(controller.getSnapshot().report).toBe(report);
    expect(controller.getSnapshot().status).toBe('complete');
    expect(filesystem.readFile).not.toHaveBeenCalled();
    expect(backend.request).not.toHaveBeenCalled();
  });
  it('drains notifications received while an older workspace inventory read is pending', async () => {
    const { controller, backend, filesystem, nodes } = setup();
    let changed!: () => void;
    controller.configure({
      file,
      content,
      backend,
      filesystem: {
        ...filesystem,
        subscribe: (listener) => {
          changed = listener;
          return () => {};
        },
      },
    });
    await controller.check();
    let finish!: (value: PluginFSTreeNode[]) => void;
    vi.mocked(filesystem.listTree!).mockImplementationOnce(
      () => new Promise((resolve) => (finish = resolve)),
    );
    changed();
    await Promise.resolve();
    nodes.push({
      id: 'group',
      type: 'file',
      fileType: 'ontology',
      remoteModuleId: 'module',
      path: '/group',
      name: 'Group',
    });
    changed();
    finish([nativeFile]);
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(controller.getSnapshot().status).toBe('stale');
    expect(filesystem.listTree).toHaveBeenCalledTimes(4);
    expect(filesystem.readFile).not.toHaveBeenCalled();
    expect(backend.request).not.toHaveBeenCalled();
  });
  it('rechecks notifications arriving after the final inventory snapshot during a body check', async () => {
    const { controller, backend, filesystem, nodes } = setup();
    let changed!: () => void;
    controller.configure({
      file,
      content,
      backend,
      filesystem: {
        ...filesystem,
        subscribe: (listener) => {
          changed = listener;
          return () => {};
        },
      },
    });
    let finish!: (value: PluginFSTreeNode[]) => void;
    vi.mocked(filesystem.listTree!)
      .mockResolvedValueOnce([nativeFile])
      .mockImplementationOnce(() => new Promise((resolve) => (finish = resolve)));
    const checked = controller.check();
    await vi.waitFor(() => expect(finish).toBeTypeOf('function'));
    nodes.push({
      id: 'group',
      type: 'file',
      fileType: 'ontology',
      remoteModuleId: 'module',
      path: '/group',
      name: 'Group',
    });
    changed();
    finish([nativeFile]);
    await checked;
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(controller.getSnapshot().status).toBe('stale');
    expect(filesystem.readFile).not.toHaveBeenCalled();
    expect(backend.request).not.toHaveBeenCalled();
  });
  it('does not keep an artifact report current when its final inventory read misses a queued change', async () => {
    const { controller, backend, filesystem, nodes } = setup();
    nodes.push({
      id: 'api',
      remoteId: 'api-runtime',
      type: 'file',
      fileType: 'api',
      path: '/api',
      name: 'API',
      remoteContentRevision: '1',
      syncStatus: 'clean',
    });
    let changed!: () => void;
    controller.configure({
      file,
      content: { ...content, projections: [{ kind: 'api', optApiId: 'api-runtime' }] },
      backend,
      filesystem: {
        ...filesystem,
        subscribe: (listener) => {
          changed = listener;
          return () => {};
        },
      },
    });
    let finish!: (value: PluginFSTreeNode[]) => void;
    vi.mocked(filesystem.listTree!)
      .mockResolvedValueOnce([nativeFile, ...nodes])
      .mockResolvedValueOnce([nativeFile, ...nodes])
      .mockResolvedValueOnce([nativeFile, ...nodes])
      .mockImplementationOnce(() => new Promise((resolve) => (finish = resolve)));
    const checked = controller.checkArtifacts();
    await vi.waitFor(() => expect(finish).toBeTypeOf('function'));
    const oldTree = [nativeFile, ...nodes].map((node) => ({ ...node }));
    nodes[0] = { ...nodes[0]!, remoteContentRevision: '2' };
    changed();
    finish(oldTree);
    await checked;
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(controller.getSnapshot()).toMatchObject({ status: 'complete', artifactStatus: 'stale' });
    expect(filesystem.readFile).toHaveBeenCalledExactlyOnceWith('api');
    expect(backend.request).not.toHaveBeenCalled();
  });
  it('invalidates the same body on a known host save without remote work', async () => {
    const store = new OntologySessionStore();
    const { backend, filesystem } = setup();
    const provider = createOntologyValidationProvider(store);
    const input = { file, content, pluginContext: { backend, filesystem }, refreshVersion: '0:1' };
    await provider.provide(input);
    await provider.provide(input);
    expect(filesystem.listTree).toHaveBeenCalledTimes(2);
    await provider.provide({ ...input, refreshVersion: '1:1' });
    expect(filesystem.listTree).toHaveBeenCalledTimes(4);
    expect(backend.request).not.toHaveBeenCalled();
  });
  it('treats declared tenant as auxiliary JSON and keeps native workspace access', async () => {
    const { controller, backend, filesystem } = setup();
    controller.configure({
      file,
      content: { ...content, scope: { ...content.scope, topUnit: 'other' } },
      backend,
      filesystem,
    });
    await controller.check();
    expect(controller.getSnapshot().status).toBe('complete');
    expect(filesystem.listTree).toHaveBeenCalled();
    expect(controller.getSnapshot().report?.definition.scope).toEqual({
      ...content.scope,
      topUnit: 'other',
    });
  });
  it('clears report ownership on an identity change and disposes closed sessions', async () => {
    const open = new Set(['file']);
    const store = new OntologySessionStore(() => open);
    const { backend, filesystem } = setup();
    const controller = store.validation('file');
    controller.configure({ file, content, backend, filesystem });
    await controller.check();
    controller.configure({ file, content, backend: { ...backend, userCode: 'other' }, filesystem });
    expect(controller.getSnapshot().report).toBeUndefined();
    open.clear();
    store.retainOpenFiles();
    expect(store.validation('file')).not.toBe(controller);
  });
  it('keeps explicit ownership and levels when projecting local diagnostics into host file badges', async () => {
    const store = new OntologySessionStore();
    const { backend, filesystem } = setup();
    const provider = createOntologyValidationProvider(store);
    const diagnostics = await provider.provide({
      file,
      content: '{broken',
      pluginContext: { backend, filesystem },
    });
    expect(diagnostics[0]).toMatchObject({
      code: 'ONT-SCH-101',
      level: 'error',
      messageKey: 'validation.reportText',
      params: { text: expect.any(String) },
      target: { path: expect.any(String) },
    });
    expect(
      diagnosticOwners(
        {
          severity: 'error',
          code: 'duplicate',
          path: '$',
          message: '',
          fileId: 'other',
          related: [{ kind: 'ontology-file', id: 'file' }],
        },
        [
          { fileId: 'file', name: '当前', group: '', definition: content },
          { fileId: 'other', name: '分组', group: 'g', definition: content },
        ],
      ),
    ).toBe('分组 / 当前');
  });

  it('reads current report state without starting checks, artifact reads or writes', async () => {
    const { controller, backend, filesystem } = setup();
    const provider = createOntologyValidationProvider({
      validation: () => controller,
      subscribeValidation: () => () => {},
    });
    const context = { file };
    const check = vi.spyOn(controller, 'check');
    const artifacts = vi.spyOn(controller, 'checkArtifacts');
    const initial = provider.readReport!(context);
    expect(initial).toMatchObject({
      status: 'incomplete',
      issues: [],
      details: { bodyStatus: 'unchecked', artifactStatus: 'unchecked' },
    });
    expect(provider.readReport!(context).revision).toBe(initial.revision);
    const pending = controller.check();
    await Promise.resolve();
    expect(provider.readReport!(context).status).toBe('checking');
    await pending;
    const checked = provider.readReport!(context);
    expect(checked).toMatchObject({
      status: 'incomplete',
      details: { bodyStatus: 'complete', artifactStatus: 'unchecked' },
    });
    expect(checked.revision).not.toBe(initial.revision);
    await controller.checkArtifacts();
    expect(provider.readReport!(context).status).toBe('ready');
    check.mockClear();
    artifacts.mockClear();
    vi.mocked(filesystem.listTree!).mockClear();
    vi.mocked(filesystem.readFile).mockClear();
    const snapshot = controller.getSnapshot();
    const ready = provider.readReport!(context);
    expect(provider.readReport!(context).revision).toBe(ready.revision);
    expect(controller.getSnapshot()).toBe(snapshot);
    expect(check).not.toHaveBeenCalled();
    expect(artifacts).not.toHaveBeenCalled();
    expect(filesystem.listTree).not.toHaveBeenCalled();
    expect(filesystem.readFile).not.toHaveBeenCalled();
    expect(filesystem.writeFile).not.toHaveBeenCalled();
    expect(backend.request).not.toHaveBeenCalled();
    controller.invalidate();
    expect(provider.readReport!(context)).toMatchObject({
      status: 'stale',
      details: { bodyStatus: 'stale', artifactStatus: 'stale' },
    });
  });

  it('retains a failed report and exposes all module diagnostics with original ownership and levels', async () => {
    const { controller } = setup();
    await controller.check();
    const state = controller.getSnapshot();
    const native: OntologyValidationState = {
      ...state,
      status: 'failed',
      artifactStatus: 'complete',
      error: new Error('source unavailable'),
      report: {
        ...state.report!,
        diagnostics: [
          {
            severity: 'error',
            code: 'error',
            message: '本地字段',
            path: '$.objects[0]',
            localPath: '$.objects[0].id',
            fileId: 'file',
          },
          {
            severity: 'warning',
            code: 'warning',
            message: '其他文件字段',
            path: '$.objects[1]',
            localPath: '$.objects[0].id',
            fileId: 'group',
            source: { details: ['对象字段结构原因', '保留未知实现关联'] },
            related: [{ kind: 'ontology-file', id: 'file', localPath: '$.objects[1].id' }],
          },
          { severity: 'info', code: 'info', message: '模块提示', path: '$' },
        ],
      },
    };
    vi.spyOn(controller, 'getSnapshot').mockReturnValue(native);
    const provider = createOntologyValidationProvider({
      validation: () => controller,
      subscribeValidation: () => () => {},
    });
    const result = provider.readReport!({ file: { ...file, path: '/orders.ontology.json' } });
    expect(result.status).toBe('failed');
    expect(result.issues.map((item) => [item.level, item.code, item.origin?.fileId])).toEqual([
      ['error', 'error', 'file'],
      ['warning', 'warning', 'group'],
      ['info', 'info', undefined],
    ]);
    expect(result.issues[0]).toMatchObject({
      target: { path: '$.objects[0].id' },
      origin: { path: '/orders.ontology.json' },
    });
    expect(result.issues[1]?.origin?.path).toBeUndefined();
    expect(result.issues[1]).toMatchObject({
      message: '其他文件字段',
      details: ['对象字段结构原因', '保留未知实现关联'],
      related: [{ kind: 'ontology-file', id: 'file', localPath: '$.objects[1].id' }],
    });
    expect(result.details).toMatchObject({
      bodyStatus: 'failed',
      artifactStatus: 'complete',
      error: 'source unavailable',
      rulesVersion: native.report!.rulesVersion,
      generation: '7',
      scope: content.scope,
      sourceCount: 1,
      hasInputHash: true,
    });
    expect(result.details).not.toHaveProperty('inputHash');
    expect(result.details).not.toHaveProperty('definition');
    expect(result.details).not.toHaveProperty('sources');
    expect(result.details).not.toHaveProperty('diagnostics');
    expect(native.report!.diagnostics).toHaveLength(3);
  });

  it.each([
    ['unchecked', 'incomplete'],
    ['checking', 'checking'],
    ['failed', 'failed'],
    ['stale', 'stale'],
    ['complete', 'ready'],
  ] as const)(
    'preserves artifact %s independently from a complete body check',
    async (artifactStatus, status) => {
      const { controller } = setup();
      await controller.check();
      const state = controller.getSnapshot();
      vi.spyOn(controller, 'getSnapshot').mockReturnValue({ ...state, artifactStatus });
      const provider = createOntologyValidationProvider({
        validation: () => controller,
        subscribeValidation: () => () => {},
      });
      expect(provider.readReport!({ file })).toMatchObject({
        status,
        details: { bodyStatus: 'complete', artifactStatus },
      });
    },
  );
});
