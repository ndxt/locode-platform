import type {
  AdminHostAdapter,
  AdminHostAdapterContext,
  AdminHostInvokeRequest,
  AdminHostInvokeResult,
  AdminHostRuntimeContext,
  AdminPageListData,
  AdminPageModule,
  AdminPageQueryValues,
} from '@shenbi/editor-plugin-admin';

export const LOCODE_ADMIN_DICTIONARY_COMMAND_IDS = {
  list: 'locode.admin.dictionary.list',
  detail: 'locode.admin.dictionary.detail',
  create: 'locode.admin.dictionary.create',
  update: 'locode.admin.dictionary.update',
  delete: 'locode.admin.dictionary.delete',
  import: 'locode.admin.dictionary.import',
  export: 'locode.admin.dictionary.export',
  syncResources: 'locode.admin.dictionary.syncResources',
  syncTables: 'locode.admin.dictionary.syncTables',
  syncFields: 'locode.admin.dictionary.syncFields',
  syncRows: 'locode.admin.dictionary.syncRows',
} as const;

export interface LocodeAdminDictionaryCatalogRow extends Record<string, unknown> {
  catalogCode: string;
  catalogName: string;
  catalogType: string;
  catalogDesc?: string | undefined;
  lastUpdateTime?: string | undefined;
}

export interface LocodeAdminDictionaryMutationParams {
  topUnit: string;
  catalogCode?: string | undefined;
  record?: Record<string, unknown> | undefined;
}

export interface LocodeAdminDictionaryImportParams extends LocodeAdminDictionaryMutationParams {
  file?: unknown;
}

export interface LocodeAdminDictionarySyncParams {
  topUnit: string;
  record?: Record<string, unknown> | undefined;
}

export interface LocodeAdminDictionaryListParams {
  topUnit: string;
  query: {
    catalogCode?: string | undefined;
    catalogName?: string | undefined;
    catalogType?: string | undefined;
  };
  page?: {
    pageNo?: number | undefined;
    pageSize?: number | undefined;
  };
}

export interface LocodeAdminDictionaryListResult {
  rows: LocodeAdminDictionaryCatalogRow[];
  total: number;
  raw?: unknown;
}

export type LocodeAdminDictionaryCommandExecutor = (
  commandId: string,
  payload?: unknown,
) => Promise<unknown>;

interface CreateLocodeDictionaryAdminHostAdapterOptions {
  executeCommand: LocodeAdminDictionaryCommandExecutor;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

function pickString(record: Record<string, unknown>, key: string): string | undefined {
  const value = record[key];
  return typeof value === 'string' && value.trim() ? value.trim() : undefined;
}

function extractQueryValues(params: Record<string, unknown> | undefined): AdminPageQueryValues {
  if (!isRecord(params?.query)) {
    return {};
  }
  const queryValues: AdminPageQueryValues = {};
  for (const [key, rawValue] of Object.entries(params.query)) {
    if (typeof rawValue !== 'string') {
      continue;
    }
    const value = rawValue.trim();
    if (value) {
      queryValues[key] = value;
    }
  }
  return queryValues;
}

function extractPageParams(
  params: Record<string, unknown> | undefined,
): LocodeAdminDictionaryListParams['page'] | undefined {
  if (!isRecord(params?.page)) {
    return undefined;
  }
  const pageNo = typeof params.page.pageNo === 'number' ? params.page.pageNo : undefined;
  const pageSize = typeof params.page.pageSize === 'number' ? params.page.pageSize : undefined;
  return pageNo || pageSize ? { pageNo, pageSize } : undefined;
}

function buildDictionaryListParams(
  runtimeContext: AdminHostRuntimeContext,
  request: AdminHostInvokeRequest,
): LocodeAdminDictionaryListParams | undefined {
  const topUnit = runtimeContext.topUnit?.trim();
  if (!topUnit) {
    return undefined;
  }
  const queryValues = extractQueryValues(request.params);
  const page = extractPageParams(request.params);
  return {
    topUnit,
    query: {
      catalogCode: queryValues.catalogCode,
      catalogName: queryValues.catalogName,
      catalogType: queryValues.catalogType,
    },
    ...(page ? { page } : {}),
  };
}

function formatCatalogType(value: unknown): string {
  if (value === 'L') {
    return '列表';
  }
  if (value === 'T') {
    return '树型';
  }
  return typeof value === 'string' ? value : '';
}

function normalizeCatalogRow(value: unknown): LocodeAdminDictionaryCatalogRow | undefined {
  if (!isRecord(value)) {
    return undefined;
  }
  const catalogCode = pickString(value, 'catalogCode');
  const catalogName = pickString(value, 'catalogName');
  if (!catalogCode && !catalogName) {
    return undefined;
  }
  return {
    ...value,
    id: catalogCode ?? catalogName ?? String(value.id ?? ''),
    catalogCode: catalogCode ?? '',
    catalogName: catalogName ?? '',
    catalogType: formatCatalogType(value.catalogType),
    ...(typeof value.catalogDesc === 'string' ? { catalogDesc: value.catalogDesc } : {}),
    ...(typeof value.lastUpdateTime === 'string' ? { lastUpdateTime: value.lastUpdateTime } : {}),
  };
}

function isDictionaryCatalogRow(
  value: LocodeAdminDictionaryCatalogRow | undefined,
): value is LocodeAdminDictionaryCatalogRow {
  return Boolean(value);
}

function extractRows(value: unknown): unknown[] {
  if (Array.isArray(value)) {
    return value;
  }
  if (!isRecord(value)) {
    return [];
  }
  if (Array.isArray(value.objList)) {
    return value.objList;
  }
  if (Array.isArray(value.list)) {
    return value.list;
  }
  if (Array.isArray(value.records)) {
    return value.records;
  }
  if (Array.isArray(value.rows)) {
    return value.rows;
  }
  return [];
}

function extractTotal(value: unknown, fallback: number): number {
  if (!isRecord(value)) {
    return fallback;
  }
  const pageDesc = isRecord(value.pageDesc) ? value.pageDesc : undefined;
  const candidates = [
    value.total,
    value.totalRows,
    value.rowCount,
    pageDesc?.totalRows,
    pageDesc?.total,
    pageDesc?.rowCount,
  ];
  for (const candidate of candidates) {
    if (typeof candidate === 'number' && Number.isFinite(candidate)) {
      return candidate;
    }
  }
  return fallback;
}

export function normalizeLocodeAdminDictionaryListResult(
  payload: unknown,
): LocodeAdminDictionaryListResult {
  if (isRecord(payload) && Array.isArray(payload.rows) && typeof payload.total === 'number') {
    return {
      rows: payload.rows.map(normalizeCatalogRow).filter(isDictionaryCatalogRow),
      total: payload.total,
      raw: payload.raw ?? payload,
    };
  }

  const rows = extractRows(payload).map(normalizeCatalogRow).filter(isDictionaryCatalogRow);
  return {
    rows,
    total: extractTotal(payload, rows.length),
    raw: payload,
  };
}

function buildListData(
  pageModule: AdminPageModule,
  request: AdminHostInvokeRequest,
  runtimeContext: AdminHostRuntimeContext,
  result: LocodeAdminDictionaryListResult,
): AdminPageListData {
  return {
    viewId: pageModule.viewId,
    title: pageModule.label,
    description: pageModule.description,
    authorizationScope: pageModule.authorizationScope,
    hostNamespace: pageModule.hostNamespace,
    columns: pageModule.layout.columns,
    rows: result.rows,
    total: result.total,
    mock: false,
    appliedQuery: extractQueryValues(request.params),
    runtimeContext,
  } as AdminPageListData;
}

function supportsDictionaryAction(context: AdminHostAdapterContext): boolean {
  return (
    context.pageModule.viewId === 'admin.resource.dictionary' &&
    context.pageModule.hostNamespace === 'admin.resource.dictionary' &&
    context.pageModule.authorizationScope === 'admin' &&
    context.pageModule.businessDomain === 'resource' &&
    [
      'list',
      'refresh',
      'detail',
      'create',
      'update',
      'delete',
      'import',
      'export',
      'syncResources',
      'syncTables',
      'syncFields',
      'syncRows',
    ].includes(context.request.action)
  );
}

function pickRecord(params: Record<string, unknown> | undefined): Record<string, unknown> {
  const record = params?.record;
  return isRecord(record) ? record : (params ?? {});
}

function isInvokeResult(value: unknown): value is AdminHostInvokeResult {
  return isRecord(value) && typeof value.ok === 'boolean';
}

function buildDictionaryMutationParams(
  runtimeContext: AdminHostRuntimeContext,
  request: AdminHostInvokeRequest,
  pageModule: AdminPageModule,
): LocodeAdminDictionaryMutationParams | AdminHostInvokeResult {
  const topUnit = runtimeContext.topUnit?.trim();
  if (!topUnit) {
    return {
      ok: false,
      reason:
        '\u6570\u636e\u5b57\u5178\u9700\u8981 topUnit \u540e\u624d\u80fd\u6267\u884c\u64cd\u4f5c',
      data: {
        viewId: request.viewId,
        action: request.action,
        hostNamespace: pageModule.hostNamespace,
      },
    };
  }
  const record = pickRecord(request.params);
  const rowId = typeof request.params?.rowId === 'string' ? request.params.rowId : undefined;
  const catalogCode = pickString(record, pageModule.layout.primaryKey) ?? rowId;
  return {
    topUnit,
    ...(catalogCode ? { catalogCode } : {}),
    record: {
      ...record,
      topUnit,
      ...(catalogCode ? { catalogCode } : {}),
    },
  };
}

function buildDictionaryImportParams(
  runtimeContext: AdminHostRuntimeContext,
  request: AdminHostInvokeRequest,
  pageModule: AdminPageModule,
): LocodeAdminDictionaryImportParams | AdminHostInvokeResult {
  const params = buildDictionaryMutationParams(runtimeContext, request, pageModule);
  if (isInvokeResult(params)) return params;
  return {
    ...params,
    file: request.params?.file,
  };
}

function buildDictionarySyncParams(
  runtimeContext: AdminHostRuntimeContext,
  request: AdminHostInvokeRequest,
  pageModule: AdminPageModule,
): LocodeAdminDictionarySyncParams | AdminHostInvokeResult {
  const topUnit = runtimeContext.topUnit?.trim();
  if (!topUnit) {
    return {
      ok: false,
      reason:
        '\u6570\u636e\u5b57\u5178\u9700\u8981 topUnit \u540e\u624d\u80fd\u6267\u884c\u64cd\u4f5c',
      data: {
        viewId: request.viewId,
        action: request.action,
        hostNamespace: pageModule.hostNamespace,
      },
    };
  }
  const record = pickRecord(request.params);
  return {
    topUnit,
    record: {
      ...record,
      topUnit,
    },
  };
}

export function createLocodeDictionaryAdminHostAdapter({
  executeCommand,
}: CreateLocodeDictionaryAdminHostAdapterOptions): AdminHostAdapter {
  return {
    id: 'locode.admin.dictionary-host',
    order: 5,
    supports: supportsDictionaryAction,
    async invoke({ request, pageModule, runtimeContext }): Promise<AdminHostInvokeResult> {
      switch (request.action) {
        case 'list':
        case 'refresh': {
          const params = buildDictionaryListParams(runtimeContext, request);
          if (!params) {
            return {
              ok: false,
              reason: '\u6570\u636e\u5b57\u5178\u9700\u8981 topUnit \u540e\u624d\u80fd\u67e5\u8be2',
              data: {
                viewId: request.viewId,
                action: request.action,
                hostNamespace: pageModule.hostNamespace,
              },
            };
          }

          const payload = await executeCommand(LOCODE_ADMIN_DICTIONARY_COMMAND_IDS.list, params);
          const result = normalizeLocodeAdminDictionaryListResult(payload);
          return {
            ok: true,
            reason:
              '\u6570\u636e\u5b57\u5178\u5df2\u901a\u8fc7 IDE \u5bbf\u4e3b\u547d\u4ee4\u8bfb\u53d6',
            data: buildListData(pageModule, request, runtimeContext, result),
          };
        }
        case 'detail': {
          const params = buildDictionaryMutationParams(runtimeContext, request, pageModule);
          if (isInvokeResult(params)) return params;
          if (!params.catalogCode) {
            return { ok: false, reason: '\u7f3a\u5c11\u5b57\u5178\u7f16\u7801 catalogCode' };
          }
          const payload = await executeCommand(LOCODE_ADMIN_DICTIONARY_COMMAND_IDS.detail, params);
          return {
            ok: true,
            reason: '\u6570\u636e\u5b57\u5178\u8be6\u60c5\u5df2\u8bfb\u53d6',
            data: payload,
          };
        }
        case 'create':
        case 'update': {
          const params = buildDictionaryMutationParams(runtimeContext, request, pageModule);
          if (isInvokeResult(params)) return params;
          const payload = await executeCommand(
            request.action === 'create'
              ? LOCODE_ADMIN_DICTIONARY_COMMAND_IDS.create
              : LOCODE_ADMIN_DICTIONARY_COMMAND_IDS.update,
            params,
          );
          return {
            ok: true,
            reason:
              request.action === 'create'
                ? '\u6570\u636e\u5b57\u5178\u5df2\u521b\u5efa'
                : '\u6570\u636e\u5b57\u5178\u5df2\u66f4\u65b0',
            data: payload,
          };
        }
        case 'delete': {
          const params = buildDictionaryMutationParams(runtimeContext, request, pageModule);
          if (isInvokeResult(params)) return params;
          if (!params.catalogCode) {
            return { ok: false, reason: '\u7f3a\u5c11\u5b57\u5178\u7f16\u7801 catalogCode' };
          }
          const payload = await executeCommand(LOCODE_ADMIN_DICTIONARY_COMMAND_IDS.delete, params);
          return { ok: true, reason: '\u6570\u636e\u5b57\u5178\u5df2\u5220\u9664', data: payload };
        }
        case 'import': {
          const params = buildDictionaryImportParams(runtimeContext, request, pageModule);
          if (isInvokeResult(params)) return params;
          if (!params.catalogCode) {
            return { ok: false, reason: '\u7f3a\u5c11\u5b57\u5178\u7f16\u7801 catalogCode' };
          }
          if (!params.file) {
            return {
              ok: false,
              reason: '\u8bf7\u9009\u62e9\u8981\u5bfc\u5165\u7684 Excel \u6587\u4ef6',
            };
          }
          const payload = await executeCommand(LOCODE_ADMIN_DICTIONARY_COMMAND_IDS.import, params);
          return { ok: true, reason: '\u6570\u636e\u5b57\u5178\u5df2\u5bfc\u5165', data: payload };
        }
        case 'export': {
          const params = buildDictionaryMutationParams(runtimeContext, request, pageModule);
          if (isInvokeResult(params)) return params;
          if (!params.catalogCode) {
            return { ok: false, reason: '\u7f3a\u5c11\u5b57\u5178\u7f16\u7801 catalogCode' };
          }
          const payload = await executeCommand(LOCODE_ADMIN_DICTIONARY_COMMAND_IDS.export, params);
          return { ok: true, reason: '\u6570\u636e\u5b57\u5178\u5df2\u5bfc\u51fa', data: payload };
        }
        case 'syncResources':
        case 'syncTables':
        case 'syncFields':
        case 'syncRows': {
          const params = buildDictionarySyncParams(runtimeContext, request, pageModule);
          if (isInvokeResult(params)) return params;
          const commandId =
            request.action === 'syncResources'
              ? LOCODE_ADMIN_DICTIONARY_COMMAND_IDS.syncResources
              : request.action === 'syncTables'
                ? LOCODE_ADMIN_DICTIONARY_COMMAND_IDS.syncTables
                : request.action === 'syncFields'
                  ? LOCODE_ADMIN_DICTIONARY_COMMAND_IDS.syncFields
                  : LOCODE_ADMIN_DICTIONARY_COMMAND_IDS.syncRows;
          const payload = await executeCommand(commandId, params);
          return {
            ok: true,
            reason: '\u6570\u636e\u5b57\u5178\u540c\u6b65\u6570\u636e\u5df2\u8bfb\u53d6',
            data: payload,
          };
        }
        default:
          return { ok: false, reason: '\u672a\u5b9e\u73b0 action: ' + request.action };
      }
    },
  };
}
export function buildLocodeDictionaryListRequestQuery(
  input: LocodeAdminDictionaryListParams,
): Record<string, unknown> {
  return {
    topUnit: input.topUnit,
    ...(input.query.catalogCode ? { '(like)catalogCode_lk': input.query.catalogCode } : {}),
    ...(input.query.catalogName ? { '(like)catalogName_lk': input.query.catalogName } : {}),
    ...(input.query.catalogType ? { catalogType: input.query.catalogType } : {}),
    ...(input.page?.pageNo ? { pageNo: input.page.pageNo } : {}),
    ...(input.page?.pageSize ? { pageSize: input.page.pageSize } : {}),
  };
}
