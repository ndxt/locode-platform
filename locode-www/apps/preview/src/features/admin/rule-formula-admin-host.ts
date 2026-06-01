/**
 * Admin host adapters for `admin.resource.validationRule` (校验规则) and `admin.resource.permissionExpression` (权限表达式).
 *
 * ValidationRule endpoints:
 *   list:    GET  /apis/res/check/list
 *   create:  POST /apis/res/check
 *   update:  PUT  /apis/res/check
 *   delete:  DELETE /apis/res/check/{ruleId}
 *
 * PermissionExpression endpoints:
 *   list:    GET  /apis/res/roleFormula
 *   create:  POST /apis/res/roleFormula
 *   update:  PUT  /apis/res/roleFormula
 *   delete:  DELETE /apis/res/roleFormula/{formulaCode}
 */

import type {
  AdminHostAdapter,
  AdminHostAdapterContext,
  AdminHostInvokeResult,
} from '@shenbi/editor-plugin-admin';
import {
  buildListData,
  buildListParams,
  createLocodeAdminHostAdapter,
  defaultListNormalizer,
  extractQueryValues,
  firstQueryString,
  missingTopUnitResult,
  pickString,
  type AdminCommandExecutor,
  type AdminListCommandParams,
  type AdminListCommandResult,
} from './locode-admin-utils';

export const LOCODE_ADMIN_RULE_COMMAND_IDS = {
  list: 'locode.admin.validationRule.list',
  create: 'locode.admin.validationRule.create',
  update: 'locode.admin.validationRule.update',
  delete: 'locode.admin.validationRule.delete',
} as const;

export const LOCODE_ADMIN_FORMULA_COMMAND_IDS = {
  list: 'locode.admin.permissionExpression.list',
  create: 'locode.admin.permissionExpression.create',
  update: 'locode.admin.permissionExpression.update',
  delete: 'locode.admin.permissionExpression.delete',
} as const;

function supportsRuleAction(context: AdminHostAdapterContext): boolean {
  return (
    context.pageModule.viewId === 'admin.resource.validationRule' &&
    ['list', 'refresh', 'create', 'update', 'delete'].includes(context.request.action)
  );
}

function supportsFormulaAction(context: AdminHostAdapterContext): boolean {
  return (
    context.pageModule.viewId === 'admin.resource.permissionExpression' &&
    ['list', 'refresh', 'create', 'update', 'delete'].includes(context.request.action)
  );
}

function buildRuleListQuery(input: AdminListCommandParams): Record<string, unknown> {
  const q: Record<string, unknown> = {};
  const ruleName = firstQueryString(input.query, ['ruleName', 'keyword']);
  const ruleType = firstQueryString(input.query, ['ruleType']);
  if (ruleName) q['(like)ruleName_lk'] = ruleName;
  if (ruleType) q.ruleType = ruleType;
  if (input.page?.pageNo) q.pageNo = input.page.pageNo;
  if (input.page?.pageSize) q.pageSize = input.page.pageSize;
  return q;
}

function buildFormulaListQuery(input: AdminListCommandParams): Record<string, unknown> {
  const q: Record<string, unknown> = {};
  const formulaName = firstQueryString(input.query, ['formulaName', 'keyword']);
  if (formulaName) q['(like)formulaName_lk'] = formulaName;
  if (input.page?.pageNo) q.pageNo = input.page.pageNo;
  if (input.page?.pageSize) q.pageSize = input.page.pageSize;
  return q;
}

function normalizeListResult(payload: unknown): AdminListCommandResult {
  return defaultListNormalizer(payload);
}

function normalizeRuleRow(value: unknown): Record<string, unknown> | undefined {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return undefined;
  const row = value as Record<string, unknown>;
  const ruleId = pickString(row, 'ruleId');
  return { ...row, id: ruleId ?? '', key: ruleId ?? '' };
}

function normalizeFormulaRow(value: unknown): Record<string, unknown> | undefined {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return undefined;
  const row = value as Record<string, unknown>;
  const formulaCode = pickString(row, 'formulaCode');
  return { ...row, id: formulaCode ?? '', key: formulaCode ?? '' };
}

export function createLocodeRuleAdminHostAdapter({
  executeCommand,
}: {
  executeCommand: AdminCommandExecutor;
}): AdminHostAdapter {
  return createLocodeAdminHostAdapter({
    id: 'locode.admin.validationRule-host',
    order: 3,
    supports: supportsRuleAction,
    async invoke({ request, pageModule, runtimeContext }): Promise<AdminHostInvokeResult> {
      switch (request.action) {
        case 'list':
        case 'refresh': {
          const params = buildListParams(runtimeContext.topUnit as string | undefined, request);
          if (!params)
            return missingTopUnitResult(request.viewId, request.action, pageModule.hostNamespace);
          const payload = await executeCommand(
            LOCODE_ADMIN_RULE_COMMAND_IDS.list,
            buildRuleListQuery(params),
          );
          const result = normalizeListResult(payload);
          result.rows = result.rows.map(normalizeRuleRow).filter(Boolean) as Record<
            string,
            unknown
          >[];
          return {
            ok: true,
            data: buildListData(pageModule, request, runtimeContext, result),
          };
        }

        case 'create': {
          const body = (request.params?.record ?? request.params ?? {}) as Record<string, unknown>;
          const result = await executeCommand(LOCODE_ADMIN_RULE_COMMAND_IDS.create, body);
          return { ok: true, reason: '创建成功', data: result };
        }

        case 'update': {
          const body = (request.params?.record ?? request.params ?? {}) as Record<string, unknown>;
          const result = await executeCommand(LOCODE_ADMIN_RULE_COMMAND_IDS.update, body);
          return { ok: true, reason: '更新成功', data: result };
        }

        case 'delete': {
          const ruleId = pickString(
            (request.params?.record ?? request.params ?? {}) as Record<string, unknown>,
            pageModule.layout.primaryKey,
          );
          if (!ruleId) return { ok: false, reason: '缺少主键 ruleId' };
          await executeCommand(LOCODE_ADMIN_RULE_COMMAND_IDS.delete, { ruleId });
          return { ok: true, reason: '删除成功' };
        }

        default:
          return { ok: false, reason: `未实现 action: ${request.action}` };
      }
    },
  });
}

export function createLocodeFormulaAdminHostAdapter({
  executeCommand,
}: {
  executeCommand: AdminCommandExecutor;
}): AdminHostAdapter {
  return createLocodeAdminHostAdapter({
    id: 'locode.admin.permissionExpression-host',
    order: 3,
    supports: supportsFormulaAction,
    async invoke({ request, pageModule, runtimeContext }): Promise<AdminHostInvokeResult> {
      switch (request.action) {
        case 'list':
        case 'refresh': {
          const params = buildListParams(runtimeContext.topUnit as string | undefined, request);
          if (!params)
            return missingTopUnitResult(request.viewId, request.action, pageModule.hostNamespace);
          const payload = await executeCommand(
            LOCODE_ADMIN_FORMULA_COMMAND_IDS.list,
            buildFormulaListQuery(params),
          );
          const result = normalizeListResult(payload);
          result.rows = result.rows.map(normalizeFormulaRow).filter(Boolean) as Record<
            string,
            unknown
          >[];
          return {
            ok: true,
            data: buildListData(pageModule, request, runtimeContext, result),
          };
        }

        case 'create': {
          const body = (request.params?.record ?? request.params ?? {}) as Record<string, unknown>;
          const result = await executeCommand(LOCODE_ADMIN_FORMULA_COMMAND_IDS.create, body);
          return { ok: true, reason: '创建成功', data: result };
        }

        case 'update': {
          const body = (request.params?.record ?? request.params ?? {}) as Record<string, unknown>;
          const result = await executeCommand(LOCODE_ADMIN_FORMULA_COMMAND_IDS.update, body);
          return { ok: true, reason: '更新成功', data: result };
        }

        case 'delete': {
          const formulaCode = pickString(
            (request.params?.record ?? request.params ?? {}) as Record<string, unknown>,
            pageModule.layout.primaryKey,
          );
          if (!formulaCode) return { ok: false, reason: '缺少主键 formulaCode' };
          await executeCommand(LOCODE_ADMIN_FORMULA_COMMAND_IDS.delete, { formulaCode });
          return { ok: true, reason: '删除成功' };
        }

        default:
          return { ok: false, reason: `未实现 action: ${request.action}` };
      }
    },
  });
}
