import { describe, expect, it } from 'vitest';
import { convertFigmaToPageSchema } from './index';
import { sampleFigmaAdminPage } from './fixtures';

describe('convertFigmaToPageSchema', () => {
  it('maps vertical auto-layout frames to editable Container nodes', () => {
    const result = convertFigmaToPageSchema({
      name: 'Dashboard shell',
      document: {
        id: '0:1',
        name: 'Dashboard shell',
        type: 'FRAME',
        layoutMode: 'VERTICAL',
        itemSpacing: 16,
        paddingLeft: 24,
        paddingRight: 24,
        paddingTop: 20,
        paddingBottom: 20,
        fills: [{ type: 'SOLID', color: { r: 0.96, g: 0.97, b: 0.98 }, opacity: 1 }],
        children: [
          {
            id: '0:2',
            name: 'Page title',
            type: 'TEXT',
            characters: '工作台首页',
            style: { fontSize: 24, fontWeight: 600 },
          },
        ],
      },
    });

    const root = Array.isArray(result.schema.body) ? result.schema.body[0] : result.schema.body;
    expect(result.schema.name).toBe('Dashboard shell');
    expect(root).toMatchObject({
      id: 'figma-0-1',
      component: 'Container',
      props: {
        direction: 'column',
        gap: 16,
        style: {
          padding: '20px 24px',
          background: '#f5f7fa',
        },
      },
    });
    expect(root?.children?.[0]).toMatchObject({
      component: 'Typography.Title',
      children: '工作台首页',
      props: { level: 3 },
    });
  });

  it('maps horizontal rows to Row and Col nodes with estimated spans', () => {
    const result = convertFigmaToPageSchema({
      document: {
        id: '1:1',
        name: 'KPI row',
        type: 'FRAME',
        layoutMode: 'HORIZONTAL',
        itemSpacing: 12,
        absoluteBoundingBox: { x: 0, y: 0, width: 1200, height: 120 },
        children: [
          {
            id: '1:2',
            name: 'Card one',
            type: 'FRAME',
            absoluteBoundingBox: { x: 0, y: 0, width: 300, height: 120 },
            children: [],
          },
          {
            id: '1:3',
            name: 'Card two',
            type: 'FRAME',
            absoluteBoundingBox: { x: 312, y: 0, width: 300, height: 120 },
            children: [],
          },
        ],
      },
    });

    const root = Array.isArray(result.schema.body) ? result.schema.body[0] : result.schema.body;
    expect(root).toMatchObject({
      component: 'Row',
      props: { gutter: [12, 12], align: 'middle' },
    });
    expect(root?.children).toHaveLength(2);
    expect(root?.children?.[0]).toMatchObject({
      component: 'Col',
      props: { span: 6 },
      children: [{ component: 'Card' }],
    });
  });

  it('recognizes common admin component names and text content', () => {
    const result = convertFigmaToPageSchema({
      document: {
        id: '2:1',
        name: 'Filter form',
        type: 'FRAME',
        layoutMode: 'VERTICAL',
        children: [
          {
            id: '2:2',
            name: 'Primary Button',
            type: 'INSTANCE',
            children: [{ id: '2:3', name: 'label', type: 'TEXT', characters: '查询' }],
          },
          {
            id: '2:4',
            name: 'Keyword Input',
            type: 'INSTANCE',
            children: [
              { id: '2:5', name: 'placeholder', type: 'TEXT', characters: '请输入关键词' },
            ],
          },
          {
            id: '2:6',
            name: 'Status Select',
            type: 'INSTANCE',
            children: [{ id: '2:7', name: 'placeholder', type: 'TEXT', characters: '请选择状态' }],
          },
        ],
      },
    });

    const root = Array.isArray(result.schema.body) ? result.schema.body[0] : result.schema.body;
    expect(root?.children).toEqual([
      expect.objectContaining({
        component: 'Button',
        props: { type: 'primary' },
        children: '查询',
      }),
      expect.objectContaining({
        component: 'Input',
        props: { placeholder: '请输入关键词' },
      }),
      expect.objectContaining({
        component: 'Select',
        props: { placeholder: '请选择状态' },
      }),
    ]);
  });

  it('keeps unsupported nodes editable and reports diagnostics', () => {
    const result = convertFigmaToPageSchema({
      document: {
        id: '3:1',
        name: 'Vector logo',
        type: 'VECTOR',
        absoluteBoundingBox: { x: 0, y: 0, width: 64, height: 64 },
      },
    });

    const root = Array.isArray(result.schema.body) ? result.schema.body[0] : result.schema.body;
    expect(root).toMatchObject({
      component: 'Container',
      props: {
        style: {
          width: 64,
          height: 64,
        },
      },
    });
    expect(result.diagnostics).toEqual([
      expect.objectContaining({
        level: 'warning',
        nodeId: '3:1',
        message: expect.stringContaining('Unsupported Figma node type'),
      }),
    ]);
  });

  it('rejects non-Figma JSON instead of importing it as an empty design', () => {
    const pageSchema = {
      id: 'page-1',
      name: '普通页面',
      surface: 'page',
      body: [{ id: 'button-1', component: 'Button', children: '保存' }],
    };
    const gatewayDocument = {
      id: 'api-1',
      name: '接口定义',
      type: 'api-gateway',
      nodes: [],
      edges: [],
    };
    const randomJson = { foo: 'bar', list: [1, 2, 3] };
    const jsonArray = ['not', 'figma'];

    for (const input of [pageSchema, gatewayDocument, randomJson, jsonArray]) {
      expect(() =>
        convertFigmaToPageSchema(input as Parameters<typeof convertFigmaToPageSchema>[0]),
      ).toThrowError(/not look like a Figma/i);
    }
  });

  it('converts the bundled admin fixture into a useful PageSchema', () => {
    const result = convertFigmaToPageSchema(sampleFigmaAdminPage);
    const root = Array.isArray(result.schema.body) ? result.schema.body[0] : result.schema.body;
    const content = root?.children ?? [];

    expect(result.schema).toMatchObject({
      name: 'Figma 后台页示例',
      surface: 'page',
    });
    expect(root).toMatchObject({
      component: 'Container',
      props: {
        direction: 'column',
      },
    });
    expect(content.some((node) => node.component === 'Typography.Title')).toBe(true);
    expect(JSON.stringify(result.schema)).toContain('"component":"Table"');
    expect(JSON.stringify(result.schema)).toContain('"component":"Statistic"');
  });
});
