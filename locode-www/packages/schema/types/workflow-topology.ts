/** Standalone workflow definitions only; PageSchema ActionChains use a different contract. */
export const FLOW_ROUTING_NODE_TYPES = [
  'branch',
  'parallel',
  'instance',
  'converge',
  'youli',
] as const;

export function getFlowNodeMaxOutgoing(nodeType: string): number {
  if (nodeType === 'end') return 0;
  return (FLOW_ROUTING_NODE_TYPES as readonly string[]).includes(nodeType) ? Infinity : 1;
}

type RecordValue = Record<string, unknown>;
function record(value: unknown): RecordValue {
  return value && typeof value === 'object' && !Array.isArray(value) ? (value as RecordValue) : {};
}
function rows(value: unknown): RecordValue[] {
  return Array.isArray(value) ? value.map(record) : [];
}
function text(value: unknown): string {
  return typeof value === 'string' ? value.trim() : '';
}

/** Resolve the existing group entry/exit mapping without changing edge properties. */
export function resolveFlowTopologyEdges(
  value: unknown,
): Array<RecordValue & { startNodeId: string; endNodeId: string }> {
  const document = record(value);
  const groups = new Map(rows(document.groups).map((group) => [text(group.id), group]));
  return rows(document.edges).map((edge) => {
    const sourceGroup = groups.get(text(edge.startNodeId));
    const targetGroup = groups.get(text(edge.endNodeId));
    const exits = rows(sourceGroup?.exits);
    const exitId = text(edge.sourceHandle).replace(/^group-exit-/, '');
    const exit = exitId ? exits.find((item) => item.id === exitId) : exits[0];
    return {
      ...edge,
      startNodeId: sourceGroup ? text(exit?.nodeId) : text(edge.startNodeId),
      endNodeId: targetGroup ? text(targetGroup.entryNodeId) : text(edge.endNodeId),
    };
  });
}
