import '@testing-library/jest-dom/vitest';
import { createRef, StrictMode, useState } from 'react';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { createMemoryRouter, RouterProvider, useLocation } from 'react-router-dom';
import { afterEach, beforeAll, expect, it, vi } from 'vitest';
import type { PageSchema } from '@shenbi/schema';
import { ApplicationsLocaleProvider } from '../../locale';
import { RuntimePageView } from '../RuntimePageView';
import { ApplicationWorkspace, type ApplicationWorkspaceHandle } from './ApplicationWorkspace';
import { AssistantPageWorkspace } from '../agent/assistant-page-workspace';
import { WorkspaceReactPage } from './WorkspaceReactPage';
// Load the real TSX compiler before individual interaction test timeouts start.
import '@shenbi/editor-plugin-react-page/runtime';

vi.mock('antd', async () => import('antd/es/index.js'));
beforeAll(() => {
  globalThis.ResizeObserver ??= class {
    observe() {}
    unobserve() {}
    disconnect() {}
  } as typeof ResizeObserver;
  const computedStyle = window.getComputedStyle.bind(window);
  vi.spyOn(window, 'getComputedStyle').mockImplementation((element) => computedStyle(element));
  window.matchMedia ??= (() => ({
    matches: false,
    addListener() {},
    removeListener() {},
    addEventListener() {},
    removeEventListener() {},
    dispatchEvent() {
      return true;
    },
  })) as typeof window.matchMedia;
});
const testGlobal = globalThis as typeof globalThis & {
  __workspaceTestBridge?: {
    setTitle: (title: string) => void;
    setDirty: (dirty: boolean) => void;
    refreshTabs: () => Promise<{ accepted: number; missing: boolean }>;
  };
};
afterEach(() => {
  cleanup();
  delete testGlobal.__workspaceTestBridge;
});

const open = (code: string) => ({
  type: 'navigate' as const,
  to: {
    pageId: 'edit',
    query: { contractCode: code },
    params: { contractCode: code },
    workspace: { target: 'tab', title: `Contract ${code}` },
  },
});
const list: PageSchema = {
  id: 'list',
  name: 'Contracts',
  state: { filter: { default: '' }, pageNo: { default: 3 }, rows: { default: [] } },
  syncToUrl: [{ stateKey: 'filter' }, { stateKey: 'pageNo', transform: 'number' }],
  methods: {
    query: {
      body: [
        {
          type: 'callGateway',
          gatewayFileId: 'list-api',
          params: { filter: '{{ state.filter }}', pageNo: '{{ state.pageNo }}' },
        },
      ],
    },
  },
  lifecycle: { onRefresh: [{ type: 'callMethod', name: 'query' }] },
  body: {
    component: 'Container',
    children: [
      {
        component: 'Input',
        props: { 'aria-label': 'List filter', value: '{{ state.filter }}' },
        events: {
          onChange: [{ type: 'setState', key: 'filter', value: '{{ event.target.value }}' }],
        },
      },
      { component: 'Button', children: 'Open A', events: { onClick: [open('A')] } },
      { component: 'Button', children: 'Open B', events: { onClick: [open('B')] } },
    ],
  },
};
const edit: PageSchema = {
  id: 'edit',
  name: 'Edit',
  params: { contractCode: '' },
  workspace: { title: "{{ 'Contract ' + params.contractCode }}", dirty: '{{ state.changed }}' },
  state: { input: { default: '' }, changed: { default: false }, dialogOpen: { default: false } },
  lifecycle: { onMount: [{ type: 'setState', key: 'input', value: '{{ params.contractCode }}' }] },
  body: {
    component: 'Container',
    children: [
      {
        component: 'Input',
        props: { 'aria-label': 'Contract name', value: '{{ state.input }}' },
        events: {
          onChange: [
            { type: 'setState', key: 'input', value: '{{ event.target.value }}' },
            { type: 'setState', key: 'changed', value: true },
          ],
        },
      },
      {
        component: 'Button',
        children: 'Save',
        events: {
          onClick: [
            {
              type: 'callGateway',
              gatewayFileId: 'save-api',
              method: 'POST',
              onSuccess: [
                { type: 'setState', key: 'changed', value: false },
                { type: 'refreshTabs' },
              ],
            },
          ],
        },
      },
      {
        component: 'Button',
        children: 'Open dialog',
        events: { onClick: [{ type: 'setState', key: 'dialogOpen', value: true }] },
      },
      {
        component: 'Modal',
        props: { title: 'Contract dialog', open: '{{ state.dialogOpen }}' },
        children: [{ component: 'Input', props: { 'aria-label': 'Dialog note' } }],
      },
    ],
  },
};

function fixture(reactSource?: string, strict = false) {
  const gateway = vi.fn(async () => ({ status: 200, data: {}, logs: [], duration: 0 }));
  function Harness() {
    const location = useLocation();
    const pageId = location.pathname.split('/').at(-1)!;
    const schema = pageId === 'list' ? list : edit;
    return (
      <ApplicationWorkspace
        applicationId="app-1"
        page={{ pageId, ready: true, title: schema.name }}
      >
        {pageId !== 'list' && reactSource ? (
          <WorkspaceReactPage
            source={reactSource}
            pageId={pageId}
            appId="app-1"
            params={Object.fromEntries(new URLSearchParams(location.search))}
          />
        ) : (
          <RuntimePageView
            schema={schema}
            fetcher={fetch}
            gatewayExecutor={gateway}
            applicationId="app-1"
            params={Object.fromEntries(new URLSearchParams(location.search))}
          />
        )}
      </ApplicationWorkspace>
    );
  }
  const router = createMemoryRouter([{ path: '*', element: <Harness /> }], {
    initialEntries: ['/app-1/page/list'],
  });
  const application = (
    <ApplicationsLocaleProvider>
      <RouterProvider router={router} />
    </ApplicationsLocaleProvider>
  );
  render(strict ? <StrictMode>{application}</StrictMode> : application);
  return { router, gateway };
}

it('keeps the workspace alive through Strict Mode effect replay', async () => {
  const { router } = fixture(undefined, true);
  fireEvent.click(await screen.findByRole('button', { name: 'Open A' }));
  expect(await screen.findByRole('tab', { name: 'Contract A' })).toBeInTheDocument();
  expect(await screen.findByRole('textbox', { name: 'Contract name' })).toHaveValue('A');
  router.dispose();
});

function temporaryFixture() {
  const storageKey = 'application-workspace-test';
  sessionStorage.removeItem(storageKey);
  const flush = vi.fn<() => Promise<boolean>>().mockResolvedValue(true);
  function Harness() {
    const location = useLocation();
    const pageId = location.pathname.startsWith('/app-1/page/')
      ? location.pathname.split('/').at(-1)
      : undefined;
    const [openRequest, setOpenRequest] = useState(0);
    return (
      <>
        <button onClick={() => setOpenRequest((request) => request + 1)}>Open draft</button>
        <ApplicationWorkspace
          applicationId="app-1"
          storageKey={storageKey}
          page={{ pageId, ready: Boolean(pageId), title: 'Business page' }}
          temporaryTab={
            openRequest > 0
              ? {
                  id: 'temporary-draft-id',
                  title: 'Draft',
                  content: <input aria-label="Draft value" />,
                  flush,
                  openRequest,
                  onClose: () => setOpenRequest(0),
                }
              : undefined
          }
        >
          <div>Published business page</div>
        </ApplicationWorkspace>
      </>
    );
  }
  const router = createMemoryRouter([{ path: '*', element: <Harness /> }], {
    initialEntries: ['/app-1/app'],
  });
  render(
    <ApplicationsLocaleProvider>
      <RouterProvider router={router} />
    </ApplicationsLocaleProvider>,
  );
  return { router, flush, storageKey };
}

it('opens an in-memory form without any real page and retains it across page navigation', async () => {
  const { router, flush, storageKey } = temporaryFixture();
  fireEvent.click(screen.getByRole('button', { name: 'Open draft' }));
  const draft = screen.getByRole('tab', { name: 'Draft' });
  expect(draft).toHaveAttribute('aria-selected', 'true');
  fireEvent.change(screen.getByRole('textbox', { name: 'Draft value' }), {
    target: { value: 'private draft value' },
  });
  expect(router.state.location.pathname).toBe('/app-1/app');
  expect(sessionStorage.getItem(storageKey)).toBeNull();

  await act(() => router.navigate('/app-1/page/list'));
  const page = await screen.findByRole('tab', { name: 'Business page' });
  expect(page).toHaveAttribute('aria-selected', 'true');
  expect(screen.queryByRole('textbox', { name: 'Draft value' })).toBeNull();
  expect(flush).not.toHaveBeenCalled();
  expect(sessionStorage.getItem(storageKey)).toContain('/app-1/page/list');
  expect(sessionStorage.getItem(storageKey)).not.toMatch(/temporary-draft-id|private draft value/);

  fireEvent.click(screen.getByRole('button', { name: 'Open draft' }));
  expect(screen.getByRole('textbox', { name: 'Draft value' })).toHaveValue('private draft value');
  fireEvent.keyDown(draft, { key: 'ArrowLeft' });
  expect(page).toHaveAttribute('aria-selected', 'true');
  expect(document.activeElement).toBe(page);
  router.dispose();
});

it('retains the temporary form after a failed flush and closes it when the flush succeeds', async () => {
  const { router, flush } = temporaryFixture();
  fireEvent.click(screen.getByRole('button', { name: 'Open draft' }));
  flush.mockResolvedValueOnce(false);
  await act(async () => {
    fireEvent.keyDown(screen.getByRole('tab', { name: 'Draft' }), { key: 'Delete' });
  });
  expect(flush).toHaveBeenCalledTimes(1);
  expect(screen.getByRole('tab', { name: 'Draft' })).toHaveAttribute('aria-selected', 'true');

  fireEvent.keyDown(screen.getByRole('tab', { name: 'Draft' }), { key: 'Delete' });
  await waitFor(() => expect(screen.queryByRole('tab', { name: 'Draft' })).toBeNull());
  expect(flush).toHaveBeenCalledTimes(2);
  expect(router.state.location.pathname).toBe('/app-1/app');
  router.dispose();
});

it('flushes before browser navigation leaves the application workspace', async () => {
  const { router, flush } = temporaryFixture();
  fireEvent.click(screen.getByRole('button', { name: 'Open draft' }));
  await act(() => router.navigate('/app-1/page/list'));
  expect(screen.getByRole('tab', { name: 'Business page' })).toHaveAttribute(
    'aria-selected',
    'true',
  );
  flush.mockResolvedValueOnce(false);
  await act(() => router.navigate('/app-2/app'));
  expect(flush).toHaveBeenCalledTimes(1);
  expect(router.state.location.pathname).toBe('/app-1/page/list');
  expect(screen.getByRole('tab', { name: 'Draft' })).toHaveAttribute('aria-selected', 'true');
  expect(screen.getByRole('textbox', { name: 'Draft value' })).toBeVisible();
  await act(() => router.navigate('/app-2/app'));
  expect(flush).toHaveBeenCalledTimes(2);
  expect(router.state.location.pathname).toBe('/app-2/app');
  router.dispose();
});

it('preserves real runtime input, query state and scroll while notifying the exact opener', async () => {
  const { router, gateway } = fixture();
  const filter = await screen.findByRole('textbox', { name: 'List filter' });
  fireEvent.change(filter, { target: { value: 'open contracts' } });
  const listScroll = filter.closest('.application-workspace-scroll')!;
  listScroll.scrollTop = 240;
  fireEvent.click(screen.getByRole('button', { name: 'Open A' }));
  const input = await screen.findByRole('textbox', { name: 'Contract name' });
  await waitFor(() => expect(input).toHaveValue('A'));
  fireEvent.change(input, { target: { value: 'Edited A' } });
  fireEvent.click(screen.getByRole('tab', { name: /Contracts/ }));
  expect(await screen.findByRole('textbox', { name: 'List filter' })).toHaveValue('open contracts');
  fireEvent.click(screen.getByRole('button', { name: 'Open B' }));
  await waitFor(() =>
    expect(screen.getByRole('textbox', { name: 'Contract name' })).toHaveValue('B'),
  );
  expect(screen.getAllByRole('tab')).toHaveLength(3);
  fireEvent.click(screen.getByRole('tab', { name: /Contract A/ }));
  expect(await screen.findByRole('textbox', { name: 'Contract name' })).toHaveValue('Edited A');
  fireEvent.click(screen.getByRole('button', { name: 'Save' }));
  await waitFor(() =>
    expect(gateway.mock.calls.some((call) => (call as unknown[])[0] === 'save-api')).toBe(true),
  );
  expect(gateway.mock.calls.some((call) => (call as unknown[])[0] === 'list-api')).toBe(false);
  fireEvent.click(screen.getByRole('tab', { name: /Contracts/ }));
  await waitFor(() =>
    expect(gateway).toHaveBeenCalledWith(
      'list-api',
      expect.objectContaining({ query: { filter: 'open contracts', pageNo: 3 } }),
    ),
  );
  expect(screen.getByRole('textbox', { name: 'List filter' })).toHaveValue('open contracts');
  expect(listScroll.scrollTop).toBe(240);
  expect(router.state.location.pathname).toBe('/app-1/page/list');
  router.dispose();
});

it('retains a schema dialog while its owning tab is hidden and restores it on return', async () => {
  const { router } = fixture();
  fireEvent.click(await screen.findByRole('button', { name: 'Open A' }));
  fireEvent.click(await screen.findByRole('button', { name: 'Open dialog' }));
  const note = await screen.findByRole('textbox', { name: 'Dialog note' });
  fireEvent.change(note, { target: { value: 'Unsubmitted dialog input' } });
  fireEvent.click(screen.getByRole('tab', { name: /Contracts/ }));
  await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
  fireEvent.click(screen.getByRole('tab', { name: /Contract A/ }));
  await waitFor(() =>
    expect(screen.getByRole('textbox', { name: 'Dialog note' })).toHaveValue(
      'Unsubmitted dialog input',
    ),
  );
  router.dispose();
});

it('cancels closing and a history replacement without discarding the edited instance', async () => {
  const { router } = fixture();
  fireEvent.click(await screen.findByRole('button', { name: 'Open A' }));
  const input = await screen.findByRole('textbox', { name: 'Contract name' });
  fireEvent.change(input, { target: { value: 'Unsaved contract' } });
  fireEvent.click(screen.getByRole('button', { name: /关闭当前 Contract A/ }));
  const closeConfirmation = await screen.findByRole('dialog');
  fireEvent.click(within(closeConfirmation).getByRole('button', { name: /取\s*消/ }));
  await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
  expect(screen.getByRole('textbox', { name: 'Contract name' })).toHaveValue('Unsaved contract');
  const before = router.state.location;
  void router.navigate(
    { pathname: '/app-1/page/edit', search: '?contractCode=B' },
    { state: before.state },
  );
  const routeConfirmation = await screen.findByRole('dialog');
  fireEvent.click(within(routeConfirmation).getByRole('button', { name: /取\s*消/ }));
  await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
  expect(router.state.location.search).toContain('contractCode=A');
  expect(screen.getByRole('textbox', { name: 'Contract name' })).toHaveValue('Unsaved contract');
  router.dispose();
});

it('scopes React page titles, input and Modal state to their owning instance', async () => {
  const source = `export default function Page({React, antd, locode}) {
    const [name, setName] = React.useState(locode.params.contractCode);
    const [open, setOpen] = React.useState(false);
    React.useEffect(() => {
      locode.workspace.setTitle('React ' + locode.params.contractCode);
      globalThis.__workspaceTestBridge = locode.workspace;
    }, [locode.workspace]);
    const {Input, Button, Modal} = antd;
    return <><Input aria-label="React contract" value={name} onChange={e => setName(e.target.value)} />
      <Button onClick={() => setOpen(true)}>React dialog</Button>
      <Modal open={open} title="React modal"><Input aria-label="React note" /></Modal></>;
  }`;
  const { router } = fixture(source);
  fireEvent.click(await screen.findByRole('button', { name: 'Open A' }));
  const input = await screen.findByRole('textbox', { name: 'React contract' }, { timeout: 20000 });
  fireEvent.change(input, { target: { value: 'Edited React A' } });
  fireEvent.click(screen.getByRole('button', { name: 'React dialog' }));
  fireEvent.change(await screen.findByRole('textbox', { name: 'React note' }), {
    target: { value: 'React draft' },
  });
  fireEvent.click(screen.getByRole('tab', { name: /Contracts/ }));
  await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
  fireEvent.click(screen.getByRole('tab', { name: 'React A' }));
  await waitFor(() =>
    expect(screen.getByRole('textbox', { name: 'React contract' })).toHaveValue('Edited React A'),
  );
  expect(screen.getByRole('textbox', { name: 'React note' })).toHaveValue('React draft');
  const oldBridge = testGlobal.__workspaceTestBridge!;
  await act(async () => {
    await router.navigate('/app-1/page/edit?contractCode=B', {
      state: router.state.location.state,
    });
  });
  await screen.findByRole('tab', { name: 'React B' });
  oldBridge.setTitle('Stale A');
  oldBridge.setDirty(true);
  expect(await oldBridge.refreshTabs()).toMatchObject({ accepted: 0, missing: true });
  expect(screen.getByRole('tab', { name: 'React B' })).toBeInTheDocument();
  router.dispose();
}, 30000);

it('binds a controlled opening to its mounted JSON form and refreshes it once with retained edits', async () => {
  const digest = 'a'.repeat(64);
  const pageWorkspace = new AssistantPageWorkspace();
  const handle = createRef<ApplicationWorkspaceHandle>();
  const report: PageSchema = {
    id: 'stats',
    name: 'Report',
    paramsSchema: { term: { kind: 'string' }, region: { kind: 'string' } },
    body: [
      {
        component: 'Form',
        id: 'filters',
        children: ['term', 'region'].map((name) => ({
          component: 'Form.Item',
          props: { name, label: name },
          children: [{ component: 'Input', props: { 'aria-label': name } }],
        })),
      },
      {
        component: 'Input',
        props: { 'aria-label': 'Result', readOnly: true, value: '{{ state.display }}' },
      },
    ],
    state: { display: { type: 'string', default: '' } },
    methods: {
      lookup: {
        params: ['term', 'region'],
        body: [
          {
            type: 'callGateway',
            method: 'GET',
            gatewayFileId: 'lookup',
            params: { q: '{{ params.term }}', r: '{{ params.region }}' },
            onSuccess: [{ type: 'setState', key: 'display', value: '{{ response.visible }}' }],
          },
        ],
      },
    },
    lifecycle: { onMount: [{ type: 'callGateway', method: 'GET', gatewayFileId: 'usual-entry' }] },
    assistantActions: {
      filter: {
        label: 'Filter',
        effect: 'query',
        method: 'lookup',
        formRef: 'filters',
        inputs: ['term', 'region'],
      },
    },
  };
  const direct = vi.fn(async () => ({ status: 200, data: {}, logs: [] }));
  function Host() {
    const pageId = useLocation().pathname.split('/').at(-1)!;
    return (
      <ApplicationWorkspace
        ref={handle}
        applicationId="app-1"
        assistantWorkspace={pageWorkspace}
        page={{
          pageId,
          ready: true,
          title: pageId === 'stats' ? 'Report' : 'Entry',
          assistantDigest: digest,
        }}
      >
        {pageId === 'stats' ? (
          <RuntimePageView
            schema={report}
            applicationId="app-1"
            definitionDigest={digest}
            fetcher={fetch}
            gatewayExecutor={direct}
          />
        ) : (
          <div>Entry</div>
        )}
      </ApplicationWorkspace>
    );
  }
  const router = createMemoryRouter([{ path: '*', element: <Host /> }], {
    initialEntries: ['/app-1/page/entry'],
  });
  render(
    <ApplicationsLocaleProvider>
      <RouterProvider router={router} />
    </ApplicationsLocaleProvider>,
  );
  const opened = await act(async () =>
    handle.current!.openForAssistant(
      {
        pageId: 'stats',
        workspace: { target: 'tab', reuse: 'match' },
      },
      digest,
    ),
  );
  expect(opened!.created).toBe(true);
  const first = await pageWorkspace.whenReady(
    opened!.tabId,
    'stats',
    digest,
    opened!.stillSelected,
  );
  const region = await screen.findByRole('textbox', { name: 'region' });
  fireEvent.change(region, { target: { value: 'typed-by-user' } });
  expect(() => pageWorkspace.resolve(first, 'filter')).toThrow();
  const fresh = pageWorkspace.capture()!;
  const { instance, isCurrent } = pageWorkspace.resolve(fresh, 'filter');
  const gateway = vi.fn(async () => ({
    status: 200,
    data: { visible: 'fresh projected value' },
    logs: [],
  }));
  const receipt = await act(async () =>
    instance.execute(
      { actionId: 'filter', values: { term: 'new' }, requestId: 'once' },
      gateway,
      isCurrent,
    ),
  );
  expect(receipt.status).toBe('success');
  expect(gateway).toHaveBeenCalledExactlyOnceWith(
    'lookup',
    expect.objectContaining({ query: { q: 'new', r: 'typed-by-user' } }),
  );
  expect(screen.getByRole('textbox', { name: 'Result' })).toHaveValue('fresh projected value');
  expect(screen.getByRole('textbox', { name: 'term' })).toHaveValue('new');
  expect(region).toHaveValue('typed-by-user');
  expect(direct).not.toHaveBeenCalled();
  router.dispose();
});
