import { describe, expect, it } from 'vitest';
import type { PluginContext } from '@shenbi/editor-plugin-api';
import {
  addFeedbackComment,
  createIssue,
  deleteFeedbackIssue,
  getFeedbackIssue,
  listFeedbackIssues,
  listFeedbackComments,
  normalizeIssuePage,
  prepareFeedbackAttachmentFolder,
  updateIssue,
  updateFeedbackIssue,
} from './api';

describe('Issue API normalization', () => {
  it('normalizes PageQueryResult and wrapped payloads', () => {
    expect(
      normalizeIssuePage({
        data: { objList: [{ taskId: 't1' }], pageDesc: { totalRows: 7 } },
        code: 0,
      }),
    ).toEqual({ rows: [{ taskId: 't1' }], total: 7 });
  });

  it('sends only the fields supported by create and update endpoints', async () => {
    const requests: Array<{ path: string; options?: Record<string, unknown> }> = [];
    const context: PluginContext = {
      backend: {
        applicationId: 'app-a',
        topUnit: 'unit-a',
        request: async (path, options) => {
          requests.push({ path, options: options as Record<string, unknown> });
          return { taskId: 't1' } as never;
        },
      },
    };
    const draft = {
      taskTitle: '标题',
      taskContent: '正文',
      taskClass: 'B' as const,
      taskPriority: 'A' as const,
      taskOfficer: 'u1',
      labels: ['bug', 'need-review'],
      issueTemplateId: 'bug' as const,
      lastUpdateTime: '2026-01-01T00:00:00Z',
    };

    await createIssue(context, draft);
    await updateIssue(context, 't1', draft);

    expect(requests[0]?.options?.body).toMatchObject({
      applicationId: 'app-a',
      issueLabels: 'bug,need-review',
      taskOfficer: 'u1',
      issueTemplateId: 'bug',
    });
    expect(requests[0]?.options?.body).not.toHaveProperty('labels');
    expect(requests[0]?.options?.body).not.toHaveProperty('lastUpdateTime');
    expect(requests[1]?.options?.body).not.toHaveProperty('labels');
    expect(requests[1]?.options?.body).not.toHaveProperty('taskOfficer');
    expect(requests[1]?.options?.body).not.toHaveProperty('lastUpdateTime');
  });

  it('uses tenant/app-scoped owner endpoints for runtime feedback without caller supplied authors', async () => {
    const requests: Array<{ path: string; options?: Record<string, unknown> }> = [];
    const context: PluginContext = {
      backend: {
        applicationId: 'app-a',
        topUnit: 'tenant-a',
        userCode: 'member-a',
        request: async (path, options) => {
          requests.push({ path, options: options as Record<string, unknown> });
          return { objList: [], pageDesc: { totalRows: 0 } } as never;
        },
      },
    };
    await listFeedbackIssues(context, false, 2, 20);
    await getFeedbackIssue(context, 'task/with space');
    await deleteFeedbackIssue(context, 'task/with space');
    expect(requests).toEqual([
      {
        path: '/pm/issues/feedback',
        options: {
          query: {
            applicationId: 'app-a',
            topUnit: 'tenant-a',
            includeClosed: false,
            pageNo: 2,
            pageSize: 20,
          },
        },
      },
      {
        path: '/pm/issues/feedback/task%2Fwith%20space',
        options: { query: { applicationId: 'app-a', topUnit: 'tenant-a' } },
      },
      {
        path: '/pm/issues/feedback/task%2Fwith%20space',
        options: { method: 'DELETE', query: { applicationId: 'app-a', topUnit: 'tenant-a' } },
      },
    ]);
  });

  it('updates and comments through scoped feedback endpoints without privileged fields', async () => {
    const requests: Array<{ path: string; options?: Record<string, unknown> }> = [];
    const comment = { logId: 'c1', taskId: 't/1', userCode: 'member-a', logContent: '补充说明' };
    const context: PluginContext = {
      backend: {
        applicationId: 'app-a',
        topUnit: 'tenant-a',
        request: async (path, options) => {
          requests.push({ path, options: options as Record<string, unknown> });
          return {
            code: 0,
            data: { objList: [comment], pageDesc: { totalRows: 1 } },
          } as never;
        },
      },
    };
    await updateFeedbackIssue(context, 't/1', {
      taskTitle: '更新标题',
      taskContent: '正文',
      taskClass: 'F',
      taskPriority: 'B',
      taskOfficer: 'developer',
      labels: ['feature', 'private'],
      issueTemplateId: 'feature',
      deadlineTime: '2026-10-08T10:00:00.000Z',
      moduleId: 'another-module',
      optMethod: 'another-method',
    });
    expect(await listFeedbackComments(context, 't/1')).toEqual([comment]);
    await addFeedbackComment(context, 't/1', '补充说明');
    const scope = { applicationId: 'app-a', topUnit: 'tenant-a' };
    expect(requests).toEqual([
      {
        path: '/pm/issues/feedback/t%2F1',
        options: {
          method: 'PUT',
          query: scope,
          body: {
            taskTitle: '更新标题',
            taskContent: '正文',
            taskPriority: 'B',
            deadlineTime: '2026-10-08T10:00:00.000Z',
          },
        },
      },
      {
        path: '/pm/issues/feedback/t%2F1/comments',
        options: { query: { ...scope, pageNo: 1, pageSize: 200 } },
      },
      {
        path: '/pm/issues/feedback/t%2F1/comments',
        options: { method: 'POST', query: scope, body: { content: '补充说明' } },
      },
    ]);
  });

  it('loads every feedback comment page so comments after the first 200 remain visible', async () => {
    const comments = Array.from({ length: 405 }, (_, index) => ({
      logId: `c${index + 1}`,
      taskId: 'feedback-1',
      userCode: 'member-a',
      logContent: `comment ${index + 1}`,
    }));
    const requests: Array<{ path: string; options?: Record<string, unknown> }> = [];
    const context: PluginContext = {
      backend: {
        applicationId: 'app-a',
        topUnit: 'tenant-a',
        request: async (path, options) => {
          requests.push({ path, options: options as Record<string, unknown> });
          const pageNo = Number(options?.query?.pageNo);
          return {
            code: 0,
            data: {
              objList: comments.slice((pageNo - 1) * 200, pageNo * 200),
              pageDesc: { totalRows: comments.length },
            },
          } as never;
        },
      },
    };
    expect(await listFeedbackComments(context, 'feedback-1')).toEqual(comments);
    expect(requests.map((entry) => entry.options?.query)).toEqual(
      [1, 2, 3].map((pageNo) => ({
        applicationId: 'app-a',
        topUnit: 'tenant-a',
        pageNo,
        pageSize: 200,
      })),
    );
    expect(
      requests.every((entry) => entry.path === '/pm/issues/feedback/feedback-1/comments'),
    ).toBe(true);
  });

  it('prepares the scoped feedback folder through the shared API and unwraps its response', async () => {
    const destination = {
      applicationId: 'app-a',
      topUnit: 'tenant-a',
      libraryId: 'app-a',
      folderPath: 'attachments/feedback',
    };
    const requests: Array<{ path: string; options?: Record<string, unknown> }> = [];
    const context: PluginContext = {
      backend: {
        applicationId: 'app-a',
        topUnit: 'tenant-a',
        request: async (path, options) => {
          requests.push({ path, options: options as Record<string, unknown> });
          return { code: 0, data: destination } as never;
        },
      },
    };
    expect(await prepareFeedbackAttachmentFolder(context)).toEqual(destination);
    expect(requests).toEqual([
      {
        path: '/pm/issues/attachment-folder',
        options: { method: 'POST', query: { applicationId: 'app-a', topUnit: 'tenant-a' } },
      },
    ]);
  });

  it.each([
    { applicationId: 'app-b' },
    { topUnit: 'tenant-b' },
    { topUnit: '' },
    { libraryId: '' },
    { libraryId: 'app-b' },
    { folderPath: '' },
    { folderPath: 'static' },
  ])(
    'rejects an invalid feedback attachment destination before host upload: %j',
    async (changes) => {
      const context: PluginContext = {
        backend: {
          applicationId: 'app-a',
          topUnit: 'tenant-a',
          request: async () =>
            ({
              applicationId: 'app-a',
              topUnit: 'tenant-a',
              libraryId: 'app-a',
              folderPath: 'attachments/feedback',
              ...changes,
            }) as never,
        },
      };
      await expect(prepareFeedbackAttachmentFolder(context)).rejects.toThrow(
        '反馈附件目录与当前应用不一致',
      );
    },
  );
});
