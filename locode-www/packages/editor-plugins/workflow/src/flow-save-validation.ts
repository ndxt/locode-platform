import { workflowText } from './i18n';
import { collectFlowTopologyIssues } from '@shenbi/schema';
import type { FlowDocumentSchema } from './types';
import { collectFlowBranchRouteIssues, normalizeFlowBranchRoutes } from './flow-branch-routes';
import { collectFlowGroupRouteIssues } from './flow-groups';
import { collectApproveExitCodeIssues } from './flow-approve-macro';

export const FLOW_ONLY_START_END_SAVE_MESSAGE = workflowText(
  'flowsavevalidation.FLOW_ONLY_START_END_SAVE_MESSAGE.theCanvasHasOnlyStartAndEndNodes',
);

export const FLOW_CREATE_INSTANCE_CONTEXT_MESSAGE = workflowText(
  'flowsavevalidation.FLOW_CREATE_INSTANCE_CONTEXT_MESSAGE.creatingAWorkflowInstanceRequiresWorkTeamRoles',
);

export function hasOnlyStartAndEndNodes(
  document: Pick<FlowDocumentSchema, 'nodes'> | undefined,
): boolean {
  const nodes = document?.nodes ?? [];
  return nodes.length > 0 && nodes.every((node) => node.type === 'start' || node.type === 'end');
}

export function getFlowSaveBlockReason(
  document: Pick<FlowDocumentSchema, 'nodes' | 'edges' | 'groups'> | undefined,
): string | undefined {
  if (hasOnlyStartAndEndNodes(document)) {
    return FLOW_ONLY_START_END_SAVE_MESSAGE;
  }
  if (document?.edges) {
    const groupIssues = collectFlowGroupRouteIssues(document);
    if (groupIssues.length > 0) {
      return groupIssues[0]!.message;
    }
    const topologyIssues = collectFlowTopologyIssues(document);
    if (topologyIssues.length > 0) return topologyIssues[0]!.message;
    const branchIssues = collectFlowBranchRouteIssues(normalizeFlowBranchRoutes(document));
    if (branchIssues.length > 0) {
      return branchIssues[0]!.message;
    }
    // 复审整改（E-4 配套）：审批出线条件引用的环节代码漂移即阻断保存——
    // 静默错路由（PASS 走否决线）比报错更糟
    const approveExitIssues = collectApproveExitCodeIssues(document);
    if (approveExitIssues.length > 0) {
      return approveExitIssues[0]!.message;
    }
  }
  return undefined;
}

export function getFlowCreateInstanceContextWarning(
  document: Pick<FlowDocumentSchema, 'roles' | 'stages'> | undefined,
): string | undefined {
  const hasRoles = Array.isArray(document?.roles) && document.roles.length > 0;
  const hasStages = Array.isArray(document?.stages) && document.stages.length > 0;
  return hasRoles && hasStages ? undefined : FLOW_CREATE_INSTANCE_CONTEXT_MESSAGE;
}
