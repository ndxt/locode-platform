import { describe, expect, it } from 'vitest';
import { collectGatewayDiagnostics } from './gateway-diagnostics';
import type { GatewayDocumentSchema } from './types';

function createDocument(
  overrides: Partial<GatewayDocumentSchema> = {},
): GatewayDocumentSchema {
  return {
    id: 'api-diag',
    name: 'Gateway Diag',
    type: 'api-gateway',
    nodes: [],
    edges: [],
    ...overrides,
  };
}

function createContextDocument(document: GatewayDocumentSchema) {
  return {
    file: {
      id: document.id,
      type: 'api',
      name: document.name,
    },
    content: document,
  } as const;
}

describe('collectGatewayDiagnostics', () => {
  it('reports missing required node fields with node anchors', () => {
    const diagnostics = collectGatewayDiagnostics(createContextDocument(createDocument({
      nodes: [
        { id: 'query', kind: 'query', label: '查询项目', position: { x: 0, y: 0 }, config: {} },
      ],
    })));

    expect(diagnostics).toEqual(expect.arrayContaining([
      expect.objectContaining({
        code: 'GW_NODE_REQUIRED_query_tableId',
        anchors: expect.objectContaining({
          nodeId: 'query',
          fieldKey: 'tableId',
        }),
      }),
    ]));
  });

  it('reports invalid structured references against inferred schema roots', () => {
    const diagnostics = collectGatewayDiagnostics(createContextDocument(createDocument({
      nodes: [
        {
          id: 'define',
          kind: 'define-data',
          label: '定义数据',
          position: { x: 0, y: 0 },
          config: {
            jsonValue: '{"project":{"id":1}}',
          },
        },
        {
          id: 'update',
          kind: 'update',
          label: '更新数据',
          position: { x: 220, y: 0 },
          config: {
            tableId: 'table-1',
            data: {
              __type__: 'variable',
              value: 'define.project.name',
            },
          },
        },
      ],
      edges: [
        { id: 'e1', source: 'define', sourceHandle: 'output', target: 'update', targetHandle: 'data' },
      ],
    })));

    expect(diagnostics).toEqual(expect.arrayContaining([
      expect.objectContaining({
        code: 'GW_REF_NOT_FOUND',
        anchors: expect.objectContaining({
          nodeId: 'update',
          fieldKey: 'data',
        }),
      }),
    ]));
  });

  it('reports edge diagnostics when a target input has multiple incoming edges', () => {
    const diagnostics = collectGatewayDiagnostics(createContextDocument(createDocument({
      nodes: [
        { id: 'left', kind: 'query', label: '左查询', position: { x: 0, y: 0 }, config: { tableId: 't1' } },
        { id: 'right', kind: 'query', label: '右查询', position: { x: 0, y: 140 }, config: { tableId: 't2' } },
        { id: 'update', kind: 'update', label: '更新', position: { x: 240, y: 0 }, config: { tableId: 't3', data: { __type__: 'variable', value: 'left' } } },
      ],
      edges: [
        { id: 'e1', source: 'left', sourceHandle: 'result', target: 'update', targetHandle: 'data' },
        { id: 'e2', source: 'right', sourceHandle: 'result', target: 'update', targetHandle: 'data' },
      ],
    })));

    expect(diagnostics).toEqual(expect.arrayContaining([
      expect.objectContaining({
        code: 'GW_EDGE_MULTI_INPUT',
        anchors: expect.objectContaining({
          nodeId: 'update',
        }),
      }),
    ]));
  });

  it('reports context parse degradation for invalid define-data json', () => {
    const diagnostics = collectGatewayDiagnostics(createContextDocument(createDocument({
      nodes: [
        {
          id: 'define',
          kind: 'define-data',
          label: '定义数据',
          position: { x: 0, y: 0 },
          config: {
            jsonValue: '{"broken"',
          },
        },
      ],
    })));

    expect(diagnostics).toEqual(expect.arrayContaining([
      expect.objectContaining({
        code: 'GW_CONTEXT_PARSE_DEFINE_DATA',
        anchors: expect.objectContaining({
          nodeId: 'define',
          fieldKey: 'jsonValue',
        }),
      }),
    ]));
  });
});
