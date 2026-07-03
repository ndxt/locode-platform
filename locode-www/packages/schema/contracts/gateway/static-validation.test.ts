import { describe, expect, it } from 'vitest';
import { validateGatewayApiStaticDocument } from './static-validation';

const validDocument = {
  id: 'api1',
  name: '测试接口',
  type: 'api-gateway',
  meta: { taskType: 'G', routeUrl: '/api/test', requestBodyType: 'obj' },
  nodes: [
    {
      id: 'node_start',
      kind: 'start',
      label: '开始',
      position: { x: 0, y: 0 },
      config: { httpMethod: 'GET', path: '/api/test' },
    },
    {
      id: 'node_query',
      kind: 'query',
      label: '查询',
      position: { x: 240, y: 0 },
      config: { tableId: 'table1', queryType: 'list' },
    },
    {
      id: 'node_end',
      kind: 'end',
      label: '结束',
      position: { x: 480, y: 0 },
      config: { resultType: 'data', returnData: { __type__: 'variable', value: 'node_query' } },
    },
  ],
  edges: [
    {
      id: 'edge_start_query',
      source: 'node_start',
      sourceHandle: 'request',
      target: 'node_query',
      targetHandle: 'input',
    },
    {
      id: 'edge_query_end',
      source: 'node_query',
      sourceHandle: 'result',
      target: 'node_end',
      targetHandle: 'result',
    },
  ],
};

describe('validateGatewayApiStaticDocument', () => {
  it('passes a connected API document with valid ports', () => {
    const result = validateGatewayApiStaticDocument(validDocument);

    expect(result.ok).toBe(true);
    expect(result.issues).toHaveLength(0);
  });

  it('reports missing edge targets and invalid handles', () => {
    const result = validateGatewayApiStaticDocument({
      ...validDocument,
      edges: [
        {
          id: 'edge_bad_source',
          source: 'node_start',
          sourceHandle: 'missing',
          target: 'node_query',
          targetHandle: 'input',
        },
        {
          id: 'edge_missing_target',
          source: 'node_query',
          sourceHandle: 'result',
          target: 'node_missing',
          targetHandle: 'result',
        },
      ],
    });

    expect(result.ok).toBe(false);
    expect(result.issues.map((issue) => issue.ruleId)).toEqual(
      expect.arrayContaining(['edge-source-handle-invalid', 'edge-target-missing']),
    );
  });

  it('reports unreachable nodes and unpaired loop nodes', () => {
    const result = validateGatewayApiStaticDocument({
      ...validDocument,
      nodes: [
        ...validDocument.nodes,
        {
          id: 'node_loop',
          kind: 'loop-start',
          label: '开始循环',
          position: { x: 0, y: 160 },
          config: {},
        },
        {
          id: 'node_orphan',
          kind: 'query',
          label: '孤立查询',
          position: { x: 240, y: 160 },
          config: { tableId: 'table1', queryType: 'list' },
        },
      ],
    });

    expect(result.ok).toBe(false);
    expect(result.issues.map((issue) => issue.ruleId)).toEqual(
      expect.arrayContaining(['node-unreachable-from-start', 'loop-start-end-unpaired']),
    );
  });
});
