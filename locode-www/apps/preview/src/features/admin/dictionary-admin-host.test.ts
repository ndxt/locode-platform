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
          catalogName: 'User Status',
          catalogType: 'L',
          catalogDesc: 'System user status',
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
            catalogName: 'Status',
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
        catalogName: 'Status',
        catalogType: 'L',
      },
      page: undefined,
    });
    expect(result).toMatchObject({
      ok: true,
      data: {
        viewId: 'admin.resource.dictionary',
        hostNamespace: 'admin.resource.dictionary',
        mock: false,
        total: 1,
        rows: [
          {
            catalogCode: 'SYS_USER_STATUS',
            catalogName: 'User Status',
            catalogType: '\u5217\u8868',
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
    });
    expect(executeCommand).not.toHaveBeenCalled();
  });

  it('maps detail, update, and delete actions into host commands', async () => {
    const pageModule = getAdminPageModule('admin.resource.dictionary');
    expect(pageModule).toBeDefined();
    const executeCommand = vi.fn(async (_commandId: string, payload: unknown) => ({ payload }));
    const adapter = createLocodeDictionaryAdminHostAdapter({ executeCommand });
    const runtimeContext = {
      topUnit: 'tenant-a',
      authorizationScope: 'admin' as const,
      businessDomain: 'resource' as const,
      viewId: 'admin.resource.dictionary' as const,
      hostNamespace: 'admin.resource.dictionary',
    };

    await adapter.invoke({
      pageModule: pageModule!,
      request: {
        viewId: 'admin.resource.dictionary',
        action: 'detail',
        authorizationScope: 'admin',
        params: {
          rowId: 'SYS_STATUS',
          record: { catalogCode: 'SYS_STATUS' },
        },
      },
      runtimeContext,
    });
    expect(executeCommand).toHaveBeenLastCalledWith(LOCODE_ADMIN_DICTIONARY_COMMAND_IDS.detail, {
      topUnit: 'tenant-a',
      catalogCode: 'SYS_STATUS',
      record: {
        topUnit: 'tenant-a',
        catalogCode: 'SYS_STATUS',
      },
    });

    await adapter.invoke({
      pageModule: pageModule!,
      request: {
        viewId: 'admin.resource.dictionary',
        action: 'update',
        authorizationScope: 'admin',
        params: {
          record: { catalogCode: 'SYS_STATUS', catalogName: 'Status' },
        },
      },
      runtimeContext,
    });
    expect(executeCommand).toHaveBeenLastCalledWith(LOCODE_ADMIN_DICTIONARY_COMMAND_IDS.update, {
      topUnit: 'tenant-a',
      catalogCode: 'SYS_STATUS',
      record: {
        topUnit: 'tenant-a',
        catalogCode: 'SYS_STATUS',
        catalogName: 'Status',
      },
    });

    await adapter.invoke({
      pageModule: pageModule!,
      request: {
        viewId: 'admin.resource.dictionary',
        action: 'delete',
        authorizationScope: 'admin',
        params: {
          rowId: 'SYS_STATUS',
        },
      },
      runtimeContext,
    });
    expect(executeCommand).toHaveBeenLastCalledWith(LOCODE_ADMIN_DICTIONARY_COMMAND_IDS.delete, {
      topUnit: 'tenant-a',
      catalogCode: 'SYS_STATUS',
      record: {
        topUnit: 'tenant-a',
        rowId: 'SYS_STATUS',
        catalogCode: 'SYS_STATUS',
      },
    });
  });

  it('normalizes common backend page response shapes', () => {
    expect(
      normalizeLocodeAdminDictionaryListResult({
        objList: [
          { catalogCode: 'TREE_DICT', catalogName: 'Tree Dict', catalogType: 'T' },
          { catalogCode: 'LIST_DICT', catalogName: 'List Dict', catalogType: 'L' },
        ],
        pageDesc: {
          totalRows: 22,
        },
      }),
    ).toMatchObject({
      total: 22,
      rows: [
        { catalogCode: 'TREE_DICT', catalogType: '\u6811\u578b' },
        { catalogCode: 'LIST_DICT', catalogType: '\u5217\u8868' },
      ],
    });
  });

  it('builds backend query params from normalized host command input', () => {
    expect(
      buildLocodeDictionaryListRequestQuery({
        topUnit: 'tenant-a',
        query: {
          catalogCode: 'SYS',
          catalogName: 'Status',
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
      '(like)catalogName_lk': 'Status',
      catalogType: 'T',
      pageNo: 2,
      pageSize: 20,
    });
  });
});
