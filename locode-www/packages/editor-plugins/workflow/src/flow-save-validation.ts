import type { FlowDocumentSchema } from './types';

export const FLOW_ONLY_START_END_SAVE_MESSAGE =
  '画布中只有开始和结束节点，请至少添加一个业务节点。';

export const FLOW_CREATE_INSTANCE_CONTEXT_MESSAGE =
  '创建流程实例时需要办件角色和流程阶段，请在上下文中补充缺失配置。';

export function hasOnlyStartAndEndNodes(
  document: Pick<FlowDocumentSchema, 'nodes'> | undefined,
): boolean {
  const nodes = document?.nodes ?? [];
  return nodes.length > 0 && nodes.every((node) => node.type === 'start' || node.type === 'end');
}

export function getFlowSaveBlockReason(
  document: Pick<FlowDocumentSchema, 'nodes'> | undefined,
): string | undefined {
  return hasOnlyStartAndEndNodes(document) ? FLOW_ONLY_START_END_SAVE_MESSAGE : undefined;
}

export function getFlowCreateInstanceContextWarning(
  document: Pick<FlowDocumentSchema, 'roles' | 'stages'> | undefined,
): string | undefined {
  const hasRoles = Array.isArray(document?.roles) && document.roles.length > 0;
  const hasStages = Array.isArray(document?.stages) && document.stages.length > 0;
  return hasRoles && hasStages ? undefined : FLOW_CREATE_INSTANCE_CONTEXT_MESSAGE;
}
