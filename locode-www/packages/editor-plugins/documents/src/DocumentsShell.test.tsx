/* @vitest-environment jsdom */

import React, { act } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { DocumentsShell } from './DocumentsShell';
import { changeLanguage } from '@shenbi/i18n/core';
import type { DocumentsBackendRequestOptions, DocumentsShellProps } from './types';

const editorMock = vi.hoisted(() => ({ liveValue: undefined as string | undefined }));
vi.mock('@shenbi/vditor-tools', async () => {
  const { forwardRef, useImperativeHandle } = await import('react');
  return {
    VditorContent: forwardRef<
      { getValue: () => string },
      { value: string; onChange: (value: string) => void }
    >(({ value, onChange }, ref) => {
      useImperativeHandle(ref, () => ({ getValue: () => editorMock.liveValue ?? value }), [value]);
      return (
        <textarea
          aria-label="文档正文"
          value={value}
          onChange={(event) => onChange(event.target.value)}
        />
      );
    }),
    VditorPreview: ({ value }: { value: string }) => (
      <pre data-testid="document-preview">{value}</pre>
    ),
  };
});

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

if (typeof globalThis.ResizeObserver === 'undefined') {
  class ResizeObserverStub {
    observe() {}
    unobserve() {}
    disconnect() {}
  }
  (globalThis as { ResizeObserver?: unknown }).ResizeObserver = ResizeObserverStub;
}

window.matchMedia ??= (() => ({
  matches: false,
  addListener: vi.fn(),
  removeListener: vi.fn(),
  addEventListener: vi.fn(),
  removeEventListener: vi.fn(),
})) as unknown as typeof window.matchMedia;

const mounted: Array<{ root: ReturnType<typeof createRoot>; container: HTMLDivElement }> = [];
afterEach(async () => {
  await act(async () => {
    await changeLanguage('zh-CN');
  });
  editorMock.liveValue = undefined;
  for (const { root, container } of mounted.splice(0)) {
    act(() => root.unmount());
    container.remove();
  }
});

async function mountShell(props: DocumentsShellProps) {
  const container = document.createElement('div');
  document.body.append(container);
  const root = createRoot(container);
  mounted.push({ root, container });
  await act(async () => {
    root.render(<DocumentsShell {...props} />);
    await new Promise((resolve) => setTimeout(resolve, 0));
  });
  return { root, container };
}

async function click(element: Element | null) {
  expect(element).toBeTruthy();
  await act(async () => {
    element!.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    await new Promise((resolve) => setTimeout(resolve, 0));
  });
}

async function enterValue(element: HTMLInputElement | HTMLTextAreaElement, value: string) {
  await act(async () => {
    const prototype =
      element instanceof HTMLTextAreaElement
        ? HTMLTextAreaElement.prototype
        : HTMLInputElement.prototype;
    Object.getOwnPropertyDescriptor(prototype, 'value')!.set!.call(element, value);
    element.dispatchEvent(new Event('input', { bubbles: true }));
    element.dispatchEvent(new Event('change', { bubbles: true }));
  });
}

async function commitName(container: HTMLDivElement, placeholder: string, name: string) {
  const input = container.querySelector<HTMLInputElement>(`input[placeholder="${placeholder}"]`)!;
  expect(input).not.toBeNull();
  await enterValue(input, name);
  await act(async () => {
    input.dispatchEvent(
      new KeyboardEvent('keydown', { key: 'Enter', code: 'Enter', bubbles: true }),
    );
    await new Promise((resolve) => setTimeout(resolve, 0));
  });
}

function documentBackend({ role = 'member', hasRoot = false, rejectCreate = false } = {}) {
  const rootDoc = {
    docId: 'root-doc',
    applicationId: 'app-1',
    topUnit: 'tenant-actual',
    docTitle: '系统介绍',
    docOrder: 1,
    docFile: '# 系统介绍',
    parentDocId: null,
  };
  const docs = new Map<string, Record<string, unknown>>(hasRoot ? [['root-doc', rootDoc]] : []);
  const request = vi.fn(async (path: string, options?: DocumentsBackendRequestOptions) => {
    if (path === '/app/info/app-1') {
      return { code: 0, data: { appName: '考勤管理系统', topUnit: 'tenant-actual' } };
    }
    if (path === '/sys/auth/userPower/tenant-actual') {
      return { code: 0, data: { userGroupRoles: role ? { 'app-1': { roleCode: role } } : {} } };
    }
    if (path === '/pm/help/tree/app-1') {
      return { code: 0, data: hasRoot ? [rootDoc] : [] };
    }
    if (path === '/pm/help' && options?.method === 'POST') {
      if (rejectCreate) {
        return { code: 403, message: '没有文档维护权限' };
      }
      const doc = { ...(options.body as object), docId: 'new-doc', docFile: '' };
      docs.set('new-doc', doc);
      return { code: 0, data: doc };
    }
    if (path === '/pm/help/content') {
      const doc = docs.get(String(options?.query?.docId))!;
      doc.docFile = (options?.body as { docFile: string }).docFile;
      return { code: 0 };
    }
    const doc = docs.get(path.replace('/pm/help/', ''));
    return { code: 0, data: doc };
  });
  return { applicationId: 'app-1', topUnit: 'tenant-default', request };
}

describe('DocumentsShell', () => {
  it('shows the application name in the header brand next to the logo', () => {
    const backend = {
      applicationId: 'app-1',
      request: vi.fn(async () => ({ data: [] })),
    };
    const container = document.createElement('div');
    const root = createRoot(container);

    act(() => {
      root.render(
        <DocumentsShell
          status="unauthenticated"
          onLogin={vi.fn()}
          applicationId="app-1"
          applicationName="考勤管理系统"
          editable={false}
          backend={backend}
        />,
      );
    });

    const brand = container.querySelector('.documents-header__brand');
    expect(brand).toBeTruthy();
    expect(brand?.textContent).toContain('考勤管理系统');
    expect(document.title).toBe('考勤管理系统 - 帮助文档');

    act(() => {
      root.unmount();
    });
  });

  it('resolves the application name from the backend when only the application id is present', async () => {
    const backend = {
      applicationId: 'app-1',
      request: vi.fn(async (path: string) => {
        if (path === '/app/info/app-1') {
          return { appName: '考勤管理系统', topUnit: 'tenant-actual' };
        }
        if (path === '/pm/help/tree/app-1') {
          return { data: [] };
        }
        return { data: [] };
      }),
    };
    const container = document.createElement('div');
    const root = createRoot(container);

    await act(async () => {
      root.render(
        <DocumentsShell
          status="unauthenticated"
          onLogin={vi.fn()}
          applicationId="app-1"
          applicationName="   "
          editable={false}
          backend={backend}
        />,
      );
      await Promise.resolve();
    });

    const brand = container.querySelector('.documents-header__brand');
    expect(brand).toBeTruthy();
    expect(brand?.textContent).toContain('考勤管理系统');
    expect(brand?.textContent).not.toContain('app-1');

    act(() => {
      root.unmount();
    });
  });

  it('defers tree and application name requests while auth status is checking', async () => {
    const backend = {
      applicationId: 'app-1',
      request: vi.fn(async () => ({ data: [] })),
    };
    const container = document.createElement('div');
    const root = createRoot(container);

    await act(async () => {
      root.render(
        <DocumentsShell
          status="checking"
          onLogin={vi.fn()}
          applicationId="app-1"
          editable={false}
          backend={backend}
        />,
      );
      await Promise.resolve();
    });

    expect(backend.request).not.toHaveBeenCalled();
    expect(container.querySelector('.documents-page')).toBeNull();

    act(() => {
      root.unmount();
    });
  });

  it('loads the tree only once per application when backend identity changes', async () => {
    const makeBackend = () => ({
      applicationId: 'app-1',
      request: vi.fn(async (path: string) => {
        if (path === '/pm/help/tree/app-1') {
          return { code: 0, data: [{ docId: 'doc-1', docTitle: 'Doc 1' }] };
        }
        if (path === '/app/info/app-1') {
          return { appName: '应用', topUnit: 'tenant-actual' };
        }
        if (path === '/sys/auth/userPower/tenant-actual') {
          return { userGroupRoles: {} };
        }
        return { data: [] };
      }),
    });
    const countTreeCalls = (request: ReturnType<typeof vi.fn>) =>
      request.mock.calls.filter(([path]) => String(path).includes('/pm/help/tree')).length;
    const container = document.createElement('div');
    const root = createRoot(container);

    const firstBackend = makeBackend();
    await act(async () => {
      root.render(
        <DocumentsShell
          status="authenticated"
          onLogin={vi.fn()}
          applicationId="app-1"
          applicationName="应用"
          editable={false}
          backend={firstBackend}
        />,
      );
      await Promise.resolve();
    });
    expect(countTreeCalls(firstBackend.request)).toBe(1);

    // Auth settling recreates the backend/request identity; the tree must not reload.
    const secondBackend = makeBackend();
    await act(async () => {
      root.render(
        <DocumentsShell
          status="authenticated"
          onLogin={vi.fn()}
          applicationId="app-1"
          applicationName="应用"
          editable={false}
          backend={secondBackend}
        />,
      );
      await Promise.resolve();
    });

    expect(countTreeCalls(firstBackend.request)).toBe(1);
    expect(countTreeCalls(secondBackend.request)).toBe(0);

    act(() => {
      root.unmount();
    });
  });

  it('creates a root document and immediately edits and saves its content in the right pane', async () => {
    const backend = documentBackend();
    const { container } = await mountShell({
      status: 'authenticated',
      onLogin: vi.fn(),
      applicationId: 'app-1',
      backend,
    });
    await click(container.querySelector('button[aria-label="新增文档"]'));
    await commitName(container, '请输入根文档名称', '操作指南');

    expect(container.querySelector('.documents-page__detail-title')?.textContent).toBe('操作指南');
    const editor = container.querySelector<HTMLTextAreaElement>('textarea[aria-label="文档正文"]');
    expect(editor).not.toBeNull();
    expect(
      backend.request.mock.calls.find(
        ([path, options]) => path === '/pm/help' && options?.method === 'POST',
      )?.[1]?.body,
    ).toMatchObject({
      docTitle: '操作指南',
      applicationId: 'app-1',
      topUnit: 'tenant-actual',
      parentDocId: null,
    });
    expect(backend.request.mock.calls.filter(([path]) => path === '/pm/help/new-doc')).toHaveLength(
      0,
    );

    await enterValue(editor!, '# 新文档\n正文说明');
    const saveButton = container.querySelector('button[aria-label="保存文档"]');
    await click(saveButton);
    expect(
      backend.request.mock.calls.find(([path]) => path === '/pm/help/content')?.[1]?.body,
    ).toEqual({ docFile: '# 新文档\n正文说明' });
    expect(container.querySelector('[data-testid="document-preview"]')?.textContent).toBe(
      '# 新文档\n正文说明',
    );
  });

  it('creates a child under the selected parent and opens it for editing', async () => {
    const backend = documentBackend({ hasRoot: true });
    const { container } = await mountShell({
      status: 'authenticated',
      onLogin: vi.fn(),
      applicationId: 'app-1',
      backend,
    });
    await click(container.querySelector('button[aria-label="新增「系统介绍」的子文档"]'));
    await commitName(container, '请输入子文档名称', '安装说明');

    expect(
      backend.request.mock.calls.find(
        ([path, options]) => path === '/pm/help' && options?.method === 'POST',
      )?.[1]?.body,
    ).toMatchObject({ parentDocId: 'root-doc', docTitle: '安装说明', topUnit: 'tenant-actual' });
    const childRow = [...container.querySelectorAll('.documents-tree__row')].find((row) =>
      row.textContent?.includes('安装说明'),
    );
    expect(
      childRow?.closest('.ant-tree-treenode')?.querySelectorAll('.ant-tree-indent-unit'),
    ).toHaveLength(1);
    expect(container.querySelector('.documents-page__detail-title')?.textContent).toBe('安装说明');
    expect(container.querySelector('textarea[aria-label="文档正文"]')).not.toBeNull();
  });

  it.each(['# 尚未触发输入回调的正文', ''])(
    'saves the live editor value %j before the delayed input callback, preserving empty content',
    async (liveValue) => {
      const backend = documentBackend({ hasRoot: true });
      const { container } = await mountShell({
        status: 'authenticated',
        onLogin: vi.fn(),
        applicationId: 'app-1',
        backend,
      });
      await click(container.querySelector('button[aria-label="编辑文档"]'));
      expect(container.querySelector<HTMLTextAreaElement>('textarea')?.value).toBe('# 系统介绍');
      // Vditor's input callback is delayed; the imperative value already contains the last edit.
      editorMock.liveValue = liveValue;
      await click(container.querySelector('button[aria-label="保存文档"]'));
      expect(
        backend.request.mock.calls.find(([path]) => path === '/pm/help/content')?.[1]?.body,
      ).toEqual({ docFile: liveValue });
      expect(container.querySelector('[data-testid="document-preview"]')?.textContent).toBe(
        liveValue,
      );
    },
  );

  it('keeps ordinary users read only even if the host asks for editing', async () => {
    const backend = documentBackend({ role: '', hasRoot: true });
    const { container } = await mountShell({
      status: 'authenticated',
      onLogin: vi.fn(),
      applicationId: 'app-1',
      editable: true,
      backend,
    });
    expect(container.querySelector('button[aria-label="新增文档"]')).toBeNull();
    expect(container.querySelector('.documents-tree__actions')).toBeNull();
    expect(container.querySelector('textarea')).toBeNull();
    expect(container.querySelector('[data-testid="document-preview"]')?.textContent).toBe(
      '# 系统介绍',
    );
    expect(
      [...container.querySelectorAll('button')].find((button) => button.textContent === '编辑'),
    ).toBeUndefined();
    expect(backend.request.mock.calls.some(([, options]) => options?.method)).toBe(false);
  });

  it('retains the create draft and reports a backend rejection instead of showing success', async () => {
    const backend = documentBackend({ rejectCreate: true });
    const { container } = await mountShell({
      status: 'authenticated',
      onLogin: vi.fn(),
      applicationId: 'app-1',
      backend,
    });
    await click(container.querySelector('button[aria-label="新增文档"]'));
    await commitName(container, '请输入根文档名称', '操作指南');
    expect(
      container.querySelector<HTMLInputElement>('input[placeholder="请输入根文档名称"]')?.value,
    ).toBe('操作指南');
    expect(container.querySelector('textarea')).toBeNull();
    expect(document.body.textContent).toContain('没有文档维护权限');
  });

  it('rechecks maintenance permission when the signed-in account changes', async () => {
    const backend = documentBackend({ hasRoot: true });
    let role = 'member';
    const request = vi.fn(async (path: string, options?: DocumentsBackendRequestOptions) => {
      if (path === '/sys/auth/userPower/tenant-actual') {
        return { code: 0, data: { userGroupRoles: role ? { 'app-1': { roleCode: role } } : {} } };
      }
      return backend.request(path, options);
    });
    const { root, container } = await mountShell({
      status: 'authenticated',
      onLogin: vi.fn(),
      applicationId: 'app-1',
      backend: { ...backend, request, userCode: 'developer-user' },
    });
    expect(container.querySelector('button[aria-label="新增文档"]')).not.toBeNull();
    role = '';
    await act(async () => {
      root.render(
        <DocumentsShell
          status="authenticated"
          onLogin={vi.fn()}
          applicationId="app-1"
          backend={{ ...backend, request, userCode: 'ordinary-user' }}
        />,
      );
      await new Promise((resolve) => setTimeout(resolve, 0));
    });
    expect(
      request.mock.calls.filter(([path]) => path === '/sys/auth/userPower/tenant-actual'),
    ).toHaveLength(2);
    expect(container.querySelector('button[aria-label="新增文档"]')).toBeNull();
    expect(container.querySelector('button[aria-label="编辑文档"]')).toBeNull();
  });

  it('drops an old application selection when switching help-document scope', async () => {
    const backend = documentBackend({ hasRoot: true });
    const { root, container } = await mountShell({
      status: 'authenticated',
      onLogin: vi.fn(),
      applicationId: 'app-1',
      backend,
    });
    await act(async () => {
      root.render(
        <DocumentsShell
          status="authenticated"
          onLogin={vi.fn()}
          applicationId="app-2"
          applicationName="新项目"
          editable={false}
          backend={backend}
        />,
      );
      await new Promise((resolve) => setTimeout(resolve, 0));
    });
    expect(document.title).toBe('新项目 - 帮助文档');
    expect(container.querySelector('.documents-page__detail-title')).toBeNull();
    expect(container.querySelector('.documents-tree__row')?.textContent ?? '').not.toContain(
      '系统介绍',
    );
  });
});

it('updates document chrome and title while preserving the editor draft and backend request count', async () => {
  const backend = documentBackend({ hasRoot: true });
  const { container } = await mountShell({
    status: 'authenticated',
    applicationId: 'app-1',
    initialDocumentId: 'root-doc',
    backend,
  });
  await click(container.querySelector('[aria-label="编辑文档"]'));
  const editor = container.querySelector<HTMLTextAreaElement>('textarea')!;
  expect(editor).toBeTruthy();
  await enterValue(editor, '# 用户未保存正文');
  const calls = backend.request.mock.calls.length;
  await act(async () => {
    await changeLanguage('en-US');
  });
  expect(container.querySelector('textarea')).toBe(editor);
  expect(editor.value).toBe('# 用户未保存正文');
  expect(container.querySelector('[aria-label="Save document"]')).toBeTruthy();
  expect(container.textContent).toContain('系统介绍');
  expect(document.title).toBe('考勤管理系统 - Help documents');
  expect(backend.request).toHaveBeenCalledTimes(calls);
});
