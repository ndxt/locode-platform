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
} as const;

export interface LocodeAdminDictionaryCatalogRow extends Record<string, unknown> {
  catalogCode: string;
  catalogName: string;
  catalogType: string;
  catalogDesc?: string | undefined;
  lastUpdateTime?: string | undefined;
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

function supportsDictionaryList(context: AdminHostAdapterContext): boolean {
  return (
    context.pageModule.viewId === 'admin.resource.dictionary' &&
    context.pageModule.hostNamespace === 'admin.resource.dictionary' &&
    context.pageModule.authorizationScope === 'admin' &&
    context.pageModule.businessDomain === 'resource' &&
    (context.request.action === 'list' || context.request.action === 'refresh')
  );
}

export function createLocodeDictionaryAdminHostAdapter({
  executeCommand,
}: CreateLocodeDictionaryAdminHostAdapterOptions): AdminHostAdapter {
  return {
    id: 'locode.admin.dictionary-host',
    order: 5,
    supports: supportsDictionaryList,
    async invoke({ request, pageModule, runtimeContext }): Promise<AdminHostInvokeResult> {
      const params = buildDictionaryListParams(runtimeContext, request);
      if (!params) {
        return {
          ok: false,
          reason: '数据字典需要 topUnit 后才能查询',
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
        reason: '数据字典已通过 IDE 宿主命令读取',
        data: buildListData(pageModule, request, runtimeContext, result),
      };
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
