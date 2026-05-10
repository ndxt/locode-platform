import type { FlowDocumentNode, FlowNodeType } from './types';

export interface FlowValidationIssue {
  field: string;
  message: string;
}

function isBlank(value: unknown): boolean {
  return typeof value !== 'string' || value.trim().length === 0;
}

function normalizeText(value: unknown): string {
  return typeof value === 'string' ? value.trim() : '';
}

function validateCommonlyNode(properties: Record<string, unknown>): FlowValidationIssue[] {
  const issues: FlowValidationIssue[] = [];
  if (isBlank(properties.optCode)) {
    issues.push({ field: 'optCode', message: '没有指定业务操作' });
  }
  if (isBlank(properties.optRunType)) {
    issues.push({ field: 'optRunType', message: '没有指定分配方式' });
    return issues;
  }
  const roleType = normalizeText(properties.roleType);
  if (!roleType) {
    issues.push({ field: 'roleType', message: '没有指定角色类别' });
    return issues;
  }
  if (roleType === 'NO') {
    return issues;
  }
  if (roleType === 'EN') {
    if (isBlank(properties.powerExp)) {
      issues.push({ field: 'powerExp', message: '权限表达式为空' });
    }
    return issues;
  }
  if (isBlank(properties.roleCode)) {
    issues.push({ field: 'roleCode', message: '没有指定角色' });
  }
  return issues;
}

function validateAutoNode(properties: Record<string, unknown>): FlowValidationIssue[] {
  const issues: FlowValidationIssue[] = [];
  if (isBlank(properties.autoRunType)) {
    issues.push({ field: 'autoRunType', message: '请选择运行方式' });
  }
  if (properties.autoRunType === 'M' && isBlank(properties.messageCode)) {
    issues.push({ field: 'messageCode', message: '没有输入消息代码' });
  }
  if (properties.autoRunType === 'C' && isBlank(properties.optCode)) {
    issues.push({ field: 'optCode', message: '没有指定业务操作' });
  }
  if (properties.autoRunType === 'B' && isBlank(properties.optBean)) {
    issues.push({ field: 'optBean', message: '没有运行的 bean' });
  }
  if (properties.autoRunType === 'S' && isBlank(properties.optParam)) {
    issues.push({ field: 'optParam', message: '没有运行的 script' });
  }
  return issues;
}

function validateSynchroNode(properties: Record<string, unknown>): FlowValidationIssue[] {
  const issues: FlowValidationIssue[] = [];
  if (isBlank(properties.nodeSyncType)) {
    issues.push({ field: 'nodeSyncType', message: '没有选择同步方式' });
    return issues;
  }
  if (properties.nodeSyncType === 'T' && isBlank(properties.syncTimeDesc)) {
    issues.push({ field: 'syncTimeDesc', message: '没有输入同步时间' });
  }
  if (properties.nodeSyncType === 'M' && isBlank(properties.messageCode)) {
    issues.push({ field: 'messageCode', message: '没有输入消息代码' });
  }
  return issues;
}

function validateRouteNode(
  type: FlowNodeType,
  properties: Record<string, unknown>,
): FlowValidationIssue[] {
  const issues: FlowValidationIssue[] = [];
  if (isBlank(properties.routerType)) {
    issues.push({ field: 'routerType', message: '没有指定路由类型' });
  }
  if (
    type === 'converge' &&
    properties.convergeType &&
    properties.convergeType !== 'A' &&
    isBlank(properties.convergeParam)
  ) {
    issues.push({ field: 'convergeParam', message: '请输入汇聚参数' });
  }
  if (type === 'instance' && isBlank(properties.multiInstType)) {
    issues.push({ field: 'multiInstType', message: '请选择多实例类别' });
  }
  return issues;
}

export function validateFlowNodeProperties(
  type: FlowNodeType,
  properties: Record<string, unknown>,
): FlowValidationIssue[] {
  switch (type) {
    case 'commonly':
      return validateCommonlyNode(properties);
    case 'auto':
      return validateAutoNode(properties);
    case 'synchro':
      return validateSynchroNode(properties);
    case 'child':
      return isBlank(properties.subFlowCode)
        ? [{ field: 'subFlowCode', message: '没有指定流程代码' }]
        : [];
    case 'branch':
    case 'parallel':
    case 'instance':
    case 'converge':
    case 'youli':
      return validateRouteNode(type, properties);
    default:
      return [];
  }
}

export function validateFlowDocumentNode(node: FlowDocumentNode): FlowValidationIssue[] {
  return validateFlowNodeProperties(node.type, node.properties);
}
