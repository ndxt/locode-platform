import { describe, expect, it } from 'vitest';
import type { PageSchema } from '@shenbi/schema';
import { buildPageDerivedTestCases } from '../page-test-generator';
import type { TestTargetFile } from '../types';

const target: TestTargetFile = {
  id: 'page-list',
  name: '采购批次列表',
  fileType: 'page',
  path: '/基础档案/采购批次列表.page.json',
};

const listPage: PageSchema = {
  id: 'page-list',
  name: '采购批次列表',
  state: {
    filters: { type: 'object', default: {} },
    pagination: {
      type: 'object',
      default: { pageNo: 1, pageSize: 10, totalRows: 0 },
    },
  },
  body: [
    {
      id: 'search-form',
      component: 'Form',
      children: [
        {
          id: 'batch-code-item',
          component: 'Form.Item',
          props: { name: 'batchCode', label: '批次号' },
          children: [{ id: 'batch-code', component: 'Input' }],
        },
        {
          id: 'search-button',
          component: 'Button',
          children: '查询',
          events: {
            onClick: [
              {
                type: 'callMethod',
                name: 'query',
                params: { batchCode: 'BATCH-HYD' },
              },
            ],
          },
        },
        {
          id: 'reset-button',
          component: 'Button',
          children: '清空',
        },
      ],
    },
    {
      id: 'table',
      component: 'Table',
      props: {
        rowKey: 'id',
        dataSource: '{{ state.rows }}',
        columns: [
          { title: '批次号', dataIndex: 'batchCode', sorter: true },
          {
            title: '操作',
            key: 'actions',
            render: {
              id: 'actions',
              component: 'Space',
              children: [
                {
                  id: 'detail-button',
                  component: 'Button',
                  children: '详情',
                  events: {
                    onClick: [
                      {
                        type: 'setState',
                        key: 'detailVisible',
                        value: true,
                      },
                    ],
                  },
                },
                {
                  id: 'edit-button',
                  component: 'Button',
                  children: '编辑',
                  events: {
                    onClick: [
                      {
                        type: 'setState',
                        key: 'formVisible',
                        value: true,
                      },
                    ],
                  },
                },
                {
                  id: 'delete-popconfirm',
                  component: 'Popconfirm',
                  props: { title: '确认删除？' },
                  events: {
                    onConfirm: [
                      {
                        type: 'callGateway',
                        gatewayFileId: 'api-delete',
                        method: 'POST',
                        data: { id: '{{ record.id }}' },
                      },
                    ],
                  },
                  children: [{ id: 'delete-button', component: 'Button', children: '删除' }],
                },
              ],
            },
          },
        ],
      },
      events: {
        onChange: [
          {
            type: 'callMethod',
            name: 'query',
            params: {
              pageNo: 2,
              pageSize: 10,
              sortField: 'batchCode',
              sortOrder: 'asc',
            },
          },
        ],
      },
    },
  ],
  dialogs: [
    { id: 'detail-drawer', component: 'Drawer', props: { open: '{{ state.detailVisible }}' } },
    { id: 'form-modal', component: 'Modal', props: { open: '{{ state.formVisible }}' } },
  ],
  methods: {
    query: {
      params: ['payload'],
      body: [
        {
          type: 'callGateway',
          gatewayFileId: 'api-list',
          method: 'POST',
          data: { __type__: 'variable', value: 'payload' },
        },
      ],
    },
  },
};

describe('buildPageDerivedTestCases', () => {
  it('derives static and dynamic page tests from actual PageSchema nodes', () => {
    const cases = buildPageDerivedTestCases(target, listPage);

    expect(cases.some((item) => item.content.kind === 'page-static')).toBe(true);
    expect(cases.map((item) => item.name)).toEqual(
      expect.arrayContaining([
        '静态结构检查',
        '查询条件提交到列表接口',
        '表格分页参数',
        '表格排序参数',
        '详情入口打开抽屉',
        '编辑入口打开弹窗',
        '删除确认提交请求',
      ]),
    );
    expect(cases.map((item) => item.name)).not.toContain('表单校验与提交入口');
    const queryCase = cases.find((item) => item.name === '查询条件提交到列表接口');
    expect(queryCase?.content.kind).toBe('page');
    expect(queryCase?.content.kind === 'page' ? queryCase.content.steps : []).toEqual(
      expect.arrayContaining([expect.objectContaining({ type: 'assertGatewayPayload' })]),
    );
    const deleteCase = cases.find((item) => item.name === '删除确认提交请求');
    expect(deleteCase?.content.kind === 'page' ? deleteCase.content.steps : []).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ type: 'click' }),
        expect.objectContaining({ type: 'confirmPopconfirm' }),
        expect.objectContaining({ type: 'assertGatewayPayload' }),
      ]),
    );
  });

  it('does not invent behavior for components that are not present', () => {
    const cases = buildPageDerivedTestCases(target, {
      id: 'page-simple',
      name: '简单详情',
      body: [{ id: 'title', component: 'Typography.Title', children: '简单详情' }],
    });

    expect(cases.map((item) => item.name)).not.toContain('表格分页参数');
    expect(cases.map((item) => item.name)).not.toContain('详情入口打开抽屉');
    expect(cases.some((item) => item.content.kind === 'page-static')).toBe(true);
    expect(cases.map((item) => item.name)).toContain('页面基础可见性');
  });

  it('derives form submission tests only for standalone form pages', () => {
    const cases = buildPageDerivedTestCases(target, {
      id: 'page-form',
      name: '采购批次表单',
      body: [
        {
          id: 'form',
          component: 'Form',
          children: [
            {
              id: 'batch-code-item',
              component: 'Form.Item',
              props: { name: 'batchCode', label: '批次号', required: true },
              children: [{ id: 'batch-code', component: 'Input' }],
            },
          ],
        },
      ],
      methods: {
        submit: {
          body: [{ type: 'callGateway', gatewayFileId: 'api-save', method: 'POST', data: {} }],
        },
      },
    });

    expect(cases.map((item) => item.name)).toContain('表单校验与提交入口');
    expect(cases.map((item) => item.name)).toContain('表单成功提交请求');
    expect(cases.map((item) => item.name)).not.toContain('查询条件提交到列表接口');
    const submitCase = cases.find((item) => item.name === '表单成功提交请求');
    expect(submitCase?.content.kind === 'page' ? submitCase.content.steps : []).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ type: 'fill', locator: { nodeId: 'batch-code' } }),
        expect.objectContaining({ type: 'assertGatewayPayload' }),
      ]),
    );
  });

  it('derives detail visibility tests for detail pages', () => {
    const cases = buildPageDerivedTestCases(target, {
      id: 'page-detail',
      name: '采购批次详情',
      body: [
        {
          id: 'detail-card',
          component: 'Card',
          children: [
            {
              id: 'detail-desc',
              component: 'Descriptions',
              props: { dataSource: '{{ state.detail }}' },
              children: [
                {
                  id: 'batch-code',
                  component: 'Descriptions.Item',
                  props: { name: 'batchCode', label: '批次号' },
                },
              ],
            },
          ],
        },
      ],
    });

    expect(cases.map((item) => item.name)).toContain('详情内容可见');
    expect(cases.map((item) => item.name)).toContain('页面基础可见性');
  });
});
