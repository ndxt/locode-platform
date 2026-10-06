import { adminText, adminHostText } from './i18n';
/**
 * Admin host adapter for `admin.application.apk` (Apk 管理).
 *
 * Endpoints:
 *   list:   GET  /apis/app/apk/list/{topUnit}
 *   create: POST /apis/app/apk
 *   delete: DELETE /apis/app/apk/{id}
 */

import type {
  AdminHostAdapter,
  AdminHostAdapterContext,
  AdminHostInvokeResult,
} from '@shenbi/editor-plugin-admin';
import {
  LOCODE_ADMIN_APPLICATION_COMMAND_IDS,
  normalizeApplicationListResult,
} from './application-admin-host';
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

export const LOCODE_ADMIN_APK_COMMAND_IDS = {
  list: 'locode.admin.apk.list',
  create: 'locode.admin.apk.create',
  update: 'locode.admin.apk.update',
  delete: 'locode.admin.apk.delete',
  uploadApk: 'locode.admin.apk.uploadApk',
  downloadApk: 'locode.admin.apk.downloadApk',
} as const;

function supportsApkAction(context: AdminHostAdapterContext): boolean {
  return (
    context.pageModule.viewId === 'admin.application.apk' &&
    [
      'list',
      'refresh',
      'create',
      'update',
      'delete',
      'listApplicationOptions',
      'uploadApk',
      'downloadApk',
    ].includes(context.request.action)
  );
}

function buildListQuery(input: AdminListCommandParams): Record<string, unknown> {
  const appName = firstQueryString(input.query, ['appName', 'keyword']);
  const apkVersion = firstQueryString(input.query, ['apkVersion']);
  const apkType = firstQueryString(input.query, ['apkType']);
  return {
    topUnit: input.topUnit,
    ...(appName ? { '(like)appName_lk': appName } : {}),
    ...(apkVersion ? { '(like)apkVersion_lk': apkVersion } : {}),
    ...(apkType ? { apkType } : {}),
    ...(input.page?.pageNo ? { pageNo: input.page.pageNo } : {}),
    ...(input.page?.pageSize ? { pageSize: input.page.pageSize } : {}),
  };
}

function normalizeApkListResult(payload: unknown): AdminListCommandResult {
  return defaultListNormalizer(payload);
}

function normalizeApkRow(value: unknown): Record<string, unknown> | undefined {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return undefined;
  const row = value as Record<string, unknown>;
  return { ...row, id: String(row.id ?? ''), key: String(row.id ?? '') };
}

export function createLocodeApkAdminHostAdapter({
  executeCommand,
}: {
  executeCommand: AdminCommandExecutor;
}): AdminHostAdapter {
  return createLocodeAdminHostAdapter({
    id: 'locode.admin.apk-host',
    order: 3,
    supports: supportsApkAction,
    async invoke({ request, pageModule, runtimeContext }): Promise<AdminHostInvokeResult> {
      const topUnit = runtimeContext.topUnit as string | undefined;

      switch (request.action) {
        case 'list':
        case 'refresh': {
          const params = buildListParams(topUnit, request);
          if (!params)
            return missingTopUnitResult(request.viewId, request.action, pageModule.hostNamespace);
          const payload = await executeCommand(
            LOCODE_ADMIN_APK_COMMAND_IDS.list,
            buildListQuery(params),
          );
          const result = normalizeApkListResult(payload);
          result.rows = result.rows.map(normalizeApkRow).filter(Boolean) as Record<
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
          const result = await executeCommand(LOCODE_ADMIN_APK_COMMAND_IDS.create, {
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

        case 'listApplicationOptions': {
          if (!topUnit)
            return missingTopUnitResult(request.viewId, request.action, pageModule.hostNamespace);
          const payload = await executeCommand(LOCODE_ADMIN_APPLICATION_COMMAND_IDS.list, {
            topUnit,
            pageSize: -1,
          });
          const result = normalizeApplicationListResult(payload);
          return { ok: true, data: result };
        }

        case 'uploadApk': {
          const params = (request.params ?? {}) as Record<string, unknown>;
          const result = await executeCommand(LOCODE_ADMIN_APK_COMMAND_IDS.uploadApk, params);
          return {
            ok: true,
            get reason() {
              return adminHostText('uploaded');
            },
            data: result,
          };
        }

        case 'downloadApk': {
          const params = (request.params ?? {}) as Record<string, unknown>;
          const result = await executeCommand(LOCODE_ADMIN_APK_COMMAND_IDS.downloadApk, params);
          return { ok: true, data: result };
        }

        case 'update': {
          const body = (request.params?.record ?? request.params ?? {}) as Record<string, unknown>;
          const result = await executeCommand(LOCODE_ADMIN_APK_COMMAND_IDS.update, {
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
          const id = pickString(
            (request.params?.record ?? request.params ?? {}) as Record<string, unknown>,
            pageModule.layout.primaryKey,
          );
          if (!id)
            return {
              ok: false,
              get reason() {
                return adminHostText('missingPrimaryKey', { fields: 'id' });
              },
            };
          await executeCommand(LOCODE_ADMIN_APK_COMMAND_IDS.delete, { id });
          return {
            ok: true,
            get reason() {
              return adminText('deleted');
            },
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
