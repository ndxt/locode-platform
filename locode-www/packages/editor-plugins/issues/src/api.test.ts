import { describe, expect, it } from 'vitest';
import type { PluginContext } from '@shenbi/editor-plugin-api';
import { createIssue, normalizeIssuePage, updateIssue } from './api';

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
});
