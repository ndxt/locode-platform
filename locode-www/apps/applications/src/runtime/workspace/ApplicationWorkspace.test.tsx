import '@testing-library/jest-dom/vitest';
import { StrictMode } from 'react';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { createMemoryRouter, RouterProvider, useLocation } from 'react-router-dom';
import { afterEach, beforeAll, expect, it, vi } from 'vitest';
import type { PageSchema } from '@shenbi/schema';
import { ApplicationsLocaleProvider } from '../../locale';
import { RuntimePageView } from '../RuntimePageView';
import { ApplicationWorkspace } from './ApplicationWorkspace';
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
        applicationId="app"
        scope="test"
        restoreTabs={false}
        page={{ pageId, ready: true, title: schema.name }}
      >
        {pageId !== 'list' && reactSource ? (
          <WorkspaceReactPage
            source={reactSource}
            pageId={pageId}
            appId="app"
            params={Object.fromEntries(new URLSearchParams(location.search))}
          />
        ) : (
          <RuntimePageView
            schema={schema}
            fetcher={fetch}
            gatewayExecutor={gateway}
            applicationId="app"
            params={Object.fromEntries(new URLSearchParams(location.search))}
          />
        )}
      </ApplicationWorkspace>
    );
  }
  const router = createMemoryRouter([{ path: '*', element: <Harness /> }], {
    initialEntries: ['/app/app/page/list'],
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
  expect(router.state.location.pathname).toBe('/app/app/page/list');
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
    { pathname: '/app/app/page/edit', search: '?contractCode=B' },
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
    await router.navigate('/app/app/page/edit?contractCode=B', {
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
