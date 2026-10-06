import { adminText, adminHostText } from './i18n';
/**
 * Admin host adapter for `admin.system.log` (系统日志).
 *
 * Endpoints:
 *   list:        GET  /apis/sys/log
 *   detail:      GET  /apis/sys/log/{logId}
 *   delete:      DELETE /apis/sys/log/delete/{beginDate}
 *   deleteBatch: DELETE /apis/sys/log/delete/{beginDate}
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

export const LOCODE_ADMIN_LOG_COMMAND_IDS = {
  list: 'locode.admin.log.list',
  detail: 'locode.admin.log.detail',
  delete: 'locode.admin.log.delete',
} as const;

function supportsLogAction(context: AdminHostAdapterContext): boolean {
  return (
    context.pageModule.viewId === 'admin.system.log' &&
    ['list', 'refresh', 'detail', 'delete', 'deleteBatch', 'listUserOptions'].includes(
      context.request.action,
    )
  );
}

function buildListQuery(input: AdminListCommandParams): Record<string, unknown> {
  const q: Record<string, unknown> = { topUnit: input.topUnit };
  const userCode = firstQueryString(input.query, ['userCode', 'keyword']);
  const optMethod = firstQueryString(input.query, ['optMethod']);
  const moduleId = firstQueryString(input.query, ['moduleId']);
  const logLevel = firstQueryString(input.query, ['logLevel']);
  const optTimeGe = firstQueryString(input.query, ['optTime_ge', 'optTimeStart']);
  const optTimeLt = firstQueryString(input.query, ['optTime_lt', 'optTimeEnd']);
  if (userCode) q['(like)userCode_lk'] = userCode;
  if (optMethod) q['(like)optMethod_lk'] = optMethod;
  if (moduleId) q['(like)moduleId_lk'] = moduleId;
  if (logLevel) q.logLevel = logLevel;
  if (optTimeGe) q.optTime_ge = optTimeGe;
  if (optTimeLt) q.optTime_lt = optTimeLt;
  if (input.page?.pageNo) q.pageNo = input.page.pageNo;
  if (input.page?.pageSize) q.pageSize = input.page.pageSize;
  return q;
}

function normalizeLogListResult(payload: unknown): AdminListCommandResult {
  return defaultListNormalizer(payload);
}

function normalizeLogRow(value: unknown): Record<string, unknown> | undefined {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return undefined;
  const row = value as Record<string, unknown>;
  return { ...row, id: String(row.logId ?? ''), key: String(row.logId ?? '') };
}

export function createLocodeLogAdminHostAdapter({
  executeCommand,
}: {
  executeCommand: AdminCommandExecutor;
}): AdminHostAdapter {
  return createLocodeAdminHostAdapter({
    id: 'locode.admin.log-host',
    order: 3,
    supports: supportsLogAction,
    async invoke({ request, pageModule, runtimeContext }): Promise<AdminHostInvokeResult> {
      switch (request.action) {
        case 'listUserOptions':
          if (!runtimeContext.topUnit)
            return missingTopUnitResult(request.viewId, request.action, pageModule.hostNamespace);
          return {
            ok: true,
            data: await executeCommand(LOCODE_ADMIN_USER_COMMAND_IDS.list, {
              topUnit: runtimeContext.topUnit,
              pageSize: -1,
            }),
          };

        case 'list':
        case 'refresh': {
          const params = buildListParams(runtimeContext.topUnit as string | undefined, request);
          if (!params)
            return missingTopUnitResult(request.viewId, request.action, pageModule.hostNamespace);
          const payload = await executeCommand(
            LOCODE_ADMIN_LOG_COMMAND_IDS.list,
            buildListQuery(params),
          );
          const result = normalizeLogListResult(payload);
          result.rows = result.rows.map(normalizeLogRow).filter(Boolean) as Record<
            string,
            unknown
          >[];
          return {
            ok: true,
            data: buildListData(pageModule, request, runtimeContext, result),
          };
        }

        case 'detail': {
          const logId = pickString(
            (request.params?.record ?? request.params ?? {}) as Record<string, unknown>,
            'logId',
          );
          if (!logId)
            return {
              ok: false,
              get reason() {
                return adminHostText('logIdMissing');
              },
            };
          const payload = await executeCommand(LOCODE_ADMIN_LOG_COMMAND_IDS.detail, { logId });
          return { ok: true, data: payload };
        }

        case 'delete':
        case 'deleteBatch': {
          const beginDate = pickString(
            (request.params?.record ?? request.params ?? {}) as Record<string, unknown>,
            'beginDate',
          );
          if (!beginDate)
            return {
              ok: false,
              get reason() {
                return adminHostText('beginDateMissing');
              },
            };
          await executeCommand(LOCODE_ADMIN_LOG_COMMAND_IDS.delete, { beginDate });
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
