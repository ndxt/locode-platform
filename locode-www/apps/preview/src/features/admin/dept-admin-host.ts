/**
 * Admin host adapter for `admin.system.deptUnit` (部门机构) and `admin.system.deptUser` (部门用户).
 *
 * DeptUnit endpoints:
 *   list:    GET  /apis/sys/org/managedUnit
 *   create:  POST /apis/sys/org/unit
 *   update:  PUT  /apis/sys/org/unit
 *   delete:  DELETE /apis/sys/org/unit/{unitCode}
 *
 * DeptUser endpoints:
 *   list:    GET  /apis/sys/org/managedUnitUser
 *   create:  POST /apis/sys/org/userUnit
 *   update:  PUT  /apis/sys/org/userUnit
 *   delete:  DELETE /apis/sys/org/userUnit/{userUnitId}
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

export const LOCODE_ADMIN_DEPT_UNIT_COMMAND_IDS = {
  list: 'locode.admin.deptUnit.list',
  create: 'locode.admin.deptUnit.create',
  update: 'locode.admin.deptUnit.update',
  delete: 'locode.admin.deptUnit.delete',
} as const;

export const LOCODE_ADMIN_DEPT_USER_COMMAND_IDS = {
  list: 'locode.admin.deptUser.list',
  create: 'locode.admin.deptUser.create',
  update: 'locode.admin.deptUser.update',
  delete: 'locode.admin.deptUser.delete',
} as const;

function supportsDeptUnitAction(context: AdminHostAdapterContext): boolean {
  return (
    context.pageModule.viewId === 'admin.system.deptUnit' &&
    ['list', 'refresh', 'create', 'update', 'delete'].includes(context.request.action)
  );
}

function supportsDeptUserAction(context: AdminHostAdapterContext): boolean {
  return (
    context.pageModule.viewId === 'admin.system.deptUser' &&
    ['list', 'refresh', 'create', 'update', 'delete'].includes(context.request.action)
  );
}

function buildListQuery(input: AdminListCommandParams): Record<string, unknown> {
  const q: Record<string, unknown> = { topUnit: input.topUnit };
  const unitName = firstQueryString(input.query, ['unitName', 'keyword']);
  const unitCode = firstQueryString(input.query, ['unitCode']);
  if (unitName) q['(like)unitName_lk'] = unitName;
  if (unitCode) q['(like)unitCode_lk'] = unitCode;
  if (input.page?.pageNo) q.pageNo = input.page.pageNo;
  if (input.page?.pageSize) q.pageSize = input.page.pageSize;
  return q;
}

function buildDeptUserListQuery(input: AdminListCommandParams): Record<string, unknown> {
  const userName = firstQueryString(input.query, ['userName', 'keyword']);
  const loginName = firstQueryString(input.query, ['loginName']);
  const phoneNumber = firstQueryString(input.query, ['phoneNumber']);
  return {
    topUnit: input.topUnit,
    ...(userName ? { '(like)userName_lk': userName } : {}),
    ...(loginName ? { '(like)loginName_lk': loginName } : {}),
    ...(phoneNumber ? { '(like)phoneNumber_lk': phoneNumber } : {}),
    ...(input.page?.pageNo ? { pageNo: input.page.pageNo } : {}),
    ...(input.page?.pageSize ? { pageSize: input.page.pageSize } : {}),
  };
}

function normalizeListResult(payload: unknown): AdminListCommandResult {
  return defaultListNormalizer(payload);
}

function normalizeDeptUnitRow(value: unknown): Record<string, unknown> | undefined {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return undefined;
  const row = value as Record<string, unknown>;
  const unitCode = pickString(row, 'unitCode');
  const unitName = pickString(row, 'unitName');
  if (!unitCode && !unitName) return undefined;
  return { ...row, id: unitCode ?? '', key: unitCode ?? '' };
}

function normalizeDeptUserRow(value: unknown): Record<string, unknown> | undefined {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return undefined;
  const row = value as Record<string, unknown>;
  const userUnitId = pickString(row, 'userUnitId');
  const userName = pickString(row, 'userName');
  if (!userUnitId && !userName) return undefined;
  return { ...row, id: userUnitId ?? '', key: userUnitId ?? '' };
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

      switch (request.action) {
        case 'list':
        case 'refresh': {
          const params = buildListParams(topUnit, request);
          if (!params)
            return missingTopUnitResult(request.viewId, request.action, pageModule.hostNamespace);
          const payload = await executeCommand(
            LOCODE_ADMIN_DEPT_UNIT_COMMAND_IDS.list,
            buildListQuery(params),
          );
          const result = normalizeListResult(payload);
          result.rows = result.rows.map(normalizeDeptUnitRow).filter(Boolean) as Record<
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
          const result = await executeCommand(LOCODE_ADMIN_DEPT_UNIT_COMMAND_IDS.create, {
            topUnit,
            ...body,
          });
          return { ok: true, reason: '创建成功', data: result };
        }

        case 'update': {
          if (!topUnit)
            return missingTopUnitResult(request.viewId, request.action, pageModule.hostNamespace);
          const body = (request.params?.record ?? request.params ?? {}) as Record<string, unknown>;
          const result = await executeCommand(LOCODE_ADMIN_DEPT_UNIT_COMMAND_IDS.update, {
            topUnit,
            ...body,
          });
          return { ok: true, reason: '更新成功', data: result };
        }

        case 'delete': {
          const unitCode = pickString(
            (request.params?.record ?? request.params ?? {}) as Record<string, unknown>,
            pageModule.layout.primaryKey,
          );
          if (!unitCode) return { ok: false, reason: '缺少主键 unitCode' };
          await executeCommand(LOCODE_ADMIN_DEPT_UNIT_COMMAND_IDS.delete, { unitCode });
          return { ok: true, reason: '删除成功' };
        }

        default:
          return { ok: false, reason: `未实现 action: ${request.action}` };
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

      switch (request.action) {
        case 'list':
        case 'refresh': {
          const params = buildListParams(topUnit, request);
          if (!params)
            return missingTopUnitResult(request.viewId, request.action, pageModule.hostNamespace);
          const payload = await executeCommand(
            LOCODE_ADMIN_DEPT_USER_COMMAND_IDS.list,
            buildDeptUserListQuery(params),
          );
          const result = normalizeListResult(payload);
          result.rows = result.rows.map(normalizeDeptUserRow).filter(Boolean) as Record<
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
          const result = await executeCommand(LOCODE_ADMIN_DEPT_USER_COMMAND_IDS.create, {
            topUnit,
            ...body,
          });
          return { ok: true, reason: '创建成功', data: result };
        }

        case 'update': {
          if (!topUnit)
            return missingTopUnitResult(request.viewId, request.action, pageModule.hostNamespace);
          const body = (request.params?.record ?? request.params ?? {}) as Record<string, unknown>;
          const result = await executeCommand(LOCODE_ADMIN_DEPT_USER_COMMAND_IDS.update, {
            topUnit,
            ...body,
          });
          return { ok: true, reason: '更新成功', data: result };
        }

        case 'delete': {
          const userUnitId = pickString(
            (request.params?.record ?? request.params ?? {}) as Record<string, unknown>,
            pageModule.layout.primaryKey,
          );
          if (!userUnitId) return { ok: false, reason: '缺少主键 userUnitId' };
          await executeCommand(LOCODE_ADMIN_DEPT_USER_COMMAND_IDS.delete, { userUnitId });
          return { ok: true, reason: '删除成功' };
        }

        default:
          return { ok: false, reason: `未实现 action: ${request.action}` };
      }
    },
  });
}
