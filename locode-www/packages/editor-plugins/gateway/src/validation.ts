import type { Connection } from '@xyflow/react';
import { validateGatewayConnection } from '@shenbi/schema';
import type { GatewayEdge, GatewayNode } from './types';

/** Dragging uses the same connection rules as the document report. */
export function isValidConnection(
  connection: Connection,
  nodes: GatewayNode[],
  edges: GatewayEdge[],
): boolean {
  const candidate = { ...connection, id: '__connection__' };
  return (
    validateGatewayConnection(
      nodes.map((node) => ({ id: node.id, kind: node.data.kind, config: node.data.config })),
      edges.map((edge) => ({ ...edge })),
      candidate,
      '/edges',
    ).length === 0
  );
}
