import { adminText, adminHostText } from './i18n';
/**
 * Admin host adapter for `admin.system.unit` (机构维护).
 *
 * Endpoints:
 *   list:    GET  /apis/sys/org/list/unit  → { objList, pageDesc }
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

export const LOCODE_ADMIN_UNIT_COMMAND_IDS = {
  list: 'locode.admin.unit.list',
  detail: 'locode.admin.unit.detail',
  listUnitOptions: 'locode.admin.unit.listUnitOptions',
  listUnitUsers: 'locode.admin.unit.listUnitUsers',
  create: 'locode.admin.unit.create',
  update: 'locode.admin.unit.update',
  delete: 'locode.admin.unit.delete',
  addUnitUser: 'locode.admin.unit.addUnitUser',
  updateUnitUser: 'locode.admin.unit.updateUnitUser',
  deleteUnitUser: 'locode.admin.unit.deleteUnitUser',
  listPendingUsers: 'locode.admin.unit.listPendingUsers',
  inviteUser: 'locode.admin.unit.inviteUser',
  cancelInvite: 'locode.admin.unit.cancelInvite',
  listLdapDirectories: 'locode.admin.unit.listLdapDirectories',
  createLdapDirectory: 'locode.admin.unit.createLdapDirectory',
  updateLdapDirectory: 'locode.admin.unit.updateLdapDirectory',
  deleteLdapDirectory: 'locode.admin.unit.deleteLdapDirectory',
  syncLdapDirectory: 'locode.admin.unit.syncLdapDirectory',
} as const;

function supportsUnitAction(context: AdminHostAdapterContext): boolean {
  return (
    context.pageModule.viewId === 'admin.system.unit' &&
    [
      'list',
      'refresh',
      'detail',
      'listUnitOptions',
      'listUserOptions',
      'create',
      'update',
      'delete',
      'listLdapDirectories',
      'createLdapDirectory',
      'updateLdapDirectory',
      'deleteLdapDirectory',
      'syncLdapDirectory',
    ].includes(context.request.action)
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

function buildUnitUsersQuery(
  input: AdminListCommandParams,
  record: Record<string, unknown>,
): Record<string, unknown> {
  const unitCode = pickString(record, 'unitCode') ?? '';
  const userName = firstQueryString(input.query, ['userName', 'keyword']);
  return {
    topUnit: input.topUnit,
    unitCode,
    ...(userName ? { '(like)userName_lk': userName } : {}),
    ...(input.page?.pageNo ? { pageNo: input.page.pageNo } : {}),
    ...(input.page?.pageSize ? { pageSize: input.page.pageSize } : {}),
  };
}

function buildPendingUsersQuery(input: AdminListCommandParams): Record<string, unknown> {
  const userName = firstQueryString(input.query, ['userName', 'keyword']);
  const unitCode = firstQueryString(input.query, ['unitCode']);
  return {
    topUnit: input.topUnit,
    applyType: 'T',
    applyStates: ['A', 'R'],
    ...(unitCode ? { unitCode } : {}),
    ...(userName ? { '(like)userName_lk': userName } : {}),
    ...(input.page?.pageNo ? { pageNo: input.page.pageNo } : {}),
    ...(input.page?.pageSize ? { pageSize: input.page.pageSize } : {}),
  };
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
      const scope = getScope(request);
      const record = getPayloadRecord(request);

      switch (request.action) {
        case 'list':
        case 'refresh': {
          if (scope === 'unitUsers') {
            const params = buildListParams(topUnit, request);
            if (!params)
              return missingTopUnitResult(request.viewId, request.action, pageModule.hostNamespace);
            const unitCode = pickString(record, 'unitCode');
            if (!unitCode)
              return {
                ok: false,
                get reason() {
                  return adminHostText('unitCodeMissing');
                },
              };
            const payload = await executeCommand(
              LOCODE_ADMIN_UNIT_COMMAND_IDS.listUnitUsers,
              buildUnitUsersQuery(params, record),
            );
            const result = normalizeUnitListResult(payload);
            return {
              ok: true,
              data: buildListData(pageModule, request, runtimeContext, result),
            };
          }

          if (scope === 'pendingUsers') {
            const params = buildListParams(topUnit, request);
            if (!params)
              return missingTopUnitResult(request.viewId, request.action, pageModule.hostNamespace);
            const payload = await executeCommand(
              LOCODE_ADMIN_UNIT_COMMAND_IDS.listPendingUsers,
              buildPendingUsersQuery(params),
            );
            const result = normalizeUnitListResult(payload);
            return {
              ok: true,
              data: buildListData(pageModule, request, runtimeContext, result),
            };
          }

          const params = buildListParams(topUnit, request);
          if (!params)
            return missingTopUnitResult(request.viewId, request.action, pageModule.hostNamespace);
          const payload = await executeCommand(
            LOCODE_ADMIN_UNIT_COMMAND_IDS.list,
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

        case 'detail': {
          if (!topUnit)
            return missingTopUnitResult(request.viewId, request.action, pageModule.hostNamespace);
          const unitCode = pickString(record, 'unitCode');
          if (!unitCode)
            return {
              ok: false,
              get reason() {
                return adminHostText('missingPrimaryKey', { fields: 'unitCode' });
              },
            };
          const payload = await executeCommand(LOCODE_ADMIN_UNIT_COMMAND_IDS.detail, {
            topUnit,
            unitCode,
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

        case 'listLdapDirectories': {
          if (!topUnit)
            return missingTopUnitResult(request.viewId, request.action, pageModule.hostNamespace);
          const payload = await executeCommand(LOCODE_ADMIN_UNIT_COMMAND_IDS.listLdapDirectories, {
            topUnit,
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
          if (scope === 'unitUsers') {
            const payload = await executeCommand(LOCODE_ADMIN_UNIT_COMMAND_IDS.addUnitUser, {
              topUnit,
              ...record,
            });
            return {
              ok: true,
              get reason() {
                return adminHostText('created');
              },
              data: payload,
            };
          }
          if (scope === 'pendingUsers') {
            const payload = await executeCommand(LOCODE_ADMIN_UNIT_COMMAND_IDS.inviteUser, {
              topUnit,
              ...record,
            });
            return {
              ok: true,
              get reason() {
                return adminHostText('invited');
              },
              data: payload,
            };
          }
          const payload = await executeCommand(LOCODE_ADMIN_UNIT_COMMAND_IDS.create, {
            topUnit,
            ...record,
          });
          return {
            ok: true,
            get reason() {
              return adminHostText('created');
            },
            data: payload,
          };
        }

        case 'createLdapDirectory': {
          if (!topUnit)
            return missingTopUnitResult(request.viewId, request.action, pageModule.hostNamespace);
          const payload = await executeCommand(LOCODE_ADMIN_UNIT_COMMAND_IDS.createLdapDirectory, {
            topUnit,
            ...record,
          });
          return {
            ok: true,
            get reason() {
              return adminText('saved');
            },
            data: payload,
          };
        }

        case 'update': {
          if (!topUnit)
            return missingTopUnitResult(request.viewId, request.action, pageModule.hostNamespace);
          if (scope === 'unitUsers') {
            const payload = await executeCommand(LOCODE_ADMIN_UNIT_COMMAND_IDS.updateUnitUser, {
              topUnit,
              ...record,
            });
            return {
              ok: true,
              get reason() {
                return adminHostText('updated');
              },
              data: payload,
            };
          }
          const payload = await executeCommand(LOCODE_ADMIN_UNIT_COMMAND_IDS.update, {
            topUnit,
            ...record,
          });
          return {
            ok: true,
            get reason() {
              return adminHostText('updated');
            },
            data: payload,
          };
        }

        case 'updateLdapDirectory': {
          if (!topUnit)
            return missingTopUnitResult(request.viewId, request.action, pageModule.hostNamespace);
          const payload = await executeCommand(LOCODE_ADMIN_UNIT_COMMAND_IDS.updateLdapDirectory, {
            topUnit,
            ...record,
          });
          return {
            ok: true,
            get reason() {
              return adminText('saved');
            },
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
            const payload = await executeCommand(LOCODE_ADMIN_UNIT_COMMAND_IDS.deleteUnitUser, {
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
          if (scope === 'pendingUsers') {
            const userCode = pickString(record, 'userCode');
            if (!userCode)
              return {
                ok: false,
                get reason() {
                  return adminHostText('missingPrimaryKey', { fields: 'userCode' });
                },
              };
            const payload = await executeCommand(LOCODE_ADMIN_UNIT_COMMAND_IDS.cancelInvite, {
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
          const unitCode = pickString(record, pageModule.layout.primaryKey);
          if (!unitCode)
            return {
              ok: false,
              get reason() {
                return adminHostText('missingPrimaryKey', { fields: 'unitCode' });
              },
            };
          await executeCommand(LOCODE_ADMIN_UNIT_COMMAND_IDS.delete, { unitCode });
          return {
            ok: true,
            get reason() {
              return adminText('deleted');
            },
          };
        }

        case 'deleteLdapDirectory': {
          const directoryId = pickString(record, 'directoryId') || pickString(record, 'id');
          if (!directoryId)
            return {
              ok: false,
              get reason() {
                return adminHostText('missingPrimaryKey', { fields: 'directoryId' });
              },
            };
          const payload = await executeCommand(LOCODE_ADMIN_UNIT_COMMAND_IDS.deleteLdapDirectory, {
            directoryId,
          });
          return {
            ok: true,
            get reason() {
              return adminText('deleted');
            },
            data: payload,
          };
        }

        case 'syncLdapDirectory': {
          const directoryId = pickString(record, 'directoryId') || pickString(record, 'id');
          if (!directoryId)
            return {
              ok: false,
              get reason() {
                return adminHostText('missingPrimaryKey', { fields: 'directoryId' });
              },
            };
          const payload = await executeCommand(LOCODE_ADMIN_UNIT_COMMAND_IDS.syncLdapDirectory, {
            id: directoryId,
          });
          return {
            ok: true,
            get reason() {
              return adminText('synchronized');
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
