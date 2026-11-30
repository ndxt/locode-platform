import { adminText, adminHostText } from './i18n';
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
import { LOCODE_ADMIN_APPLICATION_COMMAND_IDS } from './application-admin-host';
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
  type AdminListCommandResult,
} from './locode-admin-utils';

export const LOCODE_ADMIN_AUTHORIZATION_COMMAND_IDS = {
  list: 'locode.admin.authorization.list',
  detail: 'locode.admin.authorization.detail',
  create: 'locode.admin.authorization.create',
  update: 'locode.admin.authorization.update',
  delete: 'locode.admin.authorization.delete',
  listRoleUsers: 'locode.admin.authorization.listRoleUsers',
  addRoleUser: 'locode.admin.authorization.addRoleUser',
  removeRoleUser: 'locode.admin.authorization.removeRoleUser',
  listRolePowers: 'locode.admin.authorization.listRolePowers',
  addRolePower: 'locode.admin.authorization.addRolePower',
  removeRolePower: 'locode.admin.authorization.removeRolePower',
  syncRoleApiPowers: 'locode.admin.authorization.syncRoleApiPowers',
  listPermissionTree: 'locode.admin.authorization.listPermissionTree',
} as const;

function supportsAuthorizationAction(context: AdminHostAdapterContext): boolean {
  return (
    context.pageModule.viewId === 'admin.application.authorization' &&
    [
      'list',
      'refresh',
      'detail',
      'create',
      'update',
      'delete',
      'listRoleUsers',
      'addRoleUser',
      'removeRoleUser',
      'listRolePowers',
      'addRolePower',
      'removeRolePower',
      'syncRoleApiPowers',
      'listPermissionTree',
      'listApplicationOptions',
      'listUserOptions',
    ].includes(context.request.action)
  );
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

function getRequestRecord(params: Record<string, unknown> | undefined): Record<string, unknown> {
  const record = params?.record;
  return record && typeof record === 'object' && !Array.isArray(record)
    ? (record as Record<string, unknown>)
    : (params ?? {});
}

function getRoleCode(params: Record<string, unknown> | undefined): string {
  return (
    pickString(getRequestRecord(params), 'roleCode') || pickString(params ?? {}, 'roleCode') || ''
  );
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
          const payload = await executeCommand(LOCODE_ADMIN_AUTHORIZATION_COMMAND_IDS.list, {
            topUnit: params.topUnit,
          });
          const result = normalizeAuthorizationListResult(payload);
          // topUnitRole returns the complete tenant role list and does not accept these filters.
          const roleName = firstQueryString(params.query, ['roleName', 'keyword'])?.toLowerCase();
          const applicationId = firstQueryString(params.query, ['applicationId']);
          result.rows = result.rows.filter((row) => {
            if (
              roleName &&
              !String(row.roleName ?? '')
                .toLowerCase()
                .includes(roleName)
            )
              return false;
            return !applicationId || (row.roleType === 'S' && row.applicationId === applicationId);
          });
          result.rows = result.rows.map(normalizeRoleRow).filter(Boolean) as Record<
            string,
            unknown
          >[];
          result.total = result.rows.length;
          return {
            ok: true,
            data: buildListData(pageModule, request, runtimeContext, result),
          };
        }

        case 'detail': {
          const roleCode = getRoleCode(request.params);
          if (!roleCode)
            return {
              ok: false,
              get reason() {
                return adminHostText('roleCodeMissing');
              },
            };
          const result = await executeCommand(LOCODE_ADMIN_AUTHORIZATION_COMMAND_IDS.detail, {
            roleCode,
            topUnit,
          });
          return { ok: true, data: result };
        }

        case 'create': {
          if (!topUnit)
            return missingTopUnitResult(request.viewId, request.action, pageModule.hostNamespace);
          const body = getRequestRecord(request.params);
          const result = await executeCommand(LOCODE_ADMIN_AUTHORIZATION_COMMAND_IDS.create, {
            topUnit,
            ...body,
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
          const body = getRequestRecord(request.params);
          const result = await executeCommand(LOCODE_ADMIN_AUTHORIZATION_COMMAND_IDS.update, {
            topUnit,
            ...body,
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
          const roleCode = pickString(
            getRequestRecord(request.params),
            pageModule.layout.primaryKey,
          );
          if (!roleCode)
            return {
              ok: false,
              get reason() {
                return adminHostText('missingPrimaryKey', { fields: 'roleCode' });
              },
            };
          const record = getRequestRecord(request.params);
          await executeCommand(LOCODE_ADMIN_AUTHORIZATION_COMMAND_IDS.delete, {
            roleCode,
            roleType: record.roleType,
            expectedGeneration: record.expectedGeneration,
            expectedGenerations: record.expectedGenerations,
          });
          return {
            ok: true,
            get reason() {
              return adminText('deleted');
            },
          };
        }

        case 'listRoleUsers': {
          const roleCode = getRoleCode(request.params);
          if (!roleCode)
            return {
              ok: false,
              get reason() {
                return adminHostText('roleCodeMissing');
              },
            };
          const result = await executeCommand(
            LOCODE_ADMIN_AUTHORIZATION_COMMAND_IDS.listRoleUsers,
            {
              roleCode,
              topUnit,
            },
          );
          return { ok: true, data: result };
        }

        case 'addRoleUser': {
          if (!topUnit)
            return missingTopUnitResult(request.viewId, request.action, pageModule.hostNamespace);
          const record = getRequestRecord(request.params);
          if (!pickString(record, 'roleCode') || !pickString(record, 'userCode')) {
            return {
              ok: false,
              get reason() {
                return adminHostText('roleOrUserCodeMissing');
              },
            };
          }
          const result = await executeCommand(LOCODE_ADMIN_AUTHORIZATION_COMMAND_IDS.addRoleUser, {
            topUnit,
            ...record,
          });
          return {
            ok: true,
            get reason() {
              return adminHostText('added');
            },
            data: result,
          };
        }

        case 'removeRoleUser': {
          const record = getRequestRecord(request.params);
          if (!pickString(record, 'roleCode') || !pickString(record, 'userCode')) {
            return {
              ok: false,
              get reason() {
                return adminHostText('roleOrUserCodeMissing');
              },
            };
          }
          const result = await executeCommand(
            LOCODE_ADMIN_AUTHORIZATION_COMMAND_IDS.removeRoleUser,
            record,
          );
          return {
            ok: true,
            get reason() {
              return adminText('deleted');
            },
            data: result,
          };
        }

        case 'listRolePowers': {
          const roleCode = getRoleCode(request.params);
          if (!roleCode)
            return {
              ok: false,
              get reason() {
                return adminHostText('roleCodeMissing');
              },
            };
          const result = await executeCommand(
            LOCODE_ADMIN_AUTHORIZATION_COMMAND_IDS.listRolePowers,
            {
              roleCode,
              topUnit,
            },
          );
          return { ok: true, data: result };
        }

        case 'addRolePower':
        case 'removeRolePower': {
          const record = getRequestRecord(request.params);
          if (!pickString(record, 'roleCode') || !pickString(record, 'optApiId')) {
            return {
              ok: false,
              get reason() {
                return adminHostText('roleOrPermissionCodeMissing');
              },
            };
          }
          if (!topUnit)
            return missingTopUnitResult(request.viewId, request.action, pageModule.hostNamespace);
          const result = await executeCommand(
            LOCODE_ADMIN_AUTHORIZATION_COMMAND_IDS[request.action],
            {
              ...record,
              topUnit,
            },
          );
          return {
            ok: true,
            get reason() {
              return adminHostText('configured');
            },
            data: result,
          };
        }

        case 'syncRoleApiPowers': {
          const record = getRequestRecord(request.params);
          if (!pickString(record, 'roleCode') || !pickString(record, 'applicationId')) {
            return {
              ok: false,
              get reason() {
                return adminHostText('roleOrApplicationCodeMissing');
              },
            };
          }
          if (!topUnit)
            return missingTopUnitResult(request.viewId, request.action, pageModule.hostNamespace);
          const result = await executeCommand(
            LOCODE_ADMIN_AUTHORIZATION_COMMAND_IDS.syncRoleApiPowers,
            { ...record, topUnit },
          );
          return {
            ok: true,
            get reason() {
              return adminText('synchronized');
            },
            data: result,
          };
        }

        case 'listPermissionTree': {
          if (!topUnit)
            return missingTopUnitResult(request.viewId, request.action, pageModule.hostNamespace);
          const result = await executeCommand(
            LOCODE_ADMIN_AUTHORIZATION_COMMAND_IDS.listPermissionTree,
            {
              topUnit,
            },
          );
          return { ok: true, data: result };
        }

        case 'listApplicationOptions': {
          if (!topUnit)
            return missingTopUnitResult(request.viewId, request.action, pageModule.hostNamespace);
          const result = await executeCommand(LOCODE_ADMIN_APPLICATION_COMMAND_IDS.list, {
            topUnit,
            pageSize: -1,
          });
          return { ok: true, data: result };
        }

        case 'listUserOptions': {
          if (!topUnit)
            return missingTopUnitResult(request.viewId, request.action, pageModule.hostNamespace);
          const result = await executeCommand(LOCODE_ADMIN_USER_COMMAND_IDS.list, {
            topUnit,
            pageSize: -1,
          });
          return { ok: true, data: result };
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
