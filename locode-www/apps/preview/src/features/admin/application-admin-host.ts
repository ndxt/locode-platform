import { adminText, adminHostText } from './i18n';
/**
 * Admin host adapter for `admin.myApplications` (我的应用).
 *
 * Endpoints:
 *   list:             GET    /apis/app/info
 *   create:           POST   /apis/app/info
 *   set:              PUT    /apis/app/info
 *   remove:           DELETE /apis/app/info/{applicationId}
 *   deletePreview:    GET    /apis/app/info/{applicationId}/statistics
 *   detail:           GET    /apis/app/info/detail/{applicationId} + /apis/app/info/manager/{applicationId}
 *   changeManager:    PUT    /apis/app/info/chgPM/{applicationId}
 *   listServices:     GET    /apis/app/info/resources/services/{applicationId}
 *   listDictionaries: GET    /apis/app/info/resources/dictionaries/{applicationId}
 *   listRules:        GET    /apis/app/info/resources/checkRules/{applicationId}
 *   listFormulas:     GET    /apis/app/info/resources/roleFormulas/{applicationId}
 *   createLocalDatabase:
 *                    POST   /apis/res/service/createH2/{applicationId}
 *   addDispense:      POST   /apis/app/info/resources
 *   removeDispense:   DELETE /apis/app/info/resources/{applicationId}/{resourceId}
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

export const LOCODE_ADMIN_APPLICATION_COMMAND_IDS = {
  list: 'locode.admin.application.list',
  create: 'locode.admin.application.create',
  set: 'locode.admin.application.set',
  remove: 'locode.admin.application.remove',
  deletePreview: 'locode.admin.application.deletePreview',
  detail: 'locode.admin.application.detail',
  preview: 'locode.admin.application.preview',
  openIde: 'locode.admin.application.openIde',
  openDocuments: 'locode.admin.application.openDocuments',
  changeManager: 'locode.admin.application.changeManager',
  createLocalDatabase: 'locode.admin.application.createLocalDatabase',
  listServices: 'locode.admin.application.listServices',
  resourceState: 'locode.admin.application.resourceState',
  listDictionaries: 'locode.admin.application.listDictionaries',
  listRules: 'locode.admin.application.listRules',
  listFormulas: 'locode.admin.application.listFormulas',
  listResourceOptions: 'locode.admin.application.listResourceOptions',
  listDictionaryOptions: 'locode.admin.application.listDictionaryOptions',
  uploadLogo: 'locode.admin.application.uploadLogo',
  addDispense: 'locode.admin.application.addDispense',
  removeDispense: 'locode.admin.application.removeDispense',
} as const;

function supportsApplicationAction(context: AdminHostAdapterContext): boolean {
  return (
    context.pageModule.viewId === 'admin.myApplications' &&
    [
      'list',
      'refresh',
      'create',
      'detail',
      'deletePreview',
      'delete',
      'preview',
      'openIde',
      'openDocuments',
      'changeManager',
      'createLocalDatabase',
      'listServices',
      'resourceState',
      'listDictionaries',
      'listUserOptions',
      'listResourceOptions',
      'listDictionaryOptions',
      'uploadLogo',
      'addDispense',
      'removeDispense',
    ].includes(context.request.action)
  );
}

function buildListQuery(input: AdminListCommandParams): Record<string, unknown> {
  const appName = firstQueryString(input.query, ['appName', 'keyword']);
  // "我参与的"复选框透传；缺省（旧插件/其它调用方）保持 true 兼容原行为
  const involved = firstQueryString(input.query, ['involved']) !== 'false';
  return {
    topUnit: input.topUnit,
    involved,
    ...(appName ? { '(like)appName_lk': appName } : {}),
    ...(input.page?.pageNo ? { pageNo: input.page.pageNo } : {}),
    ...(input.page?.pageSize ? { pageSize: input.page.pageSize } : {}),
  };
}

export function normalizeApplicationListResult(payload: unknown): AdminListCommandResult {
  const result = defaultListNormalizer(payload);
  result.rows = result.rows.map((row) => {
    const applicationId = pickString(row, 'applicationId') ?? '';
    return { ...row, id: applicationId, key: applicationId };
  });
  return result;
}

function getRequestRecord(params: Record<string, unknown> | undefined): Record<string, unknown> {
  const record = params?.record;
  return record && typeof record === 'object' && !Array.isArray(record)
    ? (record as Record<string, unknown>)
    : (params ?? {});
}

function getApplicationId(params: Record<string, unknown> | undefined): string {
  return (
    pickString(getRequestRecord(params), 'applicationId') ??
    pickString(params ?? {}, 'applicationId') ??
    ''
  );
}

export function createLocodeApplicationAdminHostAdapter({
  executeCommand,
}: {
  executeCommand: AdminCommandExecutor;
}): AdminHostAdapter {
  return createLocodeAdminHostAdapter({
    id: 'locode.admin.application-host',
    order: 2,
    supports: supportsApplicationAction,
    async invoke({ request, pageModule, runtimeContext }): Promise<AdminHostInvokeResult> {
      const topUnit = runtimeContext.topUnit as string | undefined;

      switch (request.action) {
        case 'list':
        case 'refresh': {
          const params = buildListParams(topUnit, request);
          if (!params)
            return missingTopUnitResult(request.viewId, request.action, pageModule.hostNamespace);
          const payload = await executeCommand(
            LOCODE_ADMIN_APPLICATION_COMMAND_IDS.list,
            buildListQuery(params),
          );
          const result = normalizeApplicationListResult(payload);
          return {
            ok: true,
            data: buildListData(pageModule, request, runtimeContext, result),
          };
        }

        case 'create': {
          if (!topUnit)
            return missingTopUnitResult(request.viewId, request.action, pageModule.hostNamespace);
          const record = getRequestRecord(request.params);
          const result = await executeCommand(LOCODE_ADMIN_APPLICATION_COMMAND_IDS.create, {
            ...record,
            topUnit,
          });
          return {
            ok: true,
            get reason() {
              return adminHostText('applicationCreated');
            },
            data: result,
          };
        }

        case 'detail': {
          const applicationId = getApplicationId(request.params);
          if (!applicationId)
            return {
              ok: false,
              get reason() {
                return adminText('applicationIdIsMissing');
              },
            };
          const result = await executeCommand(LOCODE_ADMIN_APPLICATION_COMMAND_IDS.detail, {
            applicationId,
          });
          return { ok: true, data: result };
        }

        case 'deletePreview': {
          const applicationId = getApplicationId(request.params);
          if (!applicationId)
            return {
              ok: false,
              get reason() {
                return adminText('applicationIdIsMissing');
              },
            };
          const result = await executeCommand(LOCODE_ADMIN_APPLICATION_COMMAND_IDS.deletePreview, {
            applicationId,
          });
          return { ok: true, data: result };
        }

        case 'delete': {
          const record = getRequestRecord(request.params);
          const applicationId = pickString(record, 'applicationId');
          const confirmApplicationId = pickString(record, 'confirmApplicationId');
          const confirmAppName = pickString(record, 'confirmAppName');
          if (!applicationId || !confirmApplicationId || !confirmAppName) {
            return {
              ok: false,
              get reason() {
                return adminHostText('applicationDeleteConfirmationMissing');
              },
            };
          }
          const result = await executeCommand(LOCODE_ADMIN_APPLICATION_COMMAND_IDS.remove, {
            applicationId,
            confirmApplicationId,
            confirmAppName,
          });
          return {
            ok: true,
            get reason() {
              return adminHostText('applicationDeleted');
            },
            data: result,
          };
        }

        case 'preview':
        case 'openIde':
        case 'openDocuments': {
          const applicationId = getApplicationId(request.params);
          if (!applicationId)
            return {
              ok: false,
              get reason() {
                return adminText('applicationIdIsMissing');
              },
            };
          const result = await executeCommand(
            LOCODE_ADMIN_APPLICATION_COMMAND_IDS[request.action],
            {
              applicationId,
              topUnit: pickString(getRequestRecord(request.params), 'topUnit') || topUnit,
            },
          );
          return { ok: true, data: result };
        }

        case 'changeManager': {
          const record = getRequestRecord(request.params);
          const applicationId = pickString(record, 'applicationId');
          const newManagerId = pickString(record, 'newManagerId');
          if (!applicationId || !newManagerId) {
            return {
              ok: false,
              get reason() {
                return adminHostText('applicationIdOrManagerMissing');
              },
            };
          }
          const result = await executeCommand(LOCODE_ADMIN_APPLICATION_COMMAND_IDS.changeManager, {
            applicationId,
            newManagerId,
          });
          return {
            ok: true,
            get reason() {
              return adminHostText('replaced');
            },
            data: result,
          };
        }

        case 'createLocalDatabase': {
          if (!topUnit)
            return missingTopUnitResult(request.viewId, request.action, pageModule.hostNamespace);
          const record = getRequestRecord(request.params);
          const applicationId = getApplicationId(request.params);
          if (!applicationId)
            return {
              ok: false,
              get reason() {
                return adminText('applicationIdIsMissing');
              },
            };
          const created = await executeCommand(
            LOCODE_ADMIN_APPLICATION_COMMAND_IDS.createLocalDatabase,
            {
              ...record,
              applicationId,
              topUnit,
            },
          );
          return {
            ok: true,
            get reason() {
              return adminHostText('applicationDatabaseCreated');
            },
            data: created,
          };
        }

        case 'listServices':
        case 'resourceState':
        case 'listDictionaries': {
          const applicationId = getApplicationId(request.params);
          if (!applicationId)
            return {
              ok: false,
              get reason() {
                return adminText('applicationIdIsMissing');
              },
            };
          const result = await executeCommand(
            LOCODE_ADMIN_APPLICATION_COMMAND_IDS[request.action],
            {
              applicationId,
            },
          );
          return { ok: true, data: result };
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

        case 'listResourceOptions':
        case 'listDictionaryOptions': {
          if (!topUnit)
            return missingTopUnitResult(request.viewId, request.action, pageModule.hostNamespace);
          const result = await executeCommand(
            LOCODE_ADMIN_APPLICATION_COMMAND_IDS[request.action],
            {
              topUnit,
              ...getRequestRecord(request.params),
            },
          );
          return { ok: true, data: result };
        }

        case 'uploadLogo': {
          if (!topUnit)
            return missingTopUnitResult(request.viewId, request.action, pageModule.hostNamespace);
          const result = await executeCommand(LOCODE_ADMIN_APPLICATION_COMMAND_IDS.uploadLogo, {
            topUnit,
            ...getRequestRecord(request.params),
          });
          return {
            ok: true,
            get reason() {
              return adminHostText('uploaded');
            },
            data: result,
          };
        }

        case 'addDispense': {
          if (!topUnit)
            return missingTopUnitResult(request.viewId, request.action, pageModule.hostNamespace);
          const record = getRequestRecord(request.params);
          const result = await executeCommand(LOCODE_ADMIN_APPLICATION_COMMAND_IDS.addDispense, {
            ...record,
            topUnit,
          });
          return {
            ok: true,
            get reason() {
              return adminHostText('introduced');
            },
            data: result,
          };
        }

        case 'removeDispense': {
          const record = getRequestRecord(request.params);
          const applicationId = pickString(record, 'applicationId');
          const resourceId = pickString(record, 'resourceId');
          if (!applicationId || !resourceId)
            return {
              ok: false,
              get reason() {
                return adminHostText('resourceLinkMissing');
              },
            };
          const result = await executeCommand(LOCODE_ADMIN_APPLICATION_COMMAND_IDS.removeDispense, {
            applicationId,
            resourceId,
            expectedGeneration: request.params?.expectedGeneration,
          });
          return {
            ok: true,
            get reason() {
              return adminHostText('unlinked');
            },
            data: result,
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
