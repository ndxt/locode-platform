import { describe, expect, it, vi } from 'vitest';
import {
  createLocodeGatewayExecutor,
  mergeLocodePageDraftToSchema,
  loadLocodeRuntimePage,
} from './runtime-api';

describe('locode runtime page loader', () => {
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
            body: [{ type: 'fetch', url: '/dde/debug/api-1' }],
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
          body: [{ type: 'fetch', url: '/dde/debug/api-1' }],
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

  it('loads page draft through the locode client', async () => {
    const request = vi.fn().mockResolvedValue({
      pageId: 'page-3',
      pageName: '页面三',
      pageDefinition: {
        body: [],
      },
    });

    const schema = await loadLocodeRuntimePage('page-3', { request } as any);

    expect(request).toHaveBeenCalledWith('/page/info/draft/page-3');
    expect(schema).toMatchObject({
      id: 'page-3',
      name: '页面三',
      body: [],
    });
  });

  it('executes runtime gateway through locode run endpoint', async () => {
    const request = vi.fn().mockResolvedValue({ objList: [{ id: 'row-1' }] });
    const executeGateway = createLocodeGatewayExecutor({ request } as any);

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

  it('falls back to debug gateway endpoint when run endpoint is unavailable', async () => {
    const unavailableError = Object.assign(new Error('not found'), { status: 404 });
    const request = vi
      .fn()
      .mockRejectedValueOnce(unavailableError)
      .mockResolvedValueOnce({ ok: true });
    const executeGateway = createLocodeGatewayExecutor({ request } as any);

    const result = await executeGateway('gateway-2', {
      method: 'POST',
      path: '',
      query: {},
      params: {},
      body: { id: '1' },
      headers: {},
    });

    expect(request).toHaveBeenNthCalledWith(1, '/dde/run/gateway-2', {
      method: 'POST',
      query: {},
      body: { id: '1' },
    });
    expect(request).toHaveBeenNthCalledWith(2, '/dde/debug/gateway-2', {
      method: 'POST',
      query: {},
      body: { id: '1' },
    });
    expect(result).toMatchObject({
      status: 200,
      data: { ok: true },
      logs: [],
    });
  });
});
