import '@testing-library/jest-dom/vitest';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { createMemoryRouter, RouterProvider, useLocation } from 'react-router-dom';
import { afterEach, expect, it, vi } from 'vitest';
import { ASSISTANT_FRAMEWORK_ID } from '@shenbi/schema';
import {
  LOCODE_CACHE_KEY,
  resolveLocodeApiPrefix,
} from '../../../../../locode-shell/src/locode/client';
import { ApplicationRuntimeLayout } from '../../../runtime/application_pages/ApplicationRuntimeLayout';
import { CapabilityStore } from '../../../runtime/agent/capability-store';

vi.mock('../../../runtime/application_pages/application-menu', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  loadApplicationMenuModules: vi.fn(async () => []),
}));

const applicationId = 'example';
const topUnit = 'target-tenant';
const user = { userCode: 'user', displayName: 'User', loginName: 'user', raw: {} };
const session = {
  sessionId: 'saved-session',
  title: '已有事项',
  formReference: { formId: 'a'.repeat(32), revision: 'b'.repeat(32) },
};

const pageTarget = {
  source: 'page',
  id: 'details',
  pageId: 'details',
  applicationId,
  title: '业务明细',
  definitionDigest: 'c'.repeat(64),
  params: {},
  inputSchema: {
    type: 'object',
    properties: { item: { type: 'string' } },
    required: ['item'],
  },
};

afterEach(() => {
  cleanup();
  window.localStorage.clear();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

const defaultScope = { applicationId, topUnit, userCode: user.userCode };
const splitKey =
  'locode:applications:assistant-split:' +
  JSON.stringify([resolveLocodeApiPrefix(), topUnit, user.userCode, applicationId]);
const previewPath = `/${applicationId}/page/home?__locodePreview=draft`;

function renderFramework(initialPath: string, signedIn = true, scope = defaultScope) {
  const currentUser = { ...user, userCode: scope.userCode };
  if (signedIn) {
    window.localStorage.setItem(LOCODE_CACHE_KEY, JSON.stringify({ user: currentUser }));
  } else {
    window.localStorage.removeItem(LOCODE_CACHE_KEY);
  }
  vi.stubGlobal(
    'ResizeObserver',
    class {
      observe() {}
      disconnect() {}
      unobserve() {}
    },
  );
  vi.stubGlobal('matchMedia', (media: string) => ({
    matches: false,
    media,
    addListener() {},
    removeListener() {},
    addEventListener() {},
    removeEventListener() {},
  }));
  const runtimeFetch = vi.fn<typeof fetch>();
  const capabilityStore = new CapabilityStore({ ...scope, loginEpoch: '1' }, runtimeFetch);
  const login = vi.fn();

  function Fixture() {
    const location = useLocation();
    const id = location.pathname.split('/').at(-1);
    return (
      <ApplicationRuntimeLayout
        applicationId={scope.applicationId}
        topUnit={scope.topUnit}
        user={signedIn ? currentUser : undefined}
        onLogin={login}
        onLogout={async () => undefined}
        frameworkPage={{ source: 'builtin', id: ASSISTANT_FRAMEWORK_ID }}
        configuration={{ workspace: { mode: 'single', restoreTabs: false } }}
        roleRuntime={{
          applicationId: scope.applicationId,
          topUnit: scope.topUnit,
          fetcher: runtimeFetch,
          gatewayExecutor: vi.fn(),
        }}
        agentCapabilityStore={signedIn ? capabilityStore : undefined}
        currentPageId={id}
        workspacePage={{ pageId: id, ready: true, title: id === 'details' ? '业务明细' : '首页' }}
      >
        <div>运行页面 {id}</div>
      </ApplicationRuntimeLayout>
    );
  }

  const router = createMemoryRouter([{ path: '*', element: <Fixture /> }], {
    initialEntries: [initialPath],
  });
  const view = render(<RouterProvider router={router} />);
  return {
    login,
    router,
    close: () => {
      view.unmount();
      router.dispose();
    },
  };
}

it('keeps one conversation while opening a verified business page and its API form in the same tab strip', async () => {
  let savedForm = {
    ...session.formReference,
    optApiId: 'save',
    definitionDigest: 'd'.repeat(64),
    title: '办理参数',
    inputSchema: {
      type: 'object',
      properties: { purpose: { type: 'string', title: '用途', minLength: 1 } },
      required: ['purpose'],
    },
    values: { purpose: '已保存用途' },
    executionEnabled: true,
    expiresAt: '2099-01-01T00:00:00Z',
  };
  const transport = vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
    const path = String(input);
    if (path.endsWith(`/sys/person/appSet/${applicationId}`)) {
      return Response.json({ code: 0, data: null });
    }
    if (path.endsWith('/form')) {
      if (init?.method === 'PUT') {
        const update = JSON.parse(String(init.body));
        expect(update.revision).toBe(savedForm.revision);
        savedForm = { ...savedForm, revision: 'e'.repeat(32), values: update.values };
      } else {
        expect(init?.method).toBeUndefined();
      }
      return Response.json({ form: savedForm });
    }
    if (path.endsWith('/navigation')) {
      expect(init?.method).toBe('POST');
      expect(JSON.parse(String(init?.body)).params).toEqual({ item: 'second' });
      return Response.json({ ...pageTarget, params: { item: 'second' } });
    }
    if (path.endsWith('/saved-session')) {
      return Response.json({
        session,
        messages: [
          {
            id: 'message',
            role: 'assistant',
            content: '已经找到业务页面。',
            createdAt: '2026-11-19T00:00:00Z',
            navigation: [pageTarget],
          },
        ],
      });
    }
    expect(path).toContain(`/sessions?applicationId=${applicationId}&profileId=default`);
    return Response.json({ sessions: [session] });
  });
  const { router } = renderFramework(`/${applicationId}/page/home?inherited=first`);
  try {
    const chat = within(screen.getByRole('complementary', { name: '业务助手' }));
    const work = within(screen.getByRole('region', { name: '业务工作区' }));
    expect(await chat.findByText('已经找到业务页面。')).toBeVisible();
    const divider = screen.getByRole('separator', { name: '调整业务助手和业务工作区宽度' });
    const share = () => Number(divider.getAttribute('aria-valuenow'));
    const initialShare = share();
    fireEvent.keyDown(divider, { key: 'ArrowRight' });
    const resizedShare = share();
    expect(resizedShare).toBe(initialShare + 2);
    const composer = chat.getByPlaceholderText('输入问题，Shift + Enter 换行');
    fireEvent.change(composer, { target: { value: '继续核实这笔业务' } });
    fireEvent.change(chat.getByLabelText('item'), { target: { value: 'second' } });
    const openPage = chat.getByRole('button', { name: '打开页面：业务明细' });
    fireEvent.click(openPage);
    const pageTab = await work.findByRole('tab', { name: '业务明细' });
    expect(pageTab).toHaveAttribute('aria-selected', 'true');
    expect(router.state.location.search).toBe('?item=second');
    expect(work.getAllByRole('tab')).toHaveLength(2);

    fireEvent.click(chat.getByRole('button', { name: '打开补参表单' }));
    const formTab = await work.findByRole('tab', { name: '补充参数' });
    expect(formTab).toHaveAttribute('aria-selected', 'true');
    fireEvent.click(await work.findByText('修改用途'));
    const field = await work.findByRole('textbox');
    fireEvent.change(field, { target: { value: '保留的补参草稿' } });

    expect(divider).toHaveAttribute('aria-orientation', 'vertical');
    divider.focus();
    expect(divider).toHaveFocus();
    const originalShare = Number(divider.getAttribute('aria-valuenow'));
    fireEvent.keyDown(divider, { key: 'ArrowRight' });
    expect(Number(divider.getAttribute('aria-valuenow'))).toBeGreaterThan(originalShare);
    fireEvent.keyDown(divider, { key: 'ArrowLeft' });
    expect(divider).toHaveAttribute('aria-valuenow', String(originalShare));
    expect(formTab).toHaveAttribute('aria-selected', 'true');
    expect(work.getByRole('textbox')).toBe(field);
    expect(field).toHaveValue('保留的补参草稿');

    fireEvent.click(pageTab);
    expect(pageTab).toHaveAttribute('aria-selected', 'true');
    fireEvent.click(formTab);
    expect(work.getByRole('textbox')).toHaveValue('保留的补参草稿');
    fireEvent.click(work.getByRole('button', { name: '关闭当前 补充参数' }));
    await waitFor(() => expect(formTab).not.toBeInTheDocument());
    expect(savedForm.values).toEqual({ purpose: '保留的补参草稿' });
    expect(router.state.location.search).toBe('?item=second');
    expect(chat.getByText('已经找到业务页面。')).toBeVisible();
    expect(composer).toHaveValue('继续核实这笔业务');
    expect(divider).toBeInTheDocument();
    expect(share()).toBe(resizedShare);
    expect(
      transport.mock.calls.filter(([url]) => String(url).endsWith('/saved-session')),
    ).toHaveLength(1);
  } finally {
    router.dispose();
  }
});

it.each([
  { guest: true, search: '', text: '登录后使用业务助手' },
  { guest: false, search: '?__locodePreview=draft', text: '请打开正式应用使用业务助手' },
])(
  'keeps the business outlet available without a live assistant ($text)',
  async ({ guest, search, text }) => {
    const transport = vi
      .spyOn(globalThis, 'fetch')
      .mockImplementation(async () => Response.json({ code: 0, data: null }));
    const { login, router } = renderFramework(`/${applicationId}/page/home${search}`, !guest);
    try {
      expect(screen.getByText(text)).toBeVisible();
      expect(await screen.findByText('运行页面 home')).toBeVisible();
      if (guest) {
        fireEvent.click(screen.getByRole('button', { name: text }));
        expect(login).toHaveBeenCalledOnce();
        fireEvent.keyDown(screen.getByRole('separator'), { key: 'ArrowRight' });
        expect(
          Object.keys(localStorage).some((key) =>
            key.startsWith('locode:applications:assistant-split:'),
          ),
        ).toBe(false);
        expect(transport).not.toHaveBeenCalled();
      } else {
        for (const [url, init] of transport.mock.calls) {
          expect(String(url)).toMatch(/\/sys\/person\/appSet\/example$/);
          expect(init?.method ?? 'GET').toBe('GET');
        }
      }
    } finally {
      router.dispose();
    }
  },
);

it('restores the personal width, saves just the changed field, and reopens using the local preference', async () => {
  const settings = {
    grid: { pageSize: 50 },
    assistantFramework: { compact: true, chatShare: 0.6 },
  };
  const writes: unknown[] = [];
  const transport = vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
    expect(String(input)).toMatch(/\/sys\/person\/appSet\/example$/);
    if (init?.method === 'POST') writes.push(JSON.parse(String(init.body)));
    return Response.json({ code: 0, data: settings });
  });
  const divider = () => screen.getByRole('separator');
  const first = renderFramework(previewPath);
  await waitFor(() => expect(divider()).toHaveAttribute('aria-valuenow', '60'));
  expect(writes).toEqual([]);
  settings.grid.pageSize = 80;
  fireEvent.keyDown(divider(), { key: 'ArrowRight' });
  expect(localStorage.getItem(splitKey)).toBe('0.62');
  await waitFor(() =>
    expect(writes).toEqual([
      { grid: { pageSize: 80 }, assistantFramework: { compact: true, chatShare: 0.62 } },
    ]),
  );
  first.close();

  transport.mockClear();
  const second = renderFramework(previewPath);
  expect(divider()).toHaveAttribute('aria-valuenow', '62');
  expect(transport).not.toHaveBeenCalled();
  second.close();
});

it('uses separate widths for different users, tenants and applications', async () => {
  localStorage.setItem(splitKey, '0.68');
  vi.spyOn(globalThis, 'fetch').mockResolvedValue(Response.json({ code: 0, data: null }));
  for (const scope of [
    { ...defaultScope, userCode: 'another-user' },
    { ...defaultScope, topUnit: 'another-tenant' },
    { ...defaultScope, applicationId: 'another-app' },
    defaultScope,
  ]) {
    const view = renderFramework(previewPath, true, scope);
    expect(screen.getByRole('separator')).toHaveAttribute(
      'aria-valuenow',
      scope === defaultScope ? '68' : '52',
    );
    view.close();
  }
});
