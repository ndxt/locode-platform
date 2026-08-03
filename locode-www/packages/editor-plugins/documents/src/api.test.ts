import { describe, expect, it, vi } from 'vitest';
import { createDocumentsApiClient } from './api';
import type { DocumentsBackendRequestOptions } from './types';

describe('documents api client', () => {
  it('normalizes help doc tree and detail payloads', async () => {
    const request = vi.fn(async (path: string) => {
      if (path === '/pm/help/tree/app-a') {
        return [
          {
            docId: 'doc-root',
            applicationId: 'app-a',
            docTitle: '根文档',
            parentDocId: null,
            docOrder: 1,
            children: [
              {
                docId: 'doc-child',
                applicationId: 'app-a',
                docTitle: '子文档',
                parentDocId: 'doc-root',
                docOrder: 1,
              },
            ],
          },
        ];
      }
      if (path === '/pm/help/doc-child') {
        return {
          docId: 'doc-child',
          applicationId: 'app-a',
          docTitle: '子文档',
          parentDocId: 'doc-root',
          docOrder: 1,
          docFile: '<p>正文</p>',
          lastUpdateTime: '2026-07-22T10:00:00Z',
        };
      }
      throw new Error(`unexpected request: ${path}`);
    });

    const client = createDocumentsApiClient({
      applicationId: 'app-a',
      request,
    });

    await expect(client.loadTree()).resolves.toEqual([
      {
        id: 'doc-root',
        applicationId: 'app-a',
        parentId: null,
        name: '根文档',
        sortOrder: 1,
        children: [
          {
            id: 'doc-child',
            applicationId: 'app-a',
            parentId: 'doc-root',
            name: '子文档',
            sortOrder: 1,
          },
        ],
      },
    ]);

    await expect(client.loadDocument('doc-child')).resolves.toEqual({
      id: 'doc-child',
      applicationId: 'app-a',
      parentId: 'doc-root',
      name: '子文档',
      sortOrder: 1,
      content: '<p>正文</p>',
      updatedAt: '2026-07-22T10:00:00Z',
    });
  });

  it('maps mutations to the help doc backend contract', async () => {
    const requests: Array<{ path: string; options?: DocumentsBackendRequestOptions }> = [];
    const request = vi.fn(async (path: string, options?: DocumentsBackendRequestOptions) => {
      requests.push({ path, options });

      if (path === '/pm/help' && options?.method === 'POST') {
        return undefined;
      }
      if (path === '/pm/help/tree/app-a') {
        return [
          {
            docId: 'doc-1',
            applicationId: 'app-a',
            docTitle: '新文档',
            parentDocId: null,
            docOrder: 1,
          },
        ];
      }
      if (path === '/pm/help' && options?.method === 'PUT') {
        return undefined;
      }
      if (path === '/pm/help/doc-1') {
        const lastContentRequest = requests.findLast(
          (entry) => entry.path === '/pm/help/content' && entry.options?.method === 'PUT',
        );
        return {
          docId: 'doc-1',
          applicationId: 'app-a',
          docTitle: '已改名',
          parentDocId: null,
          docOrder: 1,
          ...(lastContentRequest ? { docFile: '# 正文' } : { docFile: '' }),
        };
      }
      if (path === '/pm/help/content' && options?.method === 'PUT') {
        return undefined;
      }
      if (path === '/pm/help/move' && options?.method === 'PUT') {
        return undefined;
      }
      throw new Error(`unexpected request: ${path}`);
    });

    const client = createDocumentsApiClient({
      applicationId: 'app-a',
      topUnit: 'system',
      request,
    });

    await expect(
      client.createDocument({
        name: '新文档',
        applicationId: 'app-a',
        parentId: null,
      }),
    ).resolves.toMatchObject({
      id: 'doc-1',
      applicationId: 'app-a',
      parentId: null,
      name: '新文档',
      sortOrder: 1,
    });

    await expect(
      client.updateDocument({
        id: 'doc-1',
        name: '已改名',
        applicationId: 'app-a',
      }),
    ).resolves.toMatchObject({
      id: 'doc-1',
      name: '已改名',
    });

    await expect(client.updateContent({ id: 'doc-1', content: '# 正文' })).resolves.toMatchObject({
      id: 'doc-1',
      name: '已改名',
      content: '# 正文',
    });

    await client.moveDocument({
      id: 'doc-1',
      applicationId: 'app-a',
      parentId: 'parent-1',
      sortOrder: 2,
    });

    expect(requests[0]).toMatchObject({
      path: '/pm/help',
      options: {
        method: 'POST',
        body: {
          applicationId: 'app-a',
          parentDocId: null,
          docTitle: '新文档',
          topUnit: 'system',
        },
      },
    });
    expect((requests[0]?.options?.body as Record<string, unknown>) ?? {}).not.toHaveProperty('name');
    expect((requests[0]?.options?.body as Record<string, unknown>) ?? {}).not.toHaveProperty(
      'parentId',
    );

    expect(requests[2]).toMatchObject({
      path: '/pm/help',
      options: {
        method: 'PUT',
        body: {
          applicationId: 'app-a',
          docId: 'doc-1',
          docTitle: '已改名',
          topUnit: 'system',
        },
      },
    });
    expect((requests[2]?.options?.body as Record<string, unknown>) ?? {}).not.toHaveProperty(
      'parentDocId',
    );

    expect(requests[4]).toMatchObject({
      path: '/pm/help/content',
      options: {
        method: 'PUT',
        query: {
          docId: 'doc-1',
          topUnit: 'system',
        },
        body: '# 正文',
      },
    });

    expect(requests[6]).toMatchObject({
      path: '/pm/help/move',
      options: {
        method: 'PUT',
        query: {
          docId: 'doc-1',
          newParentDocId: 'parent-1',
          docOrder: 2,
          topUnit: 'system',
        },
      },
    });
    expect(requests[6]?.options).not.toHaveProperty('body');
  });
});
