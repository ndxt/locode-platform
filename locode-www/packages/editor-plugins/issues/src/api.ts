import { issueText } from './i18n';
import type { PluginContext } from '@shenbi/editor-plugin-api';
import type {
  IssueCapabilities,
  IssueComment,
  IssueCounts,
  IssueDraft,
  IssueListFilter,
  IssueMember,
  IssuePage,
  IssueRecord,
  IssueStats,
} from './types';

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

function unwrap<T>(value: T): T {
  if (!isRecord(value)) return value;
  if (
    'data' in value &&
    value.data !== undefined &&
    (value.code !== undefined || value.success !== undefined)
  ) {
    return value.data as T;
  }
  return value;
}

function numberValue(...values: unknown[]): number {
  for (const value of values) {
    const number = Number(value);
    if (Number.isFinite(number)) return number;
  }
  return 0;
}

function request<T>(
  context: PluginContext,
  path: string,
  options?: Parameters<NonNullable<PluginContext['backend']>['request']>[1],
): Promise<T> {
  if (!context.backend?.request || !context.backend.applicationId) {
    return Promise.reject(new Error(issueText('errors.notConnected')));
  }
  return context.backend.request<T>(path, options).then(unwrap);
}

function appQuery(context: PluginContext): Record<string, unknown> {
  return {
    applicationId: context.backend?.applicationId,
    ...(context.backend?.topUnit ? { topUnit: context.backend.topUnit } : {}),
  };
}

export interface FeedbackAttachmentFolder {
  applicationId: string;
  topUnit: string;
  libraryId: string;
  folderPath: string;
}

export async function prepareFeedbackAttachmentFolder(
  context: PluginContext,
): Promise<FeedbackAttachmentFolder> {
  const scope = appQuery(context);
  const destination = await request<FeedbackAttachmentFolder>(
    context,
    '/pm/issues/attachment-folder',
    {
      method: 'POST',
      query: scope,
    },
  );
  if (
    !destination ||
    destination.applicationId !== scope.applicationId ||
    typeof destination.topUnit !== 'string' ||
    !destination.topUnit.trim() ||
    (scope.topUnit && destination.topUnit !== scope.topUnit) ||
    typeof destination.libraryId !== 'string' ||
    !destination.libraryId.trim() ||
    destination.libraryId !== scope.applicationId ||
    destination.folderPath !== 'attachments/feedback'
  ) {
    throw new Error(issueText('feedback.attachmentScopeChanged'));
  }
  return destination;
}

export function normalizeIssuePage(value: unknown): IssuePage {
  const root = unwrap(value);
  if (Array.isArray(root)) return { rows: root as IssueRecord[], total: root.length };
  if (!isRecord(root)) return { rows: [], total: 0 };
  const rows = (
    Array.isArray(root.objList) ? root.objList : Array.isArray(root.rows) ? root.rows : []
  ) as IssueRecord[];
  const pageDesc = isRecord(root.pageDesc) ? root.pageDesc : {};
  return {
    rows,
    total: numberValue(pageDesc.totalRows, pageDesc.total, root.total, rows.length),
  };
}

export async function listIssues(
  context: PluginContext,
  filter: IssueListFilter,
  pageNo: number,
  pageSize: number,
): Promise<IssuePage> {
  const value = await request<unknown>(context, '/pm/issues', {
    query: { ...appQuery(context), ...filter, pageNo, pageSize },
  });
  return normalizeIssuePage(value);
}

export async function listFeedbackIssues(
  context: PluginContext,
  includeClosed: boolean,
  pageNo: number,
  pageSize: number,
): Promise<IssuePage> {
  const value = await request<unknown>(context, '/pm/issues/feedback', {
    query: { ...appQuery(context), includeClosed, pageNo, pageSize },
  });
  return normalizeIssuePage(value);
}

export const getFeedbackIssue = (context: PluginContext, taskId: string) =>
  request<IssueRecord>(context, `/pm/issues/feedback/${encodeURIComponent(taskId)}`, {
    query: appQuery(context),
  });

export const deleteFeedbackIssue = (context: PluginContext, taskId: string) =>
  request<void>(context, `/pm/issues/feedback/${encodeURIComponent(taskId)}`, {
    method: 'DELETE',
    query: appQuery(context),
  });

export const updateFeedbackIssue = (context: PluginContext, taskId: string, draft: IssueDraft) =>
  request<IssueRecord>(context, `/pm/issues/feedback/${encodeURIComponent(taskId)}`, {
    method: 'PUT',
    query: appQuery(context),
    body: {
      taskTitle: draft.taskTitle,
      taskContent: draft.taskContent,
      taskPriority: draft.taskPriority,
      deadlineTime: draft.deadlineTime,
    },
  });

export async function listFeedbackComments(
  context: PluginContext,
  taskId: string,
): Promise<IssueComment[]> {
  const path = `/pm/issues/feedback/${encodeURIComponent(taskId)}/comments`;
  const comments: IssueComment[] = [];
  let total: number;
  let pageNo = 1;
  do {
    const value = await request<unknown>(context, path, {
      query: { ...appQuery(context), pageNo, pageSize: 200 },
    });
    const page = normalizeIssuePage(value);
    comments.push(...(page.rows as unknown as IssueComment[]));
    total = page.total;
    if (page.rows.length === 0) break;
    pageNo += 1;
  } while (comments.length < total);
  return comments;
}

export const addFeedbackComment = (context: PluginContext, taskId: string, content: string) =>
  request<IssueComment>(context, `/pm/issues/feedback/${encodeURIComponent(taskId)}/comments`, {
    method: 'POST',
    query: appQuery(context),
    body: { content },
  });

export const getIssue = (context: PluginContext, taskId: string) =>
  request<IssueRecord>(context, `/pm/issues/${encodeURIComponent(taskId)}`);

export const createIssue = (context: PluginContext, draft: IssueDraft) => {
  return request<IssueRecord>(context, '/pm/issues', {
    method: 'POST',
    body: {
      taskTitle: draft.taskTitle,
      taskContent: draft.taskContent,
      taskClass: draft.taskClass,
      taskPriority: draft.taskPriority,
      taskOfficer: draft.taskOfficer,
      issueTemplateId: draft.issueTemplateId,
      deadlineTime: draft.deadlineTime,
      moduleId: draft.moduleId,
      optMethod: draft.optMethod,
      applicationId: context.backend?.applicationId,
      topUnit: context.backend?.topUnit,
      issueLabels: draft.labels.join(','),
    },
  });
};

export const updateIssue = (context: PluginContext, taskId: string, draft: IssueDraft) => {
  return request<IssueRecord>(context, `/pm/issues/${encodeURIComponent(taskId)}`, {
    method: 'PUT',
    body: {
      taskTitle: draft.taskTitle,
      taskContent: draft.taskContent,
      taskClass: draft.taskClass,
      taskPriority: draft.taskPriority,
      deadlineTime: draft.deadlineTime,
      moduleId: draft.moduleId,
      optMethod: draft.optMethod,
    },
  });
};

export const updateLabels = (context: PluginContext, taskId: string, labels: string[]) =>
  request<IssueRecord>(context, `/pm/issues/${encodeURIComponent(taskId)}/labels`, {
    method: 'PUT',
    body: { labels },
  });

export const updateAssignee = (context: PluginContext, taskId: string, userCode?: string) =>
  request<IssueRecord>(context, `/pm/issues/${encodeURIComponent(taskId)}/assignee`, {
    method: 'PUT',
    body: { userCode: userCode || null },
  });

export const updateState = (context: PluginContext, taskId: string, taskState: 'O' | 'C') =>
  request<IssueRecord>(context, `/pm/issues/${encodeURIComponent(taskId)}/state`, {
    method: 'PUT',
    body: { taskState },
  });

export async function listComments(
  context: PluginContext,
  taskId: string,
): Promise<IssueComment[]> {
  const value = await request<unknown>(
    context,
    `/pm/issues/${encodeURIComponent(taskId)}/comments`,
    {
      query: { pageNo: 1, pageSize: 200 },
    },
  );
  return normalizeIssuePage(value).rows as unknown as IssueComment[];
}

export const addComment = (context: PluginContext, taskId: string, content: string) =>
  request<IssueComment>(context, `/pm/issues/${encodeURIComponent(taskId)}/comments`, {
    method: 'POST',
    body: { content },
  });

export const getCounts = (context: PluginContext) =>
  request<IssueCounts>(context, '/pm/issues/counts', { query: appQuery(context) });

export const getCapabilities = (context: PluginContext) =>
  request<IssueCapabilities>(context, '/pm/issues/capabilities', { query: appQuery(context) });

export const getStats = (context: PluginContext, taskState: string, days: number) =>
  request<IssueStats>(context, '/pm/issues/stats', {
    query: { ...appQuery(context), taskState, days },
  });

export const getLabelSuggestions = (context: PluginContext) =>
  request<string[]>(context, '/pm/issues/label-suggestions', { query: appQuery(context) });

export async function getMembers(context: PluginContext): Promise<IssueMember[]> {
  const applicationId = context.backend?.applicationId ?? '';
  const value = await request<unknown>(context, `/sys/group/${encodeURIComponent(applicationId)}`, {
    query: { pageNo: 1, pageSize: 1000 },
  });
  const root = unwrap(value);
  if (Array.isArray(root)) return root as IssueMember[];
  if (isRecord(root)) {
    const rows = Array.isArray(root.objList)
      ? root.objList
      : Array.isArray(root.rows)
        ? root.rows
        : [];
    return rows as IssueMember[];
  }
  return [];
}
