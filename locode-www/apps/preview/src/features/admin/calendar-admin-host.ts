import { adminText, adminHostText } from './i18n';
/**
 * Admin host adapter for `admin.system.calendar` (企业日历).
 *
 * Endpoints:
 *   list:              GET  /apis/sys/calendar/month/{topUnit}
 *   listCalendarMonth: GET  /apis/sys/calendar/month/{topUnit}
 *   create:            POST /apis/sys/calendar/save
 *   update:            PUT  /apis/sys/calendar/save
 *   delete:            DELETE /apis/sys/calendar/{topUnit}/{sCurDate}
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
  missingTopUnitResult,
  pickString,
  type AdminCommandExecutor,
  type AdminListCommandParams,
  type AdminListCommandResult,
} from './locode-admin-utils';

export const LOCODE_ADMIN_CALENDAR_COMMAND_IDS = {
  list: 'locode.admin.calendar.list',
  listCalendarMonth: 'locode.admin.calendar.listCalendarMonth',
  create: 'locode.admin.calendar.create',
  update: 'locode.admin.calendar.update',
  delete: 'locode.admin.calendar.delete',
} as const;

function supportsCalendarAction(context: AdminHostAdapterContext): boolean {
  return (
    context.pageModule.viewId === 'admin.system.calendar' &&
    ['list', 'refresh', 'listCalendarMonth', 'create', 'update', 'delete'].includes(
      context.request.action,
    )
  );
}

function buildListQuery(input: AdminListCommandParams): Record<string, unknown> {
  return {
    topUnit: input.topUnit,
    ...(input.query.year ? { year: input.query.year } : {}),
    ...(input.query.month ? { month: input.query.month } : {}),
    ...(input.query.sCurDate ? { sCurDate: input.query.sCurDate } : {}),
  };
}

function normalizeCalendarListResult(payload: unknown): AdminListCommandResult {
  return defaultListNormalizer(payload);
}

function normalizeCalendarRow(value: unknown): Record<string, unknown> | undefined {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return undefined;
  const row = value as Record<string, unknown>;
  return {
    ...row,
    id: String(row.sCurDate ?? row.workDay ?? ''),
    key: String(row.sCurDate ?? row.workDay ?? ''),
  };
}

export function createLocodeCalendarAdminHostAdapter({
  executeCommand,
}: {
  executeCommand: AdminCommandExecutor;
}): AdminHostAdapter {
  return createLocodeAdminHostAdapter({
    id: 'locode.admin.calendar-host',
    order: 3,
    supports: supportsCalendarAction,
    async invoke({ request, pageModule, runtimeContext }): Promise<AdminHostInvokeResult> {
      const topUnit = runtimeContext.topUnit as string | undefined;

      switch (request.action) {
        case 'list':
        case 'refresh':
        case 'listCalendarMonth': {
          const params = buildListParams(topUnit, request);
          if (!params)
            return missingTopUnitResult(request.viewId, request.action, pageModule.hostNamespace);
          const payload = await executeCommand(
            LOCODE_ADMIN_CALENDAR_COMMAND_IDS.list,
            buildListQuery(params),
          );
          const result = normalizeCalendarListResult(payload);
          result.rows = result.rows.map(normalizeCalendarRow).filter(Boolean) as Record<
            string,
            unknown
          >[];
          return {
            ok: true,
            data: buildListData(pageModule, request, runtimeContext, result),
          };
        }

        case 'create':
        case 'update': {
          if (!topUnit)
            return missingTopUnitResult(request.viewId, request.action, pageModule.hostNamespace);
          const body = (request.params?.record ?? request.params ?? {}) as Record<string, unknown>;
          const cmd =
            request.action === 'create'
              ? LOCODE_ADMIN_CALENDAR_COMMAND_IDS.create
              : LOCODE_ADMIN_CALENDAR_COMMAND_IDS.update;
          const result = await executeCommand(cmd, { topUnit, ...body });
          return {
            ok: true,
            reason:
              request.action === 'create' ? adminHostText('created') : adminHostText('updated'),
            data: result,
          };
        }

        case 'delete': {
          const sCurDate = pickString(
            (request.params?.record ?? request.params ?? {}) as Record<string, unknown>,
            pageModule.layout.primaryKey,
          );
          if (!sCurDate)
            return {
              ok: false,
              get reason() {
                return adminHostText('missingPrimaryKey', { fields: 'sCurDate' });
              },
            };
          if (!topUnit)
            return missingTopUnitResult(request.viewId, request.action, pageModule.hostNamespace);
          await executeCommand(LOCODE_ADMIN_CALENDAR_COMMAND_IDS.delete, { topUnit, sCurDate });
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
