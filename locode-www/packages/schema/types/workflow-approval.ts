import { WORKFLOW_FLOW_NODE_IDENTITIES, type WorkflowFlowKind } from './workflow-flow-intent';

export const WORKFLOW_APPROVAL_MODES = ['S', 'O', 'W', 'L', 'F'] as const;
export type WorkflowApprovalMode = (typeof WORKFLOW_APPROVAL_MODES)[number];

export interface WorkflowApprovalIdFactory {
  nodeId(prefix: string): string;
  edgeId(): string;
}

export interface WorkflowApprovalNode {
  id: string;
  type: WorkflowFlowKind | 'group';
  x: number;
  y: number;
  properties: Record<string, unknown>;
}

export interface WorkflowApprovalEdge {
  id: string;
  startNodeId: string;
  endNodeId: string;
  properties: Record<string, unknown>;
}

export interface WorkflowApprovalFragmentInput {
  mode: WorkflowApprovalMode;
  nodeCode: string;
  param?: string | undefined;
  reject?: string | undefined;
  approveProperties?: Record<string, unknown> | undefined;
  expansionProperties?: Record<string, unknown> | undefined;
  position?: { x: number; y: number } | undefined;
}

export interface WorkflowApprovalFragment {
  nodes: WorkflowApprovalNode[];
  edges: WorkflowApprovalEdge[];
  entryNodeId: string;
  approveNodeId: string;
  resultNodeId: string;
  resultVariable: string;
  passCondition: string;
  rejectCondition: 'else';
}

const record = (value: unknown): value is Record<string, unknown> =>
  value !== null && typeof value === 'object' && !Array.isArray(value);

export function isParallelWorkflowApproval(mode: WorkflowApprovalMode): boolean {
  return mode === 'S' || mode === 'O' || mode === 'W';
}

export function allocateWorkflowApprovalNodeCode(existing: ReadonlySet<string>): string {
  let code = 'APPROVE';
  for (let index = 2; existing.has(code); index++) code = `APPROVE_${index}`;
  return code;
}

export function workflowApprovalPassCondition(nodeCode: string): string {
  return `_approveResult_${nodeCode} == 'agree'`;
}

function binding(value: unknown): Record<string, unknown> {
  if (value === undefined || value === null || value === '') return {};
  const parsed: unknown = typeof value === 'string' ? JSON.parse(value) : value;
  if (!record(parsed)) throw new Error('Approval optParam must be a JSON object.');
  return parsed;
}

/** Read-only recognition of an authored binding; malformed drafts remain editable. */
export function readWorkflowApprovalRule(optParam: unknown): Record<string, unknown> | undefined {
  try {
    const approve = binding(optParam).approve;
    return record(approve) ? approve : undefined;
  } catch {
    return undefined;
  }
}

export function parseWorkflowApprovalMode(optParam: unknown): WorkflowApprovalMode | undefined {
  const mode = readWorkflowApprovalRule(optParam)?.mode;
  return WORKFLOW_APPROVAL_MODES.find((value) => value === mode);
}

function approvalNode(
  id: string,
  type: Exclude<WorkflowApprovalNode['type'], 'group'>,
  position: { x: number; y: number },
  name: string,
  properties: Record<string, unknown>,
): WorkflowApprovalNode {
  const identity = WORKFLOW_FLOW_NODE_IDENTITIES[type];
  return {
    id,
    type,
    x: Math.round(position.x),
    y: Math.round(position.y),
    properties: {
      ...(type === 'commonly' ? { noticeType: 'N', limitType: 'N', expireOpt: 'O' } : {}),
      ...properties,
      ...identity,
      type,
      nodeName: properties.nodeName ?? name,
    },
  };
}

function approvalEdge(id: string, startNodeId: string, endNodeId: string): WorkflowApprovalEdge {
  return { id, startNodeId, endNodeId, properties: { label: '', limitType: 'I', canIgnore: 'F' } };
}

/** Pure canonical fragment. IDs are allocated by the caller; no storage, permissions or IO. */
export function buildWorkflowApprovalFragment(
  input: WorkflowApprovalFragmentInput & { idFactory: WorkflowApprovalIdFactory },
): WorkflowApprovalFragment {
  const position = input.position ?? { x: 0, y: 0 };
  const properties = input.approveProperties ?? {};
  const page = binding(properties.optParam);
  const configured = record(page.approve) ? page.approve : {};
  const approve = {
    ...configured,
    mode: input.mode,
    ...(input.param !== undefined ? { param: input.param } : {}),
    reject: input.reject ?? configured.reject ?? 'end',
  };
  const parallel = isParallelWorkflowApproval(input.mode);
  const expansion = parallel
    ? approvalNode(input.idFactory.nodeId('instance'), 'instance', position, '审批人展开', {
        ...input.expansionProperties,
        multiInstType: 'U',
      })
    : undefined;
  const approval = approvalNode(
    input.idFactory.nodeId('commonly'),
    'commonly',
    { x: position.x, y: position.y + (parallel ? 110 : 0) },
    '审批环节',
    {
      ...properties,
      nodeCode: input.nodeCode,
      optParam: JSON.stringify({ mode: 'form', ...page, approve }),
    },
  );
  const result = approvalNode(
    input.idFactory.nodeId('branch'),
    'branch',
    { x: approval.x + 52, y: approval.y + 110 },
    '审批结果',
    {
      nodeCode: `${input.nodeCode}_RESULT`,
      ...(properties.stageCode !== undefined ? { stageCode: properties.stageCode } : {}),
    },
  );
  return {
    nodes: [...(expansion ? [expansion] : []), approval, result],
    edges: [
      ...(expansion ? [approvalEdge(input.idFactory.edgeId(), expansion.id, approval.id)] : []),
      approvalEdge(input.idFactory.edgeId(), approval.id, result.id),
    ],
    entryNodeId: expansion?.id ?? approval.id,
    approveNodeId: approval.id,
    resultNodeId: result.id,
    resultVariable: `_approveResult_${input.nodeCode}`,
    passCondition: workflowApprovalPassCondition(input.nodeCode),
    rejectCondition: 'else',
  };
}

/** Defaults for interactive branch wiring; existing authored conditions are never replaced. */
export function workflowApprovalEdgeDefaults(
  conditions: readonly string[],
  nodeCode?: string,
): Record<string, unknown> {
  if (!nodeCode?.trim() || conditions.includes('else')) return {};
  const pass = workflowApprovalPassCondition(nodeCode);
  if (conditions.includes(pass)) return { transName: '审批否决', transCondition: 'else' };
  return conditions.length === 0 ? { transName: '审批通过', transCondition: pass } : {};
}

export function workflowApprovalResultSourceId(
  nodeId: string,
  nodes: readonly WorkflowApprovalNode[],
  edges: readonly WorkflowApprovalEdge[],
): string | undefined {
  if (nodes.find((node) => node.id === nodeId)?.type !== 'branch') return undefined;
  const incoming = edges.filter((edge) => edge.endNodeId === nodeId);
  if (incoming.length !== 1) return undefined;
  const source = nodes.find((node) => node.id === incoming[0]!.startNodeId);
  return readWorkflowApprovalRule(source?.properties.optParam) ? source?.id : undefined;
}

/** Only the topology changes; explicit rules, node bindings and authored properties survive. */
export function switchWorkflowApprovalStructure(input: {
  nodes: readonly WorkflowApprovalNode[];
  edges: readonly WorkflowApprovalEdge[];
  approveNodeId: string;
  nextMode: WorkflowApprovalMode;
  idFactory: WorkflowApprovalIdFactory;
  horizontalLayout?: boolean | undefined;
}): { nodes: WorkflowApprovalNode[]; edges: WorkflowApprovalEdge[] } | null {
  const approval = input.nodes.find((node) => node.id === input.approveNodeId);
  if (approval?.type !== 'commonly') return null;
  const router = input.edges
    .filter((edge) => edge.endNodeId === approval.id)
    .map((edge) => input.nodes.find((node) => node.id === edge.startNodeId))
    .find((node) => node?.type === 'instance' && node.properties.multiInstType === 'U');
  if (isParallelWorkflowApproval(input.nextMode) === Boolean(router)) return null;
  if (router) {
    return {
      nodes: input.nodes.filter((node) => node.id !== router.id),
      edges: input.edges
        .filter((edge) => !(edge.startNodeId === router.id && edge.endNodeId === approval.id))
        .map((edge) => ({
          ...edge,
          startNodeId: edge.startNodeId === router.id ? approval.id : edge.startNodeId,
          endNodeId: edge.endNodeId === router.id ? approval.id : edge.endNodeId,
        }))
        .filter((edge) => edge.startNodeId !== edge.endNodeId),
    };
  }
  const expansion = approvalNode(
    input.idFactory.nodeId('instance'),
    'instance',
    {
      x: approval.x - (input.horizontalLayout ? 160 : 0),
      y: approval.y - (input.horizontalLayout ? 0 : 110),
    },
    '审批人展开',
    {
      multiInstType: 'U',
      ...(approval.properties.stageCode !== undefined
        ? { stageCode: approval.properties.stageCode }
        : {}),
    },
  );
  return {
    nodes: [...input.nodes, expansion],
    edges: [
      ...input.edges.map((edge) => ({
        ...edge,
        endNodeId: edge.endNodeId === approval.id ? expansion.id : edge.endNodeId,
      })),
      approvalEdge(input.idFactory.edgeId(), expansion.id, approval.id),
    ],
  };
}
