import { describe, expect, it, vi } from 'vitest';
import {
  createLocodeAuthorizedFetch,
  createLocodeGatewayDownloader,
  createLocodeGatewayExecutor,
  mergeLocodePageDraftToSchema,
  loadLocodeRuntimeApplication,
  loadLocodeRuntimePageDraftDetail,
  loadLocodeRuntimePageDetail,
} from './runtime-api';

type RuntimeClient = NonNullable<Parameters<typeof loadLocodeRuntimePageDetail>[1]>;

function createClient(request: unknown): RuntimeClient {
  return { request } as unknown as RuntimeClient;
}

describe('locode runtime page loader', () => {
  it.each([
    [
      'multipart',
      () => {
        const body = new FormData();
        body.append('file', new File(['ok'], 'report.txt'));
        return body;
      },
    ],
    ['blob', () => new Blob(['ok'], { type: 'application/octet-stream' })],
    ['array buffer', () => new Uint8Array([1, 2]).buffer],
    ['typed array', () => new Uint8Array([1, 2])],
    ['URL encoded form', () => new URLSearchParams({ fileId: 'file-1' })],
    ['stream', () => new ReadableStream()],
  ] as const)(
    'does not override the browser content type for a %s body',
    async (_kind, createBody) => {
      const baseFetch = vi.fn().mockResolvedValue(new Response('{}'));
      const runtimeFetch = createLocodeAuthorizedFetch(baseFetch);
      const body = createBody();
      await runtimeFetch('/file/upload/whole', { method: 'POST', body });
      const init = baseFetch.mock.calls[0]?.[1] as RequestInit;
      expect(new Headers(init.headers).has('Content-Type')).toBe(false);
      expect(init.body).toBe(body);
      expect(init.credentials).toBe('include');
    },
  );

  it('retains the default JSON header for serialized request bodies', async () => {
    const baseFetch = vi.fn().mockResolvedValue(new Response('{}'));
    await createLocodeAuthorizedFetch(baseFetch)('/dde/run/save', {
      method: 'POST',
      body: '{"value":1}',
    });
    expect(new Headers(baseFetch.mock.calls[0]?.[1]?.headers).get('Content-Type')).toBe(
      'application/json',
    );
  });

  it('keeps an explicitly provided content type', async () => {
    const baseFetch = vi.fn().mockResolvedValue(new Response('{}'));
    await createLocodeAuthorizedFetch(baseFetch)('/file/upload/range', {
      method: 'POST',
      body: 'raw bytes',
      headers: { 'Content-Type': 'application/octet-stream' },
    });
    expect(new Headers(baseFetch.mock.calls[0]?.[1]?.headers).get('Content-Type')).toBe(
      'application/octet-stream',
    );
  });

  it('keeps agent runtime fetch actions out of the locode backend proxy', async () => {
    const baseFetch = vi.fn().mockResolvedValue(new Response('{}')) as unknown as typeof fetch;
    const runtimeFetch = createLocodeAuthorizedFetch(baseFetch);

    await runtimeFetch('/api/agent/runtime/knowledge/bases', {
      method: 'POST',
      body: JSON.stringify({ knowledgeBaseId: 'kb-1' }),
    });

    expect(baseFetch).toHaveBeenCalledWith(
      '/api/agent/runtime/knowledge/bases',
      expect.objectContaining({
        method: 'POST',
      }),
    );
  });

  it('merges object pageDefinition with dataStructure', () => {
    const schema = mergeLocodePageDraftToSchema({
      pageId: 'page-1',
      pageName: '页面一',
      pageDefinition: {
        body: [{ id: 'root', component: 'Container' }],
        computed: {
          total: {
            deps: ['state.list'],
            expr: '{{state.list.length}}',
          },
        },
      },
      dataStructure: {
        state: {
          list: { default: [] },
        },
        params: {
          id: '{{params.id}}',
        },
        methods: {
          load: {
            body: [],
          },
        },
        lifecycle: {
          onMount: [],
        },
      },
    });

    expect(schema).toEqual({
      id: 'page-1',
      name: '页面一',
      body: [{ id: 'root', component: 'Container' }],
      computed: {
        total: {
          deps: ['state.list'],
          expr: '{{state.list.length}}',
        },
      },
      state: {
        list: { default: [] },
      },
      params: {
        id: '{{params.id}}',
      },
      methods: {
        load: {
          body: [],
        },
      },
      lifecycle: {
        onMount: [],
      },
    });
  });

  it('normalizes legacy _component nodes returned by backend drafts', () => {
    const schema = mergeLocodePageDraftToSchema({
      pageId: 'page-legacy',
      pageName: '旧页面',
      pageDefinition: {
        body: [
          {
            id: 'root',
            _component: 'Container',
            children: [
              {
                id: 'child-1',
                _component: 'Typography.Text',
              },
            ],
          },
        ],
      },
    });

    expect(schema.body).toEqual([
      {
        id: 'root',
        component: 'Container',
        children: [
          {
            id: 'child-1',
            component: 'Typography.Text',
          },
        ],
      },
    ]);
  });

  it('parses string pageDefinition and falls back to appPageDefinition', () => {
    const schema = mergeLocodePageDraftToSchema({
      pageId: 'page-2',
      pageName: '页面二',
      pageDefinition: '',
      appPageDefinition: JSON.stringify({
        body: [{ component: 'Container' }],
      }),
      dataStructure: JSON.stringify({
        state: {
          ready: { default: true },
        },
      }),
    });

    expect(schema.id).toBe('page-2');
    expect(schema.name).toBe('页面二');
    expect(schema.body).toEqual([{ component: 'Container' }]);
    expect(schema.state).toEqual({
      ready: { default: true },
    });
  });

  it('merges draftDefinition page/structure shape back into page schema', () => {
    const schema = mergeLocodePageDraftToSchema({
      pageId: 'page-structure',
      pageName: '结构页面',
      page: {
        body: [{ id: 'root', component: 'Container' }],
      },
      structure: {
        methods: {
          query: {
            body: [{ type: 'fetch', url: '/dde/runDraft/api-1' }],
          },
        },
        lifecycle: {
          onMount: [{ type: 'callMethod', name: 'query' }],
        },
      },
    });

    expect(schema).toMatchObject({
      id: 'page-structure',
      name: '结构页面',
      body: [{ id: 'root', component: 'Container' }],
      methods: {
        query: {
          body: [{ type: 'fetch', url: '/dde/runDraft/api-1' }],
        },
      },
      lifecycle: {
        onMount: [{ type: 'callMethod', name: 'query' }],
      },
    });
  });

  it('supports nested pageDefinition page/structure JSON returned by definition endpoints', () => {
    const schema = mergeLocodePageDraftToSchema({
      pageId: 'page-nested',
      pageDefinition: JSON.stringify({
        page: {
          body: [{ component: 'Container' }],
        },
        structure: {
          lifecycle: {
            onMount: [{ type: 'message', level: 'info', content: 'mounted' }],
          },
        },
      }),
    });

    expect(schema.body).toEqual([{ component: 'Container' }]);
    expect(schema.lifecycle?.onMount).toEqual([
      { type: 'message', level: 'info', content: 'mounted' },
    ]);
  });

  it('loads published page definition through the locode client', async () => {
    const request = vi.fn().mockResolvedValue({
      page: {
        id: 'page-3',
        name: '页面三',
        body: [],
      },
    });

    const { schema } = await loadLocodeRuntimePageDetail('page-3', createClient(request));

    expect(request).toHaveBeenCalledWith('/page/info/definition/page-3');
    expect(request).not.toHaveBeenCalledWith('/page/info/draft/page-3');
    expect(schema).toMatchObject({
      id: 'page-3',
      name: '页面三',
      body: [],
    });
  });

  it.each([undefined, {}, { page: null, structure: {} }, { page: {} }])(
    'reports a missing formal definition for %j without falling back to drafts',
    async (response) => {
      const request = vi.fn().mockResolvedValue(response);

      await expect(
        loadLocodeRuntimePageDetail('missing-page', createClient(request)),
      ).rejects.toThrow('页面不存在或尚未发布');

      expect(request).toHaveBeenCalledWith('/page/info/definition/missing-page');
      expect(request).toHaveBeenCalledTimes(1);
    },
  );

  it('classifies formal HTTP 404 separately from network and permission failures', async () => {
    const request = vi
      .fn()
      .mockRejectedValue(Object.assign(new Error('Not found'), { status: 404 }));
    await expect(
      loadLocodeRuntimePageDetail('missing', createClient(request)),
    ).rejects.toMatchObject({ runtimePageError: 'definition' });
    request.mockRejectedValue(Object.assign(new Error('Forbidden'), { status: 403 }));
    await expect(
      loadLocodeRuntimePageDetail('missing', createClient(request)),
    ).rejects.toMatchObject({ status: 403, message: 'Forbidden' });
  });

  it('loads an explicit react-page draft without falling back from the published endpoint', async () => {
    const source = 'export default function Page() { return <main>草稿页面</main>; }';
    const request = vi.fn().mockResolvedValue({
      pageId: 'react-page-draft',
      pageName: 'React 草稿',
      applicationId: 'app-1',
      pageDefinition: {
        config: {
          type: 'react-page',
          source,
        },
      },
    });

    const detail = await loadLocodeRuntimePageDraftDetail(
      'react-page-draft',
      createClient(request),
    );

    expect(request).toHaveBeenCalledTimes(1);
    expect(request).toHaveBeenCalledWith('/page/info/draft/react-page-draft');
    expect(request).not.toHaveBeenCalledWith('/page/info/definition/react-page-draft');
    expect(detail).toMatchObject({
      pageId: 'react-page-draft',
      pageName: 'React 草稿',
      applicationId: 'app-1',
      reactPageSource: source,
      schema: {
        id: 'react-page-draft',
        name: 'React 草稿',
        config: {
          type: 'react-page',
          source,
        },
      },
    });
  });

  it('loads page detail with applicationId and topUnit metadata', async () => {
    const request = vi.fn().mockResolvedValue({
      pageId: 'page-detail',
      pageName: '详情页面',
      applicationId: 'app-1',
      topUnit: 'unit-1',
      pageDefinition: {
        body: [],
      },
    });

    const detail = await loadLocodeRuntimePageDetail('page-detail', createClient(request));

    expect(request).toHaveBeenCalledWith('/page/info/definition/page-detail');
    expect(detail).toMatchObject({
      pageId: 'page-detail',
      pageName: '详情页面',
      applicationId: 'app-1',
      topUnit: 'unit-1',
      schema: {
        id: 'page-detail',
        name: '详情页面',
        body: [],
      },
    });
  });

  it('extracts react-page source from runtime page definitions', async () => {
    const request = vi.fn().mockResolvedValue({
      pageId: 'react-page-detail',
      pageName: 'React 页面',
      applicationId: 'app-1',
      pageDefinition: {
        body: {
          id: 'root',
          component: 'Container',
          children: [],
        },
        config: {
          type: 'react-page',
          source: 'export default function Page() { return <main>React 页面</main>; }',
        },
      },
    });

    const detail = await loadLocodeRuntimePageDetail('react-page-detail', createClient(request));

    expect(detail.reactPageSource).toBe(
      'export default function Page() { return <main>React 页面</main>; }',
    );
    expect(detail.schema).toMatchObject({
      config: {
        type: 'react-page',
        source: 'export default function Page() { return <main>React 页面</main>; }',
      },
    });
  });

  it('extracts react-page project modules from runtime page definitions', async () => {
    const request = vi.fn().mockResolvedValue({
      pageId: 'react-page-project-detail',
      pageName: 'React 多文件页面',
      applicationId: 'app-1',
      pageDefinition: {
        body: {
          id: 'root',
          component: 'Container',
          children: [],
        },
        config: {
          type: 'react-page',
          version: 2,
          entry: 'index.page.tsx',
          source: `import { Panel } from './Panel';
export default function Page() {
  return <Panel />;
}`,
          modules: {
            './Panel.tsx': `export function Panel() {
  return <section>模块</section>;
}`,
          },
        },
      },
    });

    const detail = await loadLocodeRuntimePageDetail(
      'react-page-project-detail',
      createClient(request),
    );

    expect(detail.reactPageProject).toEqual({
      entryFileName: 'index.page.tsx',
      source: `import { Panel } from './Panel';
export default function Page() {
  return <Panel />;
}`,
      modules: {
        './Panel.tsx': `export function Panel() {
  return <section>模块</section>;
}`,
      },
    });
    expect(detail.reactPageSource).toBe(`import { Panel } from './Panel';
export default function Page() {
  return <Panel />;
}`);
  });

  it('preserves mobile page surface metadata from runtime page detail', async () => {
    const request = vi.fn().mockResolvedValue({
      page: {
        id: 'mobile-detail',
        name: '移动页面',
        surface: 'mobile',
        viewport: { mode: 'content', widthMode: 'fixed', width: 375 },
        body: [{ component: 'Button', children: '提交' }],
      },
    });

    const detail = await loadLocodeRuntimePageDetail('mobile-detail', createClient(request));

    expect(request).toHaveBeenCalledWith('/page/info/definition/mobile-detail');
    expect(detail.surface).toBe('mobile');
    expect(detail.schema).toMatchObject({
      id: 'mobile-detail',
      name: '移动页面',
      surface: 'mobile',
      viewport: { mode: 'content', widthMode: 'fixed', width: 375 },
      body: [{ component: 'Button', children: '提交' }],
    });
  });

  it('parses object and string appSetUp from runtime application detail', async () => {
    const objectRequest = vi.fn().mockResolvedValue({
      applicationId: 'app-object',
      appName: '对象应用',
      logoFileId: 'logo-object',
      appSetUp: { pageCode: 'page-object' },
    });
    const stringRequest = vi.fn().mockResolvedValue({
      applicationId: 'app-string',
      appName: '字符串应用',
      appSetUp: JSON.stringify({ pageCode: 'page-string' }),
    });

    await expect(
      loadLocodeRuntimeApplication('app-object', createClient(objectRequest)),
    ).resolves.toMatchObject({
      applicationId: 'app-object',
      logoFileId: 'logo-object',
      appSetUp: { pageCode: 'page-object' },
    });
    await expect(
      loadLocodeRuntimeApplication('app-string', createClient(stringRequest)),
    ).resolves.toMatchObject({
      applicationId: 'app-string',
      appSetUp: { pageCode: 'page-string' },
    });
    expect(objectRequest).toHaveBeenCalledTimes(1);
    expect(objectRequest).toHaveBeenCalledWith('/app/info/app-object');
    expect(stringRequest).toHaveBeenCalledTimes(1);
    expect(stringRequest).toHaveBeenCalledWith('/app/info/app-string');
  });

  it('executes runtime gateway through locode run endpoint', async () => {
    const request = vi.fn().mockResolvedValue({ objList: [{ id: 'row-1' }] });
    const executeGateway = createLocodeGatewayExecutor(createClient(request));

    const result = await executeGateway('gateway-1', {
      method: 'GET',
      path: '',
      query: { current: '1', pageSize: '20' },
      params: {},
      body: undefined,
      headers: {},
    });

    expect(request).toHaveBeenCalledWith('/dde/run/gateway-1', {
      method: 'GET',
      query: { current: '1', pageSize: '20' },
    });
    expect(result).toMatchObject({
      status: 200,
      data: { objList: [{ id: 'row-1' }] },
      logs: [],
    });
  });

  it.each(['GET', 'POST', 'PUT', 'DELETE'] as const)(
    'does not fall back to debug gateway endpoint for %s when run endpoint is unavailable',
    async (method) => {
      const status = method === 'GET' ? 404 : 405;
      const message = method === 'GET' ? 'not found' : 'method not allowed';
      const unavailableError = Object.assign(new Error(message), { status });
      const request = vi.fn().mockRejectedValueOnce(unavailableError);
      const executeGateway = createLocodeGatewayExecutor(createClient(request));

      const result = await executeGateway(`gateway-${method.toLowerCase()}`, {
        method,
        path: '',
        query: { id: '1' },
        params: {},
        body: method === 'GET' ? undefined : { id: '1' },
        headers: {},
      });

      expect(request).toHaveBeenCalledTimes(1);
      expect(request).toHaveBeenCalledWith(`/dde/run/gateway-${method.toLowerCase()}`, {
        method,
        query: { id: '1' },
        ...(method === 'GET' || method === 'DELETE' ? {} : { body: { id: '1' } }),
      });
      expect(result).toMatchObject({
        status,
        data: { error: message },
        logs: [],
      });
    },
  );

  it('forwards PUT bodies and omits DELETE bodies for runtime gateway requests', async () => {
    const request = vi.fn().mockResolvedValue({ ok: true });
    const executeGateway = createLocodeGatewayExecutor(createClient(request));

    await executeGateway('gateway-put', {
      method: 'PUT',
      path: '',
      query: { id: '1' },
      params: {},
      body: { name: 'Alice' },
      headers: {},
    });
    await executeGateway('gateway-delete', {
      method: 'DELETE',
      path: '',
      query: { id: '1' },
      params: {},
      body: { id: '1' },
      headers: {},
    });

    expect(request).toHaveBeenNthCalledWith(1, '/dde/run/gateway-put', {
      method: 'PUT',
      query: { id: '1' },
      body: { name: 'Alice' },
    });
    expect(request).toHaveBeenNthCalledWith(2, '/dde/run/gateway-delete', {
      method: 'DELETE',
      query: { id: '1' },
    });
  });

  it('downloads runtime gateway file responses through locode run endpoint', async () => {
    const createObjectUrl = vi.fn().mockResolvedValue('blob:gateway-export');
    const downloadGateway = createLocodeGatewayDownloader({
      createObjectUrl,
    } as unknown as RuntimeClient);

    const result = await downloadGateway('gateway-export', {
      method: 'GET',
      path: '',
      query: { blankCertType: '1' },
      params: {},
      body: undefined,
      headers: {},
      filename: '空白证使用情况统计.xlsx',
    });

    expect(createObjectUrl).toHaveBeenCalledWith('/dde/run/gateway-export', {
      method: 'GET',
      query: { blankCertType: '1' },
    });
    expect(result).toEqual({
      url: 'blob:gateway-export',
      filename: '空白证使用情况统计.xlsx',
      status: 200,
    });
  });

  it('forwards POST and PUT bodies for runtime gateway file downloads', async () => {
    const createObjectUrl = vi.fn().mockResolvedValue('blob:gateway-export');
    const downloadGateway = createLocodeGatewayDownloader({
      createObjectUrl,
    } as unknown as RuntimeClient);

    await downloadGateway('gateway-export-post', {
      method: 'POST',
      path: '',
      query: { preview: '0' },
      params: {},
      body: { startDate: '2026-06-01', blankCertType: '1' },
      headers: {},
      filename: '导出结果.xlsx',
    });
    await downloadGateway('gateway-export-put', {
      method: 'PUT',
      path: '',
      query: { id: 'A001' },
      params: {},
      body: { status: 'ready' },
      headers: {},
    });

    expect(createObjectUrl).toHaveBeenNthCalledWith(1, '/dde/run/gateway-export-post', {
      method: 'POST',
      query: { preview: '0' },
      body: { startDate: '2026-06-01', blankCertType: '1' },
    });
    expect(createObjectUrl).toHaveBeenNthCalledWith(2, '/dde/run/gateway-export-put', {
      method: 'PUT',
      query: { id: 'A001' },
      body: { status: 'ready' },
    });
  });
});

describe('runtime resource identity transport', () => {
  it('executes the scoped Gateway draft and downloads from the published endpoint', async () => {
    const request = vi.fn().mockResolvedValue({ id: 1 });
    const createObjectUrl = vi.fn().mockResolvedValue('blob:export');
    const client = { request, createObjectUrl } as unknown as RuntimeClient;
    const scope = { applicationId: 'app-a', kind: 'legacy' as const };
    const input = {
      method: 'GET',
      path: '',
      query: { id: '1' },
      params: {},
      body: undefined,
      headers: {},
    };

    await createLocodeGatewayExecutor(client, scope, true)('node-api', input);
    await createLocodeGatewayDownloader(client, scope)('node-api', input);

    const options = {
      method: 'GET',
      query: { id: '1' },
      headers: { 'X-Locode-Application-Id': 'app-a', 'X-Locode-Reference-Kind': 'legacy' },
    };
    expect(request).toHaveBeenCalledExactlyOnceWith('/dde/runDraft/node-api', options);
    expect(createObjectUrl).toHaveBeenCalledExactlyOnceWith('/dde/run/node-api', options);
  });

  it('passes app scope outside business params and adopts canonical page identity', async () => {
    const request = vi.fn().mockResolvedValue({
      pageId: 'artifact-page',
      applicationId: 'app-a',
      pageDefinition: { id: 'node-page', body: [] },
    });
    const result = await loadLocodeRuntimePageDraftDetail('node-page', createClient(request), {
      applicationId: 'app-a',
    });
    expect(request).toHaveBeenCalledExactlyOnceWith('/page/info/draft/node-page', {
      headers: { 'X-Locode-Application-Id': 'app-a' },
    });
    expect(result.pageId).toBe('artifact-page');
    expect(result.schema.id).toBe('artifact-page');
  });
  it('does not re-execute a failed business request or switch to a draft', async () => {
    const request = vi.fn().mockRejectedValue(new Error('denied'));
    const execute = createLocodeGatewayExecutor(createClient(request), { applicationId: 'app-a' });
    const result = await execute('node-api', {
      method: 'POST',
      body: { value: 1 },
      path: '',
      query: {},
      params: {},
      headers: {},
    });
    expect(request).toHaveBeenCalledExactlyOnceWith(
      '/dde/run/node-api',
      expect.objectContaining({
        body: { value: 1 },
        query: {},
        headers: { 'X-Locode-Application-Id': 'app-a' },
      }),
    );
    expect(result.status).not.toBe(200);
  });
});
