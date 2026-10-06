import { adminText, adminHostText } from './i18n';
/**
 * Admin host adapters for `admin.resource.validationRule` (校验规则) and `admin.resource.permissionExpression` (权限表达式).
 *
 * ValidationRule endpoints:
 *   list:    GET  /apis/res/check/list
 *   listAll: GET  /apis/res/check/listAll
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
  firstQueryString,
  missingTopUnitResult,
  pickString,
  type AdminCommandExecutor,
  type AdminListCommandParams,
  type AdminListCommandResult,
} from './locode-admin-utils';

export const LOCODE_ADMIN_RULE_COMMAND_IDS = {
  list: 'locode.admin.validationRule.list',
  listAll: 'locode.admin.validationRule.listAll',
  detail: 'locode.admin.validationRule.detail',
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

const LIST_CACHE_TTL_MS = 1500;

interface CachedListResult {
  cachedAt: number;
  result: AdminListCommandResult;
}

const ruleListCache = new Map<string, CachedListResult>();
const ruleListInflight = new Map<string, Promise<AdminListCommandResult>>();
const formulaListCache = new Map<string, CachedListResult>();
const formulaListInflight = new Map<string, Promise<AdminListCommandResult>>();

function getFreshCachedListResult(
  cache: Map<string, CachedListResult>,
  cacheKey: string,
): AdminListCommandResult | undefined {
  const cached = cache.get(cacheKey);
  if (!cached) {
    return undefined;
  }
  if (Date.now() - cached.cachedAt > LIST_CACHE_TTL_MS) {
    cache.delete(cacheKey);
    return undefined;
  }
  return cached.result;
}

function clearListCaches(
  cache: Map<string, CachedListResult>,
  inflight: Map<string, Promise<AdminListCommandResult>>,
): void {
  cache.clear();
  inflight.clear();
}

function supportsRuleAction(context: AdminHostAdapterContext): boolean {
  return (
    context.pageModule.viewId === 'admin.resource.validationRule' &&
    ['list', 'listAll', 'refresh', 'detail', 'create', 'update', 'delete'].includes(
      context.request.action,
    )
  );
}

function supportsFormulaAction(context: AdminHostAdapterContext): boolean {
  return (
    context.pageModule.viewId === 'admin.resource.permissionExpression' &&
    ['list', 'refresh', 'create', 'update', 'delete'].includes(context.request.action)
  );
}

function buildRuleListQuery(input: AdminListCommandParams): Record<string, unknown> {
  const q: Record<string, unknown> = { topUnit: input.topUnit };
  const ruleName = firstQueryString(input.query, ['ruleName', 'keyword']);
  const ruleType = firstQueryString(input.query, ['ruleType']);
  if (ruleName) q['(like)ruleName_lk'] = ruleName;
  if (ruleType) q.ruleType = ruleType;
  if (input.page?.pageNo) q.pageNo = input.page.pageNo;
  if (input.page?.pageSize) q.pageSize = input.page.pageSize;
  return q;
}

function buildFormulaListQuery(input: AdminListCommandParams): Record<string, unknown> {
  const q: Record<string, unknown> = { topUnit: input.topUnit };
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

async function loadRuleListResult(
  executeCommand: AdminCommandExecutor,
  params: AdminListCommandParams,
): Promise<AdminListCommandResult> {
  const query = buildRuleListQuery(params);
  const cacheKey = JSON.stringify(query);
  const cached = getFreshCachedListResult(ruleListCache, cacheKey);
  if (cached) {
    return cached;
  }
  const inflight = ruleListInflight.get(cacheKey);
  if (inflight) {
    return await inflight;
  }
  const promise = (async () => {
    const payload = await executeCommand(LOCODE_ADMIN_RULE_COMMAND_IDS.list, query);
    const result = normalizeListResult(payload);
    result.rows = result.rows.map(normalizeRuleRow).filter(Boolean) as Record<string, unknown>[];
    ruleListCache.set(cacheKey, { cachedAt: Date.now(), result });
    return result;
  })();
  ruleListInflight.set(cacheKey, promise);
  try {
    return await promise;
  } finally {
    ruleListInflight.delete(cacheKey);
  }
}

async function loadFormulaListResult(
  executeCommand: AdminCommandExecutor,
  params: AdminListCommandParams,
): Promise<AdminListCommandResult> {
  const query = buildFormulaListQuery(params);
  const cacheKey = JSON.stringify(query);
  const cached = getFreshCachedListResult(formulaListCache, cacheKey);
  if (cached) {
    return cached;
  }
  const inflight = formulaListInflight.get(cacheKey);
  if (inflight) {
    return await inflight;
  }
  const promise = (async () => {
    const payload = await executeCommand(LOCODE_ADMIN_FORMULA_COMMAND_IDS.list, query);
    const result = normalizeListResult(payload);
    result.rows = result.rows.map(normalizeFormulaRow).filter(Boolean) as Record<string, unknown>[];
    formulaListCache.set(cacheKey, { cachedAt: Date.now(), result });
    return result;
  })();
  formulaListInflight.set(cacheKey, promise);
  try {
    return await promise;
  } finally {
    formulaListInflight.delete(cacheKey);
  }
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
        case 'listAll':
        case 'refresh': {
          const params = buildListParams(runtimeContext.topUnit as string | undefined, request);
          if (!params)
            return missingTopUnitResult(request.viewId, request.action, pageModule.hostNamespace);
          const result =
            request.action === 'listAll'
              ? await (async () => {
                  const payload = await executeCommand(LOCODE_ADMIN_RULE_COMMAND_IDS.listAll, {
                    topUnit: params.topUnit,
                  });
                  const normalized = normalizeListResult(payload);
                  normalized.rows = normalized.rows.map(normalizeRuleRow).filter(Boolean) as Record<
                    string,
                    unknown
                  >[];
                  return normalized;
                })()
              : await loadRuleListResult(executeCommand, params);
          return {
            ok: true,
            data: buildListData(pageModule, request, runtimeContext, result),
          };
        }

        case 'create': {
          const body = (request.params?.record ?? request.params ?? {}) as Record<string, unknown>;
          const result = await executeCommand(LOCODE_ADMIN_RULE_COMMAND_IDS.create, body);
          clearListCaches(ruleListCache, ruleListInflight);
          return {
            ok: true,
            get reason() {
              return adminHostText('created');
            },
            data: result,
          };
        }

        case 'detail': {
          const ruleId = pickString(
            (request.params?.record ?? request.params ?? {}) as Record<string, unknown>,
            pageModule.layout.primaryKey,
          );
          if (!ruleId)
            return {
              ok: false,
              get reason() {
                return adminHostText('missingPrimaryKey', { fields: 'ruleId' });
              },
            };
          const result = await executeCommand(LOCODE_ADMIN_RULE_COMMAND_IDS.detail, { ruleId });
          return { ok: true, data: result };
        }

        case 'update': {
          const body = (request.params?.record ?? request.params ?? {}) as Record<string, unknown>;
          const result = await executeCommand(LOCODE_ADMIN_RULE_COMMAND_IDS.update, body);
          clearListCaches(ruleListCache, ruleListInflight);
          return {
            ok: true,
            get reason() {
              return adminHostText('updated');
            },
            data: result,
          };
        }

        case 'delete': {
          const ruleId = pickString(
            (request.params?.record ?? request.params ?? {}) as Record<string, unknown>,
            pageModule.layout.primaryKey,
          );
          if (!ruleId)
            return {
              ok: false,
              get reason() {
                return adminHostText('missingPrimaryKey', { fields: 'ruleId' });
              },
            };
          await executeCommand(LOCODE_ADMIN_RULE_COMMAND_IDS.delete, { ruleId });
          clearListCaches(ruleListCache, ruleListInflight);
          return {
            ok: true,
            get reason() {
              return adminText('deleted');
            },
          };
        }

        default:
          return {
            ok: false,
            get reason() {
              return adminHostText('actionUnsupported', { action: request.action });
            },
          };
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
          const result = await loadFormulaListResult(executeCommand, params);
          return {
            ok: true,
            data: buildListData(pageModule, request, runtimeContext, result),
          };
        }

        case 'create': {
          const body = (request.params?.record ?? request.params ?? {}) as Record<string, unknown>;
          const result = await executeCommand(LOCODE_ADMIN_FORMULA_COMMAND_IDS.create, body);
          clearListCaches(formulaListCache, formulaListInflight);
          return {
            ok: true,
            get reason() {
              return adminHostText('created');
            },
            data: result,
          };
        }

        case 'update': {
          const body = (request.params?.record ?? request.params ?? {}) as Record<string, unknown>;
          const result = await executeCommand(LOCODE_ADMIN_FORMULA_COMMAND_IDS.update, body);
          clearListCaches(formulaListCache, formulaListInflight);
          return {
            ok: true,
            get reason() {
              return adminHostText('updated');
            },
            data: result,
          };
        }

        case 'delete': {
          const formulaCode = pickString(
            (request.params?.record ?? request.params ?? {}) as Record<string, unknown>,
            pageModule.layout.primaryKey,
          );
          if (!formulaCode)
            return {
              ok: false,
              get reason() {
                return adminHostText('missingPrimaryKey', { fields: 'formulaCode' });
              },
            };
          await executeCommand(LOCODE_ADMIN_FORMULA_COMMAND_IDS.delete, { formulaCode });
          clearListCaches(formulaListCache, formulaListInflight);
          return {
            ok: true,
            get reason() {
              return adminText('deleted');
            },
          };
        }

        default:
          return {
            ok: false,
            get reason() {
              return adminHostText('actionUnsupported', { action: request.action });
            },
          };
      }
    },
  });
}
