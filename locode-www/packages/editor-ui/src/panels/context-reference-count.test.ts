import { describe, expect, it } from 'vitest';
import type { PageSchema } from '@shenbi/schema';
import { analyzePageContextReferences, countContextReferences } from './context-reference-count';

describe('analyzePageContextReferences', () => {
  it('counts component expression roots and ignores accidental plain strings', () => {
    const schema: PageSchema = {
      id: 'page-1',
      name: 'Page 1',
      state: {
        tableData: { type: 'object', default: {} },
        plain: { type: 'string', default: '' },
      },
      body: [
        {
          id: 'table-1',
          component: 'Table',
          props: {
            dataSource: '{{ state.tableData.objList }}',
            placeholder: 'state.plain',
          },
        },
      ],
    };

    const report = analyzePageContextReferences(schema);

    expect(report.counts.state.tableData).toBe(1);
    expect(report.counts.state.plain).toBe(0);
    expect(report.unused.state).toContain('plain');
    expect(countContextReferences(schema, 'tableData', 'state')).toBe(1);
  });

  it('counts component events, method bodies, nested chains and skips method self calls', () => {
    const schema: PageSchema = {
      id: 'page-1',
      name: 'Page 1',
      params: {
        projectId: 'p1',
      },
      state: {
        loading: { type: 'boolean', default: false },
        result: { type: 'string', default: '' },
      },
      methods: {
        query: {
          body: [
            { type: 'setState', key: 'loading', value: '{{ params.projectId }}' },
            {
              type: 'condition',
              if: '{{ state.loading }}',
              then: [{ type: 'setState', key: 'result', value: '{{ state.loading }}' }],
            },
          ],
        },
        handleTable: {
          body: [{ type: 'callMethod', name: 'query' }],
        },
        selfOnly: {
          body: [{ type: 'callMethod', name: 'selfOnly' }],
        },
      },
      body: [
        {
          id: 'button-1',
          component: 'Button',
          events: {
            onClick: [{ type: 'callMethod', name: 'handleTable' }],
          },
        },
      ],
    };

    const report = analyzePageContextReferences(schema);

    expect(report.counts.state.loading).toBe(3);
    expect(report.counts.state.result).toBe(1);
    expect(report.counts.param.projectId).toBe(1);
    expect(report.counts.method.query).toBe(1);
    expect(report.counts.method.handleTable).toBe(1);
    expect(report.counts.method.selfOnly).toBe(0);
    expect(report.unused.method).toContain('selfOnly');
  });

  it('counts lifecycle, watcher, computed, dataSource and syncToUrl references', () => {
    const schema: PageSchema = {
      id: 'page-1',
      name: 'Page 1',
      params: {
        keyword: '',
      },
      state: {
        filters: { type: 'object', default: {} },
        loading: { type: 'boolean', default: false },
      },
      computed: {
        visible: {
          deps: ['state.filters'],
          expr: '{{ params.keyword }}',
        },
      },
      dataSources: {
        list: {
          api: {
            url: '{{ params.keyword }}',
            params: {
              loading: '{{ state.loading }}',
            },
          },
        } as never,
      },
      methods: {
        query: { body: [] },
      },
      lifecycle: {
        onMount: [{ type: 'callMethod', name: 'query' }],
      },
      watchers: [
        {
          watch: ['state.loading', 'params.keyword'],
          methodName: 'query',
          handler: [{ type: 'setState', key: 'filters', value: '{{ params.keyword }}' }],
        },
      ],
      syncToUrl: [{ stateKey: 'filters', queryKey: 'filters' }],
      body: [],
    };

    const report = analyzePageContextReferences(schema);

    expect(report.counts.state.filters).toBe(3);
    expect(report.counts.state.loading).toBe(2);
    expect(report.counts.param.keyword).toBe(4);
    expect(report.counts.method.query).toBe(2);
  });
});
