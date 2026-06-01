/**
 * Admin host adapter for `admin.tenant.current` (当前租户) and `admin.tenant` (租户管理).
 *
 * Tenant endpoints:
 *   list:    GET  /apis/sys/tenant/list
 *   create:  POST /apis/sys/tenant
 *   update:  PUT  /apis/sys/tenant
 *   delete:  POST /apis/sys/tenant/blankOut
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

export const LOCODE_ADMIN_TENANT_COMMAND_IDS = {
  list: 'locode.admin.tenant.list',
  create: 'locode.admin.tenant.create',
  update: 'locode.admin.tenant.update',
  delete: 'locode.admin.tenant.delete',
} as const;

function supportsTenantAction(context: AdminHostAdapterContext): boolean {
  return (
    (context.pageModule.viewId === 'admin.tenant.current' ||
      context.pageModule.viewId === 'admin.tenant') &&
    ['list', 'refresh', 'create', 'update', 'delete'].includes(context.request.action)
  );
}

function buildListQuery(input: AdminListCommandParams): Record<string, unknown> {
  const q: Record<string, unknown> = {};
  const tenantName = firstQueryString(input.query, ['tenantName', 'keyword']);
  const topUnit = firstQueryString(input.query, ['topUnit']);
  if (tenantName) q['(like)tenantName_lk'] = tenantName;
  if (topUnit) q['(like)topUnit_lk'] = topUnit;
  if (input.page?.pageNo) q.pageNo = input.page.pageNo;
  if (input.page?.pageSize) q.pageSize = input.page.pageSize;
  return q;
}

function normalizeTenantListResult(payload: unknown): AdminListCommandResult {
  return defaultListNormalizer(payload);
}

function normalizeTenantRow(value: unknown): Record<string, unknown> | undefined {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return undefined;
  const row = value as Record<string, unknown>;
  const topUnit = pickString(row, 'topUnit');
  const tenantName = pickString(row, 'tenantName');
  if (!topUnit && !tenantName) return undefined;
  return { ...row, id: topUnit ?? '', key: topUnit ?? '' };
}

export function createLocodeTenantAdminHostAdapter({
  executeCommand,
}: {
  executeCommand: AdminCommandExecutor;
}): AdminHostAdapter {
  return createLocodeAdminHostAdapter({
    id: 'locode.admin.tenant-host',
    order: 3,
    supports: supportsTenantAction,
    async invoke({ request, pageModule, runtimeContext }): Promise<AdminHostInvokeResult> {
      const topUnit = runtimeContext.topUnit as string | undefined;

      switch (request.action) {
        case 'list':
        case 'refresh': {
          const params = buildListParams(topUnit, request);
          if (!params)
            return missingTopUnitResult(request.viewId, request.action, pageModule.hostNamespace);
          const payload = await executeCommand(
            LOCODE_ADMIN_TENANT_COMMAND_IDS.list,
            buildListQuery(params),
          );
          const result = normalizeTenantListResult(payload);
          result.rows = result.rows.map(normalizeTenantRow).filter(Boolean) as Record<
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
          const result = await executeCommand(LOCODE_ADMIN_TENANT_COMMAND_IDS.create, body);
          return { ok: true, reason: '创建成功', data: result };
        }

        case 'update': {
          const body = (request.params?.record ?? request.params ?? {}) as Record<string, unknown>;
          const result = await executeCommand(LOCODE_ADMIN_TENANT_COMMAND_IDS.update, body);
          return { ok: true, reason: '更新成功', data: result };
        }

        case 'delete': {
          const topUnitVal = pickString(
            (request.params?.record ?? request.params ?? {}) as Record<string, unknown>,
            pageModule.layout.primaryKey,
          );
          if (!topUnitVal) return { ok: false, reason: '缺少主键 topUnit' };
          await executeCommand(LOCODE_ADMIN_TENANT_COMMAND_IDS.delete, { topUnit: topUnitVal });
          return { ok: true, reason: '删除成功' };
        }

        default:
          return { ok: false, reason: `未实现 action: ${request.action}` };
      }
    },
  });
}
