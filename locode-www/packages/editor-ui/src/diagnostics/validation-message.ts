import { i18n } from '@shenbi/i18n';
import type { ValidationIssue } from '@shenbi/schema';

export function formatValidationIssue(issue: ValidationIssue): string {
  return i18n.t(issue.messageKey, { ns: 'editorUi', ...issue.params }) as string;
}

export function validationIssueKey(issue: ValidationIssue): string {
  return `${issue.code}:${issue.target.path}:${issue.target.nodeId ?? issue.target.edgeId ?? issue.target.groupId ?? ''}:${issue.target.fieldKey ?? ''}`;
}
