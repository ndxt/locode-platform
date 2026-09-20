import type { ReactNode } from 'react';
import type { SidebarTabRenderContext } from '@shenbi/editor-plugin-api';

export type IssueState = 'O' | 'C';
export type IssueClass = 'B' | 'F' | 'T';
export type IssuePriority = 'A' | 'B' | 'C' | 'D' | 'E';
export type IssueTemplateId = 'bug' | 'feature' | 'task' | 'blank';
export type StandardIssueTemplateId = Exclude<IssueTemplateId, 'blank'>;

export interface IssueRecord {
  taskId: string;
  issueNo: number;
  taskTitle: string;
  taskContent?: string | undefined;
  taskState: IssueState;
  taskClass: IssueClass;
  taskPriority: IssuePriority;
  taskReporter: string;
  taskReporterName?: string;
  taskOfficer?: string | undefined;
  taskOfficerName?: string;
  issueLabels?: string | undefined;
  createTime?: string | undefined;
  lastUpdateTime?: string | undefined;
  deadlineTime?: string | undefined;
  moduleId?: string | undefined;
  optMethod?: string | undefined;
  commentCount?: number | undefined;
}

export interface IssueComment {
  logId: string;
  taskId: string;
  logContent: string;
  logTime?: string;
  userCode: string;
  userName?: string;
}

export interface IssueCapabilities {
  userCode: string;
  projectRole?: string;
  canCreate: boolean;
  canComment: boolean;
  canEditAny: boolean;
  canAssign: boolean;
  canManageLabels: boolean;
  canChangeState: boolean;
  canCreateBlank: boolean;
}

export interface IssueCounts {
  openCount: number;
  closedCount: number;
  totalCount: number;
}

export interface IssueStatItem {
  key: string;
  value: number;
  name?: string;
}

export interface IssueStats {
  totals: IssueCounts & { unassignedCount: number; mineCount: number };
  trend: Array<{ date: string; created: number; closed: number }>;
  byType: IssueStatItem[];
  byPriority: IssueStatItem[];
  byAssignee: IssueStatItem[];
  byLabel: IssueStatItem[];
  taskState: 'O' | 'C' | 'all';
  days: 7 | 30 | 90;
}

export interface IssueMember {
  userCode: string;
  userName?: string;
  roleCode?: string;
}

export interface IssueListFilter {
  taskState?: IssueState | 'all';
  taskClass?: IssueClass;
  taskPriority?: IssuePriority;
  label?: string;
  assignee?: string;
  reporter?: string;
  issueNo?: number;
  keyword?: string;
  mine?: boolean;
  unassigned?: boolean;
}

export interface IssuePage {
  rows: IssueRecord[];
  total: number;
}

export interface IssueDraft {
  taskTitle: string;
  taskContent: string;
  taskClass: IssueClass;
  taskPriority: IssuePriority;
  taskOfficer?: string | undefined;
  labels: string[];
  deadlineTime?: string | undefined;
  moduleId?: string | undefined;
  optMethod?: string | undefined;
  lastUpdateTime?: string | undefined;
  issueTemplateId?: IssueTemplateId | undefined;
}

export type IssueTemplateAnswers = Record<string, string>;

export interface IssueComposeDraft {
  version: 2;
  templateId?: IssueTemplateId | undefined;
  templateVersion: number;
  issueDraft: IssueDraft;
}

export interface CreateIssuesPluginOptions {
  activityOrder?: number;
  panelOrder?: number;
  relatedViewIds?: string[] | undefined;
  secondarySection?: IssuesSidebarSection | undefined;
}

export interface IssuesSidebarSection {
  id: string;
  label: string;
  icon?: ReactNode;
  render: (context: SidebarTabRenderContext) => ReactNode;
}
