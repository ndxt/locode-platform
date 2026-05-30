import { describe, expect, it } from 'vitest';
import {
  buildAdminHostInvokeRequest,
  parseAdminHostInvokeRequest,
  normalizeAdminHostInvokeResult,
} from './admin-host';
import { getAdminPageModule } from './admin-page-modules';

const dictionaryModule = getAdminPageModule('admin.resource.dictionary');

describe('admin-host', () => {
  it('builds typed admin host requests without leaking undefined params', () => {
    expect(dictionaryModule).toBeDefined();

    expect(buildAdminHostInvokeRequest(dictionaryModule!, 'list')).toEqual({
      viewId: 'admin.resource.dictionary',
      action: 'list',
      authorizationScope: 'admin',
    });
  });

  it('parses admin host requests and keeps page module metadata', () => {
    const parsed = parseAdminHostInvokeRequest({
      viewId: 'admin.application.authorization',
      action: 'list',
      authorizationScope: 'application',
      params: { keyword: 'role' },
    });

    expect(parsed).toMatchObject({
      ok: true,
      request: {
        viewId: 'admin.application.authorization',
        action: 'list',
        authorizationScope: 'application',
        params: { keyword: 'role' },
      },
      pageModule: {
        businessDomain: 'application',
        hostNamespace: 'admin.application.authorization',
      },
    });
  });

  it('rejects requests that mix admin and application authorization scopes', () => {
    expect(
      parseAdminHostInvokeRequest({
        viewId: 'admin.application.authorization',
        action: 'list',
        authorizationScope: 'admin',
      }),
    ).toEqual({ ok: false, reason: 'admin 鉴权范围与页面模块不匹配' });
  });

  it('normalizes unexpected host command returns', () => {
    expect(normalizeAdminHostInvokeResult('unexpected')).toEqual({
      ok: false,
      reason: 'admin.invoke 返回格式无效',
      data: 'unexpected',
    });
  });
});
