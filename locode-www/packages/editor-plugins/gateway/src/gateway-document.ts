import {
  contractPropsToRecord,
  getContractPropEntries,
  isContractPropVisible,
} from '@shenbi/schema';
import type { GatewayViewport } from './components/gateway-viewport';
import type {
  GatewayDocumentSchema,
  GatewayEdge,
  GatewayNodeKind,
  GatewayNode,
  GatewayNodeData,
} from './types';
import { getNodeContract, withGatewayNodeRuntime } from './types';
import { applyGatewayMetaToDocument, mapGatewayEdgeToRuntime } from './backend-flow';

export interface GatewayGraphState {
  nodes: GatewayNode[];
  edges: GatewayEdge[];
  viewport?: GatewayViewport | undefined;
}

function cloneGatewayDefaultValue(value: unknown): unknown {
  if (value === undefined) {
    return undefined;
  }
  if (value === null || typeof value !== 'object') {
    return value;
  }
  try {
    return structuredClone(value);
  } catch {
    return JSON.parse(JSON.stringify(value)) as unknown;
  }
}

function isFiniteNumber(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value);
}

function normalizeGatewayNodePosition(position: unknown): { x: number; y: number } {
  if (!position || typeof position !== 'object') {
    return { x: 0, y: 0 };
  }
  const candidate = position as { x?: unknown; y?: unknown };
  return {
    x: isFiniteNumber(candidate.x) ? candidate.x : 0,
    y: isFiniteNumber(candidate.y) ? candidate.y : 0,
  };
}

export function applyGatewayNodeConfigDefaults(
  kind: GatewayNodeKind,
  config: Record<string, unknown> = {},
): Record<string, unknown> {
  const contract = getNodeContract(kind);
  const propsRecord = contractPropsToRecord(contract.props);
  const nextConfig: Record<string, unknown> = { ...config };
  let changed = true;

  while (changed) {
    changed = false;
    for (const { key, prop } of getContractPropEntries(contract)) {
      if (Object.prototype.hasOwnProperty.call(nextConfig, key) || prop.default === undefined) {
        continue;
      }
      if (
        !isContractPropVisible(prop, {
          props: nextConfig,
          propsMeta: propsRecord,
          defaultScope: 'props',
        })
      ) {
        continue;
      }
      nextConfig[key] = cloneGatewayDefaultValue(prop.default);
      changed = true;
    }
  }

  return nextConfig;
}

function createDefaultNodes(): GatewayNode[] {
  return [
    withGatewayNodeRuntime({
      id: 'start-1',
      type: 'start',
      position: { x: 100, y: 200 },
      data: {
        kind: 'start',
        label: '开始',
        config: applyGatewayNodeConfigDefaults('start'),
      } as GatewayNodeData,
    }),
    withGatewayNodeRuntime({
      id: 'end-1',
      type: 'end',
      position: { x: 600, y: 200 },
      data: {
        kind: 'end',
        label: '返回结果',
        config: applyGatewayNodeConfigDefaults('end'),
      } as GatewayNodeData,
    }),
  ];
}

function createDefaultEdges(): GatewayEdge[] {
  return [
    {
      id: 'edge_default',
      type: 'typed',
      source: 'start-1',
      sourceHandle: 'request',
      target: 'end-1',
      targetHandle: 'result',
    },
  ];
}

export function createDefaultGatewayDocument(
  id = 'gateway',
  name = 'API Workflow',
): GatewayDocumentSchema {
  return applyGatewayMetaToDocument(
    gatewayGraphToDocument({
      id,
      name,
      nodes: createDefaultNodes(),
      edges: createDefaultEdges(),
    }),
  );
}

export function isGatewayDocumentSchema(value: unknown): value is GatewayDocumentSchema {
  return Boolean(
    value &&
    typeof value === 'object' &&
    (value as { type?: unknown }).type === 'api-gateway' &&
    Array.isArray((value as { nodes?: unknown }).nodes) &&
    Array.isArray((value as { edges?: unknown }).edges),
  );
}

export function gatewayDocumentToGraph(
  documentSchema?: GatewayDocumentSchema | null,
): GatewayGraphState {
  if (!documentSchema) {
    return {
      nodes: createDefaultNodes(),
      edges: createDefaultEdges(),
    };
  }

  const normalizedDocument = applyGatewayMetaToDocument(documentSchema);
  const rawNodes = Array.isArray(normalizedDocument.nodes) ? normalizedDocument.nodes : [];
  const rawEdges = Array.isArray(normalizedDocument.edges) ? normalizedDocument.edges : [];

  const nodes =
    rawNodes.length > 0
      ? rawNodes.map((node) =>
          withGatewayNodeRuntime({
            id: node.id,
            type: node.kind,
            position: normalizeGatewayNodePosition(node.position),
            data: {
              kind: node.kind,
              label: node.label,
              config: applyGatewayNodeConfigDefaults(node.kind, node.config),
            } as GatewayNodeData,
          }),
        )
      : createDefaultNodes();

  const edges =
    rawEdges.length > 0
      ? rawEdges.map((edge) => mapGatewayEdgeToRuntime(edge))
      : createDefaultEdges();

  return {
    nodes,
    edges,
    ...(normalizedDocument.viewport ? { viewport: normalizedDocument.viewport } : {}),
  };
}

export function gatewayGraphToDocument({
  id,
  name,
  nodes,
  edges,
  viewport,
  params,
  extProps,
  contextSchema,
  meta,
  tests,
}: {
  id: string;
  name: string;
  params?: Record<string, unknown> | undefined;
  extProps?: GatewayDocumentSchema['extProps'];
  contextSchema?: GatewayDocumentSchema['contextSchema'];
  meta?: GatewayDocumentSchema['meta'];
  tests?: GatewayDocumentSchema['tests'];
} & GatewayGraphState): GatewayDocumentSchema {
  return applyGatewayMetaToDocument({
    id,
    name,
    type: 'api-gateway',
    nodes: nodes.map((node) => ({
      id: node.id,
      kind: node.data.kind,
      label: node.data.label,
      position: node.position,
      config: applyGatewayNodeConfigDefaults(node.data.kind, node.data.config),
    })),
    edges: edges.map((edge) => ({
      id: edge.id,
      source: edge.source,
      sourceHandle: edge.sourceHandle ?? '',
      target: edge.target ?? '',
      targetHandle: edge.targetHandle ?? '',
    })),
    ...(params && Object.keys(params).length > 0 ? { params } : {}),
    ...(extProps ? { extProps } : {}),
    ...(contextSchema ? { contextSchema } : {}),
    ...(meta ? { meta } : {}),
    ...(viewport ? { viewport } : {}),
    ...(tests ? { tests } : {}),
  });
}
