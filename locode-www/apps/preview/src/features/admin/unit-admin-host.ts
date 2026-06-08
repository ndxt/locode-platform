/**
 * Admin host adapter for `admin.system.unit` (机构维护).
 *
 * Endpoints:
 *   list:    GET  /apis/sys/org/managedUnit  → { objList, pageDesc }
 *   listUnitOptions: GET /apis/sys/org/list/unit → { objList, pageDesc }
 *   create:  POST /apis/sys/org/unit
 *   update:  PUT  /apis/sys/org/unit
 *   delete:  DELETE /apis/sys/org/unit/{unitCode}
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

export const LOCODE_ADMIN_UNIT_COMMAND_IDS = {
  list: 'locode.admin.unit.list',
  detail: 'locode.admin.unit.detail',
  listUnitOptions: 'locode.admin.unit.listUnitOptions',
  create: 'locode.admin.unit.create',
  update: 'locode.admin.unit.update',
  delete: 'locode.admin.unit.delete',
} as const;

function supportsUnitAction(context: AdminHostAdapterContext): boolean {
  return (
    context.pageModule.viewId === 'admin.system.unit' &&
    ['list', 'refresh', 'detail', 'listUnitOptions', 'create', 'update', 'delete'].includes(
      context.request.action,
    )
  );
}

function buildListQuery(input: AdminListCommandParams): Record<string, unknown> {
  const unitName = firstQueryString(input.query, ['unitName', 'keyword']);
  const unitCode = firstQueryString(input.query, ['unitCode']);
  return {
    topUnit: input.topUnit,
    ...(unitName ? { '(like)unitName_lk': unitName } : {}),
    ...(unitCode ? { '(like)unitCode_lk': unitCode } : {}),
    ...(input.page?.pageNo ? { pageNo: input.page.pageNo } : {}),
    ...(input.page?.pageSize ? { pageSize: input.page.pageSize } : {}),
  };
}

function normalizeUnitListResult(payload: unknown): AdminListCommandResult {
  return defaultListNormalizer(payload);
}

function normalizeUnitRow(value: unknown): Record<string, unknown> | undefined {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return undefined;
  const row = value as Record<string, unknown>;
  const unitCode = pickString(row, 'unitCode');
  const unitName = pickString(row, 'unitName');
  if (!unitCode && !unitName) return undefined;
  return { ...row, id: unitCode ?? '', key: unitCode ?? '' };
}

export function createLocodeUnitAdminHostAdapter({
  executeCommand,
}: {
  executeCommand: AdminCommandExecutor;
}): AdminHostAdapter {
  return createLocodeAdminHostAdapter({
    id: 'locode.admin.unit-host',
    order: 3,
    supports: supportsUnitAction,
    async invoke({ request, pageModule, runtimeContext }): Promise<AdminHostInvokeResult> {
      const topUnit = runtimeContext.topUnit as string | undefined;

      switch (request.action) {
        case 'list':
        case 'refresh': {
          const params = buildListParams(topUnit, request);
          if (!params)
            return missingTopUnitResult(request.viewId, request.action, pageModule.hostNamespace);
          const payload = await executeCommand(LOCODE_ADMIN_UNIT_COMMAND_IDS.list, params);
          const result = normalizeUnitListResult(payload);
          result.rows = result.rows.map(normalizeUnitRow).filter(Boolean) as Record<
            string,
            unknown
          >[];
          return {
            ok: true,
            data: buildListData(pageModule, request, runtimeContext, result),
          };
        }

        case 'detail': {
          if (!topUnit)
            return missingTopUnitResult(request.viewId, request.action, pageModule.hostNamespace);
          const body = (request.params?.record ?? request.params ?? {}) as Record<string, unknown>;
          const unitCode = pickString(body, 'unitCode');
          if (!unitCode) return { ok: false, reason: '缺少主键 unitCode' };
          const payload = await executeCommand(LOCODE_ADMIN_UNIT_COMMAND_IDS.detail, {
            topUnit,
            unitCode,
          });
          return { ok: true, data: payload };
        }

        case 'listUnitOptions': {
          const params = buildListParams(topUnit, request);
          if (!params)
            return missingTopUnitResult(request.viewId, request.action, pageModule.hostNamespace);
          const payload = await executeCommand(
            LOCODE_ADMIN_UNIT_COMMAND_IDS.listUnitOptions,
            buildListQuery(params),
          );
          const result = normalizeUnitListResult(payload);
          result.rows = result.rows.map(normalizeUnitRow).filter(Boolean) as Record<
            string,
            unknown
          >[];
          return {
            ok: true,
            data: buildListData(pageModule, request, runtimeContext, result),
          };
        }

        case 'create': {
          if (!topUnit)
            return missingTopUnitResult(request.viewId, request.action, pageModule.hostNamespace);
          const body = (request.params?.record ?? request.params ?? {}) as Record<string, unknown>;
          const result = await executeCommand(LOCODE_ADMIN_UNIT_COMMAND_IDS.create, {
            topUnit,
            ...body,
          });
          return { ok: true, reason: '创建成功', data: result };
        }

        case 'update': {
          if (!topUnit)
            return missingTopUnitResult(request.viewId, request.action, pageModule.hostNamespace);
          const body = (request.params?.record ?? request.params ?? {}) as Record<string, unknown>;
          const result = await executeCommand(LOCODE_ADMIN_UNIT_COMMAND_IDS.update, {
            topUnit,
            ...body,
          });
          return { ok: true, reason: '更新成功', data: result };
        }

        case 'delete': {
          const unitCode = pickString(
            (request.params?.record ?? request.params ?? {}) as Record<string, unknown>,
            pageModule.layout.primaryKey,
          );
          if (!unitCode) return { ok: false, reason: '缺少主键 unitCode' };
          await executeCommand(LOCODE_ADMIN_UNIT_COMMAND_IDS.delete, { unitCode });
          return { ok: true, reason: '删除成功' };
        }

        default:
          return { ok: false, reason: `未实现 action: ${request.action}` };
      }
    },
  });
}
