import { Position } from '@xyflow/react';
import { describe, expect, it } from 'vitest';
import {
  applyGatewayNodeConfigDefaults,
  createDefaultGatewayDocument,
  gatewayDocumentToGraph,
  gatewayGraphToDocument,
  isGatewayDocumentSchema,
} from './gateway-document';
import { buildGatewayNodeHandles } from './types';

describe('gateway-document', () => {
  it('preserves an empty existing graph instead of inventing a valid replacement', () => {
    const document = {
      id: 'empty',
      name: 'Empty',
      type: 'api-gateway' as const,
      nodes: [],
      edges: [],
    };
    expect(gatewayDocumentToGraph(document)).toMatchObject({ nodes: [], edges: [] });
    expect(document.nodes).toEqual([]);
  });

  it('keeps an unknown node available for document diagnostics and JSON editing', () => {
    const document = {
      id: 'unknown',
      name: 'Unknown',
      type: 'api-gateway',
      nodes: [
        {
          id: 'broken',
          kind: 'missing-operator',
          label: 'Broken',
          position: { x: 0, y: 0 },
          config: { original: true },
        },
      ],
      edges: [],
    };
    const graph = gatewayDocumentToGraph(document as Parameters<typeof gatewayDocumentToGraph>[0]);
    expect(graph.nodes[0]?.data.config).toEqual({ original: true });
    expect(graph.nodes[0]?.handles).toEqual([]);
  });

  it('creates a default gateway document', () => {
    const document = createDefaultGatewayDocument('api-1', 'Order API');

    expect(document.id).toBe('api-1');
    expect(document.name).toBe('Order API');
    expect(document.type).toBe('api-gateway');
    expect(document.nodes).toHaveLength(2);
    expect(document.edges).toHaveLength(1);
    expect(document.meta).toEqual(
      expect.objectContaining({
        taskType: 'G',
        routeUrl: '/',
      }),
    );
  });

  it('round-trips between graph and document representations', () => {
    const original = createDefaultGatewayDocument('api-2', 'Billing API');
    const graph = gatewayDocumentToGraph(original);
    const next = gatewayGraphToDocument({
      id: original.id,
      name: original.name,
      nodes: graph.nodes,
      edges: graph.edges,
      viewport: { x: 10, y: 20, zoom: 1.5 },
    });

    expect(next.nodes).toHaveLength(original.nodes.length);
    expect(next.edges).toHaveLength(original.edges.length);
    expect(next.viewport).toEqual({ x: 10, y: 20, zoom: 1.5 });
    expect(next.meta).toEqual(
      expect.objectContaining({
        taskType: 'G',
        routeUrl: '/',
      }),
    );
  });

  it('round-trips explicit response context schema', () => {
    const original = {
      ...createDefaultGatewayDocument('api-response', 'Response API'),
      contextSchema: {
        response: {
          kind: 'object' as const,
          properties: {
            id: { kind: 'number' as const },
          },
        },
      },
    };
    const graph = gatewayDocumentToGraph(original);
    const next = gatewayGraphToDocument({
      id: original.id,
      name: original.name,
      nodes: graph.nodes,
      edges: graph.edges,
      contextSchema: original.contextSchema,
    });

    expect(next.contextSchema?.response?.properties?.id?.kind).toBe('number');
  });

  it('hydrates and persists visible gateway node defaults', () => {
    const config = applyGatewayNodeConfigDefaults('query', {
      tableId: 'users',
      queryType: 'list',
    });

    expect(config).toEqual(
      expect.objectContaining({
        tableId: 'users',
        queryType: 'list',
        queryParams: {},
        isAppendRequestParams: false,
        pageNo: 1,
        pageSize: 20,
        isReturnPageInfo: true,
        desensitize: false,
      }),
    );

    const graph = gatewayDocumentToGraph({
      id: 'api-defaults',
      name: 'Defaults API',
      type: 'api-gateway',
      nodes: [
        {
          id: 'query-1',
          kind: 'query',
          label: '元数据查询',
          position: { x: 100, y: 100 },
          config: {
            tableId: 'users',
            queryType: 'list',
          },
        },
      ],
      edges: [],
    });

    expect(graph.nodes[0]?.data.config).toEqual(
      expect.objectContaining({
        isReturnPageInfo: true,
        pageNo: 1,
        pageSize: 20,
      }),
    );

    const document = gatewayGraphToDocument({
      id: 'api-defaults',
      name: 'Defaults API',
      nodes: graph.nodes,
      edges: graph.edges,
    });
    expect(document.nodes[0]?.config).toEqual(
      expect.objectContaining({
        isReturnPageInfo: true,
        pageNo: 1,
        pageSize: 20,
      }),
    );
  });

  it('hydrates graph nodes with stable default dimensions for React Flow', () => {
    const graph = gatewayDocumentToGraph(createDefaultGatewayDocument('api-3', 'Visible API'));

    expect(graph.nodes).toHaveLength(2);
    expect(graph.nodes.every((node) => node.width === 200 && node.height === undefined)).toBe(true);
    expect(
      graph.nodes.every(
        (node) =>
          node.initialWidth === 200 &&
          node.initialHeight === 60 &&
          node.measured?.width === 200 &&
          node.measured?.height === undefined,
      ),
    ).toBe(true);
  });

  it('normalizes malformed node positions while hydrating graph nodes', () => {
    const graph = gatewayDocumentToGraph({
      id: 'api-malformed-position',
      name: 'Malformed Position API',
      type: 'api-gateway',
      nodes: [
        {
          id: 'query-missing-position',
          kind: 'query',
          label: '缺少坐标',
          config: {},
        },
        {
          id: 'query-invalid-position',
          kind: 'query',
          label: '非法坐标',
          position: { x: '120', y: Number.NaN },
          config: {},
        },
      ],
      edges: [],
    } as unknown as Parameters<typeof gatewayDocumentToGraph>[0]);

    expect(graph.nodes[0]?.position).toEqual({ x: 0, y: 0 });
    expect(graph.nodes[1]?.position).toEqual({ x: 0, y: 0 });
  });

  it('builds fallback handles from unified contract ports when needed', () => {
    const startHandles = buildGatewayNodeHandles('start', {});
    const endHandles = buildGatewayNodeHandles('end', {});

    expect(startHandles).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          id: 'request',
          type: 'source',
          position: Position.Right,
          width: 16,
          height: 16,
        }),
      ]),
    );
    expect(endHandles).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          id: 'result',
          type: 'target',
          position: Position.Left,
          width: 16,
          height: 16,
        }),
      ]),
    );
  });

  it('detects gateway document payloads', () => {
    expect(isGatewayDocumentSchema(createDefaultGatewayDocument())).toBe(true);
    expect(isGatewayDocumentSchema({ type: 'page' })).toBe(false);
    expect(isGatewayDocumentSchema(null)).toBe(false);
  });
});
