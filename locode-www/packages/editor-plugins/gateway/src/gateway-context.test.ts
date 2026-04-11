import { describe, expect, it } from 'vitest';
import { buildGatewayContextProjection, isGatewaySchemaPathValid } from './gateway-context';
import type { GatewayDocumentSchema } from './types';

function createDocument(
  overrides: Partial<GatewayDocumentSchema> = {},
): GatewayDocumentSchema {
  return {
    id: 'api-context',
    name: 'Context API',
    type: 'api-gateway',
    nodes: [],
    edges: [],
    params: {
      projectId: '',
      pageNo: 1,
    },
    ...overrides,
  };
}

describe('buildGatewayContextProjection', () => {
  it('always exposes fixed context groups first', () => {
    const projection = buildGatewayContextProjection(createDocument());

    expect(projection.fixedGroups.map((group) => group.title)).toEqual([
      '接口参数',
      'Session 信息',
      '请求上下文',
      '运行时上下文',
    ]);
    expect(projection.schemaRoots.params).toBeDefined();
    expect(projection.schemaRoots.session).toBeDefined();
    expect(projection.schemaRoots.request).toBeDefined();
  });

  it('builds node groups in execution order and infers query schema roots', () => {
    const projection = buildGatewayContextProjection(createDocument({
      nodes: [
        { id: 'start', kind: 'start', label: '开始', position: { x: 0, y: 0 }, config: {} },
        {
          id: 'query',
          kind: 'query',
          label: '查询项目',
          position: { x: 220, y: 0 },
          config: {
            queryType: 'list',
            tableId: 'table-1',
          },
        },
      ],
      edges: [
        { id: 'e1', source: 'start', sourceHandle: 'request', target: 'query', targetHandle: 'input' },
      ],
    }));

    expect(projection.nodeGroups).toHaveLength(1);
    expect(projection.nodeGroups[0]?.nodeId).toBe('query');
    expect(projection.schemaRoots.query?.kind).toBe('array');
  });

  it('keeps orphan node schemas in a separate section', () => {
    const projection = buildGatewayContextProjection(createDocument({
      nodes: [
        { id: 'start', kind: 'start', label: '开始', position: { x: 0, y: 0 }, config: {} },
        { id: 'query', kind: 'query', label: '主链查询', position: { x: 220, y: 0 }, config: { tableId: 'table-1' } },
        { id: 'orphan', kind: 'define-data', label: '孤儿定义', position: { x: 0, y: 0 }, config: { jsonValue: '{"name":"demo"}' } },
      ],
      edges: [
        { id: 'e1', source: 'start', sourceHandle: 'request', target: 'query', targetHandle: 'params' },
      ],
    }));

    expect(projection.nodeGroups).toHaveLength(1);
    expect(projection.orphanGroups).toHaveLength(1);
    expect(projection.orphanGroups[0]?.nodeId).toBe('orphan');
    expect(projection.schemaRoots.orphan?.kind).toBe('object');
  });

  it('validates structured schema paths against inferred roots', () => {
    const projection = buildGatewayContextProjection(createDocument({
      nodes: [
        { id: 'define', kind: 'define-data', label: '定义数据', position: { x: 0, y: 0 }, config: { jsonValue: '{"project":{"id":1}}' } },
      ],
    }));

    expect(isGatewaySchemaPathValid(projection.schemaRoots, 'define.project.id')).toBe(true);
    expect(isGatewaySchemaPathValid(projection.schemaRoots, 'define.project.name')).toBe(false);
    expect(isGatewaySchemaPathValid(projection.schemaRoots, 'params.projectId')).toBe(true);
  });
});
