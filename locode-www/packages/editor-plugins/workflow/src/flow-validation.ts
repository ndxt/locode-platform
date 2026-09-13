import type { FlowDocumentNode, FlowNodeType } from './types';
import type { FlowValidationIssue } from './types';

function isBlank(value: unknown): boolean {
  return typeof value !== 'string' || value.trim().length === 0;
}

function normalizeText(value: unknown): string {
  return typeof value === 'string' ? value.trim() : '';
}

function hasBusinessOperation(value: unknown): boolean {
  const text = normalizeText(value);
  return Boolean(text) && text !== 'NO';
}

function validateCommonlyNode(properties: Record<string, unknown>): FlowValidationIssue[] {
  const issues: FlowValidationIssue[] = [];
  if (isBlank(properties.optCode)) {
    issues.push({ field: 'optCode', message: '没有指定业务操作' });
  }
  // 页面绑定格式校验（P1-7）：optParam 应为 PageBinding JSON 或旧格式 k=v&k=v2；
  // 仅对"形似 JSON 但解析失败"报错，旧格式与空值不阻断
  const optParam = normalizeText(properties.optParam);
  if (optParam.startsWith('{')) {
    try {
      const parsed = JSON.parse(optParam) as Record<string, unknown>;
      if (parsed && typeof parsed === 'object' && Array.isArray(parsed.params)) {
        for (const item of parsed.params) {
          const row = (item ?? {}) as Record<string, unknown>;
          if (typeof row.name !== 'string' || !row.name.trim()) {
            issues.push({ field: 'optParam', message: '页面绑定参数缺少参数名' });
            break;
          }
        }
      }
    } catch {
      issues.push({
        field: 'optParam',
        message: '页面绑定不是合法的 JSON（旧格式请使用 k=v&k=v2）',
      });
    }
  }
  if (isBlank(properties.optType)) {
    issues.push({ field: 'optType', message: '没有指定分配方式' });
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

function validateRoleAssignmentProperties(
  properties: Record<string, unknown>,
): FlowValidationIssue[] {
  const issues: FlowValidationIssue[] = [];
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
  const optType = normalizeText(properties.optType);
  if (!optType) {
    issues.push({ field: 'optType', message: '请选择运行方式' });
    return issues;
  }
  if (optType === 'M' && isBlank(properties.messageCode)) {
    issues.push({ field: 'messageCode', message: '没有输入消息代码' });
  }
  if (optType === 'C' && isBlank(properties.optCode)) {
    issues.push({ field: 'optCode', message: '没有指定业务操作' });
  }
  if (optType === 'B' && isBlank(properties.optBean)) {
    issues.push({ field: 'optBean', message: '没有运行的bean' });
  }
  if (optType === 'S' && isBlank(properties.optParam)) {
    issues.push({ field: 'optParam', message: '没有运行的script' });
  }
  if (
    optType !== 'N' &&
    optType !== 'S' &&
    (optType !== 'C' || hasBusinessOperation(properties.optCode)) &&
    isBlank(properties.optParam)
  ) {
    issues.push({ field: 'optParam', message: '请输入操作参数' });
  }
  return issues;
}
function validateSynchroNode(properties: Record<string, unknown>): FlowValidationIssue[] {
  const issues: FlowValidationIssue[] = [];
  if (isBlank(properties.optType)) {
    issues.push({ field: 'optType', message: '请选择同步方式' });
    return issues;
  }
  if (properties.optType === 'T' && isBlank(properties.syncTimeDesc)) {
    issues.push({ field: 'syncTimeDesc', message: '没有输入同步时间' });
  }
  if (properties.optType === 'M' && isBlank(properties.messageCode)) {
    issues.push({ field: 'messageCode', message: '没有输入消息代码' });
  }
  if (isBlank(properties.optParam)) {
    issues.push({ field: 'optParam', message: '请输入操作参数' });
  }
  return issues;
}

function validateConvergeNode(
  type: FlowNodeType,
  properties: Record<string, unknown>,
): FlowValidationIssue[] {
  const issues: FlowValidationIssue[] = [];

  if (type === 'converge' && isBlank(properties.convergeType)) {
    issues.push({ field: 'convergeType', message: '请选择汇聚条件' });
  }
  if (
    type === 'converge' &&
    properties.convergeType &&
    properties.convergeType !== 'A' &&
    isBlank(properties.convergeParam)
  ) {
    issues.push({ field: 'convergeParam', message: '请输入汇聚参数' });
  }
  return issues;
}

function validateInstanceNode(properties: Record<string, unknown>): FlowValidationIssue[] {
  const issues: FlowValidationIssue[] = [];
  if (isBlank(properties.multiInstType)) {
    issues.push({ field: 'multiInstType', message: '请选择多实例类别' });
    return issues;
  }
  if (
    (properties.multiInstType === 'D' || properties.multiInstType === 'U') &&
    isBlank(properties.unitExp)
  ) {
    issues.push({ field: 'unitExp', message: '请输入所属机构' });
  }
  if (properties.multiInstType === 'U') {
    issues.push(...validateRoleAssignmentProperties(properties));
  }
  if (properties.multiInstType === 'V' && isBlank(properties.multiInstParam)) {
    issues.push({ field: 'multiInstParam', message: '请输入人员列表变量名' });
  }
  return issues;
}
function validateChildNode(properties: Record<string, unknown>): FlowValidationIssue[] {
  const issues: FlowValidationIssue[] = [];
  if (isBlank(properties.subFlowCode)) {
    issues.push({ field: 'subFlowCode', message: '没有指定流程代码' });
  }
  if (hasBusinessOperation(properties.subFlowCode) && isBlank(properties.optParam)) {
    issues.push({ field: 'optParam', message: '请输入操作参数' });
  }
  return issues;
}
function validateDeadlineProperties(properties: Record<string, unknown>): FlowValidationIssue[] {
  const issues: FlowValidationIssue[] = [];
  if ((normalizeText(properties.limitType) || 'N') !== 'N' && isBlank(properties.timeLimit)) {
    issues.push({ field: 'timeLimit', message: '请输入期限设置' });
  }
  if (properties.inheritType === '2' && isBlank(properties.inheritNodeCode)) {
    issues.push({ field: 'inheritNodeCode', message: '请选择继承节点' });
  }
  if (!properties.expireOpt || properties.expireOpt === 'O') {
    return issues;
  }
  if (isBlank(properties.warningParam)) {
    issues.push({ field: 'warningParam', message: '请输入提前预警时间' });
  }
  if (properties.expireOpt === 'A' && isBlank(properties.expireCallApi)) {
    issues.push({ field: 'expireCallApi', message: '请选择接口API' });
  }
  return issues;
}

export function validateFlowNodeProperties(
  type: FlowNodeType,
  properties: Record<string, unknown>,
): FlowValidationIssue[] {
  const deadlineIssues = ['commonly', 'child'].includes(type)
    ? validateDeadlineProperties(properties)
    : [];
  switch (type) {
    case 'commonly':
      return [...validateCommonlyNode(properties), ...deadlineIssues];
    case 'auto':
      return validateAutoNode(properties);
    case 'synchro':
      return validateSynchroNode(properties);
    case 'child':
      return [...validateChildNode(properties), ...deadlineIssues];
    case 'instance':
      return validateInstanceNode(properties);
    // case 'branch':
    // case 'parallel':
    // case 'youli':
    case 'converge':
      return validateConvergeNode(type, properties);
    default:
      return [];
  }
}

export function validateFlowDocumentNode(node: FlowDocumentNode): FlowValidationIssue[] {
  return validateFlowNodeProperties(node.type, node.properties);
}

export function validateFlowEdgeProperties(
  sourceNodeType: FlowNodeType | undefined,
  properties: Record<string, unknown>,
): FlowValidationIssue[] {
  const issues: FlowValidationIssue[] = [];
  if (sourceNodeType === 'parallel') {
    if (isBlank(properties.transCondition)) {
      issues.push({ field: 'transCondition', message: '并行目标流转的条件表达式不能为空' });
    }
  }
  return issues;
}

export function validateFlowDocumentAttrs(attrs: Record<string, unknown>): FlowValidationIssue[] {
  const issues: FlowValidationIssue[] = [];
  const expireOpt = normalizeText(attrs.expireOpt);
  if (expireOpt && expireOpt !== 'O') {
    if (isBlank(attrs.warningParam)) {
      issues.push({ field: 'warningParam', message: '请输入流程配置的提前预警时间' });
    }
    if (expireOpt === 'A' && isBlank(attrs.expireCallApi)) {
      issues.push({ field: 'expireCallApi', message: '请选择流程配置的接口API' });
    }
  }
  return issues;
}

export function validateEdgeDeadlineProperties(
  properties: Record<string, unknown>,
): FlowValidationIssue[] {
  const issues: FlowValidationIssue[] = [];
  const limitType = normalizeText(properties.limitType) || 'I';
  const shouldShowTimeLimit = limitType !== 'N' && limitType !== 'I';
  const edgeName = `连线（${properties.transName}）的`;
  if (shouldShowTimeLimit && isBlank(properties.timeLimit)) {
    issues.push({ field: 'timeLimit', message: `请输入${edgeName}期限设置` });
  }
  const expireOpt = normalizeText(properties.expireOpt);
  if (expireOpt && expireOpt !== 'O') {
    if (isBlank(properties.warningParam)) {
      issues.push({ field: 'warningParam', message: `请输入${edgeName}提前预警时间` });
    }
    if (expireOpt === 'A' && isBlank(properties.expireCallApi)) {
      issues.push({ field: 'expireCallApi', message: `请选择${edgeName}接口API` });
    }
  }
  return issues;
}
