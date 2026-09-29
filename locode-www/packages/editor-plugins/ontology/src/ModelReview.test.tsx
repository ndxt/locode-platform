import React from 'react';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import type { PluginBackendService } from '@shenbi/editor-plugin-api';
import { ModelReview } from './ModelReview';

const content = {
  $schema: 'locode.business-ontology/v1',
  ontologyId: 'orders',
  scope: { applicationId: 'app', topUnit: 'tenant', moduleId: 'sales' },
  objects: [],
  version: { number: 2, state: 'draft', baseVersion: 1 },
};
const revisions = { '': 2, details: 1 };
const snapshot = {
  applicationId: 'app',
  revision: '12',
  fileTree: { nodes: [{ id: 'local-file', remoteId: 'server-doc', fileType: 'ontology' }] },
};
function backendWith(overrides: Record<string, unknown> = {}) {
  const values: Record<string, unknown> = {
    '/app/ontology/draft/revisions/app/sales': revisions,
    '/app/workspace/app/snapshot': snapshot,
    '/app/document/server-doc': content,
    '/app/ontology/draft/app/sales': { ...content, objects: [{ id: 'fromAnotherGroup' }] },
    '/app/ontology/draft/validate/app/sales': [],
    '/app/ontology/draft/stage/app/sales': {
      reviewId: 'review-1',
      status: 'staged',
      contentHash: 'checked-content',
      draftRevisions: revisions,
    },
    ...overrides,
  };
  const request = vi.fn(async (path: string) => {
    if (!(path in values)) throw new Error(`Unexpected request: ${path}`);
    const value = values[path];
    if (value instanceof Error) throw value;
    return typeof value === 'function' ? value() : value;
  });
  return { applicationId: 'app', topUnit: 'tenant', request };
}
function setup(
  backend = backendWith(),
  overrides: Partial<React.ComponentProps<typeof ModelReview>> = {},
) {
  const props = {
    content,
    fileId: 'local-file',
    isDirty: false,
    readOnly: false,
    backend: backend as PluginBackendService,
    onBusy: vi.fn(),
    ...overrides,
  };
  return { ...render(<ModelReview {...props} />), props, backend };
}
const check = () => fireEvent.click(screen.getByRole('button', { name: '校验已保存草稿' }));
const stageButton = () => screen.getByRole('button', { name: '暂存设计评审' }) as HTMLButtonElement;

describe('model review checkpoint', () => {
  const staged = {
    reviewId: 'saved-review',
    contentHash: 'saved-hash',
    status: 'staged',
    draftRevisions: revisions,
  };
  function approvalSetup(response: unknown = { ...staged, status: 'approved' }, readOnly = false) {
    const saved = { ...content, 'x-design-review': staged };
    return setup(
      backendWith({
        '/app/document/server-doc': saved,
        '/app/ontology/draft/app/sales': saved,
        '/app/ontology/draft/approve/app/sales': response,
      }),
      { content: saved, readOnly },
    );
  }
  it('requires an explicit explanation and acknowledgement and approves only the saved receipt', async () => {
    const app = approvalSetup();
    check();
    const button = await screen.findByRole('button', { name: '确认设计评审' });
    expect(button.matches(':disabled')).toBe(true);
    fireEvent.change(screen.getByLabelText('评审说明'), {
      target: { value: '  已核对需求和模型  ' },
    });
    expect(button.matches(':disabled')).toBe(true);
    fireEvent.click(screen.getByRole('checkbox'));
    fireEvent.click(button);
    await screen.findByText(/评审已确认：/);
    expect(app.backend.request).toHaveBeenLastCalledWith('/app/ontology/draft/approve/app/sales', {
      method: 'POST',
      body: { reviewId: 'saved-review', contentHash: 'saved-hash', comment: '已核对需求和模型' },
    });
    expect(app.backend.request.mock.calls.some(([path]) => path.includes('/publish'))).toBe(false);
  });
  it.each([new Error('修订已变化'), { ...staged, status: 'approved', contentHash: 'other' }])(
    'does not report approval for a failed or mismatched receipt',
    async (response) => {
      approvalSetup(response);
      check();
      await screen.findByRole('button', { name: '确认设计评审' });
      fireEvent.change(screen.getByLabelText('评审说明'), { target: { value: '已核对' } });
      fireEvent.click(screen.getByRole('checkbox'));
      fireEvent.click(screen.getByRole('button', { name: '确认设计评审' }));
      expect((await screen.findByRole('alert')).textContent).toContain('评审提交未确认');
      expect(screen.queryByText(/评审已确认：/)).toBeNull();
      expect(screen.queryByRole('button', { name: '确认设计评审' })).toBeNull();
    },
  );
  it('disables approval in readonly mode and invalidates it after a local edit', async () => {
    const app = approvalSetup(undefined, true);
    check();
    expect((await screen.findByLabelText('评审说明')).matches(':disabled')).toBe(true);
    app.rerender(<ModelReview {...app.props} isDirty />);
    expect(screen.queryByRole('button', { name: '确认设计评审' })).toBeNull();
  });
  it('asks for an explanation when the acknowledged approval has no comment', async () => {
    const app = approvalSetup();
    check();
    // The uncontrolled box is only read at submit time; an empty explanation
    // must surface explicit feedback instead of a silent no-op.
    await screen.findByRole('button', { name: '确认设计评审' });
    fireEvent.click(screen.getByRole('checkbox'));
    fireEvent.click(screen.getByRole('button', { name: '确认设计评审' }));
    expect((await screen.findByRole('alert')).textContent).toContain('请填写评审说明');
    expect(app.backend.request.mock.calls.some(([path]) => path.includes('/approve'))).toBe(false);
  });
  it('keeps the review comment when the backend reference changes with the same identity', async () => {
    const app = approvalSetup();
    check();
    const box = (await screen.findByLabelText('评审说明')) as HTMLTextAreaElement;
    fireEvent.change(box, { target: { value: '已核对需求和模型' } });
    // The host swaps the PluginContext reference on unrelated re-renders;
    // identical identity fields must not wipe the in-progress review comment.
    const sameIdentityBackend = { ...(app.backend as object) };
    app.rerender(<ModelReview {...app.props} backend={sameIdentityBackend as never} />);
    expect((screen.getByLabelText('评审说明') as HTMLTextAreaElement).value).toBe(
      '已核对需求和模型',
    );
    expect(screen.queryByRole('button', { name: '确认设计评审' })).not.toBeNull();
  });
  it.each([false, true])(
    'requires successful host refresh after staging, failure=%s',
    async (fail) => {
      const onRefresh = vi.fn(async () => {
        if (fail) throw new Error('同步失败');
      });
      setup(backendWith(), { onRefresh });
      check();
      await waitFor(() => expect(stageButton().disabled).toBe(false));
      fireEvent.click(stageButton());
      await screen.findByText(/评审已暂存/);
      fireEvent.click(screen.getByRole('button', { name: '同步远端模型' }));
      if (fail) {
        expect((await screen.findByRole('alert')).textContent).toContain('同步失败');
        expect(screen.queryByText(/评审已暂存/)).not.toBeNull();
      } else {
        await screen.findByText(/远端同步已完成/);
        expect(screen.queryByText(/评审已暂存/)).toBeNull();
      }
      expect(onRefresh).toHaveBeenCalledTimes(1);
      expect(stageButton().disabled).toBe(true);
    },
  );
  it('navigates only diagnostics that have a unique local form target', async () => {
    const saved = { ...content, objects: [{ id: 'local' }] };
    const onReveal = vi.fn();
    setup(
      backendWith({
        '/app/document/server-doc': saved,
        '/app/ontology/draft/app/sales': {
          ...saved,
          objects: [{ id: 'external' }, { id: 'local' }],
        },
        '/app/ontology/draft/validate/app/sales': [0, 1].map((index) => ({
          severity: 'warning',
          code: 'W',
          path: `objects[${index}].name`,
          message: '名称',
        })),
      }),
      { content: saved, onReveal },
    );
    check();
    const buttons = await screen.findAllByRole('button', { name: '定位' });
    fireEvent.click(buttons[0]!);
    expect(onReveal).not.toHaveBeenCalled();
    fireEvent.click(buttons[1]!);
    expect(onReveal).toHaveBeenCalledWith('objects:0');
  });
  it('resolves the remote document through workspace, checks all group revisions and stages exactly that checkpoint', async () => {
    const app = setup(
      backendWith({
        '/app/document/server-doc': {
          version: content.version,
          objects: [],
          scope: content.scope,
          ontologyId: 'orders',
          $schema: content.$schema,
        },
      }),
    );
    check();
    await waitFor(() => expect(stageButton().disabled).toBe(false));
    expect(app.backend.request.mock.calls.map((call) => call[0])).toEqual([
      '/app/ontology/draft/revisions/app/sales',
      '/app/workspace/app/snapshot',
      '/app/document/server-doc',
      '/app/ontology/draft/app/sales',
      '/app/ontology/draft/validate/app/sales',
      '/app/ontology/draft/revisions/app/sales',
      '/app/workspace/app/snapshot',
    ]);
    expect(screen.getByText(/此修订没有诊断/).textContent).toContain('仍需业务确认');
    expect(screen.getByText(/"fromAnotherGroup"/).textContent).toContain('fromAnotherGroup');
    fireEvent.click(stageButton());
    await screen.findByText(/评审已暂存/);
    expect(app.backend.request).toHaveBeenLastCalledWith('/app/ontology/draft/stage/app/sales', {
      method: 'POST',
      body: { expectedRevisions: revisions },
    });
    expect(stageButton().disabled).toBe(true);
    expect(app.props.onBusy).toHaveBeenLastCalledWith(false);
  });

  it.each([
    ['dirty', { isDirty: true }],
    ['unknown sync state', { isDirty: undefined }],
    [
      'foreign application',
      { content: { ...content, scope: { ...content.scope, applicationId: 'other' } } },
    ],
    ['foreign tenant', { content: { ...content, scope: { ...content.scope, topUnit: 'other' } } }],
  ])('does not query or stage with %s', async (_label, overrides) => {
    const app = setup(backendWith(), overrides);
    check();
    expect(app.backend.request).not.toHaveBeenCalled();
    expect(stageButton().disabled).toBe(true);
  });

  it.each([
    ['/app/document/server-doc', { ...content, objects: [{ id: 'new' }] }, '正文不一致'],
    ['/app/workspace/app/snapshot', { ...snapshot, fileTree: { nodes: [] } }, '尚未登记'],
    ['/app/ontology/draft/validate/app/sales', {}, '诊断响应格式不正确'],
    ['/app/ontology/draft/validate/app/sales', new Error('无模块权限'), '无模块权限'],
  ])('rejects mismatched or failed response from %s', async (path, value, message) => {
    setup(backendWith({ [path]: value }));
    check();
    expect((await screen.findByRole('alert')).textContent).toContain(message);
    expect(stageButton().disabled).toBe(true);
  });

  it('accepts the saved draft when the server advanced the revision metadata', async () => {
    setup(
      backendWith({
        '/app/document/server-doc': {
          ...content,
          version: { number: 3, baseVersion: 2, state: 'draft' },
        },
      }),
    );
    check();
    await screen.findByText(/此修订没有诊断/);
    expect(stageButton().disabled).toBe(false);
  });

  it('accepts the saved draft when the server stripped a stale review receipt', async () => {
    setup(backendWith({ '/app/document/server-doc': content }), {
      content: { ...content, 'x-design-review': { reviewId: 'r', status: 'staged' } },
    });
    check();
    await screen.findByText(/此修订没有诊断/);
    expect(stageButton().disabled).toBe(false);
  });

  it('rejects changed revisions and invalidates checked content after an edit', async () => {
    let reads = 0;
    const app = setup(
      backendWith({
        '/app/ontology/draft/revisions/app/sales': () =>
          ++reads === 1 ? revisions : { ...revisions, details: 2 },
      }),
    );
    check();
    expect((await screen.findByRole('alert')).textContent).toContain('校验期间模块草稿已变化');
    check();
    await waitFor(() => expect(stageButton().disabled).toBe(false));
    app.rerender(
      <ModelReview {...app.props} content={{ ...content, displayName: '本地编辑' }} isDirty />,
    );
    expect(stageButton().disabled).toBe(true);
    // The checked list survives the edit (annotated as stale) instead of being
    // wiped, so the user can keep working through the remaining diagnostics.
    expect(screen.getByText(/本地正文相对上次校验已有修改/)).toBeTruthy();
    expect(screen.getByText(/此修订没有诊断/)).toBeTruthy();
  });

  it('keeps the checked list after an edit and annotates the touched entries', async () => {
    const local = { ...content, objects: [{ id: 'order' }, { id: 'asset' }] };
    const edited = {
      ...local,
      objects: [{ id: 'order', displayName: '订单' }, { id: 'asset' }],
    };
    const pruned = { ...local, objects: [{ id: 'order', displayName: '订单' }] };
    const app = setup(
      backendWith({
        '/app/document/server-doc': local,
        '/app/ontology/draft/app/sales': local,
        '/app/ontology/draft/validate/app/sales': [
          { severity: 'warning', code: 'ONT-SEM-102', path: 'objects.order', message: '未被引用' },
          { severity: 'warning', code: 'ONT-SEM-102', path: 'objects.asset', message: '未被引用' },
        ],
      }),
      { content: local },
    );
    check();
    await screen.findByText(/共有 2 条诊断/);
    app.rerender(<ModelReview {...app.props} content={edited} isDirty />);
    // The order entry is annotated as touched; the untouched asset entry is not.
    expect(screen.getAllByText('已修改 · 待复检')).toHaveLength(1);
    expect(screen.queryByText('元素已移除')).toBeNull();
    expect(screen.getByText(/共有 2 条诊断/)).toBeTruthy();
    expect(stageButton().disabled).toBe(true);
    // Removing the element is also reflected per-entry, still without wiping the list.
    app.rerender(<ModelReview {...app.props} content={pruned} isDirty />);
    expect(screen.getByText('元素已移除')).toBeTruthy();
    expect(screen.getByText('已修改 · 待复检')).toBeTruthy();
    expect(screen.getByText(/共有 2 条诊断/)).toBeTruthy();
  });

  it('ignores late results after switching files and stops the remaining requests', async () => {
    let finish!: (value: unknown) => void;
    const pending = new Promise((resolve) => {
      finish = resolve;
    });
    const app = setup(backendWith({ '/app/ontology/draft/revisions/app/sales': () => pending }));
    check();
    app.rerender(<ModelReview {...app.props} fileId="other-file" />);
    await act(async () => {
      finish(revisions);
    });
    expect(app.backend.request).toHaveBeenCalledTimes(1);
    expect(stageButton().disabled).toBe(true);
    expect(app.props.onBusy).toHaveBeenLastCalledWith(false);
  });

  it('rejects workspace-only changes even when domain revisions stay unchanged', async () => {
    let reads = 0;
    setup(
      backendWith({
        '/app/workspace/app/snapshot': () => ({ ...snapshot, revision: String(++reads) }),
      }),
    );
    check();
    expect((await screen.findByRole('alert')).textContent).toContain('workspace 已变化');
    expect(stageButton().disabled).toBe(true);
  });

  it('keeps an uncertain stage failure from being blindly retried', async () => {
    const app = setup(
      backendWith({ '/app/ontology/draft/stage/app/sales': new Error('网络中断') }),
    );
    check();
    await waitFor(() => expect(stageButton().disabled).toBe(false));
    fireEvent.click(stageButton());
    expect((await screen.findByRole('alert')).textContent).toContain('评审提交未确认');
    expect(stageButton().disabled).toBe(true);
    expect(
      app.backend.request.mock.calls.filter((call) => call[0].includes('/stage/')),
    ).toHaveLength(1);
  });

  it.each([false, true])('shows blocking diagnostics and honors readonly=%s', async (readOnly) => {
    setup(
      backendWith({
        '/app/ontology/draft/validate/app/sales': [
          {
            severity: 'error',
            code: 'ONT-REF-001',
            path: 'links[0].to',
            message: '目标对象不存在',
          },
        ],
      }),
      { readOnly },
    );
    check();
    await screen.findByText(/目标对象不存在/);
    expect(stageButton().disabled).toBe(true);
    expect(screen.getByText('links[0].to').tagName).toBe('CODE');
  });

  it('permits read-only diagnosis but never stages it, even without errors', async () => {
    setup(backendWith(), { readOnly: true });
    check();
    await screen.findByText(/此修订没有诊断/);
    expect(stageButton().disabled).toBe(true);
  });

  it('clears broken source bindings of the current file in one batch', async () => {
    const onClearSources = vi.fn();
    const local = {
      ...content,
      objects: [
        { id: 'order', properties: [{ id: 'name', source: { kind: 'table', tableId: 'ghost' } }] },
      ],
    };
    setup(
      backendWith({
        '/app/document/server-doc': local,
        '/app/ontology/draft/app/sales': local,
        '/app/ontology/draft/validate/app/sales': [
          {
            severity: 'error',
            code: 'ONT-SEC-502',
            path: '$.objects[0].properties[0].source.tableId',
            message: '来源不存在或不在授权范围内',
          },
        ],
      }),
      {
        content: local,
        onClearSources,
        loadSources: async () => [
          { fileId: 'local-file', name: '模型', group: '', definition: local },
        ],
      },
    );
    check();
    const button = await screen.findByRole('button', { name: '清除失效来源绑定 (1)' });
    fireEvent.click(button);
    expect(onClearSources).toHaveBeenCalledWith(['$.objects[0].properties[0]']);
    expect(await screen.findByText(/已清除 1 处失效来源绑定/)).toBeTruthy();
  });

  it('reports broken bindings in other group files without a batch action', async () => {
    const onClearSources = vi.fn();
    const merged = {
      ...content,
      objects: [
        { id: 'order', properties: [{ id: 'name', source: { kind: 'table', tableId: 'ghost' } }] },
      ],
    };
    setup(
      backendWith({
        '/app/ontology/draft/app/sales': merged,
        '/app/ontology/draft/validate/app/sales': [
          {
            severity: 'error',
            code: 'ONT-SEC-502',
            path: '$.objects[0].properties[0].source.tableId',
            message: '来源不存在或不在授权范围内',
          },
        ],
      }),
      {
        onClearSources,
        loadSources: async () => [
          { fileId: 'other-file', name: '分组模型', group: 'details', definition: merged },
        ],
      },
    );
    check();
    await screen.findByText(/共有 1 条诊断/);
    expect(screen.queryByRole('button', { name: /清除失效来源绑定/ })).toBeNull();
    expect(screen.getByText(/另有 1 条失效来源绑定在其他分组文件中/)).toBeTruthy();
    expect(onClearSources).not.toHaveBeenCalled();
  });

  it('groups diagnostics by severity with per-level counts', async () => {
    setup(
      backendWith({
        '/app/ontology/draft/validate/app/sales': [
          { severity: 'error', code: 'ONT-REF-202', path: 'links.l.to', message: '悬空引用' },
          { severity: 'warning', code: 'ONT-SEM-102', path: 'objects.o', message: '未被引用' },
          { severity: 'info', code: 'ONT-SEM-104', path: 'lifecycles.l', message: '终态无后继' },
        ],
      }),
    );
    check();
    expect(await screen.findByText('错误 · 1 条 · 阻断评审')).toBeTruthy();
    expect(screen.getByText('警告 · 1 条 · 需复核')).toBeTruthy();
    expect(screen.getByText('提示 · 1 条 · 参考')).toBeTruthy();
    expect(screen.getByText(/共有 3 条诊断/)).toBeTruthy();
  });

  it('removes invalid lifecycle transitions of the current file in one batch', async () => {
    const onRemoveTransitions = vi.fn();
    const local = {
      ...content,
      objects: [{ id: 'order' }],
      lifecycles: [
        {
          id: 'transferLifecycle',
          object: 'order',
          transitions: [{ id: 'transferCancel', from: 'done', to: 'draft', action: 'ghost' }],
        },
      ],
    };
    setup(
      backendWith({
        '/app/document/server-doc': local,
        '/app/ontology/draft/app/sales': local,
        '/app/ontology/draft/validate/app/sales': [
          {
            severity: 'error',
            code: 'ONT-REF-202',
            path: 'lifecycles.transferLifecycle.transitions.transferCancel.action',
            message: '悬空引用',
          },
          {
            severity: 'error',
            code: 'ONT-SEM-107',
            path: 'lifecycles.otherLifecycle.transitions[0].action',
            message: '动作目标不一致',
          },
        ],
      }),
      { content: local, onRemoveTransitions },
    );
    check();
    const button = await screen.findByRole('button', { name: '移除无效生命周期转换 (1)' });
    fireEvent.click(button);
    expect(onRemoveTransitions).toHaveBeenCalledWith([
      { lifecycleId: 'transferLifecycle', transitionId: 'transferCancel' },
    ]);
    expect(await screen.findByText(/已移除 1 处无效生命周期转换/)).toBeTruthy();
    expect(screen.getByText(/另有 1 条无效生命周期转换在其他分组文件中/)).toBeTruthy();
  });

  it('confirms inferred elements of the current file and ignores same-shape codes', async () => {
    const onConfirmInferred = vi.fn();
    const local = {
      ...content,
      provenance: { objects: { order: { status: 'inferred' } } },
    };
    setup(
      backendWith({
        '/app/document/server-doc': local,
        '/app/ontology/draft/app/sales': local,
        '/app/ontology/draft/validate/app/sales': [
          {
            severity: 'warning',
            code: 'ONT-SEM-103',
            path: 'objects.order',
            message: '推断未经确认',
          },
          {
            severity: 'warning',
            code: 'ONT-SEM-103',
            path: 'objects.externalOne',
            message: '推断未经确认',
          },
          {
            severity: 'warning',
            code: 'ONT-SEM-102',
            path: 'objects.unreferenced',
            message: '未被引用',
          },
        ],
      }),
      { content: local, onConfirmInferred },
    );
    check();
    const button = await screen.findByRole('button', { name: '确认推断元素 (1)' });
    fireEvent.click(button);
    expect(onConfirmInferred).toHaveBeenCalledWith([{ category: 'objects', id: 'order' }]);
    expect(await screen.findByText(/已确认 1 个推断元素/)).toBeTruthy();
    expect(screen.getByText(/另有 1 条待确认推断在其他分组文件中/)).toBeTruthy();
  });

  it('repairs ONT-SCH-101 invalid provenance values through the same confirmation', async () => {
    const onConfirmInferred = vi.fn();
    const local = {
      ...content,
      objects: [{ id: 'order' }],
      provenance: { objects: { order: { status: 'user-confirmed' } } },
    };
    setup(
      backendWith({
        '/app/document/server-doc': local,
        '/app/ontology/draft/app/sales': local,
        '/app/ontology/draft/validate/app/sales': [
          {
            severity: 'error',
            code: 'ONT-SCH-101',
            path: '$.provenance.objects.order.status',
            message: '枚举 ["inferred", "verified", "stale", "broken"] 中没有值',
          },
        ],
      }),
      { content: local, onConfirmInferred },
    );
    check();
    const button = await screen.findByRole('button', { name: '确认推断元素 (1)' });
    fireEvent.click(button);
    expect(onConfirmInferred).toHaveBeenCalledWith([{ category: 'objects', id: 'order' }]);
    expect(await screen.findByText(/已确认 1 个推断元素/)).toBeTruthy();
    expect(screen.getByText(/状态置为已核验 verified/)).toBeTruthy();
  });

  it('reveals lifecycle diagnostics via the owning object, also across files', async () => {
    const onReveal = vi.fn();
    const onRevealExternal = vi.fn();
    const local = {
      ...content,
      objects: [{ id: 'order' }],
      lifecycles: [
        {
          id: 'transferLifecycle',
          object: 'order',
          transitions: [{ id: 'transferCancel', from: 'done', to: 'draft', action: 'ghost' }],
        },
      ],
    };
    const external = {
      ...content,
      objects: [{ id: 'asset' }],
      lifecycles: [
        {
          id: 'assetLifecycle',
          object: 'asset',
          transitions: [{ id: 'assetCancel', from: 'done', to: 'draft', action: 'ghost' }],
        },
      ],
    };
    setup(
      backendWith({
        '/app/document/server-doc': local,
        '/app/ontology/draft/app/sales': {
          ...local,
          objects: [...local.objects, ...external.objects],
          lifecycles: [...local.lifecycles, ...external.lifecycles],
        },
        '/app/ontology/draft/validate/app/sales': [
          {
            severity: 'error',
            code: 'ONT-REF-202',
            path: 'lifecycles.transferLifecycle.transitions.transferCancel.action',
            message: '悬空引用',
          },
          {
            severity: 'error',
            code: 'ONT-REF-202',
            path: 'lifecycles.assetLifecycle.transitions.assetCancel.action',
            message: '悬空引用',
          },
        ],
      }),
      {
        content: local,
        onReveal,
        onRevealExternal,
        loadSources: async () => [
          { fileId: 'group-file', name: '分组模型', group: 'details', definition: external },
          { fileId: 'local-file', name: '模型', group: '', definition: local },
        ],
      },
    );
    check();
    const buttons = await screen.findAllByRole('button', { name: '定位' });
    fireEvent.click(buttons[0]!);
    expect(onReveal).toHaveBeenCalledWith('objects:0');
    fireEvent.click(buttons[1]!);
    expect(onRevealExternal).toHaveBeenCalledWith('group-file', 'objects:0');
    expect(onReveal).toHaveBeenCalledTimes(1);
  });
});

describe('model publication', () => {
  const stagedReview = {
    reviewId: 'saved-review',
    contentHash: 'saved-hash',
    status: 'staged',
    draftRevisions: revisions,
  };
  const publishable = {
    '/app/ontology/draft/publication-preview/app/sales': {
      kind: 'publication-precheck',
      status: 'ready',
      requiresWarningConfirmation: false,
      contentHash: 'checked-content',
      diagnostics: [],
    },
    '/app/ontology/publish/app/sales': {
      ontologyId: 'ont-orders',
      version: 3,
      publishState: 'published',
    },
  };
  function approvedSetup(overrides: Record<string, unknown> = {}, readOnly = false) {
    const saved = { ...content, 'x-design-review': stagedReview };
    return setup(
      backendWith({
        '/app/document/server-doc': saved,
        '/app/ontology/draft/app/sales': saved,
        '/app/ontology/draft/approve/app/sales': { ...stagedReview, status: 'approved' },
        ...overrides,
      }),
      { content: saved, readOnly },
    );
  }
  async function confirmReview() {
    fireEvent.change(await screen.findByLabelText('评审说明'), {
      target: { value: '已核对' },
    });
    fireEvent.click(screen.getByRole('checkbox'));
    fireEvent.click(screen.getByRole('button', { name: '确认设计评审' }));
    await screen.findByText(/评审已确认：/);
  }
  const previewButton = () => screen.getByRole('button', { name: '发布预检' }) as HTMLButtonElement;

  it('previews and publishes right after an approved review without a token', async () => {
    const app = approvedSetup(publishable);
    check();
    await confirmReview();
    expect(previewButton().matches(':disabled')).toBe(false);
    fireEvent.click(previewButton());
    await screen.findByText(/预检通过/);
    fireEvent.click(screen.getByRole('button', { name: '发布新版本' }));
    expect(await screen.findByText(/已发布 ont-orders v3/)).toBeTruthy();
    expect(app.backend.request).toHaveBeenLastCalledWith('/app/ontology/publish/app/sales', {
      method: 'POST',
      body: {},
    });
    expect(screen.queryByRole('button', { name: '发布预检' })).toBeNull();
  });

  it('requires warning acknowledgement and submits the confirmationToken', async () => {
    const app = approvedSetup({
      '/app/ontology/draft/publication-preview/app/sales': {
        status: 'confirmation-required',
        requiresWarningConfirmation: true,
        confirmationToken: 'token-1',
        diagnostics: [
          {
            severity: 'warning',
            code: 'ONT-REF-002',
            path: 'links[0].to',
            message: '引用待核对',
          },
        ],
      },
      '/app/ontology/publish/app/sales': { ontologyId: 'ont-orders', version: 4 },
    });
    check();
    await confirmReview();
    fireEvent.click(previewButton());
    expect(await screen.findByText(/存在 warning，需复核确认后才能发布/)).toBeTruthy();
    expect(screen.getByText(/ONT-REF-002/)).toBeTruthy();
    expect(screen.getByText('links[0].to').tagName).toBe('CODE');
    const publish = screen.getByRole('button', { name: '确认并发布' }) as HTMLButtonElement;
    expect(publish.disabled).toBe(true);
    fireEvent.click(screen.getByRole('checkbox'));
    expect(publish.disabled).toBe(false);
    fireEvent.click(publish);
    expect(await screen.findByText(/已发布 ont-orders v4/)).toBeTruthy();
    expect(app.backend.request).toHaveBeenLastCalledWith('/app/ontology/publish/app/sales', {
      method: 'POST',
      body: { confirmationToken: 'token-1' },
    });
  });

  it('shows blocking diagnostics without a publish action and keeps the precheck', async () => {
    approvedSetup({
      '/app/ontology/draft/publication-preview/app/sales': {
        status: 'blocked',
        diagnostics: [
          {
            severity: 'error',
            code: 'ONT-PUB-601',
            path: 'provenance.objects.x',
            message: '推断元素必须人工确认后发布',
          },
        ],
      },
    });
    check();
    await confirmReview();
    fireEvent.click(previewButton());
    expect(await screen.findByText(/发布被阻断/)).toBeTruthy();
    expect(screen.getByText(/ONT-PUB-601/)).toBeTruthy();
    expect(screen.queryByRole('button', { name: '发布新版本' })).toBeNull();
    expect(screen.queryByRole('button', { name: '确认并发布' })).toBeNull();
    expect(previewButton().matches(':disabled')).toBe(false);
  });

  it('offers publication for a synced draft whose stored review is already approved', async () => {
    const saved = {
      ...content,
      'x-design-review': {
        reviewId: 'saved-review',
        contentHash: 'saved-hash',
        status: 'approved',
        draftRevisions: revisions,
      },
    };
    setup(
      backendWith({
        '/app/document/server-doc': saved,
        '/app/ontology/draft/app/sales': saved,
        ...publishable,
      }),
      { content: saved },
    );
    check();
    await waitFor(() => expect(previewButton().matches(':disabled')).toBe(false));
    expect(screen.queryByRole('button', { name: '确认设计评审' })).toBeNull();
    fireEvent.click(previewButton());
    await screen.findByText(/预检通过/);
  });

  it('disables publication controls in readonly mode', async () => {
    const saved = {
      ...content,
      'x-design-review': { ...stagedReview, status: 'approved' },
    };
    setup(
      backendWith({
        '/app/document/server-doc': saved,
        '/app/ontology/draft/app/sales': saved,
        ...publishable,
      }),
      { content: saved, readOnly: true },
    );
    check();
    expect(await screen.findByRole('button', { name: '发布预检' })).toBeTruthy();
    expect(previewButton().matches(':disabled')).toBe(true);
  });

  it('hides publication before the design review is approved', async () => {
    setup(backendWith());
    check();
    await screen.findByText(/此修订没有诊断/);
    expect(screen.queryByRole('button', { name: '发布预检' })).toBeNull();
  });
});
