import { describe, expect, it } from 'vitest';
import { createMockAdminHostInvokeResult } from './admin-mock-host';
import { getAdminPageModule } from './admin-page-modules';

describe('admin-mock-host', () => {
  it('returns list data through the admin host adapter shape', () => {
    const pageModule = getAdminPageModule('admin.resource.dictionary');
    expect(pageModule).toBeDefined();

    const result = createMockAdminHostInvokeResult(
      {
        viewId: 'admin.resource.dictionary',
        action: 'list',
        authorizationScope: 'admin',
      },
      pageModule!,
    );

    expect(result.ok).toBe(true);
    expect(result.data).toMatchObject({
      viewId: 'admin.resource.dictionary',
      authorizationScope: 'admin',
      hostNamespace: 'admin.resource.dictionary',
      mock: true,
      total: 2,
      appliedQuery: {},
    });
  });

  it('applies query params without leaving the admin host command boundary', () => {
    const pageModule = getAdminPageModule('admin.resource.dictionary');
    expect(pageModule).toBeDefined();

    const result = createMockAdminHostInvokeResult(
      {
        viewId: 'admin.resource.dictionary',
        action: 'list',
        authorizationScope: 'admin',
        params: {
          query: {
            keyword: '样例一',
            status: '资源治理',
          },
        },
      },
      pageModule!,
    );

    expect(result.data).toMatchObject({
      total: 1,
      appliedQuery: {
        keyword: '样例一',
        status: '资源治理',
      },
    });
  });

  it('keeps unsupported mock actions explicit', () => {
    const pageModule = getAdminPageModule('admin.resource.dictionary');
    expect(pageModule).toBeDefined();

    expect(
      createMockAdminHostInvokeResult(
        {
          viewId: 'admin.resource.dictionary',
          action: 'delete',
          authorizationScope: 'admin',
        },
        pageModule!,
      ),
    ).toMatchObject({
      ok: false,
      reason: 'mock adapter 暂未处理 delete 动作',
    });
  });
});
