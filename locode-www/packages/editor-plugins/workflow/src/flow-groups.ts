import { workflowText } from './i18n';
import type {
  FlowDocumentEdge,
  FlowDocumentGroup,
  FlowDocumentGroupExit,
  FlowDocumentSchema,
} from './types';

export const FLOW_GROUP_ENTRY_HANDLE_ID = 'group-entry';
export const FLOW_GROUP_EXIT_HANDLE_PREFIX = 'group-exit-';

export interface FlowGroupRouteIssue {
  groupId: string;
  edgeId?: string | undefined;
  field: 'entryNodeId' | 'exits';
  message: string;
}

function normalizeText(value: unknown): string {
  return typeof value === 'string' ? value.trim() : '';
}

function getGroupLabel(group: FlowDocumentGroup): string {
  return normalizeText(group.name) || group.id;
}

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

function touchesGroup(edge: FlowDocumentEdge, groupIds: Set<string>): boolean {
  return groupIds.has(edge.startNodeId) || groupIds.has(edge.endNodeId);
}

export function collectFlowGroupRouteIssues(
  document: Pick<FlowDocumentSchema, 'nodes' | 'edges' | 'groups'>,
): FlowGroupRouteIssue[] {
  const groups = document.groups ?? [];
  if (groups.length === 0) {
    return [];
  }
  const nodeIds = new Set(document.nodes.map((node) => node.id));
  const groupById = new Map(groups.map((group) => [group.id, group]));
  const groupIds = new Set(groupById.keys());
  const issues: FlowGroupRouteIssue[] = [];

  for (const group of groups) {
    const groupEdges = document.edges.filter((edge) => touchesGroup(edge, groupIds));
    const groupTouched = groupEdges.some(
      (edge) => edge.startNodeId === group.id || edge.endNodeId === group.id,
    );
    const label = getGroupLabel(group);
    if (groupTouched && (!group.entryNodeId || !nodeIds.has(group.entryNodeId))) {
      issues.push({
        groupId: group.id,
        field: 'entryNodeId',
        message: workflowText('flow-groups.groupEntryRequired', { name: label }),
      });
    }
    for (const edge of groupEdges) {
      if (edge.startNodeId !== group.id) {
        continue;
      }
      const exit = findGroupExit(group, edge.sourceHandle);
      if (!exit || !exit.nodeId || !nodeIds.has(exit.nodeId)) {
        issues.push({
          groupId: group.id,
          edgeId: edge.id,
          field: 'exits',
          message: workflowText('flow-groups.groupExitRequired', { name: label }),
        });
      }
    }
  }

  return issues;
}

export function compileFlowGroupsForPersist(document: FlowDocumentSchema): FlowDocumentSchema {
  const groups = document.groups ?? [];
  if (groups.length === 0) {
    return document;
  }
  const issues = collectFlowGroupRouteIssues(document);
  if (issues.length > 0) {
    throw new Error(issues[0]!.message);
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
