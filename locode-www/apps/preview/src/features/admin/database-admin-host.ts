/**
 * Admin host adapter for `admin.resource.database` (数据与服务).
 *
 * Endpoints:
 *   list:    GET  /apis/res/service
 *   detail:  GET  /apis/res/service/{serviceId}
 *   create:  POST /apis/res/service
 *   update:  PUT  /apis/res/service
 *   delete:  DELETE /apis/res/service/{serviceId}
 *   tables:  GET/POST/PUT/DELETE /apis/res/table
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

export const LOCODE_ADMIN_DATABASE_COMMAND_IDS = {
  list: 'locode.admin.database.list',
  detail: 'locode.admin.database.detail',
  detailTable: 'locode.admin.database.detailTable',
  create: 'locode.admin.database.create',
  update: 'locode.admin.database.update',
  delete: 'locode.admin.database.delete',
  testConnection: 'locode.admin.database.testConnection',
  getSoapNamespace: 'locode.admin.database.getSoapNamespace',
  previewTableSql: 'locode.admin.database.previewTableSql',
  queryMetaTables: 'locode.admin.database.queryMetaTables',
  reverseSyncDatabase: 'locode.admin.database.reverseSyncDatabase',
  updateTableColumnsFromSql: 'locode.admin.database.updateTableColumnsFromSql',
  batchUpdateTableAttrs: 'locode.admin.database.batchUpdateTableAttrs',
  batchCreateTableColumn: 'locode.admin.database.batchCreateTableColumn',
  setTableField: 'locode.admin.database.setTableField',
  batchUpdateTableField: 'locode.admin.database.batchUpdateTableField',
  batchRemoveTableField: 'locode.admin.database.batchRemoveTableField',
  getMetaTable: 'locode.admin.database.getMetaTable',
  setMetaTable: 'locode.admin.database.setMetaTable',
  listTableFields: 'locode.admin.database.listTableFields',
  listTableRelations: 'locode.admin.database.listTableRelations',
  createTableRelation: 'locode.admin.database.createTableRelation',
  updateTableRelation: 'locode.admin.database.updateTableRelation',
  deleteTableRelation: 'locode.admin.database.deleteTableRelation',
  export: 'locode.admin.database.export',
  listTables: 'locode.admin.database.listTables',
  createTable: 'locode.admin.database.createTable',
  updateTable: 'locode.admin.database.updateTable',
  deleteTable: 'locode.admin.database.deleteTable',
  publishTable: 'locode.admin.database.publishTable',
  publishDatabase: 'locode.admin.database.publishDatabase',
  revertTables: 'locode.admin.database.revertTables',
} as const;

function supportsDatabaseAction(context: AdminHostAdapterContext): boolean {
  return (
    context.pageModule.viewId === 'admin.resource.database' &&
    [
      'list',
      'refresh',
      'detail',
      'create',
      'update',
      'delete',
      'testConnection',
      'getSoapNamespace',
      'previewTableSql',
      'queryMetaTables',
      'reverseSyncDatabase',
      'updateTableColumnsFromSql',
      'batchUpdateTableAttrs',
      'batchCreateTableColumn',
      'setTableField',
      'batchUpdateTableField',
      'batchRemoveTableField',
      'getMetaTable',
      'setMetaTable',
      'listTableFields',
      'listTableRelations',
      'createTableRelation',
      'updateTableRelation',
      'deleteTableRelation',
      'publishTable',
      'publishDatabase',
      'revertTables',
      'export',
    ].includes(context.request.action)
  );
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

function buildListQuery(input: AdminListCommandParams): Record<string, unknown> {
  const q: Record<string, unknown> = {};
  const serviceName = firstQueryString(input.query, ['serviceName', 'keyword']);
  const serviceUrl = firstQueryString(input.query, ['serviceUrl']);
  const serviceType = firstQueryString(input.query, ['serviceType']);
  if (serviceName) q['(like)serviceName_lk'] = serviceName;
  if (serviceUrl) q['(like)serviceUrl_lk'] = serviceUrl;
  if (serviceType) q.serviceType = serviceType;
  if (input.page?.pageNo) q.pageNo = input.page.pageNo;
  if (input.page?.pageSize) q.pageSize = input.page.pageSize;
  return q;
}

function normalizeDatabaseListResult(payload: unknown): AdminListCommandResult {
  return defaultListNormalizer(payload);
}

function normalizeDatabaseRow(value: unknown): Record<string, unknown> | undefined {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return undefined;
  const row = value as Record<string, unknown>;
  const serviceId = pickString(row, 'serviceId');
  return { ...row, id: serviceId ?? '', key: serviceId ?? '' };
}

function normalizeTableRow(value: unknown): Record<string, unknown> | undefined {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return undefined;
  const row = value as Record<string, unknown>;
  const tableId = pickString(row, 'tableId');
  return { ...row, id: tableId ?? '', key: tableId ?? '' };
}

function getScope(request: { params?: Record<string, unknown> | undefined }): string {
  const params = isRecord(request.params) ? request.params : {};
  return pickString(params, 'scope') ?? '';
}

function getPayloadRecord(request: {
  params?: Record<string, unknown> | undefined;
}): Record<string, unknown> {
  const params = isRecord(request.params) ? request.params : {};
  return isRecord(params.record) ? params.record : params;
}

function buildTableListQuery(
  input: AdminListCommandParams,
  record: Record<string, unknown>,
): Record<string, unknown> {
  const databaseId = pickString(record, 'databaseId') || pickString(record, 'serviceId');
  const likeTableNameOrLabel = firstQueryString(input.query, ['likeTableNameOrLabel', 'keyword']);
  const tableType = firstQueryString(input.query, ['tableType']);
  const publishStatus = firstQueryString(input.query, ['publishStatus']);
  return {
    databaseId,
    ...(likeTableNameOrLabel ? { likeTableNameOrLabel } : {}),
    ...(tableType ? { tableType } : {}),
    ...(publishStatus ? { publishStatus } : {}),
    ...(input.page?.pageNo ? { pageNo: input.page.pageNo } : {}),
    ...(input.page?.pageSize ? { pageSize: input.page.pageSize } : {}),
  };
}

export function createLocodeDatabaseAdminHostAdapter({
  executeCommand,
}: {
  executeCommand: AdminCommandExecutor;
}): AdminHostAdapter {
  return createLocodeAdminHostAdapter({
    id: 'locode.admin.database-host',
    order: 3,
    supports: supportsDatabaseAction,
    async invoke({ request, pageModule, runtimeContext }): Promise<AdminHostInvokeResult> {
      const topUnit = runtimeContext.topUnit as string | undefined;
      const scope = getScope(request);
      const record = getPayloadRecord(request);

      switch (request.action) {
        case 'list':
        case 'refresh': {
          const params = buildListParams(topUnit, request);
          if (!params)
            return missingTopUnitResult(request.viewId, request.action, pageModule.hostNamespace);
          if (scope === 'tables') {
            const databaseId = pickString(record, 'databaseId') || pickString(record, 'serviceId');
            if (!databaseId) return { ok: false, reason: '缺少资源库 serviceId' };
            const payload = await executeCommand(
              LOCODE_ADMIN_DATABASE_COMMAND_IDS.listTables,
              buildTableListQuery(params, record),
            );
            const result = normalizeDatabaseListResult(payload);
            result.rows = result.rows.map(normalizeTableRow).filter(Boolean) as Record<
              string,
              unknown
            >[];
            return {
              ok: true,
              data: buildListData(pageModule, request, runtimeContext, result),
            };
          }
          const payload = await executeCommand(LOCODE_ADMIN_DATABASE_COMMAND_IDS.list, {
            ...buildListQuery(params),
            topUnit,
          });
          const result = normalizeDatabaseListResult(payload);
          result.rows = result.rows.map(normalizeDatabaseRow).filter(Boolean) as Record<
            string,
            unknown
          >[];
          return {
            ok: true,
            data: buildListData(pageModule, request, runtimeContext, result),
          };
        }

        case 'detail': {
          if (scope === 'tables') {
            const tableId = pickString(record, 'tableId');
            if (!tableId) return { ok: false, reason: '缺少主键 tableId' };
            const result = await executeCommand(LOCODE_ADMIN_DATABASE_COMMAND_IDS.detailTable, {
              tableId,
              topUnit,
            });
            return { ok: true, data: result };
          }
          const serviceId = pickString(record, 'serviceId');
          if (!serviceId) return { ok: false, reason: '缺少主键 serviceId' };
          const result = await executeCommand(LOCODE_ADMIN_DATABASE_COMMAND_IDS.detail, {
            serviceId,
            topUnit,
          });
          return { ok: true, data: result };
        }

        case 'create': {
          const commandId =
            scope === 'tables'
              ? LOCODE_ADMIN_DATABASE_COMMAND_IDS.createTable
              : LOCODE_ADMIN_DATABASE_COMMAND_IDS.create;
          const result = await executeCommand(commandId, { topUnit, ...record });
          return { ok: true, reason: '创建成功', data: result };
        }

        case 'update': {
          const commandId =
            scope === 'tables'
              ? LOCODE_ADMIN_DATABASE_COMMAND_IDS.updateTable
              : LOCODE_ADMIN_DATABASE_COMMAND_IDS.update;
          const result = await executeCommand(commandId, { topUnit, ...record });
          return { ok: true, reason: '更新成功', data: result };
        }

        case 'delete': {
          if (scope === 'tables') {
            const tableId = pickString(record, 'tableId');
            if (!tableId) return { ok: false, reason: '缺少主键 tableId' };
            await executeCommand(LOCODE_ADMIN_DATABASE_COMMAND_IDS.deleteTable, { tableId });
            return { ok: true, reason: '删除成功' };
          }
          const serviceId = pickString(record, pageModule.layout.primaryKey);
          if (!serviceId) return { ok: false, reason: '缺少主键 serviceId' };
          await executeCommand(LOCODE_ADMIN_DATABASE_COMMAND_IDS.delete, { serviceId });
          return { ok: true, reason: '删除成功' };
        }

        case 'testConnection': {
          const result = await executeCommand(LOCODE_ADMIN_DATABASE_COMMAND_IDS.testConnection, {
            topUnit,
            ...record,
          });
          return { ok: true, reason: '测试成功', data: result };
        }

        case 'getSoapNamespace': {
          const result = await executeCommand(LOCODE_ADMIN_DATABASE_COMMAND_IDS.getSoapNamespace, {
            topUnit,
            ...record,
          });
          return { ok: true, data: result };
        }

        case 'previewTableSql': {
          const tableId = pickString(record, 'tableId');
          if (!tableId) return { ok: false, reason: '缺少主键 tableId' };
          const result = await executeCommand(LOCODE_ADMIN_DATABASE_COMMAND_IDS.previewTableSql, {
            topUnit,
            ...record,
          });
          return { ok: true, data: result };
        }

        case 'queryMetaTables': {
          const databaseId = pickString(record, 'databaseId') || pickString(record, 'serviceId');
          if (!databaseId) return { ok: false, reason: '缺少资源库 serviceId' };
          const result = await executeCommand(LOCODE_ADMIN_DATABASE_COMMAND_IDS.queryMetaTables, {
            topUnit,
            databaseId,
            ...record,
          });
          return { ok: true, data: result };
        }

        case 'reverseSyncDatabase': {
          const databaseId = pickString(record, 'databaseId') || pickString(record, 'serviceId');
          if (!databaseId) return { ok: false, reason: '缺少资源库 serviceId' };
          const result = await executeCommand(
            LOCODE_ADMIN_DATABASE_COMMAND_IDS.reverseSyncDatabase,
            {
              topUnit,
              databaseId,
              ...record,
            },
          );
          return { ok: true, reason: '同步成功', data: result };
        }

        case 'updateTableColumnsFromSql': {
          const databaseId = pickString(record, 'databaseId') || pickString(record, 'serviceId');
          if (!databaseId) return { ok: false, reason: '缺少资源库 serviceId' };
          const result = await executeCommand(
            LOCODE_ADMIN_DATABASE_COMMAND_IDS.updateTableColumnsFromSql,
            {
              topUnit,
              databaseId,
              ...record,
            },
          );
          return { ok: true, reason: '导入成功', data: result };
        }

        case 'batchUpdateTableAttrs':
        case 'batchCreateTableColumn':
        case 'setTableField':
        case 'batchUpdateTableField':
        case 'batchRemoveTableField': {
          const databaseId = pickString(record, 'databaseId') || pickString(record, 'serviceId');
          if (!databaseId) return { ok: false, reason: '缺少资源库 serviceId' };
          const commandMap = {
            batchUpdateTableAttrs: LOCODE_ADMIN_DATABASE_COMMAND_IDS.batchUpdateTableAttrs,
            batchCreateTableColumn: LOCODE_ADMIN_DATABASE_COMMAND_IDS.batchCreateTableColumn,
            setTableField: LOCODE_ADMIN_DATABASE_COMMAND_IDS.setTableField,
            batchUpdateTableField: LOCODE_ADMIN_DATABASE_COMMAND_IDS.batchUpdateTableField,
            batchRemoveTableField: LOCODE_ADMIN_DATABASE_COMMAND_IDS.batchRemoveTableField,
          } as const;
          const result = await executeCommand(commandMap[request.action], {
            topUnit,
            databaseId,
            ...record,
          });
          return { ok: true, reason: '操作成功', data: result };
        }

        case 'getMetaTable': {
          const tableId = pickString(record, 'tableId');
          if (!tableId) return { ok: false, reason: '缺少主键 tableId' };
          const result = await executeCommand(LOCODE_ADMIN_DATABASE_COMMAND_IDS.getMetaTable, {
            topUnit,
            tableId,
            ...record,
          });
          return { ok: true, data: result };
        }

        case 'setMetaTable': {
          const tableId = pickString(record, 'tableId');
          if (!tableId) return { ok: false, reason: '缺少主键 tableId' };
          const result = await executeCommand(LOCODE_ADMIN_DATABASE_COMMAND_IDS.setMetaTable, {
            topUnit,
            tableId,
            ...record,
          });
          return { ok: true, reason: '更新成功', data: result };
        }

        case 'listTableFields': {
          const tableId = pickString(record, 'tableId');
          if (!tableId) return { ok: false, reason: '缺少主键 tableId' };
          const result = await executeCommand(LOCODE_ADMIN_DATABASE_COMMAND_IDS.listTableFields, {
            topUnit,
            tableId,
            ...record,
          });
          return { ok: true, data: result };
        }

        case 'listTableRelations': {
          const tableId = pickString(record, 'tableId');
          if (!tableId) return { ok: false, reason: '缺少主键 tableId' };
          const result = await executeCommand(
            LOCODE_ADMIN_DATABASE_COMMAND_IDS.listTableRelations,
            {
              topUnit,
              tableId,
              ...record,
            },
          );
          return { ok: true, data: result };
        }

        case 'createTableRelation':
        case 'updateTableRelation': {
          const commandId =
            request.action === 'createTableRelation'
              ? LOCODE_ADMIN_DATABASE_COMMAND_IDS.createTableRelation
              : LOCODE_ADMIN_DATABASE_COMMAND_IDS.updateTableRelation;
          const result = await executeCommand(commandId, {
            topUnit,
            ...record,
          });
          return { ok: true, reason: '保存成功', data: result };
        }

        case 'deleteTableRelation': {
          const relationId = pickString(record, 'relationId');
          if (!relationId) return { ok: false, reason: '缺少主键 relationId' };
          const result = await executeCommand(
            LOCODE_ADMIN_DATABASE_COMMAND_IDS.deleteTableRelation,
            {
              topUnit,
              relationId,
              ...record,
            },
          );
          return { ok: true, reason: '删除成功', data: result };
        }

        case 'publishTable': {
          const tableId = pickString(record, 'tableId');
          if (!tableId) return { ok: false, reason: '缺少主键 tableId' };
          const result = await executeCommand(LOCODE_ADMIN_DATABASE_COMMAND_IDS.publishTable, {
            topUnit,
            ...record,
          });
          const state = result as {
            status?: string;
            results?: unknown[];
            remainingTables?: number;
          };
          if (request.action === 'publishTable' && state?.status !== 'published')
            return { ok: false, reason: '发布未核实，请检查执行结果，勿直接重试', data: result };
          return { ok: true, reason: '发布完成', data: result };
        }

        case 'revertTables': {
          const result = await executeCommand(
            LOCODE_ADMIN_DATABASE_COMMAND_IDS.revertTables,
            record,
          );
          return { ok: true, data: result };
        }

        case 'publishDatabase': {
          const databaseId = pickString(record, 'databaseId') || pickString(record, 'serviceId');
          if (!databaseId) return { ok: false, reason: '缺少资源库 serviceId' };
          const result = await executeCommand(LOCODE_ADMIN_DATABASE_COMMAND_IDS.publishDatabase, {
            topUnit,
            databaseId,
            ...record,
          });
          const state = result as {
            status?: string;
            results?: unknown[];
            remainingTables?: number;
          };
          if (state?.remainingTables !== 0)
            return {
              ok: false,
              reason: `发布完成：成功 ${(state as { successTables?: number }).successTables ?? '?'} 张，失败 ${state.remainingTables ?? '?'} 张，失败表可修复后单独重试`,
              data: result,
            };
          return { ok: true, reason: '发布完成', data: result };
        }

        case 'export': {
          const serviceId = pickString(record, 'serviceId');
          if (!serviceId) return { ok: false, reason: '缺少主键 serviceId' };
          const result = await executeCommand(LOCODE_ADMIN_DATABASE_COMMAND_IDS.export, {
            serviceId,
          });
          return { ok: true, data: result };
        }

        default:
          return { ok: false, reason: `未实现 action: ${request.action}` };
      }
    },
  });
}
