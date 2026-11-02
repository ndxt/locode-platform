import { describe, expect, it } from 'vitest';
import { validatePage } from '../validation/page';

const page = (patch: Record<string, unknown> = {}) => ({
  id: 'page',
  name: 'Page',
  body: { id: 'root', component: 'Container', children: [] },
  ...patch,
});

describe('page validation', () => {
  it('reports original invalid structures instead of discarding them', () => {
    expect(validatePage(null, 'page').map((issue) => issue.code)).toEqual(['page.documentInvalid']);
    expect(
      validatePage({ body: [null], methods: { bad: [] } }, 'page').map(
        (issue) => issue.target.path,
      ),
    ).toEqual(['/body/0', '/methods/bad/body']);
  });

  it('accepts optional page identity metadata held by the file envelope', () => {
    expect(validatePage({ body: { component: 'Container' } }, 'page')).toEqual([]);
  });

  it('reports duplicate node ids with the exact occurrence path', () => {
    const issues = validatePage(
      page({
        body: [
          { id: 'duplicate', component: 'Input' },
          { id: 'duplicate', component: 'Input' },
        ],
      }),
      'page',
    );
    expect(issues).toEqual([
      expect.objectContaining({
        code: 'page.nodeIdDuplicate',
        target: { path: '/body/1/id', nodeId: 'duplicate' },
      }),
    ]);
  });

  it('uses contract required properties without guessing business values', () => {
    expect(
      validatePage(page({ body: { id: 'model', component: 'Model', props: {} } }), 'page'),
    ).toEqual([
      expect.objectContaining({
        code: 'page.componentPropRequired',
        params: { component: 'Model', field: 'fileId' },
        target: { path: '/body/props/fileId', nodeId: 'model', fieldKey: 'fileId' },
      }),
    ]);
    expect(
      validatePage(page({ body: { component: 'Modal', props: { open: false } } }), 'page'),
    ).toEqual([]);
  });

  it('treats runtime-controlled dialogs as configured, without masking ordinary modal required props', () => {
    expect(
      validatePage(
        page({
          dialogs: [
            { id: 'dialog', component: 'Modal' },
            { id: 'drawer', component: 'Drawer' },
          ],
        }),
        'page',
      ),
    ).toEqual([]);
    expect(validatePage(page({ body: { component: 'Modal' } }), 'page')).toEqual([
      expect.objectContaining({
        code: 'page.componentPropRequired',
        params: { component: 'Modal', field: 'open' },
      }),
    ]);
  });

  it('checks the actual surface contract and accepts unknown extension components', () => {
    const document = page({ body: { component: 'Model' } });
    expect(
      validatePage(document, 'page').some((issue) => issue.code === 'page.componentPropRequired'),
    ).toBe(true);
    expect(validatePage(document, 'mobile')).toEqual([]);
    expect(validatePage(page({ body: { component: 'CustomBusinessComponent' } }), 'page')).toEqual(
      [],
    );
  });

  it('reports only the highest constant-hidden ancestor, retaining independent required issues', () => {
    const issues = validatePage(
      page({
        body: {
          id: 'hidden',
          component: 'Container',
          if: '{{ false }}',
          children: [{ id: 'child', component: 'Model', show: false }],
        },
      }),
      'page',
    );
    expect(issues.filter((issue) => issue.code === 'page.nodeAlwaysHidden')).toEqual([
      expect.objectContaining({ level: 'warning', target: { path: '/body/if', nodeId: 'hidden' } }),
    ]);
    expect(issues.some((issue) => issue.target.path === '/body/children/0/props/fileId')).toBe(
      true,
    );
  });

  it('does not guess dynamic visibility, empty loops, CSS or closed dialog behavior', () => {
    expect(
      validatePage(
        page({
          state: { open: false },
          body: {
            component: 'Container',
            if: '{{ state.open }}',
            style: { display: 'none' },
            loop: { data: [] },
            children: [{ component: 'Modal', props: { open: false } }],
          },
        }),
        'page',
      ),
    ).toEqual([]);
  });

  it('walks real nodes in slots, columns, fallbacks and named templates with escaped pointers', () => {
    const issues = validatePage(
      page({
        body: {
          component: 'Container',
          slots: { 'a/b': { component: 'Model' } },
          columns: [{ render: { component: 'Model' } }],
          errorBoundary: { fallback: { component: 'Model' } },
        },
        templates: { 'x~y': { component: 'Model' } },
      }),
      'page',
    );
    expect(issues.map((issue) => issue.target.path)).toEqual([
      '/body/slots/a~1b/props/fileId',
      '/body/columns/0/render/props/fileId',
      '/body/errorBoundary/fallback/props/fileId',
      '/templates/x~0y/props/fileId',
    ]);
  });

  it('checks action contracts once across nested chains and local references', () => {
    const issues = validatePage(
      page({
        methods: {
          save: {
            body: [
              {
                type: 'condition',
                if: false,
                then: [
                  { type: 'callMethod', name: 'missing' },
                  { type: 'fetch', datasource: 'missing' },
                ],
                else: [{ type: 'message' }],
              },
            ],
          },
        },
      }),
      'page',
    );
    expect(issues.map((issue) => [issue.code, issue.target.path])).toEqual([
      ['page.methodNotFound', '/methods/save/body/0/then/0/name'],
      ['page.datasourceNotFound', '/methods/save/body/0/then/1/datasource'],
      ['page.actionParamRequired', '/methods/save/body/0/else/0/content'],
    ]);
  });

  it('does not treat zero or false as missing action parameters', () => {
    expect(
      validatePage(
        page({
          methods: {
            save: {
              body: [
                { type: 'setState', key: 'count', value: 0 },
                { type: 'setState', key: 'open', value: false },
                { type: 'setState', key: 'text', value: '' },
                { type: 'setState', key: 'selection', value: null },
              ],
            },
          },
        }),
        'page',
      ),
    ).toEqual([]);
  });

  it('walks lifecycle, watchers, datasource callbacks and node events without duplicated rules', () => {
    const issues = validatePage(
      page({
        lifecycle: { onMount: [{ type: 'callMethod', name: 'missing' }] },
        watchers: [{ handler: [{ type: 'callMethod', name: 'missing' }] }],
        dataSources: { rows: { onSuccess: [{ type: 'callMethod', name: 'missing' }] } },
        body: {
          component: 'Button',
          events: { onClick: [{ type: 'callMethod', name: 'missing' }] },
        },
      }),
      'page',
    );
    expect(issues.map((issue) => issue.target.path)).toEqual([
      '/lifecycle/onMount/0/name',
      '/watchers/0/handler/0/name',
      '/dataSources/rows/onSuccess/0/name',
      '/body/events/onClick/0/name',
    ]);
  });

  it('reports unsupported field placement but no unused, style or type-inference advice', () => {
    const issues = validatePage(
      page({
        state: { unused: 1 },
        methods: { unused: { body: [] } },
        body: { component: 'Button', visible: false, props: { onClick: [] } },
      }),
      'page',
    );
    expect(issues.map((issue) => issue.code)).toEqual([
      'page.nodeFieldUnsupported',
      'page.eventInProps',
    ]);
  });

  it('accepts mixed text children and contract-declared mobile callback props', () => {
    expect(
      validatePage(
        page({
          body: {
            component: 'Container',
            children: ['Hello', '{{ params.name }}', { component: 'Input' }],
          },
        }),
        'page',
      ),
    ).toEqual([]);
    expect(
      validatePage(
        page({
          body: { component: 'PullToRefresh', props: { onRefresh: '{{ methods.refresh }}' } },
        }),
        'mobile',
      ),
    ).toEqual([]);
  });
});
