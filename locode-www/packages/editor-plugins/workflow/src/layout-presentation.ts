import { i18n } from '@shenbi/i18n/core';
import type { WorkflowLayoutIssue } from '@shenbi/workflow-layout';
import { workflowText } from './i18n';
const issueKeys = {
  FLOW_LAYOUT_INVALID_ELEMENT_METADATA: 'layoutIssues.INVALID_ELEMENT_METADATA',
  FLOW_LAYOUT_BUDGET: 'layoutIssues.BUDGET',
  FLOW_LAYOUT_NODE_OVERLAP: 'layoutIssues.NODE_OVERLAP',
  FLOW_LAYOUT_LABEL_COLLISION: 'layoutIssues.LABEL_COLLISION',
  FLOW_LAYOUT_UNROUTED_EDGE: 'layoutIssues.UNROUTED_EDGE',
  FLOW_LAYOUT_INVALID_ROUTE: 'layoutIssues.INVALID_ROUTE',
  FLOW_LAYOUT_EDGE_NODE_HIT: 'layoutIssues.EDGE_NODE_HIT',
  FLOW_LAYOUT_EDGE_CROSSING: 'layoutIssues.EDGE_CROSSING',
  FLOW_LAYOUT_UNKNOWN_SELECTION: 'layoutIssues.UNKNOWN_SELECTION',
  FLOW_LAYOUT_CONTAINER_BOUNDS: 'layoutIssues.CONTAINER_BOUNDS',
  FLOW_LAYOUT_CONTAINER_OVERLAP: 'layoutIssues.CONTAINER_OVERLAP',
  FLOW_LAYOUT_EMPTY_SELECTION: 'layoutIssues.EMPTY_SELECTION',
  FLOW_LAYOUT_SCOPE_DIRECTION: 'layoutIssues.SCOPE_DIRECTION',
  FLOW_LAYOUT_NO_SPACE: 'layoutIssues.NO_SPACE',
  FLOW_LAYOUT_CONSTRAINT_CONFLICT: 'layoutIssues.CONSTRAINT_CONFLICT',
} as const;
/** Display projection for known layout diagnostics; the source result remains untouched. */
export function workflowLayoutIssueText(issue: WorkflowLayoutIssue): string {
  if ((i18n.resolvedLanguage ?? i18n.language) !== 'en-US') return issue.message;
  const key = issueKeys[issue.code as keyof typeof issueKeys];
  if (!key) return issue.message;
  const text = workflowText(key);
  const ids = [...issue.nodeIds, ...issue.edgeIds].join(', ');
  return ids ? text + ' (' + ids + ')' : text;
}
