/**
 * Admin host adapter for `admin.application.authorization` (授权管理).
 *
 * Endpoints:
 *   list:    GET  /apis/sys/power/topUnitRole/{topUnit}
 *   create:  POST /apis/sys/power/role
 *   update:  PUT  /apis/sys/power/role
 *   delete:  DELETE /apis/sys/power/role/{roleCode}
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

export const LOCODE_ADMIN_AUTHORIZATION_COMMAND_IDS = {
  list: 'locode.admin.authorization.list',
  create: 'locode.admin.authorization.create',
  update: 'locode.admin.authorization.update',
  delete: 'locode.admin.authorization.delete',
} as const;

function supportsAuthorizationAction(context: AdminHostAdapterContext): boolean {
  return (
    context.pageModule.viewId === 'admin.application.authorization' &&
    ['list', 'refresh', 'create', 'update', 'delete'].includes(context.request.action)
  );
}

function buildListQuery(input: AdminListCommandParams): Record<string, unknown> {
  const roleName = firstQueryString(input.query, ['roleName', 'keyword']);
  const roleCode = firstQueryString(input.query, ['roleCode']);
  return {
    topUnit: input.topUnit,
    ...(roleName ? { '(like)roleName_lk': roleName } : {}),
    ...(roleCode ? { '(like)roleCode_lk': roleCode } : {}),
    ...(input.page?.pageNo ? { pageNo: input.page.pageNo } : {}),
    ...(input.page?.pageSize ? { pageSize: input.page.pageSize } : {}),
  };
}

function normalizeAuthorizationListResult(payload: unknown): AdminListCommandResult {
  const result = defaultListNormalizer(payload);
  // Move default role (roleType === 'F') to the end
  const defaultIdx = result.rows.findIndex((r) => (r as Record<string, unknown>).roleType === 'F');
  if (defaultIdx > 0) {
    const [item] = result.rows.splice(defaultIdx, 1);
    if (item) result.rows.unshift(item);
  }
  return result;
}

function normalizeRoleRow(value: unknown): Record<string, unknown> | undefined {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return undefined;
  const row = value as Record<string, unknown>;
  const roleCode = pickString(row, 'roleCode');
  const roleName = pickString(row, 'roleName');
  if (!roleCode && !roleName) return undefined;
  return { ...row, id: roleCode ?? '', key: roleCode ?? '' };
}

export function createLocodeAuthorizationAdminHostAdapter({
  executeCommand,
}: {
  executeCommand: AdminCommandExecutor;
}): AdminHostAdapter {
  return createLocodeAdminHostAdapter({
    id: 'locode.admin.authorization-host',
    order: 3,
    supports: supportsAuthorizationAction,
    async invoke({ request, pageModule, runtimeContext }): Promise<AdminHostInvokeResult> {
      const topUnit = runtimeContext.topUnit as string | undefined;

      switch (request.action) {
        case 'list':
        case 'refresh': {
          const params = buildListParams(topUnit, request);
          if (!params)
            return missingTopUnitResult(request.viewId, request.action, pageModule.hostNamespace);
          const payload = await executeCommand(
            LOCODE_ADMIN_AUTHORIZATION_COMMAND_IDS.list,
            buildListQuery(params),
          );
          const result = normalizeAuthorizationListResult(payload);
          result.rows = result.rows.map(normalizeRoleRow).filter(Boolean) as Record<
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
          const result = await executeCommand(LOCODE_ADMIN_AUTHORIZATION_COMMAND_IDS.create, {
            topUnit,
            ...body,
          });
          return { ok: true, reason: '创建成功', data: result };
        }

        case 'update': {
          const body = (request.params?.record ?? request.params ?? {}) as Record<string, unknown>;
          const result = await executeCommand(LOCODE_ADMIN_AUTHORIZATION_COMMAND_IDS.update, {
            topUnit,
            ...body,
          });
          return { ok: true, reason: '更新成功', data: result };
        }

        case 'delete': {
          const roleCode = pickString(
            (request.params?.record ?? request.params ?? {}) as Record<string, unknown>,
            pageModule.layout.primaryKey,
          );
          if (!roleCode) return { ok: false, reason: '缺少主键 roleCode' };
          await executeCommand(LOCODE_ADMIN_AUTHORIZATION_COMMAND_IDS.delete, { roleCode });
          return { ok: true, reason: '删除成功' };
        }

        default:
          return { ok: false, reason: `未实现 action: ${request.action}` };
      }
    },
  });
}
