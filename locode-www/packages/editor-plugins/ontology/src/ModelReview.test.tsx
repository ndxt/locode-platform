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
  generation: '9007199254740993',
  fileTree: { nodes: [{ id: 'local-file', remoteId: 'server-doc', fileType: 'ontology' }] },
};
const stagedReceipt = {
  reviewId: 'saved-review',
  contentHash: 'saved-hash',
  status: 'staged',
  draftRevisions: revisions,
};
function backendWith(overrides: Record<string, unknown> = {}) {
  const values: Record<string, unknown> = {
    '/app/ontology/draft/revisions/app/sales': revisions,
    '/app/workspace/app/snapshot': snapshot,
    '/app/document/server-doc': content,
    '/app/ontology/draft/app/sales': { ...content, objects: [{ id: 'fromAnotherGroup' }] },
    '/app/ontology/draft/validate/app/sales': [],
    '/app/ontology/draft/stage/app/sales': {
      reviewId: 'saved-review',
      status: 'staged',
      contentHash: 'saved-hash',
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
  return {
    applicationId: 'app',
    topUnit: 'tenant',
    request,
    captureProjectGeneration: () => '9007199254740993',
  };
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
// The technical check is click-driven; saving alone checks nothing.
const check = () => fireEvent.click(screen.getByRole('button', { name: '技术检查' }));
const submitButton = () =>
  screen.getByRole('button', { name: '提交设计评审' }) as HTMLButtonElement;
// The submit button itself is gated by the acknowledgement checkbox; the
// surrounding fieldset carries the readiness (fresh/error/readonly) state.
const submitFieldset = () => submitButton().closest('fieldset') as HTMLFieldSetElement;
async function fillReview(comment = '已核对') {
  fireEvent.change(await screen.findByLabelText('评审说明'), {
    target: { value: comment },
  });
  fireEvent.click(screen.getByRole('checkbox'));
}

describe('model review checkpoint', () => {
  function approvalSetup(
    response: unknown = { ...stagedReceipt, status: 'approved' },
    readOnly = false,
  ) {
    const saved = { ...content, 'x-design-review': stagedReceipt };
    return setup(
      backendWith({
        '/app/document/server-doc': saved,
        '/app/ontology/draft/app/sales': saved,
        '/app/ontology/draft/approve/app/sales': response,
      }),
      { content: saved, readOnly },
    );
  }
  it('keeps the checked generation for approval when the host baseline changes afterward', async () => {
    const app = approvalSetup();
    check();
    await screen.findByText(/此修订没有诊断/);
    app.backend.captureProjectGeneration = () => '9007199254740994';
    await fillReview();
    fireEvent.click(submitButton());
    await screen.findByText(/评审已确认：/);
    expect(app.backend.request).toHaveBeenLastCalledWith('/app/ontology/draft/approve/app/sales', {
      method: 'POST',
      headers: { 'X-Project-Generation': '9007199254740993' },
      body: { reviewId: 'saved-review', contentHash: 'saved-hash', comment: '已核对' },
    });
  });
  it('rejects a newer workspace generation without replacing the original editor baseline', async () => {
    const onRefresh = vi.fn(async () => {});
    const app = setup(
      backendWith({
        '/app/workspace/app/snapshot': { ...snapshot, generation: '9007199254740994' },
      }),
      { onRefresh },
    );
    check();
    expect((await screen.findByRole('alert')).textContent).toContain('项目版本已变化');
    expect(screen.getByText(/项目已导入或恢复/).textContent).toContain('先处理并保留本地修改');
    expect(app.backend.captureProjectGeneration()).toBe('9007199254740993');
    expect(onRefresh).not.toHaveBeenCalled();
    expect(
      app.backend.request.mock.calls.some(([path]) =>
        /\/(validate|stage|approve|publish)\//.test(path),
      ),
    ).toBe(false);
  });
  it.each([
    ['PROJECT_GENERATION_REQUIRED', '尚未建立项目版本上下文'],
    ['PROJECT_GENERATION_NOT_READY', '项目版本上下文尚未完成初始化'],
  ])(
    'explains %s before sending any technical check or review request',
    async (code, explanation) => {
      const originalError = Object.assign(new Error('宿主加载失败的原始说明'), { code });
      const backend = backendWith();
      backend.captureProjectGeneration = () => {
        throw originalError;
      };
      const onRefresh = vi.fn(async () => {});
      const app = setup(backend, { onRefresh });
      check();
      expect((await screen.findByRole('alert')).textContent).toContain(originalError.message);
      expect(screen.getByText(new RegExp(explanation)).textContent).toContain('等待工作区同步完成');
      expect(screen.getByText(new RegExp(explanation)).textContent).toContain(
        '重新进入此项目工作区',
      );
      expect(app.backend.request).not.toHaveBeenCalled();
      expect(onRefresh).not.toHaveBeenCalled();
      expect(screen.queryByRole('button', { name: '提交设计评审' })).toBeNull();
    },
  );
  it('explains an absent capture capability and resumes only after a new explicit check', async () => {
    const backend = backendWith();
    const app = setup(backend, {
      backend: { ...backend, captureProjectGeneration: undefined } as PluginBackendService,
    });
    check();
    expect((await screen.findByRole('alert')).textContent).toContain('项目版本上下文尚未加载');
    expect(screen.getByText(/尚未建立项目版本上下文/)).toBeTruthy();
    expect(backend.request).not.toHaveBeenCalled();
    app.rerender(<ModelReview {...app.props} backend={backend as PluginBackendService} />);
    expect(backend.request).not.toHaveBeenCalled();
    check();
    await screen.findByText(/此修订没有诊断/);
    expect(screen.queryByText(/尚未建立项目版本上下文/)).toBeNull();
  });
  it('recognizes the backend generation code without matching its translated message', async () => {
    const rejection = Object.assign(new Error('The captured generation is obsolete'), {
      code: 700,
      payload: { code: 700, data: { object: { code: 'PROJECT_GENERATION_CHANGED' } } },
    });
    const app = setup(backendWith({ '/app/ontology/draft/revisions/app/sales': rejection }));
    check();
    expect((await screen.findByRole('alert')).textContent).toContain(rejection.message);
    expect(screen.getByText(/项目已导入或恢复/).textContent).toContain('旧技术检查已失效');
    expect(app.backend.request.mock.calls.map(([path]) => path)).toEqual([
      '/app/ontology/draft/revisions/app/sales',
    ]);
    expect(screen.queryByRole('button', { name: '提交设计评审' })).toBeNull();
  });
  it('stops before validation when the workspace snapshot has no project generation', async () => {
    const app = setup(
      backendWith({ '/app/workspace/app/snapshot': { ...snapshot, generation: undefined } }),
    );
    check();
    await screen.findByRole('alert');
    expect(screen.getByText(/尚未建立项目版本上下文/)).toBeTruthy();
    expect(screen.queryByText(/项目已导入或恢复/)).toBeNull();
    expect(
      app.backend.request.mock.calls.some(([path]) =>
        /\/(validate|stage|approve|publish)\//.test(path),
      ),
    ).toBe(false);
  });
  it('discards check results when the project generation changes during validation', async () => {
    let snapshotReads = 0;
    const app = setup(
      backendWith({
        '/app/workspace/app/snapshot': () => ({
          ...snapshot,
          generation: ++snapshotReads === 1 ? snapshot.generation : '9007199254740994',
        }),
      }),
    );
    check();
    expect((await screen.findByRole('alert')).textContent).toContain('校验期间项目版本已变化');
    expect(screen.getByText(/项目已导入或恢复/)).toBeTruthy();
    expect(screen.queryByText(/此修订没有诊断/)).toBeNull();
    expect(screen.queryByRole('button', { name: '提交设计评审' })).toBeNull();
    expect(
      app.backend.request.mock.calls.some(([path]) => /\/(stage|approve|publish)\//.test(path)),
    ).toBe(false);
  });
  it('stops review approval after a backend generation rejection without retrying or refreshing', async () => {
    const rejection = Object.assign(new Error('Old project generation rejected'), {
      payload: { data: { object: { code: 'PROJECT_GENERATION_CHANGED' } } },
    });
    const onRefresh = vi.fn(async () => {});
    const app = setup(backendWith({ '/app/ontology/draft/stage/app/sales': rejection }), {
      onRefresh,
    });
    check();
    await screen.findByText(/此修订没有诊断/);
    await fillReview();
    fireEvent.click(submitButton());
    expect((await screen.findByRole('alert')).textContent).toContain(rejection.message);
    expect(screen.getByText(/项目已导入或恢复/)).toBeTruthy();
    expect(
      app.backend.request.mock.calls.filter(([path]) => path.includes('/stage/')),
    ).toHaveLength(1);
    expect(app.backend.request.mock.calls.some(([path]) => path.includes('/approve/'))).toBe(false);
    expect(onRefresh).not.toHaveBeenCalled();
    expect(screen.queryByRole('button', { name: '提交设计评审' })).toBeNull();
  });
  it('opens the version workbench without refreshing or retrying the failed check', async () => {
    const onOpenVersionWorkbench = vi.fn(async () => {});
    const onRefresh = vi.fn(async () => {});
    const backend = backendWith();
    backend.captureProjectGeneration = () => {
      throw Object.assign(new Error('加载版本失败'), { code: 'PROJECT_GENERATION_NOT_READY' });
    };
    const app = setup(backend, { onOpenVersionWorkbench, onRefresh });
    expect(screen.queryByRole('button', { name: '打开版本与发布' })).toBeNull();
    check();
    const button = await screen.findByRole('button', { name: '打开版本与发布' });
    fireEvent.click(button);
    await waitFor(() => expect(onOpenVersionWorkbench).toHaveBeenCalledTimes(1));
    expect(screen.getByRole('alert').textContent).toContain('加载版本失败');
    expect(app.backend.request).not.toHaveBeenCalled();
    expect(onRefresh).not.toHaveBeenCalled();
  });
  it('keeps the original context error visible when version navigation fails', async () => {
    const onOpenVersionWorkbench = vi.fn(async () => {
      throw new Error('当前宿主未打开版本页面');
    });
    const backend = backendWith();
    backend.captureProjectGeneration = () => {
      throw Object.assign(new Error('原始版本上下文错误'), { code: 'PROJECT_GENERATION_REQUIRED' });
    };
    setup(backend, { onOpenVersionWorkbench });
    check();
    fireEvent.click(await screen.findByRole('button', { name: '打开版本与发布' }));
    await screen.findByText('打开版本与发布失败：当前宿主未打开版本页面');
    expect(screen.getByRole('alert').textContent).toContain('原始版本上下文错误');
    expect(screen.getByText(/尚未建立项目版本上下文/)).toBeTruthy();
    expect(backend.request).not.toHaveBeenCalled();
  });
  it('does not offer version recovery for unrelated errors containing generation wording', async () => {
    const onOpenVersionWorkbench = vi.fn(async () => {});
    setup(backendWith({ '/app/ontology/draft/revisions/app/sales': new Error('项目版本已变化') }), {
      onOpenVersionWorkbench,
    });
    check();
    await screen.findByRole('alert');
    expect(screen.queryByText(/项目已导入或恢复/)).toBeNull();
    expect(screen.queryByRole('button', { name: '打开版本与发布' })).toBeNull();
    expect(onOpenVersionWorkbench).not.toHaveBeenCalled();
  });
  it('checks nothing automatically after a save; the technical check is a click', async () => {
    const app = setup();
    // Clean, connected, ready — and still no request until the user clicks.
    await waitFor(() => expect(screen.getByRole('button', { name: '技术检查' })).toBeTruthy());
    expect(app.backend.request).not.toHaveBeenCalled();
    check();
    await screen.findByText(/此修订没有诊断/);
    // revisions → workspace → document → draft → validate → revisions → workspace
    expect(app.backend.request.mock.calls.map((call) => call[0])).toEqual([
      '/app/ontology/draft/revisions/app/sales',
      '/app/workspace/app/snapshot',
      '/app/document/server-doc',
      '/app/ontology/draft/app/sales',
      '/app/ontology/draft/validate/app/sales',
      '/app/ontology/draft/revisions/app/sales',
      '/app/workspace/app/snapshot',
    ]);
    expect(screen.getByText(/"fromAnotherGroup"/).textContent).toContain('fromAnotherGroup');
    expect(screen.getByText(/此修订没有诊断/).textContent).toContain('仍需业务确认');
  });
  it('requires an explicit explanation and acknowledgement and approves only the saved receipt', async () => {
    const app = approvalSetup();
    check();
    const button = await screen.findByRole('button', { name: '提交设计评审' });
    expect(button.matches(':disabled')).toBe(true);
    fireEvent.change(screen.getByLabelText('评审说明'), {
      target: { value: '  已核对需求和模型  ' },
    });
    expect(button.matches(':disabled')).toBe(true);
    fireEvent.click(screen.getByRole('checkbox'));
    fireEvent.click(button);
    await screen.findByText(/评审已确认：/);
    // The stored stage is resumed: approve only, no fresh stage call.
    expect(
      app.backend.request.mock.calls.filter(([path]) => path.includes('/stage/')),
    ).toHaveLength(0);
    expect(app.backend.request).toHaveBeenLastCalledWith('/app/ontology/draft/approve/app/sales', {
      method: 'POST',
      headers: { 'X-Project-Generation': '9007199254740993' },
      body: { reviewId: 'saved-review', contentHash: 'saved-hash', comment: '已核对需求和模型' },
    });
    expect(app.backend.request.mock.calls.some(([path]) => path.includes('/publish'))).toBe(false);
  });
  it('submits a review in one action by staging and then approving that stage', async () => {
    const onRefresh = vi.fn(async () => {});
    const app = setup(
      backendWith({
        '/app/ontology/draft/approve/app/sales': { ...stagedReceipt, status: 'approved' },
      }),
      { onRefresh },
    );
    check();
    await screen.findByText(/此修订没有诊断/);
    await fillReview('首次提交');
    fireEvent.click(submitButton());
    await screen.findByText(/评审已确认：/);
    const calls = app.backend.request.mock.calls.map((call) => call[0]);
    const stageAt = calls.indexOf('/app/ontology/draft/stage/app/sales');
    const approveAt = calls.indexOf('/app/ontology/draft/approve/app/sales');
    expect(stageAt).toBeGreaterThan(-1);
    expect(approveAt).toBe(stageAt + 1);
    expect(app.backend.request).toHaveBeenNthCalledWith(
      stageAt + 1,
      '/app/ontology/draft/stage/app/sales',
      {
        method: 'POST',
        headers: { 'X-Project-Generation': '9007199254740993' },
        body: { expectedRevisions: revisions },
      },
    );
    expect(app.backend.request).toHaveBeenNthCalledWith(
      approveAt + 1,
      '/app/ontology/draft/approve/app/sales',
      {
        method: 'POST',
        headers: { 'X-Project-Generation': '9007199254740993' },
        body: { reviewId: 'saved-review', contentHash: 'saved-hash', comment: '首次提交' },
      },
    );
    // The submit itself pulls the reviewed backend body back into the editor.
    expect(onRefresh).toHaveBeenCalledTimes(1);
  });
  it('resumes an interrupted submit by approving the stored stage only', async () => {
    let approveFails = true;
    let savedWithStage = false;
    const withStage = { ...content, 'x-design-review': stagedReceipt };
    const app = setup(
      backendWith({
        '/app/document/server-doc': () => (savedWithStage ? withStage : content),
        '/app/ontology/draft/app/sales': () => (savedWithStage ? withStage : content),
        '/app/ontology/draft/approve/app/sales': () => {
          if (approveFails) throw new Error('网络中断');
          return { ...stagedReceipt, status: 'approved' };
        },
      }),
    );
    check();
    await screen.findByText(/此修订没有诊断/);
    // The comment survives the failed submit through the draft ref.
    fireEvent.change(screen.getByLabelText('评审说明'), {
      target: { value: '继续确认' },
    });
    fireEvent.click(screen.getByRole('checkbox'));
    fireEvent.click(submitButton());
    expect((await screen.findByRole('alert')).textContent).toContain('评审提交未确认');
    // The stage did land server-side; a re-check must resume it, not restage.
    savedWithStage = true;
    approveFails = false;
    check();
    await fillReview('继续确认');
    fireEvent.click(submitButton());
    await screen.findByText(/评审已确认：/);
    expect(
      app.backend.request.mock.calls.filter(([path]) => path.includes('/stage/')),
    ).toHaveLength(1);
  });
  it.each([
    new Error('修订已变化'),
    { ...stagedReceipt, status: 'approved', contentHash: 'other' },
  ])('does not report approval for a failed or mismatched receipt', async (response) => {
    approvalSetup(response);
    check();
    await screen.findByRole('button', { name: '提交设计评审' });
    await fillReview('已核对');
    fireEvent.click(submitButton());
    expect((await screen.findByRole('alert')).textContent).toContain('评审提交未确认');
    expect(screen.queryByText(/评审已确认：/)).toBeNull();
  });
  it('disables approval in readonly mode and invalidates it after a local edit', async () => {
    const app = approvalSetup(undefined, true);
    check();
    await screen.findByText(/此修订没有诊断/);
    expect((await screen.findByLabelText('评审说明')).matches(':disabled')).toBe(true);
    app.rerender(<ModelReview {...app.props} isDirty />);
    // The form (and the drafted comment) stays mounted; only the gate closes.
    expect(submitFieldset().matches(':disabled')).toBe(true);
  });
  it('asks for an explanation when the acknowledged approval has no comment', async () => {
    const app = approvalSetup();
    check();
    await screen.findByRole('button', { name: '提交设计评审' });
    // The uncontrolled box is only read at submit time; an empty explanation
    // must surface explicit feedback instead of a silent no-op.
    fireEvent.click(screen.getByRole('checkbox'));
    fireEvent.click(submitButton());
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
    expect(screen.queryByRole('button', { name: '提交设计评审' })).not.toBeNull();
  });
  it('keeps the comment draft across edit loops that re-check the model', async () => {
    let body: Record<string, unknown> = content;
    const app = setup(
      backendWith({
        '/app/document/server-doc': () => body,
        '/app/ontology/draft/app/sales': () => body,
      }),
    );
    check();
    const box = (await screen.findByLabelText('评审说明')) as HTMLTextAreaElement;
    fireEvent.change(box, { target: { value: '已核对需求和模型' } });
    // A save produces a new body stamp (no auto-check anymore — only the click
    // re-checks); the drafted explanation must survive the edit loop.
    body = { ...content, displayName: '本地编辑' };
    app.rerender(<ModelReview {...app.props} content={body} />);
    expect((screen.getByLabelText('评审说明') as HTMLTextAreaElement).value).toBe(
      '已核对需求和模型',
    );
    // Re-checking on the new stamp keeps the draft too (the uncontrolled box
    // reseeds from the ref when the form remounts).
    check();
    await waitFor(() =>
      expect((screen.getByLabelText('评审说明') as HTMLTextAreaElement).value).toBe(
        '已核对需求和模型',
      ),
    );
  });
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

  it.each([
    ['dirty', { isDirty: true }],
    ['unknown sync state', { isDirty: undefined }],
    [
      'foreign application',
      { content: { ...content, scope: { ...content.scope, applicationId: 'other' } } },
    ],
    ['foreign tenant', { content: { ...content, scope: { ...content.scope, topUnit: 'other' } } }],
  ])('does not query or submit with %s', async (_label, overrides) => {
    const app = setup(backendWith(), overrides);
    // Give the auto-check a tick to (not) fire.
    await waitFor(() => expect(screen.getByRole('button', { name: '技术检查' })).toBeTruthy());
    expect(app.backend.request).not.toHaveBeenCalled();
    expect(screen.queryByRole('button', { name: '提交设计评审' })).toBeNull();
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
    expect(screen.queryByRole('button', { name: '提交设计评审' })).toBeNull();
  });

  it('syncs a diverged backend body on the technical check and continues once', async () => {
    const remote = { ...content, displayName: '远端新' };
    const onRefresh = vi.fn(async () => {
      app.rerender(<ModelReview {...app.props} content={remote} />);
    });
    const app = setup(
      backendWith({
        '/app/document/server-doc': remote,
        '/app/ontology/draft/app/sales': remote,
      }),
      { onRefresh },
    );
    check();
    // The diverged round syncs; the re-run continues automatically and lands.
    await screen.findByText(/此修订没有诊断/);
    expect(onRefresh).toHaveBeenCalledTimes(1);
  });

  it('reports a refresh that did not land locally instead of looping', async () => {
    const onRefresh = vi.fn(async () => {});
    setup(backendWith({ '/app/document/server-doc': { ...content, displayName: '服务端新' } }), {
      onRefresh,
    });
    check();
    expect((await screen.findByRole('alert')).textContent).toContain('同步后本地文件未变化');
    expect(onRefresh).toHaveBeenCalledTimes(1);
    expect(screen.queryByText(/此修订没有诊断/)).toBeNull();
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
    expect(submitFieldset().matches(':disabled')).toBe(false);
  });

  it('accepts the saved draft when the server stripped a stale review receipt', async () => {
    setup(backendWith({ '/app/document/server-doc': content }), {
      content: { ...content, 'x-design-review': { reviewId: 'r', status: 'staged' } },
    });
    check();
    await screen.findByText(/此修订没有诊断/);
    expect(submitFieldset().matches(':disabled')).toBe(false);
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
    await waitFor(() => expect(submitFieldset().matches(':disabled')).toBe(false));
    app.rerender(
      <ModelReview {...app.props} content={{ ...content, displayName: '本地编辑' }} isDirty />,
    );
    expect(submitFieldset().matches(':disabled')).toBe(true);
    // The checked list survives the edit (annotated as stale) instead of being
    // wiped, so the user can keep working through the remaining diagnostics.
    expect(screen.getByText(/本地正文相对上次技术检查已有修改/)).toBeTruthy();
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
    expect(submitButton().matches(':disabled')).toBe(true);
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
    // The stalled check is discarded after the switch and nothing re-checks
    // the new file automatically; the late result builds no checkpoint.
    expect(app.backend.request).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole('button', { name: '提交设计评审' })).toBeNull();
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
  });

  it('keeps an uncertain submit failure from being blindly retried', async () => {
    const app = setup(
      backendWith({ '/app/ontology/draft/approve/app/sales': new Error('网络中断') }),
    );
    check();
    await screen.findByText(/此修订没有诊断/);
    await fillReview('已核对');
    fireEvent.click(submitButton());
    expect((await screen.findByRole('alert')).textContent).toContain('评审提交未确认');
    expect(screen.queryByRole('button', { name: '提交设计评审' })).toBeNull();
    expect(
      app.backend.request.mock.calls.filter((call) => call[0].includes('/approve/')),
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
    expect(submitButton().matches(':disabled')).toBe(true);
    expect(screen.getByText('links[0].to').tagName).toBe('CODE');
  });

  it('permits read-only diagnosis but never submits it, even without errors', async () => {
    setup(backendWith(), { readOnly: true });
    check();
    await screen.findByText(/此修订没有诊断/);
    expect(submitButton().matches(':disabled')).toBe(true);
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
  const publishResult = {
    ontologyId: 'ont-orders',
    version: 3,
    publishState: 'published',
  };
  function approvedSetup(overrides: Record<string, unknown> = {}, readOnly = false) {
    const saved = { ...content, 'x-design-review': stagedReceipt };
    return setup(
      backendWith({
        '/app/document/server-doc': saved,
        '/app/ontology/draft/app/sales': saved,
        '/app/ontology/draft/approve/app/sales': { ...stagedReceipt, status: 'approved' },
        ...overrides,
      }),
      { content: saved, readOnly },
    );
  }
  async function confirmReview() {
    await fillReview('已核对');
    fireEvent.click(submitButton());
    await screen.findByText(/评审已确认：/);
  }
  const publishButton = () =>
    screen.getByRole('button', { name: '发布新版本' }) as HTMLButtonElement;

  it('publishes right after an approved review with confirmWarnings', async () => {
    const onRefresh = vi.fn(async () => {});
    const app = approvedSetup({ '/app/ontology/publish/app/sales': publishResult }, false);
    app.rerender(<ModelReview {...app.props} onRefresh={onRefresh} />);
    check();
    await confirmReview();
    expect(publishButton().matches(':disabled')).toBe(false);
    fireEvent.click(publishButton());
    expect(await screen.findByText(/已发布 ont-orders v3/)).toBeTruthy();
    expect(app.backend.request).toHaveBeenLastCalledWith('/app/ontology/publish/app/sales', {
      method: 'POST',
      headers: { 'X-Project-Generation': '9007199254740993' },
      body: { confirmWarnings: true },
    });
    // Both the review submit and the publication sync the backend body.
    expect(onRefresh).toHaveBeenCalledTimes(2);
  });

  it('invalidates the approved receipt when publication rejects the old project generation', async () => {
    const rejection = Object.assign(new Error('发布任务的项目版本已过期'), {
      payload: { data: { object: { code: 'PROJECT_GENERATION_CHANGED' } } },
    });
    const app = approvedSetup({ '/app/ontology/publish/app/sales': rejection });
    check();
    await confirmReview();
    fireEvent.click(publishButton());
    expect((await screen.findByRole('alert')).textContent).toContain(rejection.message);
    expect(screen.getByText(/项目已导入或恢复/)).toBeTruthy();
    expect(screen.queryByRole('button', { name: '发布新版本' })).toBeNull();
    expect(
      app.backend.request.mock.calls.filter(([path]) => path.includes('/publish/')),
    ).toHaveLength(1);
  });

  it('requires warning acknowledgement from the checked list before publishing', async () => {
    const app = approvedSetup({
      '/app/ontology/draft/validate/app/sales': [
        {
          severity: 'warning',
          code: 'ONT-REF-002',
          path: 'links[0].to',
          message: '引用待核对',
        },
        {
          severity: 'warning',
          code: 'ONT-BIND-121',
          path: 'objects[0]',
          message: '来源版本漂移（提示性，发布无需确认）',
        },
      ],
      '/app/ontology/publish/app/sales': { ontologyId: 'ont-orders', version: 4 },
    });
    check();
    await confirmReview();
    expect(await screen.findByText(/存在 1 条 warning，需复核确认后才能发布/)).toBeTruthy();
    // ONT-BIND-121 drift notices are excluded, matching the server gate.
    expect(screen.getByText(/ONT-REF-002/)).toBeTruthy();
    expect(screen.queryByText(/ONT-BIND-121/)).toBeNull();
    expect(publishButton().disabled).toBe(true);
    fireEvent.click(screen.getByRole('checkbox'));
    expect(publishButton().disabled).toBe(false);
    fireEvent.click(publishButton());
    expect(await screen.findByText(/已发布 ont-orders v4/)).toBeTruthy();
    expect(app.backend.request).toHaveBeenLastCalledWith('/app/ontology/publish/app/sales', {
      method: 'POST',
      headers: { 'X-Project-Generation': '9007199254740993' },
      body: { confirmWarnings: true },
    });
  });

  it.each(['ONT-PUB-601 本体发布校验失败', 'ONT-PUB-602 存在 warning，请复核确认后再发布'])(
    'surfaces the server gate rejection (%s) and keeps the retry path',
    async (serverMessage) => {
      approvedSetup({
        '/app/ontology/publish/app/sales': new Error(serverMessage),
      });
      check();
      await confirmReview();
      fireEvent.click(publishButton());
      expect((await screen.findByRole('alert')).textContent).toContain('ONT-PUB-60');
      expect(screen.queryByText(/已发布 ont-orders/)).toBeNull();
    },
  );

  it('offers publication for a synced draft whose stored review is already approved', async () => {
    const saved = {
      ...content,
      'x-design-review': { ...stagedReceipt, status: 'approved' },
    };
    setup(
      backendWith({
        '/app/document/server-doc': saved,
        '/app/ontology/draft/app/sales': saved,
        '/app/ontology/publish/app/sales': publishResult,
      }),
      { content: saved },
    );
    check();
    await waitFor(() => expect(publishButton().matches(':disabled')).toBe(false));
    expect(screen.queryByRole('button', { name: '提交设计评审' })).toBeNull();
  });

  it('disables publication controls in readonly mode', async () => {
    const saved = {
      ...content,
      'x-design-review': { ...stagedReceipt, status: 'approved' },
    };
    setup(
      backendWith({
        '/app/document/server-doc': saved,
        '/app/ontology/draft/app/sales': saved,
        '/app/ontology/publish/app/sales': publishResult,
      }),
      { content: saved, readOnly: true },
    );
    check();
    expect(await screen.findByRole('button', { name: '发布新版本' })).toBeTruthy();
    expect(publishButton().matches(':disabled')).toBe(true);
  });

  it('hides publication before the design review is approved', async () => {
    setup(backendWith());
    check();
    await screen.findByText(/此修订没有诊断/);
    expect(screen.queryByRole('button', { name: '发布新版本' })).toBeNull();
  });
});
