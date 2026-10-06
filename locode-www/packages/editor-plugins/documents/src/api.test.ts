import { describe, expect, it, vi } from 'vitest';
import { createDocumentsApiClient, loadDocumentsAccess } from './api';
import type { DocumentsBackendRequestOptions } from './types';

const rootDocument = {
  docId: 'doc-root',
  applicationId: 'app-a',
  docTitle: '根文档',
  parentDocId: null,
  docOrder: 1,
  docFile: '',
};

const childDocument = {
  docId: 'doc-child',
  applicationId: 'app-a',
  docTitle: '子文档',
  parentDocId: 'doc-root',
  docOrder: 1,
  docFile: '  # 正文\n\n尾部空格  ',
  lastUpdateTime: '2026-10-06T10:00:00Z',
};

describe('documents api client', () => {
  it('preserves hierarchy, empty content and whitespace in HelpDoc payloads', async () => {
    const request = vi.fn(async (path: string) => {
      if (path === '/pm/help/tree/app-a') {
        return { code: 0, data: [{ ...rootDocument, children: [childDocument] }] };
      }
      if (path === '/pm/help/doc-child') {
        return childDocument;
      }
      throw new Error(`unexpected request: ${path}`);
    });
    const client = createDocumentsApiClient({ applicationId: 'app-a', request });
    await expect(client.loadTree()).resolves.toEqual([
      {
        id: 'doc-root',
        applicationId: 'app-a',
        parentId: null,
        name: '根文档',
        sortOrder: 1,
        content: '',
        children: [
          {
            id: 'doc-child',
            applicationId: 'app-a',
            parentId: 'doc-root',
            name: '子文档',
            sortOrder: 1,
            content: childDocument.docFile,
            updatedAt: childDocument.lastUpdateTime,
          },
        ],
      },
    ]);
    await expect(client.loadDocument('doc-child')).resolves.toMatchObject({
      id: 'doc-child',
      parentId: 'doc-root',
      content: childDocument.docFile,
    });
  });

  it('uses the returned persistent id to create a child without querying by title', async () => {
    const request = vi.fn(async () => ({ code: 0, data: childDocument }));
    const client = createDocumentsApiClient({
      applicationId: 'app-a',
      topUnit: 'tenant-actual',
      request,
    });
    await expect(
      client.createDocument({
        name: ' 子文档 ',
        parentId: 'doc-root',
        content: childDocument.docFile,
      }),
    ).resolves.toMatchObject({ id: 'doc-child', parentId: 'doc-root' });
    expect(request).toHaveBeenCalledTimes(1);
    expect(request).toHaveBeenCalledWith('/pm/help', {
      method: 'POST',
      body: {
        applicationId: 'app-a',
        topUnit: 'tenant-actual',
        docTitle: '子文档',
        parentDocId: 'doc-root',
        docFile: childDocument.docFile,
      },
    });
  });

  it('does not turn an empty create response into success by finding a same-title document', async () => {
    const request = vi.fn(async () => undefined);
    const client = createDocumentsApiClient({
      applicationId: 'app-a',
      topUnit: 'tenant-actual',
      request,
    });
    await expect(client.createDocument({ name: '根文档' })).rejects.toThrow(
      '新建文档未返回文档信息',
    );
    expect(request).toHaveBeenCalledTimes(1);
  });

  it('maps metadata, JSON content, move and delete to the HelpDocController contract', async () => {
    const request = vi.fn(async (path: string, options?: DocumentsBackendRequestOptions) => {
      if (path === '/pm/help/doc-child' && !options) {
        return childDocument;
      }
      return undefined;
    });
    const client = createDocumentsApiClient({
      applicationId: 'app-a',
      topUnit: 'tenant-actual',
      request,
    });
    await client.updateDocument({ id: 'doc-child', name: ' 子文档 ' });
    await client.updateContent({ id: 'doc-child', content: childDocument.docFile });
    await client.updateContent({ id: 'doc-child', content: '' });
    await client.moveDocument({ id: 'doc-child', parentId: null, sortOrder: 2 });
    await client.deleteDocument('doc-child');
    expect(request).toHaveBeenCalledWith('/pm/help', {
      method: 'PUT',
      body: {
        applicationId: 'app-a',
        topUnit: 'tenant-actual',
        docId: 'doc-child',
        docTitle: '子文档',
      },
    });
    expect(request).toHaveBeenCalledWith('/pm/help/content', {
      method: 'PUT',
      query: { docId: 'doc-child' },
      body: { docFile: childDocument.docFile },
    });
    expect(request).toHaveBeenCalledWith('/pm/help/content', {
      method: 'PUT',
      query: { docId: 'doc-child' },
      body: { docFile: '' },
    });
    expect(request).toHaveBeenCalledWith('/pm/help/move', {
      method: 'PUT',
      query: { docId: 'doc-child', newParentDocId: '', docOrder: 2 },
    });
    expect(request).toHaveBeenCalledWith('/pm/help/doc-child', { method: 'DELETE' });
  });

  it('rejects business errors and invalid trees instead of showing a false empty state', async () => {
    const request = vi.fn(async () => ({ code: 403, message: '无维护权限', data: null }));
    const client = createDocumentsApiClient({ applicationId: 'app-a', request });
    await expect(client.loadTree()).rejects.toThrow('无维护权限');
    request.mockResolvedValueOnce({ rows: [] } as any);
    await expect(client.loadTree()).rejects.toThrow('无效的目录');
  });
});

describe('documents maintenance access', () => {
  function requestForRole(roles: Record<string, unknown>) {
    return vi.fn(async (path: string) => {
      if (path === '/app/info/app-a') {
        return { applicationId: 'app-a', appName: '应用甲', topUnit: 'tenant-actual' };
      }
      if (path === '/sys/auth/userPower/tenant-actual') {
        return { userGroupRoles: roles };
      }
      throw new Error(`unexpected request: ${path}`);
    });
  }

  it.each([
    { tenantRole: 'tenantOwner' },
    { tenantRole: 'tenantAdmin' },
    { projectRole: 'developer' },
    { projectRole: 'manager' },
  ])('allows the exact maintenance roles: %o', async ({ tenantRole, projectRole }) => {
    const request = requestForRole({
      'tenant-actual': { roleCode: tenantRole },
      'app-a': { roleCode: projectRole },
    });
    await expect(loadDocumentsAccess(request, 'app-a', true)).resolves.toEqual({
      applicationName: '应用甲',
      topUnit: 'tenant-actual',
      editable: true,
    });
    expect(request).toHaveBeenCalledWith('/sys/auth/userPower/tenant-actual', undefined);
  });

  it.each([
    { 'tenant-actual': { roleCode: 'tenantMember' }, 'app-a': { roleCode: 'projectMember' } },
    { 'tenant-other': { roleCode: 'tenantOwner' }, 'app-other': { roleCode: 'developer' } },
    { 'tenant-actual': 'tenantOwner' },
    { 'tenant-actual': ['tenantOwner'] },
    {},
  ])('leaves ordinary users and other-scope roles read-only: %o', async (roles) => {
    await expect(loadDocumentsAccess(requestForRole(roles), 'app-a', true)).resolves.toMatchObject({
      editable: false,
      topUnit: 'tenant-actual',
    });
  });

  it('keeps anonymous reading available without a userPower request', async () => {
    const request = requestForRole({ 'tenant-actual': { roleCode: 'tenantOwner' } });
    await expect(loadDocumentsAccess(request, 'app-a', false)).resolves.toEqual({
      applicationName: '应用甲',
      topUnit: 'tenant-actual',
      editable: false,
    });
    expect(request).toHaveBeenCalledTimes(1);
  });

  it('does not infer maintenance rights when the application tenant or permission service is absent', async () => {
    const noTenant = vi.fn(async () => ({ appName: '应用甲' }));
    await expect(loadDocumentsAccess(noTenant, 'app-a', true)).rejects.toThrow('所属租户');
    const request = requestForRole({});
    request.mockImplementationOnce(async () => ({ topUnit: 'tenant-actual' }));
    request.mockImplementationOnce(async () => {
      throw new Error('权限接口失败');
    });
    await expect(loadDocumentsAccess(request, 'app-a', true)).rejects.toThrow('权限接口失败');
  });
});
