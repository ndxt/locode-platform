import { describe, expect, it, vi } from 'vitest';
import { mergeLocodePageDraftToSchema, loadLocodeRuntimePage } from './runtime-api';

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
});
