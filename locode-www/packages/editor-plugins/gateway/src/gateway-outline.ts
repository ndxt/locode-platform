import type { GatewayDocumentSchema, GatewayNodeKind } from './types';
import { NODE_CONTRACTS, getBranchConditions } from './types';
import { resolveContractPresentation } from '@shenbi/schema';
import { i18n } from '@shenbi/i18n';
import { gatewayText } from './i18n';

export interface GatewayOutlineItem {
  id: string;
  kind: 'group' | 'node' | 'reference';
  label: string;
  typeLabel?: string | undefined;
  nodeKind?: GatewayNodeKind | undefined;
  nodeId?: string | undefined;
  icon?: string | undefined;
  hint?: string | undefined;
  children: GatewayOutlineItem[];
}

export interface GatewayOutlineProjection {
  tree: GatewayOutlineItem[];
  orderedNodeIds: string[];
  connectedNodeIds: string[];
  orphanNodeIds: string[];
}

type GatewayProjectionNode = GatewayDocumentSchema['nodes'][number];
type GatewayProjectionEdge = GatewayDocumentSchema['edges'][number];

function sortNodesByCanvas(left: GatewayProjectionNode, right: GatewayProjectionNode): number {
  const yDiff = (left.position?.y ?? 0) - (right.position?.y ?? 0);
  if (yDiff !== 0) {
    return yDiff;
  }
  const xDiff = (left.position?.x ?? 0) - (right.position?.x ?? 0);
  if (xDiff !== 0) {
    return xDiff;
  }
  return left.id.localeCompare(right.id);
}

function getNodeTypeLabel(kind: GatewayNodeKind): string {
  const contract = NODE_CONTRACTS[kind];
  return contract
    ? (resolveContractPresentation(
        contract,
        i18n.language === 'en-US' ? 'en-US' : 'zh-CN',
        'gateway',
      ).displayNameKey ?? kind)
    : kind;
}

function buildBaseItem(node: GatewayProjectionNode): GatewayOutlineItem {
  return {
    id: `node:${node.id}`,
    kind: 'node',
    label: node.label,
    typeLabel: getNodeTypeLabel(node.kind),
    nodeKind: node.kind,
    nodeId: node.id,
    icon: NODE_CONTRACTS[node.kind]?.icon,
    children: [],
  };
}

function compareBranchEdge(
  sourceNode: GatewayProjectionNode,
  left: GatewayProjectionEdge,
  right: GatewayProjectionEdge,
): number {
  if (sourceNode.kind !== 'branch') {
    return left.id.localeCompare(right.id);
  }

  const conditions = getBranchConditions(sourceNode.config);
  const resolveOrder = (handleId: string) => {
    if (handleId === 'else') {
      return conditions.length + 1;
    }
    return (
      conditions.find((condition) => condition.id === handleId)?.order ?? Number.MAX_SAFE_INTEGER
    );
  };

  const orderDiff = resolveOrder(left.sourceHandle) - resolveOrder(right.sourceHandle);
  if (orderDiff !== 0) {
    return orderDiff;
  }
  return left.id.localeCompare(right.id);
}

function buildOutgoingEdgeMap(
  nodesById: Map<string, GatewayProjectionNode>,
  edges: GatewayProjectionEdge[],
): Map<string, GatewayProjectionEdge[]> {
  const outgoing = new Map<string, GatewayProjectionEdge[]>();

  for (const edge of edges) {
    const bucket = outgoing.get(edge.source) ?? [];
    bucket.push(edge);
    outgoing.set(edge.source, bucket);
  }

  for (const [nodeId, bucket] of outgoing.entries()) {
    const sourceNode = nodesById.get(nodeId);
    if (!sourceNode) {
      continue;
    }
    bucket.sort((left, right) => {
      const branchDiff = compareBranchEdge(sourceNode, left, right);
      if (branchDiff !== 0) {
        return branchDiff;
      }
      const leftNode = nodesById.get(left.target);
      const rightNode = nodesById.get(right.target);
      if (leftNode && rightNode) {
        return sortNodesByCanvas(leftNode, rightNode);
      }
      return left.id.localeCompare(right.id);
    });
  }

  return outgoing;
}

function buildReferenceItem(
  node: GatewayProjectionNode,
  kind: 'merge' | 'loop',
): GatewayOutlineItem {
  return {
    id: `${kind}:${node.id}`,
    kind: 'reference',
    label: gatewayText(kind === 'loop' ? 'outline.loopReference' : 'outline.mergeReference', {
      label: node.label,
    }),
    typeLabel: getNodeTypeLabel(node.kind),
    nodeKind: node.kind,
    nodeId: node.id,
    icon: NODE_CONTRACTS[node.kind]?.icon,
    hint: gatewayText(kind === 'loop' ? 'outline.loopHint' : 'outline.mergeHint'),
    children: [],
  };
}

function walkOutlineNode(
  nodeId: string,
  nodesById: Map<string, GatewayProjectionNode>,
  outgoing: Map<string, GatewayProjectionEdge[]>,
  renderedNodeIds: Set<string>,
  activePath: Set<string>,
  orderedNodeIds: string[],
): GatewayOutlineItem | null {
  const node = nodesById.get(nodeId);
  if (!node) {
    return null;
  }

  if (activePath.has(nodeId)) {
    return buildReferenceItem(node, 'loop');
  }

  if (renderedNodeIds.has(nodeId)) {
    return buildReferenceItem(node, 'merge');
  }

  renderedNodeIds.add(nodeId);
  orderedNodeIds.push(nodeId);
  activePath.add(nodeId);

  const item = buildBaseItem(node);
  item.children = (outgoing.get(nodeId) ?? [])
    .map((edge) =>
      walkOutlineNode(
        edge.target,
        nodesById,
        outgoing,
        renderedNodeIds,
        activePath,
        orderedNodeIds,
      ),
    )
    .filter((child): child is GatewayOutlineItem => Boolean(child));

  activePath.delete(nodeId);
  return item;
}

function resolveRootNodeIds(
  nodes: GatewayProjectionNode[],
  edges: GatewayProjectionEdge[],
): string[] {
  const indegree = new Map<string, number>();
  for (const node of nodes) {
    indegree.set(node.id, 0);
  }
  for (const edge of edges) {
    indegree.set(edge.target, (indegree.get(edge.target) ?? 0) + 1);
  }

  const startRoots = nodes
    .filter((node) => node.kind === 'start')
    .sort(sortNodesByCanvas)
    .map((node) => node.id);

  if (startRoots.length > 0) {
    return startRoots;
  }

  return nodes
    .filter((node) => (indegree.get(node.id) ?? 0) === 0)
    .sort(sortNodesByCanvas)
    .map((node) => node.id);
}

export function buildGatewayOutlineProjection(
  document: Pick<GatewayDocumentSchema, 'nodes' | 'edges'>,
): GatewayOutlineProjection {
  const nodes = [...document.nodes].sort(sortNodesByCanvas);
  const nodesById = new Map(nodes.map((node) => [node.id, node]));
  const outgoing = buildOutgoingEdgeMap(nodesById, document.edges);
  const renderedNodeIds = new Set<string>();
  const orderedNodeIds: string[] = [];
  const roots = resolveRootNodeIds(nodes, document.edges);

  const tree = roots
    .map((rootId) =>
      walkOutlineNode(
        rootId,
        nodesById,
        outgoing,
        renderedNodeIds,
        new Set<string>(),
        orderedNodeIds,
      ),
    )
    .filter((item): item is GatewayOutlineItem => Boolean(item));

  const orphanNodes = nodes.filter((node) => !renderedNodeIds.has(node.id));
  if (orphanNodes.length > 0) {
    tree.push({
      id: 'group:orphans',
      kind: 'group',
      label: gatewayText('outline.orphans'),
      hint: gatewayText('outline.orphansHint'),
      children: orphanNodes.map((node) => buildBaseItem(node)),
    });
    for (const orphanNode of orphanNodes) {
      orderedNodeIds.push(orphanNode.id);
    }
  }

  return {
    tree,
    orderedNodeIds,
    connectedNodeIds: orderedNodeIds.filter(
      (nodeId) => !orphanNodes.some((node) => node.id === nodeId),
    ),
    orphanNodeIds: orphanNodes.map((node) => node.id),
  };
}
