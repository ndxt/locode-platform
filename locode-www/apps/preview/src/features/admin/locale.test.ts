import { afterEach, expect, it, vi } from 'vitest';
import { i18n } from '@shenbi/i18n/core';
import { getAdminPageModule } from '@shenbi/editor-plugin-admin';
import { createLocodeApkAdminHostAdapter } from './apk-admin-host';
import { createLocodeDictionaryAdminHostAdapter } from './dictionary-admin-host';

afterEach(() => i18n.changeLanguage('zh-CN'));

it('translates an already returned local reason without changing payloads or repeating a request', async () => {
  await i18n.changeLanguage('zh-CN');
  const data = { id: '业务ID', name: '业务名称', message: '后台原始返回' };
  const executeCommand = vi.fn(async () => data);
  const adapter = createLocodeApkAdminHostAdapter({ executeCommand });
  const request = {
    action: 'create',
    viewId: 'admin.application.apk',
    params: { record: { applicationId: 'app', name: '输入名称' } },
  };
  const context = {
    request,
    runtimeContext: { topUnit: 'tenant', applicationId: 'app' },
    pageModule: { hostNamespace: 'admin.application.apk' },
  } as never;
  const result = await adapter.invoke(context);
  expect(result.reason).toBe('创建成功');
  const calls = structuredClone(executeCommand.mock.calls);
  await i18n.changeLanguage('en-US');
  expect(result.reason).toBe('Created successfully');
  expect(result.data).toBe(data);
  expect(executeCommand.mock.calls).toEqual(calls);
});

it('retains original dictionary type codes and business text in both locales', async () => {
  const executeCommand = vi.fn(async () => ({
    objList: [
      { catalogCode: 'TREE', catalogName: '业务树', catalogType: 'T', catalogDesc: '业务说明' },
    ],
    total: 1,
  }));
  const adapter = createLocodeDictionaryAdminHostAdapter({ executeCommand });
  const context = {
    request: { action: 'list', viewId: 'admin.resource.dictionary', params: {} },
    runtimeContext: { topUnit: 'tenant' },
    pageModule: getAdminPageModule('admin.resource.dictionary'),
  } as never;
  await i18n.changeLanguage('zh-CN');
  const chinese = await adapter.invoke(context);
  await i18n.changeLanguage('en-US');
  const english = await adapter.invoke(context);
  expect((english.data as { rows: unknown[] }).rows).toEqual(
    (chinese.data as { rows: unknown[] }).rows,
  );
  const rows = (english.data as { rows: Record<string, unknown>[] }).rows;
  expect(rows[0]).toMatchObject({
    catalogType: 'T',
    catalogName: '业务树',
    catalogDesc: '业务说明',
  });
});
