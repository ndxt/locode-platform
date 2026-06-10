import type {
  FlowCanvasEdge,
  FlowDocumentEdge,
  FlowDocumentNode,
  FlowDocumentSchema,
  FlowNodeType,
} from './types';
import { FLOW_NODE_DEFINITION_BY_TYPE } from './types';

export const FLOW_BRANCH_ELSE_CONDITION = 'else';
export const FLOW_BRANCH_ELSE_LABEL = 'ELSE';
export const FLOW_BRANCH_EMPTY_ROUTE_HANDLE_ID = 'branch-route-empty';

type EdgeIdLike = {
  id: string;
};

export interface FlowBranchRouteIssue {
  branchNodeId: string;
  edgeId?: string | undefined;
  field: 'transCondition';
  message: string;
}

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

function getBranchNodeLabel(node: FlowDocumentNode): string {
  const nodeName = normalizeText(node.properties.nodeName);
  if (nodeName) {
    return nodeName;
  }
  return FLOW_NODE_DEFINITION_BY_TYPE[node.type].label;
}

function getTargetNodeLabel(
  edge: FlowDocumentEdge,
  nodeById: Map<string, FlowDocumentNode>,
): string {
  const targetNode = nodeById.get(edge.endNodeId);
  if (!targetNode) {
    return edge.endNodeId;
  }
  const nodeName = normalizeText(targetNode.properties.nodeName);
  if (nodeName) {
    return nodeName;
  }
  return FLOW_NODE_DEFINITION_BY_TYPE[targetNode.type].label;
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

export function collectFlowBranchRouteIssues(
  document: Pick<FlowDocumentSchema, 'nodes' | 'edges'>,
): FlowBranchRouteIssue[] {
  const nodeById = new Map(document.nodes.map((node) => [node.id, node]));
  const issues: FlowBranchRouteIssue[] = [];

  for (const node of document.nodes) {
    if (node.type !== 'branch') {
      continue;
    }
    const outgoingEdges = document.edges.filter((edge) => edge.startNodeId === node.id);
    if (outgoingEdges.length <= 1) {
      continue;
    }

    const branchLabel = getBranchNodeLabel(node);
    const elseEdges = outgoingEdges.filter((edge) =>
      isFlowBranchElseCondition(edge.properties.transCondition),
    );
    if (elseEdges.length === 0) {
      issues.push({
        branchNodeId: node.id,
        field: 'transCondition',
        message: `分支节点“${branchLabel}”需要一个 ELSE 默认出口`,
      });
    } else if (elseEdges.length > 1) {
      for (const edge of elseEdges) {
        issues.push({
          branchNodeId: node.id,
          edgeId: edge.id,
          field: 'transCondition',
          message: `分支节点“${branchLabel}”只能有一个 ELSE 默认出口`,
        });
      }
    }

    for (const edge of outgoingEdges) {
      if (isFlowBranchElseCondition(edge.properties.transCondition)) {
        continue;
      }
      if (!normalizeText(edge.properties.transCondition)) {
        issues.push({
          branchNodeId: node.id,
          edgeId: edge.id,
          field: 'transCondition',
          message: `分支节点“${branchLabel}”到“${getTargetNodeLabel(edge, nodeById)}”的出口条件不能为空`,
        });
      }
    }
  }

  return issues;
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

    if (outgoingEdgeIndexes.length === 1) {
      const { edge, index } = outgoingEdgeIndexes[0]!;
      if (
        !isFlowBranchElseCondition(edge.properties.transCondition) ||
        !normalizeText(edge.properties.transName)
      ) {
        nextEdges[index] = {
          ...edge,
          properties: {
            ...edge.properties,
            transName: normalizeText(edge.properties.transName) || FLOW_BRANCH_ELSE_LABEL,
            transCondition: FLOW_BRANCH_ELSE_CONDITION,
          },
        };
        changed = true;
      }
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

export function prepareFlowBranchRoutesForPersist(
  document: FlowDocumentSchema,
): FlowDocumentSchema {
  const normalizedDocument = normalizeFlowBranchRoutes(document);
  const issues = collectFlowBranchRouteIssues(normalizedDocument);
  if (issues.length > 0) {
    throw new Error(issues[0]!.message);
  }
  return normalizedDocument;
}
