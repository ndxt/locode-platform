import { describe, expect, it } from 'vitest';
import { getAdminPageModule } from '@shenbi/editor-plugin-admin';
import { createLocodeAdminHostAdapter } from './createLocodeAdminHostAdapter';

describe('createLocodeAdminHostAdapter', () => {
  it('returns an explicit placeholder until real admin APIs are mapped', () => {
    const pageModule = getAdminPageModule('admin.resource.dictionary');
    expect(pageModule).toBeDefined();
    const adapter = createLocodeAdminHostAdapter();

    expect(
      adapter.invoke({
        pageModule: pageModule!,
        request: {
          viewId: 'admin.resource.dictionary',
          action: 'create',
          authorizationScope: 'admin',
        },
        runtimeContext: {
          projectId: 'app-1',
          applicationId: 'app-1',
          topUnit: 'tenant-a',
          userCode: 'u001',
          authorizationScope: 'admin',
          businessDomain: 'resource',
          viewId: 'admin.resource.dictionary',
          hostNamespace: 'admin.resource.dictionary',
          source: 'locode-shell',
        },
      }),
    ).toMatchObject({
      ok: false,
      reason:
        'locode admin host adapter 已预留：admin.resource.dictionary / create 待接真实后台接口',
      data: {
        viewId: 'admin.resource.dictionary',
        action: 'create',
        hostNamespace: 'admin.resource.dictionary',
        runtimeContext: {
          applicationId: 'app-1',
          topUnit: 'tenant-a',
          userCode: 'u001',
          authorizationScope: 'admin',
        },
      },
    });
  });
});
