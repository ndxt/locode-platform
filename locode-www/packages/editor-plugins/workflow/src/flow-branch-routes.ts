import type { FlowCanvasEdge, FlowDocumentEdge, FlowDocumentSchema, FlowNodeType } from './types';

export const FLOW_BRANCH_ELSE_CONDITION = 'else';
export const FLOW_BRANCH_ELSE_LABEL = 'ELSE';
export const FLOW_BRANCH_EMPTY_ROUTE_HANDLE_ID = 'branch-route-empty';

type EdgeIdLike = {
  id: string;
};

type EdgePropertiesLike =
  | FlowDocumentEdge
  | FlowCanvasEdge
  | {
      properties?: Record<string, unknown> | undefined;
      data?: { properties?: Record<string, unknown> | undefined } | undefined;
    };

function normalizeText(value: unknown): string {
  return typeof value === 'string' ? value.trim() : '';
}

function readEdgeProperties(edge: EdgePropertiesLike): Record<string, unknown> {
  if ('data' in edge && edge.data?.properties) {
    return edge.data.properties;
  }
  if ('properties' in edge && edge.properties) {
    return edge.properties;
  }
  return {};
}

export function isFlowBranchElseCondition(value: unknown): boolean {
  return normalizeText(value).toLowerCase() === FLOW_BRANCH_ELSE_CONDITION;
}

export function buildFlowBranchRouteHandleId(edgeId: string): string {
  return `branch-route-${edgeId}`;
}

export function buildFlowBranchRouteHandleIds(edges: EdgeIdLike[]): string[] {
  if (edges.length === 0) {
    return [FLOW_BRANCH_EMPTY_ROUTE_HANDLE_ID];
  }
  return edges.map((edge) => buildFlowBranchRouteHandleId(edge.id));
}

export function hasFlowBranchElseRoute(edges: EdgePropertiesLike[]): boolean {
  return edges.some((edge) => isFlowBranchElseCondition(readEdgeProperties(edge).transCondition));
}

export function buildFlowBranchEdgeDefaults(
  sourceNodeType: FlowNodeType | undefined,
  existingSourceEdges: EdgePropertiesLike[],
): Record<string, unknown> {
  if (sourceNodeType !== 'branch' || hasFlowBranchElseRoute(existingSourceEdges)) {
    return {};
  }
  return {
    transName: FLOW_BRANCH_ELSE_LABEL,
    transCondition: FLOW_BRANCH_ELSE_CONDITION,
  };
}

export function normalizeFlowBranchRoutes<
  TDocument extends Pick<FlowDocumentSchema, 'nodes' | 'edges'>,
>(document: TDocument): TDocument {
  let changed = false;
  const nextEdges = document.edges.map((edge) => edge);

  for (const node of document.nodes) {
    if (node.type !== 'branch') {
      continue;
    }
    const outgoingEdgeIndexes = nextEdges
      .map((edge, index) => ({ edge, index }))
      .filter(({ edge }) => edge.startNodeId === node.id);
    if (outgoingEdgeIndexes.length === 0) {
      continue;
    }

    for (const { edge, index } of outgoingEdgeIndexes) {
      if (
        isFlowBranchElseCondition(edge.properties.transCondition) &&
        !normalizeText(edge.properties.transName)
      ) {
        nextEdges[index] = {
          ...edge,
          properties: {
            ...edge.properties,
            transName: FLOW_BRANCH_ELSE_LABEL,
            transCondition: FLOW_BRANCH_ELSE_CONDITION,
          },
        };
        changed = true;
      }
    }
  }

  return changed ? { ...document, edges: nextEdges } : document;
}
