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
    expect(screen.queryByText(/此修订没有诊断/)).toBeNull();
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
});
