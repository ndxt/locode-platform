import { describe, expect, it, vi } from 'vitest';
import type { PluginBackendService } from '@shenbi/editor-plugin-api';
import { OntologySessionStore } from './session-store';
import {
  createOntologyValidationProvider,
  diagnosticOwners,
  OntologyValidationController,
  type OntologyValidationReport,
} from './validation-report';

const content = {
  $schema: 'locode.business-ontology/v1',
  scope: { applicationId: 'app', moduleId: 'module', topUnit: 'tenant' },
  objects: [{ id: 'order' }],
};
const file = { id: 'file', type: 'ontology', name: '模型' };
const report = (
  diagnostics: OntologyValidationReport['diagnostics'] = [],
): OntologyValidationReport => ({
  rulesVersion: 'tracking-1',
  inputHash: 'actual-input',
  generation: '7',
  draftRevisions: { '': 1 },
  definition: content,
  diagnostics,
  sources: [{ fileId: file.id, name: file.name, group: '', definition: content }],
});
function setup(response: unknown = report()) {
  const backend: PluginBackendService = {
    applicationId: 'app',
    topUnit: 'tenant',
    userCode: 'user',
    captureProjectGeneration: () => '7',
    request: vi.fn(async () => response) as PluginBackendService['request'],
  };
  const controller = new OntologyValidationController();
  controller.configure({ file, content, backend });
  return { controller, backend };
}

describe('shared ontology validation report', () => {
  it('sends the current raw document as a read-only overlay and shares concurrent checks', async () => {
    const { controller, backend } = setup();
    const raw = JSON.stringify({ ...content, displayName: '未保存修改' }, null, 2);
    controller.configure({ file, content: raw, backend });
    const first = controller.check();
    expect(controller.check()).toBe(first);
    await first;
    expect(backend.request).toHaveBeenCalledExactlyOnceWith(
      '/app/ontology/draft/validate/app/module',
      {
        method: 'POST',
        body: { fileId: 'file', content: raw, expectedGeneration: '7' },
      },
    );
    expect(controller.getSnapshot().status).toBe('complete');
    await controller.check();
    expect(backend.request).toHaveBeenCalledTimes(1);
  });
  it('retains the last module route when raw JSON becomes invalid instead of validating saved text', async () => {
    const { controller, backend } = setup(
      report([
        {
          severity: 'error',
          code: 'ONT-SCH-101',
          path: '$',
          fileId: 'file',
          localPath: '$',
          message: 'JSON 无法解析',
        },
      ]),
    );
    controller.configure({ file, content: '{broken', backend });
    await controller.check();
    expect(backend.request).toHaveBeenCalledWith(
      expect.any(String),
      expect.objectContaining({
        body: { fileId: 'file', content: '{broken', expectedGeneration: '7' },
      }),
    );
    expect(controller.getSnapshot().report?.diagnostics[0]?.code).toBe('ONT-SCH-101');
  });
  it('resolves only the current native file metadata when first opened with invalid raw JSON', async () => {
    const { controller, backend } = setup();
    // A fresh controller has never seen a valid local scope.
    const fresh = new OntologyValidationController();
    fresh.configure({ file, content: '{broken', backend });
    vi.mocked(backend.request)
      .mockResolvedValueOnce({
        applicationId: 'app',
        generation: '7',
        fileTree: { nodes: [{ id: 'file', remoteId: 'native', fileType: 'ontology' }] },
      })
      .mockResolvedValueOnce({
        items: [
          {
            status: 'ok',
            draft: {
              docId: 'native',
              docType: 'ontology',
              applicationId: 'app',
              moduleId: 'module',
              docContent: 'never used as the checked body',
            },
          },
        ],
      })
      .mockResolvedValueOnce(
        report([
          {
            severity: 'error',
            code: 'ONT-SCH-101',
            path: '$',
            fileId: 'file',
            message: 'JSON 无法解析',
          },
        ]),
      );
    await fresh.check();
    expect(backend.request).toHaveBeenNthCalledWith(2, '/app/workspace/app/contents:batch', {
      method: 'POST',
      body: [{ remoteId: 'native', fileType: 'ontology' }],
    });
    expect(backend.request).toHaveBeenLastCalledWith('/app/ontology/draft/validate/app/module', {
      method: 'POST',
      body: { fileId: 'file', content: '{broken', expectedGeneration: '7' },
    });
    expect(fresh.getSnapshot().status).toBe('complete');
    expect(controller.getSnapshot().report).toBeUndefined();
  });
  it('keeps a previous report stale on transport failure without retry loops or false empty success', async () => {
    const { controller, backend } = setup(
      report([
        {
          severity: 'warning',
          code: 'ONT-BIND-120',
          path: 'objects.order',
          fileId: 'file',
          message: '需求已变化',
        },
      ]),
    );
    await controller.check();
    vi.mocked(backend.request).mockRejectedValueOnce(new Error('网络中断'));
    controller.configure({ file, content: { ...content, displayName: '修改' }, backend });
    await controller.check();
    expect(controller.getSnapshot().status).toBe('failed');
    expect(controller.getSnapshot().report?.diagnostics).toHaveLength(1);
    expect(controller.getSnapshot().error?.message).toBe('网络中断');
    await controller.check();
    expect(backend.request).toHaveBeenCalledTimes(2);
  });
  it('does not accept the removed array response format', async () => {
    const { controller } = setup([]);
    await controller.check();
    expect(controller.getSnapshot().status).toBe('failed');
    expect(controller.getSnapshot().report).toBeUndefined();
  });
  it('discards late responses after a newer edit', async () => {
    const { controller, backend } = setup();
    let finish!: (value: unknown) => void;
    vi.mocked(backend.request).mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          finish = resolve;
        }),
    );
    const old = controller.check();
    await Promise.resolve();
    controller.configure({ file, content: { ...content, displayName: '新' }, backend });
    await controller.check();
    finish(report([{ severity: 'error', code: 'OLD', path: '$', message: '旧响应' }]));
    await old;
    expect(controller.getSnapshot().status).toBe('complete');
    expect(controller.getSnapshot().report?.diagnostics).toEqual([]);
  });
  it('rejects a generation that changed during a request without replacing the host baseline', async () => {
    const { controller, backend } = setup({ ...report(), generation: '8' });
    await controller.check();
    expect(controller.getSnapshot().status).toBe('failed');
    expect(controller.getSnapshot().error).toMatchObject({ code: 'PROJECT_GENERATION_CHANGED' });
    expect(backend.captureProjectGeneration?.()).toBe('7');
  });
  it('bootstraps an uninitialized host generation with one native snapshot before capturing the check', async () => {
    const { controller, backend } = setup();
    let initialized = false;
    backend.captureProjectGeneration = () => {
      if (!initialized)
        throw Object.assign(new Error('尚未初始化'), { code: 'PROJECT_GENERATION_REQUIRED' });
      return '7';
    };
    vi.mocked(backend.request).mockImplementation(async (path) => {
      if (path.endsWith('/snapshot')) {
        initialized = true;
        return { applicationId: 'app', generation: '7', fileTree: { nodes: [] } } as never;
      }
      return report() as never;
    });
    await controller.check();
    expect(backend.request).toHaveBeenCalledTimes(2);
    expect(backend.request).toHaveBeenNthCalledWith(1, '/app/workspace/app/snapshot');
    expect(controller.getSnapshot().status).toBe('complete');
    expect(controller.getSnapshot().stamp).toContain('|7|');
  });
  it('never refreshes or retries a rejected captured project generation', async () => {
    const { controller, backend } = setup();
    backend.captureProjectGeneration = () => {
      throw Object.assign(new Error('已替换'), { code: 'PROJECT_GENERATION_CHANGED' });
    };
    await controller.check();
    expect(backend.request).not.toHaveBeenCalled();
    expect(controller.getSnapshot().status).toBe('failed');
  });
  it('invalidates the same body on a known host refresh, without treating report notifications as new input', async () => {
    const store = new OntologySessionStore();
    const { backend } = setup();
    const provider = createOntologyValidationProvider(store);
    const input = { file, content, pluginContext: { backend }, refreshVersion: '0:1' };
    await provider.provide(input);
    await provider.provide(input);
    expect(backend.request).toHaveBeenCalledTimes(1);
    await provider.provide({ ...input, refreshVersion: '1:1' });
    expect(backend.request).toHaveBeenCalledTimes(2);
  });
  it('does not read a foreign body or perform any write', async () => {
    const { controller, backend } = setup();
    controller.configure({
      file,
      content: { ...content, scope: { ...content.scope, topUnit: 'other' } },
      backend,
    });
    await controller.check();
    expect(controller.getSnapshot().status).toBe('failed');
    expect(backend.request).not.toHaveBeenCalled();
  });
  it('clears report ownership on a connection change and disposes closed sessions', async () => {
    const open = new Set(['file']);
    const store = new OntologySessionStore(() => open);
    const { backend } = setup();
    const controller = store.validation('file');
    controller.configure({ file, content, backend });
    await controller.check();
    controller.configure({ file, content, backend: { ...backend, userCode: 'other' } });
    expect(controller.getSnapshot().report).toBeUndefined();
    open.clear();
    store.retainOpenFiles();
    expect(store.validation('file')).not.toBe(controller);
  });
  it('projects the same codes and levels into host badges, retaining stale diagnostics on failure', async () => {
    const store = new OntologySessionStore();
    const current = {
      severity: 'warning' as const,
      code: 'ONT-REF-201',
      fileId: 'file',
      localPath: 'objects[0].source',
      path: 'objects[2].source',
      message: '实现已删除',
    };
    const external = { ...current, fileId: 'other', message: '其他文件' };
    const { backend } = setup(report([current, external]));
    const provider = createOntologyValidationProvider(store);
    const input = { file, content, pluginContext: { backend } };
    const first = await provider.provide(input);
    expect(first).toHaveLength(1);
    expect(first[0]).toMatchObject({
      code: current.code,
      level: current.severity,
      message: current.message,
      schemaPath: current.localPath,
    });
    vi.mocked(backend.request).mockRejectedValueOnce(new Error('offline'));
    const controller = store.validation('file');
    controller.invalidate();
    const stale = await provider.provide(input);
    expect(stale).toEqual(first);
    expect(controller.getSnapshot().status).toBe('failed');
  });
  it('attributes a duplicate diagnostic to every explicitly related file without guessing an owner', async () => {
    const store = new OntologySessionStore();
    const duplicate = {
      severity: 'error' as const,
      code: 'ONT-SEM-001',
      path: 'objects.same',
      message: '重复 ID',
      fileId: 'other',
      related: [
        { kind: 'ontology-file', id: 'file', localPath: '$.objects[0].id' },
        { kind: 'ontology-file', id: 'other', localPath: '$.objects[3].id' },
      ],
    };
    const duplicateReport = report([duplicate]);
    duplicateReport.sources.push({
      fileId: 'other',
      name: '分组模型',
      group: 'group',
      definition: content,
    });
    expect(diagnosticOwners(duplicate, duplicateReport.sources)).toBe('分组模型 / 模型');
    const { backend } = setup(duplicateReport);
    const provider = createOntologyValidationProvider(store);
    const diagnostics = await provider.provide({ file, content, pluginContext: { backend } });
    expect(diagnostics).toHaveLength(1);
    expect(diagnostics[0]).toMatchObject({
      code: 'ONT-SEM-001',
      schemaPath: '$.objects[0].id',
      file,
    });
  });
});
