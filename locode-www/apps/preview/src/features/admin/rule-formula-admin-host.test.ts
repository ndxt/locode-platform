import { describe, expect, it, vi } from 'vitest';
import { getAdminPageModule } from '@shenbi/editor-plugin-admin';
import {
  LOCODE_ADMIN_RULE_COMMAND_IDS,
  createLocodeRuleAdminHostAdapter,
} from './rule-formula-admin-host';

describe('rule-formula-admin-host', () => {
  it('deduplicates identical rule list reads and keeps topUnit in the query', async () => {
    const pageModule = getAdminPageModule('admin.resource.validationRule');
    expect(pageModule).toBeDefined();

    const executeCommand = vi.fn(async () => ({
      objList: [
        {
          ruleId: 'RULE_1',
          ruleName: '值不能为空',
          ruleType: '字符串',
          ruleFormula: '!isEmpty(checkValue)',
        },
      ],
      pageDesc: { totalRows: 1 },
    }));
    const adapter = createLocodeRuleAdminHostAdapter({ executeCommand });
    const request = {
      viewId: 'admin.resource.validationRule',
      action: 'list',
      authorizationScope: 'admin' as const,
      params: {
        query: {
          ruleName: '值不能为空',
          ruleType: '字符串',
        },
      },
    } as const;
    const runtimeContext = {
      topUnit: 'tenant-a',
      authorizationScope: 'admin' as const,
      businessDomain: 'resource' as const,
      viewId: 'admin.resource.validationRule' as const,
      hostNamespace: 'admin.resource.validationRule',
    };

    const first = await adapter.invoke({
      pageModule: pageModule!,
      request,
      runtimeContext,
    });
    const second = await adapter.invoke({
      pageModule: pageModule!,
      request,
      runtimeContext,
    });

    expect(executeCommand).toHaveBeenCalledTimes(1);
    expect(executeCommand).toHaveBeenCalledWith(LOCODE_ADMIN_RULE_COMMAND_IDS.list, {
      topUnit: 'tenant-a',
      '(like)ruleName_lk': '值不能为空',
      ruleType: '字符串',
    });
    expect(first).toMatchObject({
      ok: true,
      data: {
        hostNamespace: 'admin.resource.validationRule',
        total: 1,
        rows: [
          {
            ruleId: 'RULE_1',
            ruleName: '值不能为空',
            ruleType: '字符串',
          },
        ],
      },
    });
    expect(second).toMatchObject({ ok: true });
  });

  it('clears the cached rule list after mutation actions', async () => {
    const pageModule = getAdminPageModule('admin.resource.validationRule');
    expect(pageModule).toBeDefined();

    const executeCommand = vi.fn(async (commandId: string) => {
      if (commandId === LOCODE_ADMIN_RULE_COMMAND_IDS.list) {
        return {
          objList: [
            {
              ruleId: 'RULE_2',
              ruleName: '手机号',
              ruleType: '字符串',
              ruleFormula: 'regexMatch(checkValue)',
            },
          ],
          pageDesc: { totalRows: 1 },
        };
      }
      return {};
    });
    const adapter = createLocodeRuleAdminHostAdapter({ executeCommand });
    const runtimeContext = {
      topUnit: 'tenant-b',
      authorizationScope: 'admin' as const,
      businessDomain: 'resource' as const,
      viewId: 'admin.resource.validationRule' as const,
      hostNamespace: 'admin.resource.validationRule',
    };

    await adapter.invoke({
      pageModule: pageModule!,
      request: {
        viewId: 'admin.resource.validationRule' as const,
        action: 'list' as const,
        authorizationScope: 'admin' as const,
        params: { query: { ruleName: '手机号' } },
      },
      runtimeContext,
    });
    await adapter.invoke({
      pageModule: pageModule!,
      request: {
        viewId: 'admin.resource.validationRule' as const,
        action: 'create' as const,
        authorizationScope: 'admin' as const,
        params: { record: { ruleId: 'RULE_3' } },
      },
      runtimeContext,
    });
    await adapter.invoke({
      pageModule: pageModule!,
      request: {
        viewId: 'admin.resource.validationRule' as const,
        action: 'list' as const,
        authorizationScope: 'admin' as const,
        params: { query: { ruleName: '手机号' } },
      },
      runtimeContext,
    });

    expect(
      executeCommand.mock.calls.filter(
        ([commandId]) => commandId === LOCODE_ADMIN_RULE_COMMAND_IDS.list,
      ),
    ).toHaveLength(2);
  });
});
