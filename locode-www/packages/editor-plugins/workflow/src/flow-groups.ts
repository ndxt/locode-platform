import type {
  FlowDocumentEdge,
  FlowDocumentGroup,
  FlowDocumentGroupExit,
  FlowDocumentSchema,
} from './types';

export const FLOW_GROUP_ENTRY_HANDLE_ID = 'group-entry';
export const FLOW_GROUP_EXIT_HANDLE_PREFIX = 'group-exit-';

export function buildFlowGroupExitHandleId(exitId: string): string {
  return `${FLOW_GROUP_EXIT_HANDLE_PREFIX}${exitId}`;
}

export function resolveFlowGroupExitId(handleId: string | null | undefined): string {
  if (!handleId) {
    return '';
  }
  return handleId.startsWith(FLOW_GROUP_EXIT_HANDLE_PREFIX)
    ? handleId.slice(FLOW_GROUP_EXIT_HANDLE_PREFIX.length)
    : handleId;
}

function findGroupExit(
  group: FlowDocumentGroup,
  handleId: string | null | undefined,
): FlowDocumentGroupExit | undefined {
  const exitId = resolveFlowGroupExitId(handleId);
  if (!exitId) {
    return group.exits[0];
  }
  return group.exits.find((exit) => exit.id === exitId);
}

export function compileFlowGroupsForPersist(document: FlowDocumentSchema): FlowDocumentSchema {
  const groups = document.groups ?? [];
  if (groups.length === 0) {
    return document;
  }
  const groupById = new Map(groups.map((group) => [group.id, group]));
  const nextEdges = document.edges.map((edge) => {
    const sourceGroup = groupById.get(edge.startNodeId);
    const targetGroup = groupById.get(edge.endNodeId);
    const sourceExit = sourceGroup ? findGroupExit(sourceGroup, edge.sourceHandle) : undefined;
    return {
      ...edge,
      startNodeId: sourceGroup && sourceExit?.nodeId ? sourceExit.nodeId : edge.startNodeId,
      endNodeId: targetGroup?.entryNodeId ? targetGroup.entryNodeId : edge.endNodeId,
    } satisfies FlowDocumentEdge;
  });

  return {
    ...document,
    edges: nextEdges,
  };
}
