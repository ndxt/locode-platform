/**
 * Admin host adapter for `admin.resource.database` (数据与服务).
 *
 * Endpoints:
 *   list:    GET  /apis/res/service
 *   create:  POST /apis/res/service
 *   update:  PUT  /apis/res/service
 *   delete:  DELETE /apis/res/service/{serviceId}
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

export const LOCODE_ADMIN_DATABASE_COMMAND_IDS = {
  list: 'locode.admin.database.list',
  create: 'locode.admin.database.create',
  update: 'locode.admin.database.update',
  delete: 'locode.admin.database.delete',
} as const;

function supportsDatabaseAction(context: AdminHostAdapterContext): boolean {
  return (
    context.pageModule.viewId === 'admin.resource.database' &&
    ['list', 'refresh', 'create', 'update', 'delete'].includes(context.request.action)
  );
}

function buildListQuery(input: AdminListCommandParams): Record<string, unknown> {
  const q: Record<string, unknown> = {};
  const serviceName = firstQueryString(input.query, ['serviceName', 'keyword']);
  const serviceUrl = firstQueryString(input.query, ['serviceUrl']);
  const serviceType = firstQueryString(input.query, ['serviceType']);
  if (serviceName) q['(like)serviceName_lk'] = serviceName;
  if (serviceUrl) q['(like)serviceUrl_lk'] = serviceUrl;
  if (serviceType) q.serviceType = serviceType;
  if (input.page?.pageNo) q.pageNo = input.page.pageNo;
  if (input.page?.pageSize) q.pageSize = input.page.pageSize;
  return q;
}

function normalizeDatabaseListResult(payload: unknown): AdminListCommandResult {
  return defaultListNormalizer(payload);
}

function normalizeDatabaseRow(value: unknown): Record<string, unknown> | undefined {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return undefined;
  const row = value as Record<string, unknown>;
  const serviceId = pickString(row, 'serviceId');
  return { ...row, id: serviceId ?? '', key: serviceId ?? '' };
}

export function createLocodeDatabaseAdminHostAdapter({
  executeCommand,
}: {
  executeCommand: AdminCommandExecutor;
}): AdminHostAdapter {
  return createLocodeAdminHostAdapter({
    id: 'locode.admin.database-host',
    order: 3,
    supports: supportsDatabaseAction,
    async invoke({ request, pageModule, runtimeContext }): Promise<AdminHostInvokeResult> {
      switch (request.action) {
        case 'list':
        case 'refresh': {
          const params = buildListParams(runtimeContext.topUnit as string | undefined, request);
          if (!params)
            return missingTopUnitResult(request.viewId, request.action, pageModule.hostNamespace);
          const payload = await executeCommand(
            LOCODE_ADMIN_DATABASE_COMMAND_IDS.list,
            buildListQuery(params),
          );
          const result = normalizeDatabaseListResult(payload);
          result.rows = result.rows.map(normalizeDatabaseRow).filter(Boolean) as Record<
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
          const result = await executeCommand(LOCODE_ADMIN_DATABASE_COMMAND_IDS.create, body);
          return { ok: true, reason: '创建成功', data: result };
        }

        case 'update': {
          const body = (request.params?.record ?? request.params ?? {}) as Record<string, unknown>;
          const result = await executeCommand(LOCODE_ADMIN_DATABASE_COMMAND_IDS.update, body);
          return { ok: true, reason: '更新成功', data: result };
        }

        case 'delete': {
          const serviceId = pickString(
            (request.params?.record ?? request.params ?? {}) as Record<string, unknown>,
            pageModule.layout.primaryKey,
          );
          if (!serviceId) return { ok: false, reason: '缺少主键 serviceId' };
          await executeCommand(LOCODE_ADMIN_DATABASE_COMMAND_IDS.delete, { serviceId });
          return { ok: true, reason: '删除成功' };
        }

        default:
          return { ok: false, reason: `未实现 action: ${request.action}` };
      }
    },
  });
}
