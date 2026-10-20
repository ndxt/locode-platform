import { App as AntdApp } from 'antd';
import userEvent from '@testing-library/user-event';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { getAdminPageModule } from '@shenbi/editor-plugin-admin';
import {
  createDictionaryHostInvoker,
  createValidationRuleHostInvoker,
  createPermissionExpressionHostInvoker,
} from '../../../../../packages/editor-plugins/dictionary/src/resource-host';
import { ProjectResourcesView } from '../../../../../packages/editor-plugins/dictionary/src/components/ProjectResourcesView';
import { AdminDatabaseView } from '../../../../../packages/editor-plugins/admin/src/components/AdminDatabaseView';
import { createResourceRegressionContext } from './resource-regression-harness';

const resource = (id: string) => ({
  serviceId: id,
  serviceName: id,
  serviceType: 'D',
  serviceUrl: `jdbc:h2:mem:${id}`,
});
const unavailable = {
  code: 611,
  message: 'The project is deleted or unavailable.',
  data: { object: { status: 'rejected', code: 'PROJECT_WRITE_APPLICATION_UNAVAILABLE' } },
};
const ok = (data: unknown) =>
  new Response(JSON.stringify({ code: 0, data }), {
    headers: { 'Content-Type': 'application/json' },
  });

beforeEach(() => {
  vi.stubGlobal(
    'ResizeObserver',
    class {
      observe() {}
      unobserve() {}
      disconnect() {}
    },
  );
  vi.stubGlobal('matchMedia', () => ({
    matches: false,
    addListener() {},
    removeListener() {},
    addEventListener() {},
    removeEventListener() {},
  }));
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

function mockServer() {
  let projectRows = [resource('external')];
  let listFails = false;
  const fetcher = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = new URL(String(input));
    const path = url.pathname.replace('/__resource_test_api', '');
    if (path === '/res/service') {
      if (listFails) return new Response(JSON.stringify(unavailable));
      return ok({
        objList: [resource('normal-db'), resource('deleted-project-db')],
        pageDesc: { totalRows: 2 },
      });
    }
    if (path === '/res/service/deleted-project-db/write-state')
      return new Response(JSON.stringify(unavailable));
    if (path.endsWith('/write-state'))
      return ok({ serviceId: path.split('/')[3], expectedGenerations: {} });
    if (path === '/app/info/resources/services/app') return ok(projectRows);
    if (path === '/res/service/createH2/app') {
      projectRows = [...projectRows, resource('app:H2')];
      return ok('app:H2');
    }
    if (init?.method === 'DELETE') return ok(null);
    return ok([]);
  });
  vi.stubGlobal('fetch', fetcher);
  return {
    fetcher,
    failList: () => {
      listFails = true;
    },
  };
}

describe('resource UI through production command handlers and HTTP client', () => {
  it.each([
    ['dictionary', createDictionaryHostInvoker, { catalogCode: 'created-resource' }],
    ['rule', createValidationRuleHostInvoker, { ruleId: 'created-resource' }],
    ['expression', createPermissionExpressionHostInvoker, { formulaCode: 'created-resource' }],
  ] as const)(
    'associates a created %s through real command bindings and transport',
    async (_, createInvoker, payload) => {
      const f = mockServer();
      const { context } = createResourceRegressionContext();
      expect((await createInvoker(context)('create', payload)).ok).toBe(true);
      const writes = f.fetcher.mock.calls.filter(([, init]) => init?.method === 'POST');
      expect(writes).toHaveLength(2);
      expect(String(writes[1]![0])).toMatch(/\/app\/info\/resources$/);
      expect(new Headers(writes[1]![1]?.headers).get('X-Project-Generation')).toBe(
        '9007199254740993',
      );
    },
  );
  it('reads the global resource list without establishing any write baseline', async () => {
    const f = mockServer();
    const { bindings } = createResourceRegressionContext();
    const result = await bindings['locode.admin.database.list']!({ topUnit: 'tenant' });
    expect(result).toMatchObject({
      objList: [{ serviceId: 'normal-db' }, { serviceId: 'deleted-project-db' }],
    });
    expect(f.fetcher).toHaveBeenCalledTimes(1);
    expect(String(f.fetcher.mock.calls[0]![0])).toContain('/res/service?');
  });

  it('clears the previous tenant and ignores its late list response', async () => {
    let completeOld!: (value: Response) => void;
    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: RequestInfo | URL) => {
        const url = new URL(String(input));
        if (url.searchParams.get('topUnit') === 'tenant')
          return new Promise<Response>((resolve) => {
            completeOld = resolve;
          });
        return ok({ objList: [resource('new-tenant-db')], pageDesc: { totalRows: 1 } });
      }),
    );
    const first = createResourceRegressionContext();
    const next = createResourceRegressionContext({ topUnit: 'next' });
    const view = (f: typeof first) => (
      <AntdApp>
        <AdminDatabaseView
          selectionMode
          viewId="admin.resource.database"
          pageModule={getAdminPageModule('admin.resource.database')!}
          pluginContext={f.context}
          runtimeContext={f.runtimeContext}
        />
      </AntdApp>
    );
    const rendered = render(view(first));
    await waitFor(() => expect(completeOld).toBeDefined());
    rendered.rerender(view(next));
    await screen.findByText('new-tenant-db');
    await act(async () =>
      completeOld(ok({ objList: [resource('old-tenant-db')], pageDesc: { totalRows: 1 } })),
    );
    expect(screen.queryByText('old-tenant-db')).toBeNull();
    expect(screen.getByText('new-tenant-db')).toBeTruthy();
  });

  it('ignores a delayed project resource read after switching projects', async () => {
    let completeOld!: (value: Response) => void;
    const fetcher = vi.fn(async (input: RequestInfo | URL) => {
      if (new URL(String(input)).pathname.endsWith('/services/app'))
        return new Promise<Response>((resolve) => {
          completeOld = resolve;
        });
      return ok([resource('new-project-db')]);
    });
    vi.stubGlobal('fetch', fetcher);
    const first = createResourceRegressionContext();
    const next = createResourceRegressionContext({ applicationId: 'new-app' });
    const rendered = render(<ProjectResourcesView context={first.context} />);
    await waitFor(() => expect(completeOld).toBeDefined());
    rendered.rerender(<ProjectResourcesView context={next.context} />);
    await screen.findByText('new-project-db');
    await act(async () => completeOld(ok([resource('old-project-db')])));
    expect(screen.queryByText('old-project-db')).toBeNull();
    expect(screen.getByText('new-project-db')).toBeTruthy();
  });
  it('creates a local database and unlinks using the exact frozen BIGINT generation', async () => {
    const f = mockServer();
    const refresh = vi.fn();
    const { context } = createResourceRegressionContext({ onRefresh: refresh });
    render(
      <AntdApp>
        <ProjectResourcesView context={context} />
      </AntdApp>,
    );
    await screen.findByText('external');
    fireEvent.click(screen.getByLabelText('添加本地文件数据库'));
    fireEvent.click(await screen.findByRole('button', { name: '确认创建' }));
    await screen.findByText('app:H2');
    const create = f.fetcher.mock.calls.find(([url]) => String(url).includes('/createH2/'))!;
    expect(create[1]?.method).toBe('POST');
    expect(new Headers(create[1]?.headers).get('X-Project-Generation')).toBe('9007199254740993');
    await waitFor(() =>
      expect(screen.getByLabelText('解除资源关联').hasAttribute('disabled')).toBe(false),
    );
    await userEvent.click(screen.getByLabelText('解除资源关联'));
    await userEvent.click(await screen.findByRole('button', { name: /^解\s*除$/ }));
    await waitFor(() =>
      expect(f.fetcher.mock.calls.some(([, init]) => init?.method === 'DELETE')).toBe(true),
    );
    const unlink = f.fetcher.mock.calls.find(([, init]) => init?.method === 'DELETE')!;
    expect(new Headers(unlink[1]?.headers).get('X-Project-Generation')).toBe('9007199254740993');
    expect(refresh).toHaveBeenCalled();
  });

  it('rejects an uninitialized baseline before any HTTP mutation', async () => {
    const f = mockServer();
    const { context } = createResourceRegressionContext();
    delete context.backend!.captureProjectGeneration;
    render(<ProjectResourcesView context={context} />);
    expect((await screen.findByRole('alert')).textContent).toContain('项目版本上下文尚未加载');
    expect(screen.queryByLabelText('添加本地文件数据库')).toBeNull();
    expect(f.fetcher).not.toHaveBeenCalled();
  });

  it('does not upgrade the established view epoch when refreshing', async () => {
    const f = mockServer();
    let generation = '9007199254740993';
    const { context } = createResourceRegressionContext({ capture: () => generation });
    render(<ProjectResourcesView context={context} />);
    await screen.findByText('external');
    generation = '9007199254740994';
    fireEvent.click(screen.getByLabelText('刷新项目资源'));
    expect((await screen.findByRole('alert')).textContent).toContain('项目版本已变化');
    expect(f.fetcher.mock.calls.some(([, init]) => init?.method === 'POST')).toBe(false);
  });

  it('keeps all databases visible when one resource has an unavailable project', async () => {
    const f = mockServer();
    const { context, runtimeContext } = createResourceRegressionContext();
    render(
      <AntdApp>
        <AdminDatabaseView
          viewId="admin.resource.database"
          pageModule={getAdminPageModule('admin.resource.database')!}
          pluginContext={context}
          runtimeContext={runtimeContext}
        />
      </AntdApp>,
    );
    await screen.findByText('deleted-project-db');
    fireEvent.click(screen.getByText('deleted-project-db'));
    await waitFor(() =>
      expect(
        f.fetcher.mock.calls.some(([url]) =>
          String(url).endsWith('/deleted-project-db/write-state'),
        ),
      ).toBe(true),
    );
    expect(screen.getByText('normal-db')).toBeTruthy();
    expect(screen.getByText('deleted-project-db')).toBeTruthy();
    f.failList();
    fireEvent.click(screen.getAllByRole('button', { name: '搜索' })[0]!);
    await waitFor(() =>
      expect(screen.getAllByText('The project is deleted or unavailable.').length).toBeGreaterThan(
        0,
      ),
    );
    expect(screen.getByText('normal-db')).toBeTruthy();
    expect(screen.getByText('deleted-project-db')).toBeTruthy();
  });

  it('does not turn an initial list failure into an empty-data state', async () => {
    const f = mockServer();
    f.failList();
    const { context, runtimeContext } = createResourceRegressionContext();
    render(
      <AntdApp>
        <AdminDatabaseView
          viewId="admin.resource.database"
          pageModule={getAdminPageModule('admin.resource.database')!}
          pluginContext={context}
          runtimeContext={runtimeContext}
        />
      </AntdApp>,
    );
    await screen.findAllByText('The project is deleted or unavailable.');
    expect(screen.queryByText('暂无数据与服务。')).toBeNull();
  });

  it('retains a top-level generation when unlinking through the platform adapter', async () => {
    const f = mockServer();
    const { context } = createResourceRegressionContext();
    await context.commands!.execute('admin.invoke', {
      viewId: 'admin.myApplications',
      action: 'removeDispense',
      authorizationScope: 'application',
      params: {
        applicationId: 'app',
        resourceId: 'external',
        expectedGeneration: '9007199254740993',
        record: { applicationId: 'app', resourceId: 'external' },
      },
    });
    const unlink = f.fetcher.mock.calls.find(([, init]) => init?.method === 'DELETE')!;
    expect(unlink).toBeDefined();
    expect(new Headers(unlink[1]?.headers).get('X-Project-Generation')).toBe('9007199254740993');
  });
});
