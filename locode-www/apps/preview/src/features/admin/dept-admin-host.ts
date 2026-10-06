import { adminText, adminHostText } from './i18n';
/**
 * Admin host adapter for `admin.dept.unit` and `admin.dept.user`.
 *
 * Dept unit:
 *   list:          GET  /apis/sys/org/managedUnit
 *   detail:        GET  /apis/sys/org/unit/{unitCode}
 *   listUnitUsers: GET  /apis/sys/org/unitUsers/{topUnit}/{unitCode}
 *   create/update: POST/PUT /apis/sys/org/unit
 *   delete:        DELETE /apis/sys/org/unit/{unitCode}
 *   relation writes: /apis/sys/org/userUnit
 *
 * Dept user:
 *   list:          GET  /apis/sys/org/managedUnitUser
 *   detail:        GET  /apis/sys/user/get/{userCode}
 *   listUserUnits: GET  /apis/sys/org/userUnits/{topUnit}/{userCode}
 *   listUserRoles: GET  /apis/sys/power/userRole/{userCode}
 *   create/update: POST/PUT /apis/sys/user/{...}
 *   delete:        DELETE /apis/sys/user/remove/{topUnit}/{userCode}
 *   relation writes:
 *     /apis/sys/org/userUnit
 *     /apis/sys/power/userRole
 */

import type {
  AdminHostAdapter,
  AdminHostAdapterContext,
  AdminHostInvokeResult,
} from '@shenbi/editor-plugin-admin';
import { LOCODE_ADMIN_UNIT_COMMAND_IDS } from './unit-admin-host';
import { LOCODE_ADMIN_USER_COMMAND_IDS } from './user-admin-host';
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

export const LOCODE_ADMIN_DEPT_UNIT_COMMAND_IDS = {
  list: 'locode.admin.deptUnit.list',
  detail: 'locode.admin.deptUnit.detail',
  listUnitUsers: 'locode.admin.deptUnit.listUnitUsers',
  create: 'locode.admin.deptUnit.create',
  update: 'locode.admin.deptUnit.update',
  delete: 'locode.admin.deptUnit.delete',
  addUnitUser: 'locode.admin.deptUnit.addUnitUser',
  updateUnitUser: 'locode.admin.deptUnit.updateUnitUser',
  deleteUnitUser: 'locode.admin.deptUnit.deleteUnitUser',
} as const;

export const LOCODE_ADMIN_DEPT_USER_COMMAND_IDS = {
  list: 'locode.admin.deptUser.list',
  detail: 'locode.admin.deptUser.detail',
  listUserUnits: 'locode.admin.deptUser.listUserUnits',
  listUserRoles: 'locode.admin.deptUser.listUserRoles',
  create: 'locode.admin.deptUser.create',
  update: 'locode.admin.deptUser.update',
  delete: 'locode.admin.deptUser.delete',
  addUserUnit: 'locode.admin.deptUser.addUserUnit',
  updateUserUnit: 'locode.admin.deptUser.updateUserUnit',
  deleteUserUnit: 'locode.admin.deptUser.deleteUserUnit',
  addUserRole: 'locode.admin.deptUser.addUserRole',
  updateUserRole: 'locode.admin.deptUser.updateUserRole',
  deleteUserRole: 'locode.admin.deptUser.deleteUserRole',
} as const;

function supportsDeptUnitAction(context: AdminHostAdapterContext): boolean {
  return (
    context.pageModule.viewId === 'admin.dept.unit' &&
    [
      'list',
      'refresh',
      'detail',
      'listUnitOptions',
      'listUserOptions',
      'create',
      'update',
      'delete',
    ].includes(context.request.action)
  );
}

function supportsDeptUserAction(context: AdminHostAdapterContext): boolean {
  return (
    context.pageModule.viewId === 'admin.dept.user' &&
    [
      'list',
      'refresh',
      'detail',
      'listUnitOptions',
      'listUserOptions',
      'create',
      'update',
      'delete',
    ].includes(context.request.action)
  );
}

function normalizeListResult(payload: unknown): AdminListCommandResult {
  return defaultListNormalizer(payload);
}

function asRecord(payload: unknown): Record<string, unknown> {
  return payload && typeof payload === 'object' && !Array.isArray(payload)
    ? (payload as Record<string, unknown>)
    : {};
}

function resolveCode(record: Record<string, unknown>, keys: string[]): string {
  for (const key of keys) {
    const value = pickString(record, key);
    if (value) return value;
  }
  return '';
}

function resolveUnitCode(record: Record<string, unknown>): string {
  return resolveCode(record, ['unitCode', 'unitId', 'code', 'id', 'value']);
}

function resolveUserCode(record: Record<string, unknown>): string {
  return resolveCode(record, ['userCode', 'userId', 'code', 'id', 'value']);
}

function buildDeptUnitListQuery(input: AdminListCommandParams): Record<string, unknown> {
  const query: Record<string, unknown> = { topUnit: input.topUnit };
  const keyword = firstQueryString(input.query, ['keyword', 'unitName']);
  const unitCode = firstQueryString(input.query, ['unitCode']);
  if (keyword) query['(like)unitName_lk'] = keyword;
  if (unitCode) query['(like)unitCode_lk'] = unitCode;
  if (input.page?.pageNo) query.pageNo = input.page.pageNo;
  if (input.page?.pageSize) query.pageSize = input.page.pageSize;
  return query;
}

function buildDeptUnitUsersQuery(
  input: AdminListCommandParams,
  record: Record<string, unknown>,
): Record<string, unknown> {
  const unitCode = resolveUnitCode(record);
  const userName = firstQueryString(input.query, ['userName', 'keyword']);
  return {
    topUnit: input.topUnit,
    unitCode,
    ...(userName ? { '(like)userName_lk': userName } : {}),
    ...(input.page?.pageNo ? { pageNo: input.page.pageNo } : {}),
    ...(input.page?.pageSize ? { pageSize: input.page.pageSize } : {}),
  };
}

function buildDeptUserListQuery(input: AdminListCommandParams): Record<string, unknown> {
  const query: Record<string, unknown> = { topUnit: input.topUnit };
  const keyword = firstQueryString(input.query, ['keyword', 'userName']);
  const loginName = firstQueryString(input.query, ['loginName']);
  const phoneNumber = firstQueryString(input.query, ['phoneNumber']);
  if (keyword) query['(like)userName_lk'] = keyword;
  if (loginName) query['(like)loginName_lk'] = loginName;
  if (phoneNumber) query['(like)phoneNumber_lk'] = phoneNumber;
  if (input.page?.pageNo) query.pageNo = input.page.pageNo;
  if (input.page?.pageSize) query.pageSize = input.page.pageSize;
  return query;
}

function buildDeptUserUnitsQuery(input: {
  topUnit: string;
  userCode: string;
}): Record<string, unknown> {
  return {
    topUnit: input.topUnit,
    userCode: input.userCode,
  };
}

function buildDeptUserRolesQuery(input: {
  topUnit: string;
  userCode: string;
}): Record<string, unknown> {
  return {
    topUnit: input.topUnit,
    userCode: input.userCode,
  };
}

function getScope(request: { params?: Record<string, unknown> | undefined }): string {
  return pickString(asRecord(request.params), 'scope') ?? '';
}

function getPayloadRecord(request: {
  params?: Record<string, unknown> | undefined;
}): Record<string, unknown> {
  const params = asRecord(request.params);
  return params.record && typeof params.record === 'object' && !Array.isArray(params.record)
    ? (params.record as Record<string, unknown>)
    : params;
}

export function createLocodeDeptUnitAdminHostAdapter({
  executeCommand,
}: {
  executeCommand: AdminCommandExecutor;
}): AdminHostAdapter {
  return createLocodeAdminHostAdapter({
    id: 'locode.admin.deptUnit-host',
    order: 3,
    supports: supportsDeptUnitAction,
    async invoke({ request, pageModule, runtimeContext }): Promise<AdminHostInvokeResult> {
      const topUnit = runtimeContext.topUnit as string | undefined;
      const scope = getScope(request);
      const record = getPayloadRecord(request);

      switch (request.action) {
        case 'list':
        case 'refresh': {
          if (scope === 'unitUsers') {
            const params = buildListParams(topUnit, request);
            if (!params)
              return missingTopUnitResult(request.viewId, request.action, pageModule.hostNamespace);
            const unitCode = resolveUnitCode(record);
            if (!unitCode)
              return {
                ok: false,
                get reason() {
                  return adminHostText('unitCodeMissing');
                },
              };
            const payload = await executeCommand(
              LOCODE_ADMIN_DEPT_UNIT_COMMAND_IDS.listUnitUsers,
              buildDeptUnitUsersQuery(params, record),
            );
            const result = normalizeListResult(payload);
            return {
              ok: true,
              data: buildListData(pageModule, request, runtimeContext, result),
            };
          }

          const params = buildListParams(topUnit, request);
          if (!params)
            return missingTopUnitResult(request.viewId, request.action, pageModule.hostNamespace);
          const payload = await executeCommand(
            LOCODE_ADMIN_DEPT_UNIT_COMMAND_IDS.list,
            buildDeptUnitListQuery(params),
          );
          const result = normalizeListResult(payload);
          return {
            ok: true,
            data: buildListData(pageModule, request, runtimeContext, result),
          };
        }

        case 'detail': {
          if (!topUnit)
            return missingTopUnitResult(request.viewId, request.action, pageModule.hostNamespace);
          const unitCode = resolveUnitCode(record);
          if (!unitCode)
            return {
              ok: false,
              get reason() {
                return adminHostText('unitCodeMissing');
              },
            };
          const payload = await executeCommand(LOCODE_ADMIN_DEPT_UNIT_COMMAND_IDS.detail, {
            topUnit,
            unitCode,
          });
          return {
            ok: true,
            get reason() {
              return adminHostText('unitDetailsLoaded');
            },
            data: payload,
          };
        }

        case 'listUserOptions': {
          if (!topUnit)
            return missingTopUnitResult(request.viewId, request.action, pageModule.hostNamespace);
          const payload = await executeCommand(LOCODE_ADMIN_USER_COMMAND_IDS.list, {
            topUnit,
            pageSize: -1,
          });
          return { ok: true, data: payload };
        }

        case 'listUnitOptions': {
          if (!topUnit)
            return missingTopUnitResult(request.viewId, request.action, pageModule.hostNamespace);
          const payload = await executeCommand(LOCODE_ADMIN_UNIT_COMMAND_IDS.listUnitOptions, {
            topUnit,
            pageSize: -1,
          });
          return { ok: true, data: payload };
        }

        case 'create':
        case 'update': {
          if (scope === 'unitUsers') {
            if (!topUnit)
              return missingTopUnitResult(request.viewId, request.action, pageModule.hostNamespace);
            const payload = await executeCommand(
              request.action === 'create'
                ? LOCODE_ADMIN_DEPT_UNIT_COMMAND_IDS.addUnitUser
                : LOCODE_ADMIN_DEPT_UNIT_COMMAND_IDS.updateUnitUser,
              {
                topUnit,
                ...record,
              },
            );
            return {
              ok: true,
              reason:
                request.action === 'create' ? adminHostText('created') : adminHostText('updated'),
              data: payload,
            };
          }

          if (!topUnit)
            return missingTopUnitResult(request.viewId, request.action, pageModule.hostNamespace);
          const payload = await executeCommand(
            request.action === 'create'
              ? LOCODE_ADMIN_DEPT_UNIT_COMMAND_IDS.create
              : LOCODE_ADMIN_DEPT_UNIT_COMMAND_IDS.update,
            {
              topUnit,
              ...record,
            },
          );
          return {
            ok: true,
            reason:
              request.action === 'create' ? adminHostText('created') : adminHostText('updated'),
            data: payload,
          };
        }

        case 'delete': {
          if (scope === 'unitUsers') {
            const userUnitId = pickString(record, 'userUnitId');
            if (!userUnitId)
              return {
                ok: false,
                get reason() {
                  return adminHostText('missingPrimaryKey', { fields: 'userUnitId' });
                },
              };
            const payload = await executeCommand(
              LOCODE_ADMIN_DEPT_UNIT_COMMAND_IDS.deleteUnitUser,
              {
                userUnitId,
              },
            );
            return {
              ok: true,
              get reason() {
                return adminText('deleted');
              },
              data: payload,
            };
          }

          const unitCode = pickString(record, 'unitCode');
          if (!unitCode)
            return {
              ok: false,
              get reason() {
                return adminHostText('missingPrimaryKey', { fields: 'unitCode' });
              },
            };
          const payload = await executeCommand(LOCODE_ADMIN_DEPT_UNIT_COMMAND_IDS.delete, {
            unitCode,
          });
          return {
            ok: true,
            get reason() {
              return adminText('deleted');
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

export function createLocodeDeptUserAdminHostAdapter({
  executeCommand,
}: {
  executeCommand: AdminCommandExecutor;
}): AdminHostAdapter {
  return createLocodeAdminHostAdapter({
    id: 'locode.admin.deptUser-host',
    order: 3,
    supports: supportsDeptUserAction,
    async invoke({ request, pageModule, runtimeContext }): Promise<AdminHostInvokeResult> {
      const topUnit = runtimeContext.topUnit as string | undefined;
      const scope = getScope(request);
      const record = getPayloadRecord(request);

      switch (request.action) {
        case 'list':
        case 'refresh': {
          if (scope === 'userUnits') {
            if (!topUnit)
              return missingTopUnitResult(request.viewId, request.action, pageModule.hostNamespace);
            const userCode = resolveUserCode(record);
            if (!userCode)
              return {
                ok: false,
                get reason() {
                  return adminHostText('userCodeMissing');
                },
              };
            const payload = await executeCommand(
              LOCODE_ADMIN_DEPT_USER_COMMAND_IDS.listUserUnits,
              buildDeptUserUnitsQuery({ topUnit, userCode }),
            );
            const result = normalizeListResult(payload);
            return {
              ok: true,
              data: buildListData(pageModule, request, runtimeContext, result),
            };
          }

          if (scope === 'userRoles') {
            if (!topUnit)
              return missingTopUnitResult(request.viewId, request.action, pageModule.hostNamespace);
            const userCode = resolveUserCode(record);
            if (!userCode)
              return {
                ok: false,
                get reason() {
                  return adminHostText('userCodeMissing');
                },
              };
            const payload = await executeCommand(
              LOCODE_ADMIN_DEPT_USER_COMMAND_IDS.listUserRoles,
              buildDeptUserRolesQuery({ topUnit, userCode }),
            );
            const result = normalizeListResult(payload);
            return {
              ok: true,
              data: buildListData(pageModule, request, runtimeContext, result),
            };
          }

          const params = buildListParams(topUnit, request);
          if (!params)
            return missingTopUnitResult(request.viewId, request.action, pageModule.hostNamespace);
          const payload = await executeCommand(
            LOCODE_ADMIN_DEPT_USER_COMMAND_IDS.list,
            buildDeptUserListQuery(params),
          );
          const result = normalizeListResult(payload);
          return {
            ok: true,
            data: buildListData(pageModule, request, runtimeContext, result),
          };
        }

        case 'detail': {
          if (!topUnit)
            return missingTopUnitResult(request.viewId, request.action, pageModule.hostNamespace);
          const userCode = resolveUserCode(record);
          if (!userCode)
            return {
              ok: false,
              get reason() {
                return adminHostText('userCodeMissing');
              },
            };
          const payload = await executeCommand(LOCODE_ADMIN_USER_COMMAND_IDS.detail, {
            topUnit,
            userCode,
          });
          return {
            ok: true,
            get reason() {
              return adminHostText('userDetailsLoaded');
            },
            data: payload,
          };
        }

        case 'listUnitOptions': {
          if (!topUnit)
            return missingTopUnitResult(request.viewId, request.action, pageModule.hostNamespace);
          const payload = await executeCommand(LOCODE_ADMIN_UNIT_COMMAND_IDS.listUnitOptions, {
            topUnit,
            pageSize: -1,
          });
          return { ok: true, data: payload };
        }

        case 'listUserOptions': {
          if (!topUnit)
            return missingTopUnitResult(request.viewId, request.action, pageModule.hostNamespace);
          const payload = await executeCommand(LOCODE_ADMIN_USER_COMMAND_IDS.list, {
            topUnit,
            pageSize: -1,
          });
          return { ok: true, data: payload };
        }

        case 'create':
        case 'update': {
          if (scope === 'userUnits') {
            if (!topUnit)
              return missingTopUnitResult(request.viewId, request.action, pageModule.hostNamespace);
            const payload = await executeCommand(
              request.action === 'create'
                ? LOCODE_ADMIN_DEPT_USER_COMMAND_IDS.addUserUnit
                : LOCODE_ADMIN_DEPT_USER_COMMAND_IDS.updateUserUnit,
              {
                topUnit,
                ...record,
              },
            );
            return {
              ok: true,
              reason:
                request.action === 'create' ? adminHostText('created') : adminHostText('updated'),
              data: payload,
            };
          }

          if (scope === 'userRoles') {
            if (!topUnit)
              return missingTopUnitResult(request.viewId, request.action, pageModule.hostNamespace);
            const payload = await executeCommand(
              request.action === 'create'
                ? LOCODE_ADMIN_DEPT_USER_COMMAND_IDS.addUserRole
                : LOCODE_ADMIN_DEPT_USER_COMMAND_IDS.updateUserRole,
              {
                topUnit,
                ...record,
              },
            );
            return {
              ok: true,
              reason:
                request.action === 'create' ? adminHostText('created') : adminHostText('updated'),
              data: payload,
            };
          }

          if (!topUnit)
            return missingTopUnitResult(request.viewId, request.action, pageModule.hostNamespace);
          const payload = await executeCommand(
            request.action === 'create'
              ? LOCODE_ADMIN_DEPT_USER_COMMAND_IDS.create
              : LOCODE_ADMIN_DEPT_USER_COMMAND_IDS.update,
            {
              topUnit,
              ...record,
            },
          );
          return {
            ok: true,
            reason:
              request.action === 'create' ? adminHostText('created') : adminHostText('updated'),
            data: payload,
          };
        }

        case 'delete': {
          if (scope === 'userUnits') {
            const userUnitId = pickString(record, 'userUnitId');
            if (!userUnitId)
              return {
                ok: false,
                get reason() {
                  return adminHostText('missingPrimaryKey', { fields: 'userUnitId' });
                },
              };
            const payload = await executeCommand(
              LOCODE_ADMIN_DEPT_USER_COMMAND_IDS.deleteUserUnit,
              {
                userUnitId,
              },
            );
            return {
              ok: true,
              get reason() {
                return adminText('deleted');
              },
              data: payload,
            };
          }

          if (scope === 'userRoles') {
            const userCode = resolveUserCode(record);
            const roleCode = pickString(record, 'roleCode');
            if (!userCode || !roleCode) {
              return {
                ok: false,
                get reason() {
                  return adminHostText('missingPrimaryKey', { fields: 'userCode / roleCode' });
                },
              };
            }
            const payload = await executeCommand(
              LOCODE_ADMIN_DEPT_USER_COMMAND_IDS.deleteUserRole,
              {
                userCode,
                roleCode,
              },
            );
            return {
              ok: true,
              get reason() {
                return adminText('deleted');
              },
              data: payload,
            };
          }

          const userCode = resolveUserCode(record);
          if (!userCode)
            return {
              ok: false,
              get reason() {
                return adminHostText('missingPrimaryKey', { fields: 'userCode' });
              },
            };
          const payload = await executeCommand(LOCODE_ADMIN_DEPT_USER_COMMAND_IDS.delete, {
            topUnit,
            userCode,
          });
          return {
            ok: true,
            get reason() {
              return adminText('deleted');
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
