import React from 'react';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import type { PluginBackendService } from '@shenbi/editor-plugin-api';
import { ModelReview } from './ModelReview';
import { OntologyValidationController, type OntologyValidationReport } from './validation-report';

const shared = vi.hoisted(() => ({ result: undefined as unknown }));
vi.mock('@shenbi/schema/ontology', async (original) => ({
  ...(await original<object>()),
  validateOntologySources: vi.fn(() => {
    if (shared.result instanceof Error) throw shared.result;
    return shared.result;
  }),
}));

const content = {
  $schema: 'locode.business-ontology/v1',
  ontologyId: 'orders',
  scope: { applicationId: 'app', topUnit: 'tenant', moduleId: 'sales' },
  objects: [{ id: 'order' }],
  version: { number: 2, state: 'draft', baseVersion: 1 },
};
const revisions = { '': 2, details: 1 };
const receipt = {
  reviewId: 'review',
  contentHash: 'hash',
  status: 'staged',
  draftRevisions: revisions,
};
function report(overrides: Partial<OntologyValidationReport> = {}): OntologyValidationReport {
  return {
    rulesVersion: 'tracking-1',
    inputHash: 'hash',
    generation: '7',
    draftRevisions: revisions,
    definition: content,
    diagnostics: [],
    sources: [{ fileId: 'file', name: '订单模型', group: '', definition: content }],
    ...overrides,
  };
}
function setup(
  options: {
    response?: unknown;
    content?: object | string;
    isDirty?: boolean;
    readOnly?: boolean;
    requests?: Record<string, unknown>;
    onRefresh?: () => Promise<void>;
    onReveal?: (target: string) => void;
    onRevealExternal?: (file: string, target?: string) => void;
    onConfirmInferred?: (keys: unknown) => void;
    onClearSources?: (paths: string[]) => void;
    onRemoveTransitions?: (selectors: unknown) => void;
  } = {},
) {
  shared.result = options.response ?? report();
  const values: Record<string, unknown> = {
    '/app/ontology/draft/revisions/app/sales': revisions,
    '/app/ontology/draft/stage/app/sales': receipt,
    '/app/ontology/draft/approve/app/sales': { ...receipt, status: 'approved' },
    '/app/ontology/publish/app/sales': { ontologyId: 'orders', version: 3 },
    ...options.requests,
  };
  const request = vi.fn(async (path: string) => {
    const value = values[path];
    if (value instanceof Error) throw value;
    if (value === undefined) throw new Error(`Unexpected request: ${path}`);
    return typeof value === 'function' ? value() : value;
  });
  const backend = {
    applicationId: 'app',
    topUnit: 'tenant',
    userCode: 'user',
    request,
    captureProjectGeneration: () => '7',
  } as unknown as PluginBackendService;
  const validation = new OntologyValidationController();
  const props = {
    content: options.content ?? content,
    fileId: 'file',
    isDirty: options.isDirty ?? false,
    readOnly: options.readOnly ?? false,
    backend,
    validation,
    filesystem: {
      listTree: vi.fn(async () => [
        {
          id: 'file',
          type: 'file',
          fileType: 'ontology',
          path: '/model.ontology.json',
          name: 'Model',
          remoteModuleId: 'sales',
        },
      ]),
      readFile: vi.fn(async () => ({})),
    } as never,
    onBusy: vi.fn(),
    onRefresh: options.onRefresh,
    onReveal: options.onReveal,
    onRevealExternal: options.onRevealExternal,
    onConfirmInferred: options.onConfirmInferred,
    onClearSources: options.onClearSources,
    onRemoveTransitions: options.onRemoveTransitions,
  };
  return { ...render(<ModelReview {...props} />), props, validation, backend, request, values };
}
const check = () => fireEvent.click(screen.getByRole('button', { name: '技术检查' }));
const submitButton = () => screen.getByRole('button', { name: '提交设计评审' });
async function fillReview(comment = '已核对需求') {
  fireEvent.change(await screen.findByLabelText('评审说明'), { target: { value: comment } });
  fireEvent.click(screen.getByRole('checkbox'));
}

describe('shared model report and review', () => {
  it('preserves schema source metadata and exposes grouped reasons for direct repair', async () => {
    const source = {
      type: 'OntologyJsonSchema',
      group: '',
      details: [
        '$.actions[0].implementation.kind: unsupported original kind',
        '$.actions[0].implementation.gatewayFileId: additional tracking clue',
      ],
    };
    const app = setup({
      response: report({
        diagnostics: [
          {
            severity: 'warning',
            code: 'ONT-IMPL-407',
            path: '$.actions[0].implementation',
            fileId: 'file',
            message: '实现关联待核实；不表示动作未实现，原始内容已保留。',
            source,
          },
        ],
      }),
    });
    check();
    const reason = await screen.findByText(source.details[0]!);
    const details = reason.closest('details')!;
    expect(details.open).toBe(false);
    expect(app.validation.getSnapshot().report?.diagnostics[0]?.source).toEqual(source);
    fireEvent.click(screen.getByText('详细原因'));
    expect(details.open).toBe(true);
    expect(screen.getByText(source.details[1]!)).toBeDefined();
    expect(screen.getAllByText(/实现关联待核实/)).toHaveLength(1);
  });

  it('keeps both cross-object identities and preservation guidance visible and passes the full diagnostic to Locate', async () => {
    const definition = {
      ...content,
      objects: [
        { id: 'approvalRecord', displayName: '审批记录' },
        { id: 'leaveApplication', displayName: '请假申请' },
      ],
      actions: [
        {
          id: 'recordApproval',
          target: 'approvalRecord',
          security: { policy: 'approverExecute' },
        },
      ],
      policies: [{ id: 'approverExecute', object: 'leaveApplication' }],
    };
    const diagnostic = {
      severity: 'warning' as const,
      code: 'ONT-SEM-109',
      path: 'actions[0].security.policy',
      fileId: 'file',
      message:
        '动作“记录审批留痕（recordApproval）”关联对象“审批记录（approvalRecord）”；权限策略“approverExecute”关联对象“请假申请（leaveApplication）”。合理的跨对象关联可以保留；请核对实际权限检查所依据的对象。模型声明不授予访问或执行权限。',
      source: { details: ['通过所属申请核验审批权限，再写入审批记录。'] },
    };
    const onReveal = vi.fn();
    setup({
      content: definition,
      response: report({
        definition,
        diagnostics: [diagnostic],
        sources: [{ fileId: 'file', name: '审批模型', group: '', definition }],
      }),
      onReveal,
    });
    check();
    const identity = await screen.findByText(/审批记录（approvalRecord）/);
    expect(identity.textContent).toContain(diagnostic.message);
    fireEvent.click(screen.getByRole('button', { name: '定位' }));
    expect(onReveal).toHaveBeenCalledExactlyOnceWith('actions:0', diagnostic);
  });

  it('checks unsaved raw edits without saving, syncing or making extra reads', async () => {
    const raw = JSON.stringify({ ...content, displayName: '未保存' }, null, 2);
    const app = setup({ content: raw, isDirty: true });
    expect(app.request).not.toHaveBeenCalled();
    check();
    await screen.findByText(/此修订没有诊断/);
    expect(app.request).not.toHaveBeenCalled();
    expect(app.validation.getSnapshot().report?.sources[0]?.definition).toBeDefined();
    expect(submitButton().matches(':disabled')).toBe(true);
    expect(screen.getByText('当前文件编辑内容 + 其他本体文件已保存内容')).toBeTruthy();
  });
  it('filters the validation report and retains diagnostics when a later check fails', async () => {
    const own = {
      severity: 'warning' as const,
      code: 'ONT-BIND-120',
      path: 'objects.order',
      localPath: 'objects[0]',
      fileId: 'file',
      message: '需求内容已变化',
    };
    const external = { ...own, fileId: 'other', message: '分组需求已变化' };
    const app = setup({ response: report({ diagnostics: [own, external] }) });
    check();
    await screen.findByText(/需求内容已变化/);
    expect(screen.queryByText(/分组需求已变化/)).toBeNull();
    expect(screen.getAllByText(/ONT-BIND-120/)).toHaveLength(1);
    fireEvent.change(screen.getByLabelText('检查范围'), { target: { value: 'module' } });
    expect(screen.getByText(/分组需求已变化/)).toBeTruthy();
    expect(screen.getByText('当前文件 1 条 / 模块 2 条')).toBeTruthy();
    shared.result = new Error('工作区正文不可读');
    check();
    await screen.findAllByRole('alert');
    expect(screen.getByText('检查失败，旧结果已过期')).toBeTruthy();
    expect(screen.queryByText(/此修订没有诊断/)).toBeNull();
    expect(screen.getByText(/分组需求已变化/)).toBeTruthy();
    expect(submitButton().matches(':disabled')).toBe(true);
  });
  it('stages and confirms a real saved review using its checked generation', async () => {
    const app = setup();
    check();
    await fillReview('  已核对  ');
    fireEvent.click(submitButton());
    await screen.findByText(/评审已确认：/);
    expect(app.request).toHaveBeenNthCalledWith(2, '/app/ontology/draft/stage/app/sales', {
      method: 'POST',
      headers: { 'X-Project-Generation': '7' },
      body: { expectedRevisions: revisions, expectedDefinition: content },
    });
    expect(app.request).toHaveBeenLastCalledWith('/app/ontology/draft/approve/app/sales', {
      method: 'POST',
      headers: { 'X-Project-Generation': '7' },
      body: { reviewId: 'review', contentHash: 'hash', comment: '已核对' },
    });
  });
  it('blocks a new review task when the known generation changed since the report', async () => {
    const app = setup();
    check();
    await fillReview();
    app.backend.captureProjectGeneration = () => '8';
    fireEvent.click(submitButton());
    expect((await screen.findByRole('alert')).textContent).toContain('项目版本已变化');
    expect(app.request.mock.calls.some(([path]) => path.includes('/stage/'))).toBe(false);
  });
  it('resumes a saved stage without issuing a second staging request', async () => {
    const app = setup({
      response: report({ definition: { ...content, 'x-design-review': receipt } }),
    });
    check();
    await fillReview();
    fireEvent.click(submitButton());
    await screen.findByText(/评审已确认：/);
    expect(app.request.mock.calls.some(([path]) => path.includes('/stage/'))).toBe(false);
  });
  it.each([new Error('请求中断'), { ...receipt, status: 'approved', contentHash: 'wrong' }])(
    'does not report approval for a rejected or mismatched receipt: %j',
    async (response) => {
      const app = setup({ requests: { '/app/ontology/draft/approve/app/sales': response } });
      check();
      await fillReview();
      fireEvent.click(submitButton());
      expect((await screen.findByRole('alert')).textContent).toContain('评审提交未确认');
      expect(screen.queryByText(/评审已确认：/)).toBeNull();
      expect(app.request.mock.calls.filter(([path]) => path.includes('/approve/'))).toHaveLength(1);
    },
  );
  it('requires a real comment and acknowledgement for design confirmation', async () => {
    const app = setup();
    check();
    await screen.findByLabelText('评审说明');
    expect(submitButton().matches(':disabled')).toBe(true);
    fireEvent.click(screen.getByRole('checkbox'));
    fireEvent.click(submitButton());
    expect((await screen.findByRole('alert')).textContent).toContain('请填写评审说明');
    expect(app.request.mock.calls.some(([path]) => path.includes('/stage/'))).toBe(false);
  });
  it('keeps review comments across an identity-equivalent backend reference and edits', async () => {
    const app = setup();
    check();
    await screen.findByLabelText('评审说明');
    fireEvent.change(screen.getByLabelText('评审说明'), { target: { value: '中文输入保留' } });
    app.rerender(<ModelReview {...app.props} backend={{ ...app.backend }} />);
    expect((screen.getByLabelText('评审说明') as HTMLTextAreaElement).value).toBe('中文输入保留');
    app.rerender(
      <ModelReview {...app.props} content={{ ...content, displayName: '改变' }} isDirty />,
    );
    expect((screen.getByLabelText('评审说明') as HTMLTextAreaElement).value).toBe('中文输入保留');
    expect(submitButton().matches(':disabled')).toBe(true);
    expect(screen.getByText('结果已过期，请重新检查')).toBeTruthy();
  });
  it.each([true, false])(
    'keeps advisory diagnostics visible and respects readonly=%s',
    async (readOnly) => {
      setup({
        readOnly,
        response: report({
          diagnostics: [
            {
              severity: 'error',
              code: 'ONT-REF-202',
              path: 'objects.order',
              fileId: 'file',
              message: '内部引用不存在',
            },
          ],
        }),
      });
      check();
      await screen.findByText(/内部引用不存在/);
      await fillReview();
      expect(submitButton().matches(':disabled')).toBe(readOnly);
    },
  );
  it('permits read-only diagnosis without authorizing design confirmation', async () => {
    setup({ readOnly: true });
    check();
    await screen.findByText(/此修订没有诊断/);
    expect(submitButton().matches(':disabled')).toBe(true);
  });
  it('keeps a saved-version conflict actionable through the existing version workbench', async () => {
    const conflict = Object.assign(new Error('项目已导入或恢复'), {
      code: 'PROJECT_GENERATION_CHANGED',
    });
    const app = setup({ requests: { '/app/ontology/draft/stage/app/sales': conflict } });
    const open = vi.fn(async () => {});
    app.rerender(<ModelReview {...app.props} onOpenVersionWorkbench={open} />);
    check();
    await fillReview();
    fireEvent.click(submitButton());
    await screen.findByRole('alert');
    fireEvent.click(screen.getByRole('button', { name: '打开版本与发布' }));
    await waitFor(() => expect(open).toHaveBeenCalledTimes(1));
    expect(app.backend.captureProjectGeneration?.()).toBe('7');
    expect(screen.queryByText(/评审已确认：/)).toBeNull();
  });
  it('does not create a clean report when a workspace source cannot be read', async () => {
    shared.result = undefined;
    const app = setup();
    shared.result = new Error('工作区正文不可读');
    check();
    expect((await screen.findByRole('alert')).textContent).toContain('工作区正文不可读');
    expect(screen.queryByText(/此修订没有诊断/)).toBeNull();
    expect(app.request).not.toHaveBeenCalled();
  });
  it('does not change pending inferred facts during design confirmation', async () => {
    const inferred = { ...content, provenance: { objects: { order: { status: 'inferred' } } } };
    const app = setup({ content: inferred, response: report({ definition: inferred }) });
    check();
    await fillReview();
    fireEvent.click(submitButton());
    await screen.findByText(/评审已确认：/);
    expect(inferred.provenance.objects.order.status).toBe('inferred');
    expect(app.request.mock.calls.some(([path]) => path.includes('/publish/'))).toBe(false);
  });
  it('clears only explicit local invalid source bindings using their attributed local indexes', async () => {
    const onClearSources = vi.fn();
    const local = {
      ...content,
      objects: [
        {
          id: 'order',
          properties: [{ id: 'name', source: { kind: 'table', tableId: 'missing' } }],
        },
      ],
    };
    setup({
      content: local,
      onClearSources,
      response: report({
        definition: local,
        sources: [{ fileId: 'file', name: '订单模型', group: '', definition: local }],
        diagnostics: [
          {
            severity: 'warning',
            code: 'ONT-REF-201',
            path: '$.objects[2].properties[0].source.tableId',
            localPath: '$.objects[0].properties[0].source.tableId',
            fileId: 'file',
            message: '表不存在',
          },
        ],
      }),
    });
    check();
    fireEvent.click(await screen.findByRole('button', { name: '清除失效来源绑定 (1)' }));
    expect(onClearSources).toHaveBeenCalledWith(['$.objects[0].properties[0]']);
  });
  it('retains explicit confirmation of selected inferred facts', async () => {
    const onConfirmInferred = vi.fn();
    const local = { ...content, provenance: { objects: { order: { status: 'inferred' } } } };
    setup({ content: local, onConfirmInferred, response: report({ definition: local }) });
    check();
    fireEvent.click(await screen.findByRole('button', { name: '确认推断元素 (1)' }));
    expect(onConfirmInferred).toHaveBeenCalledWith([{ category: 'objects', id: 'order' }]);
  });
  it('locates direct local paths and opens external owners without guessing across duplicate IDs', async () => {
    const onReveal = vi.fn();
    const onRevealExternal = vi.fn();
    const external = { ...content, objects: [{ id: 'same' }] };
    const local = { ...content, objects: [{ id: 'same' }, { id: 'same' }] };
    setup({
      content: local,
      onReveal,
      onRevealExternal,
      response: report({
        definition: local,
        sources: [
          { fileId: 'file', name: '订单模型', group: '', definition: local },
          { fileId: 'other', name: '另一个模型', group: 'other', definition: external },
        ],
        diagnostics: [
          {
            severity: 'error',
            code: 'ONT-SEM-001',
            path: 'objects.same',
            message: '重复 ID',
            related: [
              { kind: 'ontology-file', id: 'file', localPath: '$.objects[1].id' },
              { kind: 'ontology-file', id: 'other', localPath: '$.objects[0].id' },
            ],
          },
          {
            severity: 'warning',
            code: 'ONT-BIND-120',
            path: 'objects.same',
            fileId: 'other',
            localPath: '$.objects[0]',
            message: '外部需求变化',
          },
        ],
      }),
    });
    check();
    fireEvent.click(await screen.findByRole('button', { name: '定位' }));
    expect(onReveal).toHaveBeenCalledWith(
      'objects:1',
      expect.objectContaining({ localPath: '$.objects[1].id', code: 'ONT-SEM-001' }),
    );
    fireEvent.change(screen.getByLabelText('检查范围'), { target: { value: 'module' } });
    const locate = screen.getAllByRole('button', { name: '定位' });
    expect(locate[0]?.matches(':disabled')).toBe(true);
    fireEvent.click(locate[1]!);
    expect(onRevealExternal).toHaveBeenCalledWith(
      'other',
      'objects:0',
      expect.objectContaining({ localPath: '$.objects[0]', code: 'ONT-BIND-120' }),
    );
  });
  it('publishes after design approval without a warning acknowledgement field or request', async () => {
    const refresh = vi.fn(async () => {});
    const app = setup({
      onRefresh: refresh,
      response: report({
        diagnostics: [
          {
            severity: 'warning',
            code: 'ONT-BIND-120',
            path: 'objects.order',
            fileId: 'file',
            message: '需求待复核',
          },
        ],
      }),
    });
    check();
    await fillReview();
    fireEvent.click(submitButton());
    await screen.findByText(/评审已确认：/);
    expect(screen.queryByRole('checkbox')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: '发布新版本' }));
    await screen.findByText(/已发布 orders v3/);
    expect(app.request).toHaveBeenLastCalledWith('/app/ontology/publish/app/sales', {
      method: 'POST',
      headers: { 'X-Project-Generation': '7' },
    });
    expect(refresh).toHaveBeenCalledTimes(2);
  });
  it('can publish the saved native module without a semantic check or approval', async () => {
    const app = setup({ content: { scope: { moduleId: 'untrusted', applicationId: 'other' } } });
    fireEvent.click(screen.getByRole('button', { name: /问题与评审/ }));
    const publish = screen.getByRole('button', { name: '发布新版本' });
    await waitFor(() => expect(publish.matches(':disabled')).toBe(false));
    fireEvent.click(publish);
    await screen.findByText(/已发布 orders v3/);
    expect(app.request).toHaveBeenCalledExactlyOnceWith('/app/ontology/publish/app/sales', {
      method: 'POST',
      headers: { 'X-Project-Generation': '7' },
    });
    expect(app.validation.getSnapshot().report).toBeUndefined();
  });
  it.each([{ readOnly: true }, { isDirty: true }])(
    'keeps native publication write protection %j',
    async (options) => {
      const app = setup(options);
      fireEvent.click(screen.getByRole('button', { name: /问题与评审/ }));
      await waitFor(() =>
        expect(screen.getByRole('button', { name: '发布新版本' }).matches(':disabled')).toBe(true),
      );
      expect(app.request).not.toHaveBeenCalled();
    },
  );
});
