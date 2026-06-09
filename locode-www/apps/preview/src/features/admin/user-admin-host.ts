/**
 * Admin host adapter for `admin.system.user` (用户管理).
 *
 * Endpoints:
 *   list:    GET  /apis/sys/user
 *   create:  POST /apis/sys/user/create
 *   update:  PUT  /apis/sys/user/update
 *   delete:  DELETE /apis/sys/user/remove/{topUnit}/{userCode}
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

export const LOCODE_ADMIN_USER_COMMAND_IDS = {
  list: 'locode.admin.user.list',
  exactQueryUser: 'locode.admin.user.exactQueryUser',
  detail: 'locode.admin.user.detail',
  create: 'locode.admin.user.create',
  update: 'locode.admin.user.update',
  delete: 'locode.admin.user.delete',
} as const;

function supportsUserAction(context: AdminHostAdapterContext): boolean {
  return (
    context.pageModule.viewId === 'admin.system.user' &&
    ['list', 'refresh', 'exactQueryUser', 'detail', 'create', 'update', 'delete'].includes(
      context.request.action,
    )
  );
}

function buildListQuery(input: AdminListCommandParams): Record<string, unknown> {
  const q: Record<string, unknown> = { topUnit: input.topUnit };
  const userName = firstQueryString(input.query, ['userName', 'keyword']);
  const loginName = firstQueryString(input.query, ['loginName']);
  const phoneNumber = firstQueryString(input.query, ['phoneNumber']);
  const emailId = firstQueryString(input.query, ['emailId']);
  if (userName) q.userName = userName;
  if (loginName) q.loginName = loginName;
  if (phoneNumber) q.phoneNumber = phoneNumber;
  if (emailId) q.emailId = emailId;
  q.pageSize = -1;
  return q;
}

function normalizeUserListResult(payload: unknown): AdminListCommandResult {
  return defaultListNormalizer(payload);
}

function normalizeUserRow(value: unknown): Record<string, unknown> | undefined {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return undefined;
  const row = value as Record<string, unknown>;
  const userCode = pickString(row, 'userCode');
  const userName = pickString(row, 'userName');
  if (!userCode && !userName) return undefined;
  return { ...row, id: userCode ?? '', key: userCode ?? '' };
}

export function createLocodeUserAdminHostAdapter({
  executeCommand,
}: {
  executeCommand: AdminCommandExecutor;
}): AdminHostAdapter {
  return createLocodeAdminHostAdapter({
    id: 'locode.admin.user-host',
    order: 3,
    supports: supportsUserAction,
    async invoke({ request, pageModule, runtimeContext }): Promise<AdminHostInvokeResult> {
      const topUnit = runtimeContext.topUnit as string | undefined;

      switch (request.action) {
        case 'list':
        case 'refresh': {
          const params = buildListParams(topUnit, request);
          if (!params)
            return missingTopUnitResult(request.viewId, request.action, pageModule.hostNamespace);
          const payload = await executeCommand(
            LOCODE_ADMIN_USER_COMMAND_IDS.list,
            buildListQuery(params),
          );
          const result = normalizeUserListResult(payload);
          result.rows = result.rows.map(normalizeUserRow).filter(Boolean) as Record<
            string,
            unknown
          >[];
          return {
            ok: true,
            data: buildListData(pageModule, request, runtimeContext, result),
          };
        }

        case 'exactQueryUser': {
          const params = buildListParams(topUnit, request);
          if (!params)
            return missingTopUnitResult(request.viewId, request.action, pageModule.hostNamespace);
          const payload = await executeCommand(
            LOCODE_ADMIN_USER_COMMAND_IDS.exactQueryUser,
            buildListQuery(params),
          );
          const result = normalizeUserListResult(payload);
          result.rows = result.rows.map(normalizeUserRow).filter(Boolean) as Record<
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
          const userCode = pickString(body, 'userCode');
          if (!userCode) return { ok: false, reason: '缺少主键 userCode' };
          const payload = await executeCommand(LOCODE_ADMIN_USER_COMMAND_IDS.detail, {
            topUnit,
            userCode,
          });
          return { ok: true, data: payload };
        }

        case 'create': {
          if (!topUnit)
            return missingTopUnitResult(request.viewId, request.action, pageModule.hostNamespace);
          const body = (request.params?.record ?? request.params ?? {}) as Record<string, unknown>;
          const result = await executeCommand(LOCODE_ADMIN_USER_COMMAND_IDS.create, {
            topUnit,
            ...body,
          });
          return { ok: true, reason: '创建成功', data: result };
        }

        case 'update': {
          if (!topUnit)
            return missingTopUnitResult(request.viewId, request.action, pageModule.hostNamespace);
          const body = (request.params?.record ?? request.params ?? {}) as Record<string, unknown>;
          const result = await executeCommand(LOCODE_ADMIN_USER_COMMAND_IDS.update, {
            topUnit,
            ...body,
          });
          return { ok: true, reason: '更新成功', data: result };
        }

        case 'delete': {
          const userCode = pickString(
            (request.params?.record ?? request.params ?? {}) as Record<string, unknown>,
            pageModule.layout.primaryKey,
          );
          if (!userCode) return { ok: false, reason: '缺少主键 userCode' };
          await executeCommand(LOCODE_ADMIN_USER_COMMAND_IDS.delete, { topUnit, userCode });
          return { ok: true, reason: '删除成功' };
        }

        default:
          return { ok: false, reason: `未实现 action: ${request.action}` };
      }
    },
  });
}
