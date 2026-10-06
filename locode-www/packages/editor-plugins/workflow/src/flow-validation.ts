import { workflowText } from './i18n';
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
    issues.push({
      field: 'optCode',
      get message() {
        return workflowText(
          'flowvalidation.validateCommonlyNode.message.noBusinessOperationSpecified',
        );
      },
    });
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
            issues.push({
              field: 'optParam',
              get message() {
                return workflowText(
                  'flowvalidation.validateCommonlyNode.message.aPageBindingParameterIsMissingItsName',
                );
              },
            });
            break;
          }
        }
      }
    } catch {
      issues.push({
        field: 'optParam',
        get message() {
          return workflowText(
            'flowvalidation.validateCommonlyNode.message.pageBindingIsInvalidJsonUseKV',
          );
        },
      });
    }
  }
  if (isBlank(properties.optType)) {
    issues.push({
      field: 'optType',
      get message() {
        return workflowText(
          'flowvalidation.validateCommonlyNode.message.noAssignmentModeSpecified',
        );
      },
    });
    return issues;
  }
  const roleType = normalizeText(properties.roleType);
  if (!roleType) {
    issues.push({
      field: 'roleType',
      get message() {
        return workflowText('flowvalidation.validateCommonlyNode.message.noRoleTypeSpecified');
      },
    });
    return issues;
  }
  if (roleType === 'NO') {
    return issues;
  }
  if (roleType === 'EN') {
    if (isBlank(properties.powerExp)) {
      issues.push({
        field: 'powerExp',
        get message() {
          return workflowText(
            'flowvalidation.validateCommonlyNode.message.thePermissionExpressionIsEmpty',
          );
        },
      });
    }
    return issues;
  }
  if (isBlank(properties.roleCode)) {
    issues.push({
      field: 'roleCode',
      get message() {
        return workflowText('flowvalidation.validateCommonlyNode.message.noRoleSpecified');
      },
    });
  }
  return issues;
}

function validateRoleAssignmentProperties(
  properties: Record<string, unknown>,
): FlowValidationIssue[] {
  const issues: FlowValidationIssue[] = [];
  const roleType = normalizeText(properties.roleType);
  if (!roleType) {
    issues.push({
      field: 'roleType',
      get message() {
        return workflowText(
          'flowvalidation.validateRoleAssignmentProperties.message.noRoleTypeSpecified',
        );
      },
    });
    return issues;
  }
  if (roleType === 'NO') {
    return issues;
  }
  if (roleType === 'EN') {
    if (isBlank(properties.powerExp)) {
      issues.push({
        field: 'powerExp',
        get message() {
          return workflowText(
            'flowvalidation.validateRoleAssignmentProperties.message.thePermissionExpressionIsEmpty',
          );
        },
      });
    }
    return issues;
  }
  if (isBlank(properties.roleCode)) {
    issues.push({
      field: 'roleCode',
      get message() {
        return workflowText(
          'flowvalidation.validateRoleAssignmentProperties.message.noRoleSpecified',
        );
      },
    });
  }
  return issues;
}

function validateAutoNode(properties: Record<string, unknown>): FlowValidationIssue[] {
  const issues: FlowValidationIssue[] = [];
  const optType = normalizeText(properties.optType);
  if (!optType) {
    issues.push({
      field: 'optType',
      get message() {
        return workflowText('flowvalidation.validateAutoNode.message.selectAnExecutionMode');
      },
    });
    return issues;
  }
  if (optType === 'M' && isBlank(properties.messageCode)) {
    issues.push({
      field: 'messageCode',
      get message() {
        return workflowText('flowvalidation.validateAutoNode.message.noEventCodeEntered');
      },
    });
  }
  if (optType === 'C' && isBlank(properties.optCode)) {
    issues.push({
      field: 'optCode',
      get message() {
        return workflowText('flowvalidation.validateAutoNode.message.noBusinessOperationSpecified');
      },
    });
  }
  if (optType === 'B' && isBlank(properties.optBean)) {
    issues.push({
      field: 'optBean',
      get message() {
        return workflowText('flowvalidation.validateAutoNode.message.noExecutionBeanSpecified');
      },
    });
  }
  if (optType === 'S' && isBlank(properties.optParam)) {
    issues.push({
      field: 'optParam',
      get message() {
        return workflowText('flowvalidation.validateAutoNode.message.noExecutionScriptSpecified');
      },
    });
  }
  if (
    optType !== 'N' &&
    optType !== 'S' &&
    (optType !== 'C' || hasBusinessOperation(properties.optCode)) &&
    isBlank(properties.optParam)
  ) {
    issues.push({
      field: 'optParam',
      get message() {
        return workflowText('flowvalidation.validateAutoNode.message.enterOperationParameters');
      },
    });
  }
  return issues;
}
function validateSynchroNode(properties: Record<string, unknown>): FlowValidationIssue[] {
  const issues: FlowValidationIssue[] = [];
  if (isBlank(properties.optType)) {
    issues.push({
      field: 'optType',
      get message() {
        return workflowText(
          'flowvalidation.validateSynchroNode.message.selectASynchronizationMode',
        );
      },
    });
    return issues;
  }
  if (properties.optType === 'T' && isBlank(properties.syncTimeDesc)) {
    issues.push({
      field: 'syncTimeDesc',
      get message() {
        return workflowText(
          'flowvalidation.validateSynchroNode.message.noSynchronizationTimeEntered',
        );
      },
    });
  }
  if (properties.optType === 'M' && isBlank(properties.messageCode)) {
    issues.push({
      field: 'messageCode',
      get message() {
        return workflowText('flowvalidation.validateSynchroNode.message.noEventCodeEntered');
      },
    });
  }
  if (isBlank(properties.optParam)) {
    issues.push({
      field: 'optParam',
      get message() {
        return workflowText('flowvalidation.validateSynchroNode.message.enterOperationParameters');
      },
    });
  }
  return issues;
}

function validateConvergeNode(
  type: FlowNodeType,
  properties: Record<string, unknown>,
): FlowValidationIssue[] {
  const issues: FlowValidationIssue[] = [];

  if (type === 'converge' && isBlank(properties.convergeType)) {
    issues.push({
      field: 'convergeType',
      get message() {
        return workflowText(
          'flowvalidation.validateConvergeNode.message.selectAConvergenceCondition',
        );
      },
    });
  }
  if (
    type === 'converge' &&
    properties.convergeType &&
    properties.convergeType !== 'A' &&
    isBlank(properties.convergeParam)
  ) {
    issues.push({
      field: 'convergeParam',
      get message() {
        return workflowText(
          'flowvalidation.validateConvergeNode.message.enterAConvergenceThreshold',
        );
      },
    });
  }
  return issues;
}

function validateInstanceNode(properties: Record<string, unknown>): FlowValidationIssue[] {
  const issues: FlowValidationIssue[] = [];
  if (isBlank(properties.multiInstType)) {
    issues.push({
      field: 'multiInstType',
      get message() {
        return workflowText('flowvalidation.validateInstanceNode.message.selectAMultiInstanceType');
      },
    });
    return issues;
  }
  if (
    (properties.multiInstType === 'D' || properties.multiInstType === 'U') &&
    isBlank(properties.unitExp)
  ) {
    issues.push({
      field: 'unitExp',
      get message() {
        return workflowText('flowvalidation.validateInstanceNode.message.enterAnOrganization');
      },
    });
  }
  if (properties.multiInstType === 'U') {
    issues.push(...validateRoleAssignmentProperties(properties));
  }
  if (properties.multiInstType === 'V' && isBlank(properties.multiInstParam)) {
    issues.push({
      field: 'multiInstParam',
      get message() {
        return workflowText(
          'flowvalidation.validateInstanceNode.message.enterAnApproverListVariableName',
        );
      },
    });
  }
  return issues;
}
function validateChildNode(properties: Record<string, unknown>): FlowValidationIssue[] {
  const issues: FlowValidationIssue[] = [];
  if (isBlank(properties.subFlowCode)) {
    issues.push({
      field: 'subFlowCode',
      get message() {
        return workflowText('flowvalidation.validateChildNode.message.noWorkflowCodeSpecified');
      },
    });
  }
  if (hasBusinessOperation(properties.subFlowCode) && isBlank(properties.optParam)) {
    issues.push({
      field: 'optParam',
      get message() {
        return workflowText('flowvalidation.validateChildNode.message.enterOperationParameters');
      },
    });
  }
  return issues;
}
function validateDeadlineProperties(properties: Record<string, unknown>): FlowValidationIssue[] {
  const issues: FlowValidationIssue[] = [];
  if ((normalizeText(properties.limitType) || 'N') !== 'N' && isBlank(properties.timeLimit)) {
    issues.push({
      field: 'timeLimit',
      get message() {
        return workflowText('flowvalidation.validateDeadlineProperties.message.enterATimeLimit');
      },
    });
  }
  if (properties.inheritType === '2' && isBlank(properties.inheritNodeCode)) {
    issues.push({
      field: 'inheritNodeCode',
      get message() {
        return workflowText(
          'flowvalidation.validateDeadlineProperties.message.selectANodeToInheritFrom',
        );
      },
    });
  }
  if (!properties.expireOpt || properties.expireOpt === 'O') {
    return issues;
  }
  if (isBlank(properties.warningParam)) {
    issues.push({
      field: 'warningParam',
      get message() {
        return workflowText(
          'flowvalidation.validateDeadlineProperties.message.enterTheAdvanceWarningTime',
        );
      },
    });
  }
  if (properties.expireOpt === 'A' && isBlank(properties.expireCallApi)) {
    issues.push({
      field: 'expireCallApi',
      get message() {
        return workflowText('flowvalidation.validateDeadlineProperties.message.selectAnApi');
      },
    });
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
      issues.push({
        field: 'transCondition',
        get message() {
          return workflowText(
            'flowvalidation.validateFlowEdgeProperties.message.parallelTransitionConditionExpressionsCannotBeEmpty',
          );
        },
      });
    }
  }
  return issues;
}

export function validateFlowDocumentAttrs(attrs: Record<string, unknown>): FlowValidationIssue[] {
  const issues: FlowValidationIssue[] = [];
  const expireOpt = normalizeText(attrs.expireOpt);
  if (expireOpt && expireOpt !== 'O') {
    if (isBlank(attrs.warningParam)) {
      issues.push({
        field: 'warningParam',
        get message() {
          return workflowText(
            'flowvalidation.validateFlowDocumentAttrs.message.enterTheWorkflowSAdvanceWarningTime',
          );
        },
      });
    }
    if (expireOpt === 'A' && isBlank(attrs.expireCallApi)) {
      issues.push({
        field: 'expireCallApi',
        get message() {
          return workflowText(
            'flowvalidation.validateFlowDocumentAttrs.message.selectAnApiForTheWorkflowConfiguration',
          );
        },
      });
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
  const edgeName = workflowText('flow-validation.edgeDescription', { name: properties.transName });
  if (shouldShowTimeLimit && isBlank(properties.timeLimit)) {
    issues.push({
      field: 'timeLimit',
      message: workflowText('flow-validation.edgeTimeLimitRequired', { edge: edgeName }),
    });
  }
  const expireOpt = normalizeText(properties.expireOpt);
  if (expireOpt && expireOpt !== 'O') {
    if (isBlank(properties.warningParam)) {
      issues.push({
        field: 'warningParam',
        message: workflowText('flow-validation.edgeWarningRequired', { edge: edgeName }),
      });
    }
    if (expireOpt === 'A' && isBlank(properties.expireCallApi)) {
      issues.push({
        field: 'expireCallApi',
        message: workflowText('flow-validation.edgeApiRequired', { edge: edgeName }),
      });
    }
  }
  return issues;
}
