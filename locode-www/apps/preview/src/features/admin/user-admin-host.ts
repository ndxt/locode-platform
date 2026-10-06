import { adminText, adminHostText } from './i18n';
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
  changeUserPassword: 'locode.admin.user.changeUserPassword',
  listPendingUsers: 'locode.admin.user.listPendingUsers',
  acceptApply: 'locode.admin.user.acceptApply',
  rejectApply: 'locode.admin.user.rejectApply',
  cancelInvite: 'locode.admin.user.cancelInvite',
  listUserUnits: 'locode.admin.user.listUserUnits',
  addUserUnit: 'locode.admin.user.addUserUnit',
  updateUserUnit: 'locode.admin.user.updateUserUnit',
  deleteUserUnit: 'locode.admin.user.deleteUserUnit',
  listUserRoles: 'locode.admin.user.listUserRoles',
  addUserRole: 'locode.admin.user.addUserRole',
  updateUserRole: 'locode.admin.user.updateUserRole',
  deleteUserRole: 'locode.admin.user.deleteUserRole',
  listUnitOptions: 'locode.admin.unit.listUnitOptions',
} as const;

function supportsUserAction(context: AdminHostAdapterContext): boolean {
  return (
    context.pageModule.viewId === 'admin.system.user' &&
    [
      'list',
      'refresh',
      'exactQueryUser',
      'detail',
      'create',
      'update',
      'delete',
      'changeUserPassword',
      'acceptUserApply',
      'rejectUserApply',
      'listUnitOptions',
    ].includes(context.request.action)
  );
}

function buildListQuery(input: AdminListCommandParams): Record<string, unknown> {
  const q: Record<string, unknown> = { topUnit: input.topUnit };
  const userName = firstQueryString(input.query, ['userName', 'keyword']);
  const loginName = firstQueryString(input.query, ['loginName']);
  const phoneNumber = firstQueryString(input.query, ['phoneNumber']);
  const emailId = firstQueryString(input.query, ['emailId']);
  const unitCode = firstQueryString(input.query, ['unitCode']);
  const unitPath = firstQueryString(input.query, ['unitPath']);
  const userStation = firstQueryString(input.query, ['userStation']);
  const userRank = firstQueryString(input.query, ['userRank']);
  const userTag = firstQueryString(input.query, ['userTag']);
  if (userName) q.userName = userName;
  if (loginName) q.loginName = loginName;
  if (phoneNumber) q.phoneNumber = phoneNumber;
  if (emailId) q.emailId = emailId;
  if (unitCode) q.unitCode = unitCode;
  if (unitPath) q.unitPath = unitPath;
  if (userStation) q.userStation = userStation;
  if (userRank) q.userRank = userRank;
  if (userTag) q.userTag = userTag;
  if (input.page?.pageNo) q.pageNo = input.page.pageNo;
  if (input.page?.pageSize) q.pageSize = input.page.pageSize;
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

function getScope(request: { params?: Record<string, unknown> | undefined }): string {
  const params =
    request.params && typeof request.params === 'object' && !Array.isArray(request.params)
      ? request.params
      : {};
  return pickString(params as Record<string, unknown>, 'scope') ?? '';
}

function getPayloadRecord(request: {
  params?: Record<string, unknown> | undefined;
}): Record<string, unknown> {
  const params =
    request.params && typeof request.params === 'object' && !Array.isArray(request.params)
      ? (request.params as Record<string, unknown>)
      : {};
  return params.record && typeof params.record === 'object' && !Array.isArray(params.record)
    ? (params.record as Record<string, unknown>)
    : params;
}

function buildPendingUsersQuery(input: AdminListCommandParams): Record<string, unknown> {
  const userName = firstQueryString(input.query, ['userName', 'keyword']);
  const unitCode = firstQueryString(input.query, ['unitCode']);
  const applyType = firstQueryString(input.query, ['applyType']) || 'U';
  return {
    topUnit: input.topUnit,
    applyType,
    applyStates: applyType === 'U' ? ['A'] : ['A', 'R'],
    ...(unitCode ? { unitCode } : {}),
    ...(userName ? { '(like)userName_lk': userName } : {}),
    ...(input.page?.pageNo ? { pageNo: input.page.pageNo } : {}),
    ...(input.page?.pageSize ? { pageSize: input.page.pageSize } : {}),
  };
}

function buildUserUnitsQuery(input: {
  topUnit: string;
  userCode: string;
}): Record<string, unknown> {
  return { topUnit: input.topUnit, userCode: input.userCode };
}

function buildUserRolesQuery(input: {
  topUnit: string;
  userCode: string;
}): Record<string, unknown> {
  return { topUnit: input.topUnit, userCode: input.userCode };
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
      const scope = getScope(request);
      const record = getPayloadRecord(request);

      switch (request.action) {
        case 'list':
        case 'refresh': {
          if (scope === 'pendingUsers') {
            const params = buildListParams(topUnit, request);
            if (!params)
              return missingTopUnitResult(request.viewId, request.action, pageModule.hostNamespace);
            const payload = await executeCommand(
              LOCODE_ADMIN_USER_COMMAND_IDS.listPendingUsers,
              buildPendingUsersQuery(params),
            );
            const result = normalizeUserListResult(payload);
            return { ok: true, data: buildListData(pageModule, request, runtimeContext, result) };
          }

          if (scope === 'userUnits') {
            if (!topUnit)
              return missingTopUnitResult(request.viewId, request.action, pageModule.hostNamespace);
            const userCode = pickString(record, 'userCode');
            if (!userCode)
              return {
                ok: false,
                get reason() {
                  return adminHostText('userCodeMissing');
                },
              };
            const payload = await executeCommand(
              LOCODE_ADMIN_USER_COMMAND_IDS.listUserUnits,
              buildUserUnitsQuery({ topUnit, userCode }),
            );
            const result = normalizeUserListResult(payload);
            return { ok: true, data: buildListData(pageModule, request, runtimeContext, result) };
          }

          if (scope === 'userRoles') {
            if (!topUnit)
              return missingTopUnitResult(request.viewId, request.action, pageModule.hostNamespace);
            const userCode = pickString(record, 'userCode');
            if (!userCode)
              return {
                ok: false,
                get reason() {
                  return adminHostText('userCodeMissing');
                },
              };
            const payload = await executeCommand(
              LOCODE_ADMIN_USER_COMMAND_IDS.listUserRoles,
              buildUserRolesQuery({ topUnit, userCode }),
            );
            const result = normalizeUserListResult(payload);
            return { ok: true, data: buildListData(pageModule, request, runtimeContext, result) };
          }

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
          if (!userCode)
            return {
              ok: false,
              get reason() {
                return adminHostText('missingPrimaryKey', { fields: 'userCode' });
              },
            };
          const payload = await executeCommand(LOCODE_ADMIN_USER_COMMAND_IDS.detail, {
            topUnit,
            userCode,
          });
          return { ok: true, data: payload };
        }

        case 'listUnitOptions': {
          if (!topUnit)
            return missingTopUnitResult(request.viewId, request.action, pageModule.hostNamespace);
          const payload = await executeCommand(LOCODE_ADMIN_USER_COMMAND_IDS.listUnitOptions, {
            topUnit,
            pageSize: -1,
          });
          return { ok: true, data: payload };
        }

        case 'create': {
          if (!topUnit)
            return missingTopUnitResult(request.viewId, request.action, pageModule.hostNamespace);
          const commandId =
            scope === 'userUnits'
              ? LOCODE_ADMIN_USER_COMMAND_IDS.addUserUnit
              : scope === 'userRoles'
                ? LOCODE_ADMIN_USER_COMMAND_IDS.addUserRole
                : LOCODE_ADMIN_USER_COMMAND_IDS.create;
          const result = await executeCommand(commandId, {
            topUnit,
            ...record,
          });
          return {
            ok: true,
            get reason() {
              return adminHostText('created');
            },
            data: result,
          };
        }

        case 'update': {
          if (!topUnit)
            return missingTopUnitResult(request.viewId, request.action, pageModule.hostNamespace);
          const commandId =
            scope === 'userUnits'
              ? LOCODE_ADMIN_USER_COMMAND_IDS.updateUserUnit
              : scope === 'userRoles'
                ? LOCODE_ADMIN_USER_COMMAND_IDS.updateUserRole
                : LOCODE_ADMIN_USER_COMMAND_IDS.update;
          const result = await executeCommand(commandId, {
            topUnit,
            ...record,
          });
          return {
            ok: true,
            get reason() {
              return adminHostText('updated');
            },
            data: result,
          };
        }

        case 'delete': {
          if (scope === 'pendingUsers') {
            const userCode = pickString(record, 'userCode');
            if (!userCode)
              return {
                ok: false,
                get reason() {
                  return adminHostText('missingPrimaryKey', { fields: 'userCode' });
                },
              };
            const payload = await executeCommand(LOCODE_ADMIN_USER_COMMAND_IDS.cancelInvite, {
              topUnit,
              ...record,
            });
            return {
              ok: true,
              get reason() {
                return adminHostText('revoked');
              },
              data: payload,
            };
          }
          if (scope === 'userUnits') {
            const userUnitId = pickString(record, 'userUnitId');
            if (!userUnitId)
              return {
                ok: false,
                get reason() {
                  return adminHostText('missingPrimaryKey', { fields: 'userUnitId' });
                },
              };
            const payload = await executeCommand(LOCODE_ADMIN_USER_COMMAND_IDS.deleteUserUnit, {
              userUnitId,
            });
            return {
              ok: true,
              get reason() {
                return adminText('deleted');
              },
              data: payload,
            };
          }
          if (scope === 'userRoles') {
            const userCode = pickString(record, 'userCode');
            const roleCode = pickString(record, 'roleCode');
            if (!userCode || !roleCode)
              return {
                ok: false,
                get reason() {
                  return adminHostText('missingPrimaryKey', { fields: 'userCode / roleCode' });
                },
              };
            const payload = await executeCommand(LOCODE_ADMIN_USER_COMMAND_IDS.deleteUserRole, {
              userCode,
              roleCode,
            });
            return {
              ok: true,
              get reason() {
                return adminText('deleted');
              },
              data: payload,
            };
          }
          const userCode = pickString(record, pageModule.layout.primaryKey);
          if (!userCode)
            return {
              ok: false,
              get reason() {
                return adminHostText('missingPrimaryKey', { fields: 'userCode' });
              },
            };
          await executeCommand(LOCODE_ADMIN_USER_COMMAND_IDS.delete, { topUnit, userCode });
          return {
            ok: true,
            get reason() {
              return adminText('deleted');
            },
          };
        }

        case 'changeUserPassword': {
          if (!topUnit)
            return missingTopUnitResult(request.viewId, request.action, pageModule.hostNamespace);
          const userCode = pickString(record, 'userCode');
          if (!userCode)
            return {
              ok: false,
              get reason() {
                return adminHostText('userCodeMissing');
              },
            };
          const payload = await executeCommand(LOCODE_ADMIN_USER_COMMAND_IDS.changeUserPassword, {
            topUnit,
            ...record,
          });
          return {
            ok: true,
            get reason() {
              return adminHostText('passwordReset');
            },
            data: payload,
          };
        }

        case 'acceptUserApply': {
          if (!topUnit)
            return missingTopUnitResult(request.viewId, request.action, pageModule.hostNamespace);
          const payload = await executeCommand(LOCODE_ADMIN_USER_COMMAND_IDS.acceptApply, {
            topUnit,
            ...record,
          });
          return {
            ok: true,
            get reason() {
              return adminText('accepted');
            },
            data: payload,
          };
        }

        case 'rejectUserApply': {
          if (!topUnit)
            return missingTopUnitResult(request.viewId, request.action, pageModule.hostNamespace);
          const payload = await executeCommand(LOCODE_ADMIN_USER_COMMAND_IDS.rejectApply, {
            topUnit,
            ...record,
          });
          return {
            ok: true,
            get reason() {
              return adminText('rejected2');
            },
            data: payload,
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
