import { isRecord } from '../validation/shared';

export type GatewayEdgeType = 'T' | 'P';

/** An embedded editor graph can omit a parameter dependency recorded in the executable graph. */
export function restoreGatewayParameterEdges<T>(edges: T[], nativeEdges: unknown): T[] {
  if (!Array.isArray(nativeEdges)) return edges;
  const parameters = new Map<string, Record<string, unknown>>();
  for (const edge of nativeEdges) {
    if (isRecord(edge) && edge.edgeType === 'P' && typeof edge.id === 'string') {
      parameters.set(edge.id, edge);
    }
  }
  if (!parameters.size) return edges;
  return edges.map((edge) => {
    if (!isRecord(edge) || edge.edgeType !== undefined || typeof edge.id !== 'string') return edge;
    const native = parameters.get(edge.id);
    return native && native.sourceNodeId === edge.source && native.targetNodeId === edge.target
      ? { ...edge, edgeType: 'P' }
      : edge;
  });
}
