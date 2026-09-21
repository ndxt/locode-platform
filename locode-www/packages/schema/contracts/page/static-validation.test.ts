import { describe, expect, it } from 'vitest';
import { validatePageStaticDocument } from './static-validation';
import type { PageSchema } from '../../types';

describe('generated page contract mistakes', () => {
  it('warns about literal inline interpolation while allowing full expressions and source examples', () => {
    const result = validatePageStaticDocument(
      {
        id: 'parameters',
        name: 'Parameters',
        body: {
          id: 'text',
          component: 'Typography.Paragraph',
          children: '编号：{{ params.recordId }}',
          props: { title: '视图：{{ params.view }}', style: { color: 'red' } },
        },
      },
      { checks: ['schema'] },
    );
    expect(result.ok).toBe(true);
    expect(result.issues.map((issue) => [issue.ruleId, issue.target, issue.severity])).toEqual([
      ['inline-expression-not-evaluated', 'body.children', 'warning'],
      ['inline-expression-not-evaluated', 'body.props.title', 'warning'],
    ]);
    const corrected = validatePageStaticDocument(
      {
        id: 'parameters',
        name: 'Parameters',
        body: {
          id: 'text',
          component: 'Typography.Paragraph',
          children: '{{ "编号：" + params.recordId }}',
          props: { title: '{{ params.view }}' },
        },
      },
      { checks: ['schema'] },
    );
    expect(corrected.issues).toEqual([]);
  });
  it('rejects ignored node text and invented actions in callbacks', () => {
    const result = validatePageStaticDocument({
      id: 'query-page',
      name: 'Query',
      body: { component: 'Button', id: 'search', text: '查询' },
      methods: {
        query: {
          body: [
            {
              type: 'callGateway',
              gatewayFileId: 'query-api',
              method: 'GET',
              onError: [{ type: 'message.error', content: '失败' }],
              onFinally: [{ type: 'form.resetFields', componentId: 'search-form' }],
            },
          ],
        },
      },
    });
    expect(result.ok).toBe(false);
    expect(result.issues.map((issue) => issue.ruleId)).toEqual(
      expect.arrayContaining(['node-text-unsupported', 'action-alias-unsupported']),
    );
    expect(
      result.issues.filter((issue) => issue.ruleId === 'action-alias-unsupported'),
    ).toHaveLength(2);
  });

  it('accepts children, component text props and platform actions', () => {
    const result = validatePageStaticDocument(
      {
        id: 'query-page',
        name: 'Query',
        body: {
          component: 'Button',
          id: 'search',
          children: '查询',
          props: { text: 'component-specific' },
          events: { onClick: [{ type: 'message', level: 'info', content: '就绪' }] },
        },
        methods: { reset: { body: [{ type: 'resetForm', formRef: 'search-form' }] } },
      },
      { checks: ['schema'] },
    );
    expect(result.issues).toEqual([]);
  });
});

describe('node visibility directives', () => {
  const page = (render: Record<string, unknown>) => ({
    id: 'list',
    name: 'List',
    body: { id: 'table', component: 'Table', props: { columns: [{ key: 'actions', render }] } },
  });
  it('rejects the ignored visible field in a table row action', () => {
    const result = validatePageStaticDocument(
      page({ id: 'submit', component: 'Button', visible: "{{ record.reviewState === 'draft' }}" }),
      { checks: ['schema'] },
    );
    expect(result.ok).toBe(false);
    expect(result.issues).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          ruleId: 'node-visible-unsupported',
          nodeId: 'submit',
        }),
      ]),
    );
  });
  it('preserves if/show directives and component props.visible', () => {
    const result = validatePageStaticDocument(
      page({
        id: 'submit',
        component: 'Button',
        if: false,
        show: false,
        props: { visible: false },
      }),
      { checks: ['schema'] },
    );
    expect(result.ok).toBe(true);
  });
});

describe('page method shape', () => {
  const page = { id: 'form', name: 'Form', body: { id: 'root', component: 'Container' } };
  it.each([[], null, { save: [] }, { save: {} }, { save: { body: {} } }])(
    'rejects malformed methods without silently passing static validation: %j',
    (methods) => {
      const result = validatePageStaticDocument({ ...page, methods }, { checks: ['schema'] });
      expect(result.ok).toBe(false);
      expect(result.issues.some((issue) => issue.ruleId.startsWith('page-method'))).toBe(true);
    },
  );
  it('accepts absent methods and canonical empty action bodies', () => {
    expect(validatePageStaticDocument(page, { checks: ['schema'] }).ok).toBe(true);
    expect(
      validatePageStaticDocument(
        { ...page, methods: { save: { params: ['values'], body: [] } } },
        { checks: ['schema'] },
      ).ok,
    ).toBe(true);
  });
});

describe('page executable action contracts', () => {
  const page = { id: 'form', name: 'Form', body: { id: 'root', component: 'Container' } };
  it('rejects wrapped action parameters including nested callbacks', () => {
    const result = validatePageStaticDocument(
      {
        ...page,
        methods: {
          save: {
            body: [
              { type: 'setState', param: { key: 'loading', value: true } },
              { type: 'condition', if: true, then: [{ type: 'callMethod', target: 'save' }] },
            ],
          },
        },
      },
      { checks: ['schema'] },
    );
    expect(result.issues.map((issue) => issue.target)).toEqual([
      'methods.save.body[0].key',
      'methods.save.body[0].value',
      'methods.save.body[1].then[0].name',
    ]);
  });
  it('checks event actions and rejects a node-level actionChain', () => {
    const result = validatePageStaticDocument({
      ...page,
      body: {
        id: 'save',
        component: 'Button',
        actionChain: [],
        events: { onClick: [{ type: 'callMethod', methodName: 'save' }] },
      },
    });
    expect(result.issues.map((issue) => issue.ruleId)).toEqual(
      expect.arrayContaining(['event-action-chain-misplaced', 'action-parameter-missing']),
    );
  });
  it('accepts explicit null/false/zero values and custom actions', () => {
    const result = validatePageStaticDocument(
      {
        ...page,
        methods: {
          save: {
            body: [
              ...[null, false, 0].map((value) => ({ type: 'setState', key: 'value', value })),
              { type: 'callMethod', name: 'save', params: {} },
              { type: 'custom-extension' },
            ],
          },
        },
      },
      { checks: ['schema'] },
    );
    expect(result.ok).toBe(true);
  });
  it('rejects positional method arguments that the executor ignores', () => {
    const result = validatePageStaticDocument(
      {
        ...page,
        methods: {
          search: { body: [{ type: 'callMethod', name: 'query', args: ['{{ event }}'] }] },
        },
      },
      { checks: ['schema'] },
    );
    expect(result.issues).toContainEqual(
      expect.objectContaining({
        ruleId: 'method-args-unsupported',
        target: 'methods.search.body[0].args',
      }),
    );
  });
});

describe('form submit validation', () => {
  const check = (htmlType: string, clickMethod: string) =>
    validatePageStaticDocument(
      {
        id: 'form-page',
        name: 'Form',
        body: {
          component: 'Form',
          events: {
            onFinish: [{ type: 'callMethod', name: 'save', params: { values: '{{ event }}' } }],
          },
          children: [
            {
              component: 'Button',
              props: { htmlType },
              events: { onClick: [{ type: 'callMethod', name: clickMethod }] },
            },
          ],
        },
      },
      { checks: ['forms'] },
    );

  it('rejects the same save method before and after form validation', () => {
    expect(check('submit', 'save').issues.map((issue) => issue.ruleId)).toEqual([
      'form-submit-method-duplicated',
    ]);
  });
  it('preserves ordinary buttons and unrelated submit click actions', () => {
    expect(check('button', 'save').ok).toBe(true);
    expect(check('submit', 'trackClick').ok).toBe(true);
  });
});

const validListPage: PageSchema = {
  id: 'page-list',
  name: '采购批次列表',
  body: [
    {
      id: 'search-form',
      component: 'Form',
      props: { layout: 'inline' },
      children: [
        {
          id: 'batch-code-item',
          component: 'Form.Item',
          props: { name: 'batchCode', label: '批次号' },
          children: [{ id: 'batch-code-input', component: 'Input' }],
        },
        {
          id: 'search-button',
          component: 'Button',
          props: {
            icon: { component: 'Icon', props: { name: 'SearchOutlined' } },
          },
          children: '查询',
        },
      ],
      events: {
        onFinish: [
          {
            type: 'callMethod',
            name: 'query',
            params: { filters: { __type__: 'variable', value: 'event' } },
          },
        ],
      },
    },
    {
      id: 'batch-table',
      component: 'Table',
      props: {
        rowKey: 'id',
        dataSource: '{{ state.rows }}',
        pagination:
          '{{ ({ current: state.pagination.pageNo, pageSize: state.pagination.pageSize, total: state.pagination.totalRows }) }}',
      },
      columns: [
        { title: '批次号', dataIndex: 'batchCode', sorter: true },
        {
          title: '操作',
          key: 'actions',
          width: 160,
          fixed: 'right',
          render: {
            id: 'detail-button',
            component: 'Button',
            children: '详情',
          },
        },
      ],
      events: {
        onChange: [
          {
            type: 'callMethod',
            name: 'query',
            params: {
              filters: {
                __type__: 'expression',
                value:
                  '({ pageNo: event[0]?.current, pageSize: event[0]?.pageSize, sortField: event[2]?.field, sortOrder: event[2]?.order })',
              },
            },
          },
        ],
      },
    },
  ],
  methods: {
    query: {
      params: ['filters'],
      body: [
        {
          type: 'callGateway',
          gatewayFileId: 'api-list',
          method: 'POST',
          data: { __type__: 'variable', value: 'filters' },
        },
      ],
    },
  },
};

describe('validatePageStaticDocument', () => {
  it('passes a standard list page with named form fields, table event mapping and gateway call', () => {
    const result = validatePageStaticDocument(validListPage);

    expect(result.ok).toBe(true);
    expect(result.issues).toHaveLength(0);
  });

  it('reports duplicate node ids and missing page body', () => {
    const result = validatePageStaticDocument({
      id: 'bad-page',
      name: '坏页面',
      body: [],
      dialogs: [
        { id: 'dup', component: 'Modal' },
        { id: 'dup', component: 'Drawer' },
      ],
    });

    expect(result.ok).toBe(false);
    expect(result.issues.map((issue) => issue.ruleId)).toEqual(
      expect.arrayContaining(['page-body-empty', 'node-id-duplicate']),
    );
  });

  it('reports value controls inside Form.Item without props.name', () => {
    const result = validatePageStaticDocument({
      ...validListPage,
      body: [
        {
          id: 'form',
          component: 'Form',
          children: [
            {
              id: 'missing-name',
              component: 'Form.Item',
              props: { label: '仓库' },
              children: [{ id: 'warehouse-input', component: 'Select' }],
            },
          ],
        },
      ],
    });

    expect(result.ok).toBe(false);
    expect(result.issues.map((issue) => issue.ruleId)).toContain('form-item-name-missing');
  });

  it.each(['DictionaryPicker', 'UserPicker', 'UnitPicker', 'UnitUserPicker'])(
    'treats %s as a value control that requires a named Form.Item',
    (component) => {
      const result = validatePageStaticDocument({
        ...validListPage,
        body: [
          {
            id: 'form',
            component: 'Form',
            children: [
              {
                id: 'missing-name',
                component: 'Form.Item',
                props: { label: '系统目录' },
                children: [{ id: 'system-picker', component }],
              },
            ],
          },
        ],
      });

      expect(result.issues.map((issue) => issue.ruleId)).toContain('form-item-name-missing');
    },
  );

  it('validates dictionary catalog and mutually exclusive system formulas', () => {
    const result = validatePageStaticDocument({
      ...validListPage,
      body: [
        { id: 'dict', component: 'DictionaryPicker', props: { catalogCode: '   ' } },
        {
          id: 'users',
          component: 'UserPicker',
          props: { formula: 'currentUnit()', formulaCode: 'savedFormula' },
        },
      ],
    });

    expect(result.issues.map((issue) => issue.ruleId)).toEqual(
      expect.arrayContaining([
        'dictionary-picker-catalog-code-empty',
        'system-picker-formula-conflict',
      ]),
    );
  });

  it('reports unsafe gateway calls and legacy table expressions', () => {
    const result = validatePageStaticDocument({
      ...validListPage,
      body: [
        {
          id: 'table',
          component: 'Table',
          props: {
            pagination: '{{ state.pagination }}',
          },
          columns: [
            { title: '名称', dataIndex: 'name', render: '{{ value }}' },
            { title: '操作', key: 'actions' },
          ],
        },
      ],
      methods: {
        query: {
          body: [
            {
              type: 'callGateway',
              data: { keyword: 'abc' },
            },
          ],
        },
      },
    });

    expect(result.ok).toBe(false);
    expect(result.issues.map((issue) => issue.ruleId)).toEqual(
      expect.arrayContaining([
        'gateway-file-id-missing',
        'gateway-data-method-missing',
        'table-pagination-state-direct',
        'table-column-render-string',
        'table-action-column-render-missing',
      ]),
    );
  });

  it('reports deprecated Ant Design props and visible expression text in descriptions', () => {
    const result = validatePageStaticDocument({
      ...validListPage,
      body: [
        {
          id: 'drawer',
          component: 'Drawer',
          props: { width: 560, destroyOnClose: true },
        },
        {
          id: 'detail',
          component: 'Descriptions',
          children: [
            {
              id: 'status',
              component: 'Descriptions.Item',
              props: { label: '状态' },
              children: '{{ state.detail.statusText }}',
            },
          ],
        },
      ],
    });

    expect(result.ok).toBe(false);
    expect(result.issues.map((issue) => issue.ruleId)).toEqual(
      expect.arrayContaining([
        'drawer-width-deprecated',
        'destroy-on-close-deprecated',
        'descriptions-item-expression-children',
      ]),
    );
  });
});
