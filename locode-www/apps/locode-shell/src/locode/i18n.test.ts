import { afterEach, describe, expect, it, vi } from 'vitest';
import { changeLanguage } from '@shenbi/i18n/core';
import { shellError, shellFrontendLocaleResources, shellText } from './i18n';
import { getLocodeFlowModuleContext, listLocodeFlowRolesByType } from './flow-resource-host';
import { LocodeApiError, resolveLocodeTenantRole, type LocodeApiClient } from './client';
import type { LocodeFlowModuleApi } from './flow-module-resources';

afterEach(async () => {
  await changeLanguage('zh-CN');
});

describe('frontend-owned shell display locale', () => {
  it('resolves an existing local Error and disabled caption without requests or data changes', async () => {
    await changeLanguage('zh-CN');
    const cause = new LocodeApiError('后台原文 unchanged', 611, { code: 'VALIDATION' });
    const error = Object.assign(
      shellError(() => shellText('messages.missingDatabaseResourceId'), { cause }),
      { committed: true },
    );
    const context = getLocodeFlowModuleContext({ applicationId: 'app-local' });
    expect(error.message).toBe('缺少数据库资源ID');
    expect(context.disabledReason).toBe('请先选择流程所属业务模块');
    await changeLanguage('en-US');
    expect(error.message).toBe('Missing database resource ID');
    expect(context.disabledReason).toBe('Select the workflow business module first');
    expect(error.cause).toBe(cause);
    expect(error.committed).toBe(true);
    expect(cause.message).toBe('后台原文 unchanged');
    expect(cause.status).toBe(611);
  });

  it('translates only built-in role captions while cached backend dictionaries stay verbatim', async () => {
    await changeLanguage('zh-CN');
    const request = vi.fn(async () => ({
      userGroupRoles: { tenant: { roleCode: 'tenantOwner' } },
    }));
    const client = { request } as unknown as LocodeApiClient;
    const role = await resolveLocodeTenantRole(client, {
      userCode: 'locale-test-user',
      topUnit: 'tenant',
    });
    const listRolesByType = vi.fn(async () => ({ manager: '业务经理 unchanged' }));
    const api = { listRolesByType } as unknown as LocodeFlowModuleApi;
    const dictionary = await listLocodeFlowRolesByType(
      { applicationId: 'shell-locale-test' },
      api,
      'GW',
    );
    expect(role?.roleName).toBe('租户拥有者');
    await changeLanguage('en-US');
    expect(role?.roleName).toBe('Tenant owner');
    expect(role?.roleCode).toBe('tenantOwner');
    expect(dictionary).toEqual({ manager: '业务经理 unchanged' });
    expect(request).toHaveBeenCalledTimes(1);
    expect(listRolesByType).toHaveBeenCalledTimes(1);
  });

  it('has paired keys and identical interpolation parameters with authored English text', () => {
    const zh = shellFrontendLocaleResources['zh-CN'].messages;
    const en = shellFrontendLocaleResources['en-US'].messages;
    expect(Object.keys(en).sort()).toEqual(Object.keys(zh).sort());
    for (const [key, value] of Object.entries(en)) {
      expect(value.trim(), key).not.toBe('');
      expect(value, key).not.toMatch(/[\u4e00-\u9fff]/);
      expect((value.match(/\{\{[^}]+\}\}/g) ?? []).sort(), key).toEqual(
        (zh[key as keyof typeof zh].match(/\{\{[^}]+\}\}/g) ?? []).sort(),
      );
    }
  });
});
