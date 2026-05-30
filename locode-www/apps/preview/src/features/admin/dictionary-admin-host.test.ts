import { describe, expect, it, vi } from 'vitest';
import { getAdminPageModule } from '@shenbi/editor-plugin-admin';
import {
  LOCODE_ADMIN_DICTIONARY_COMMAND_IDS,
  buildLocodeDictionaryListRequestQuery,
  createLocodeDictionaryAdminHostAdapter,
  normalizeLocodeAdminDictionaryListResult,
} from './dictionary-admin-host';

describe('dictionary-admin-host', () => {
  it('maps admin dictionary list requests into host command payloads', async () => {
    const pageModule = getAdminPageModule('admin.resource.dictionary');
    expect(pageModule).toBeDefined();
    const executeCommand = vi.fn(async () => ({
      objList: [
        {
          catalogCode: 'SYS_USER_STATUS',
          catalogName: '用户状态',
          catalogType: 'L',
          catalogDesc: '系统用户状态',
          lastUpdateTime: '2026-05-30 10:00:00',
        },
      ],
      pageDesc: {
        totalRows: 1,
      },
    }));
    const adapter = createLocodeDictionaryAdminHostAdapter({ executeCommand });

    const result = await adapter.invoke({
      pageModule: pageModule!,
      request: {
        viewId: 'admin.resource.dictionary',
        action: 'list',
        authorizationScope: 'admin',
        params: {
          query: {
            catalogCode: 'SYS',
            catalogName: '状态',
            catalogType: 'L',
          },
        },
      },
      runtimeContext: {
        topUnit: 'tenant-a',
        authorizationScope: 'admin',
        businessDomain: 'resource',
        viewId: 'admin.resource.dictionary',
        hostNamespace: 'admin.resource.dictionary',
      },
    });

    expect(executeCommand).toHaveBeenCalledWith(LOCODE_ADMIN_DICTIONARY_COMMAND_IDS.list, {
      topUnit: 'tenant-a',
      query: {
        catalogCode: 'SYS',
        catalogName: '状态',
        catalogType: 'L',
      },
      page: undefined,
    });
    expect(result).toMatchObject({
      ok: true,
      reason: '数据字典已通过 IDE 宿主命令读取',
      data: {
        viewId: 'admin.resource.dictionary',
        hostNamespace: 'admin.resource.dictionary',
        mock: false,
        total: 1,
        rows: [
          {
            catalogCode: 'SYS_USER_STATUS',
            catalogName: '用户状态',
            catalogType: '列表',
          },
        ],
      },
    });
  });

  it('requires topUnit from runtime context', async () => {
    const pageModule = getAdminPageModule('admin.resource.dictionary');
    expect(pageModule).toBeDefined();
    const executeCommand = vi.fn(async () => ({ objList: [] }));
    const adapter = createLocodeDictionaryAdminHostAdapter({ executeCommand });

    await expect(
      adapter.invoke({
        pageModule: pageModule!,
        request: {
          viewId: 'admin.resource.dictionary',
          action: 'refresh',
          authorizationScope: 'admin',
        },
        runtimeContext: {},
      }),
    ).resolves.toMatchObject({
      ok: false,
      reason: '数据字典需要 topUnit 后才能查询',
    });
    expect(executeCommand).not.toHaveBeenCalled();
  });

  it('normalizes common backend page response shapes', () => {
    expect(
      normalizeLocodeAdminDictionaryListResult({
        objList: [
          { catalogCode: 'TREE_DICT', catalogName: '树字典', catalogType: 'T' },
          { catalogCode: 'LIST_DICT', catalogName: '列表字典', catalogType: 'L' },
        ],
        pageDesc: {
          totalRows: 22,
        },
      }),
    ).toMatchObject({
      total: 22,
      rows: [
        { catalogCode: 'TREE_DICT', catalogType: '树型' },
        { catalogCode: 'LIST_DICT', catalogType: '列表' },
      ],
    });
  });

  it('builds backend query params from normalized host command input', () => {
    expect(
      buildLocodeDictionaryListRequestQuery({
        topUnit: 'tenant-a',
        query: {
          catalogCode: 'SYS',
          catalogName: '状态',
          catalogType: 'T',
        },
        page: {
          pageNo: 2,
          pageSize: 20,
        },
      }),
    ).toEqual({
      topUnit: 'tenant-a',
      '(like)catalogCode_lk': 'SYS',
      '(like)catalogName_lk': '状态',
      catalogType: 'T',
      pageNo: 2,
      pageSize: 20,
    });
  });
});
