import { type LocodeBackendClient } from './client.js';
import type {
  LocodeApplicationInfo,
  LocodeDatabaseReadContextInput,
  LocodeDatabaseReadContextResult,
  LocodeDatabaseReadTableDataInput,
  LocodeDatabaseReadTableDataResult,
  LocodeDatabaseResourceListResult,
  LocodeDatabaseResourceSummary,
  LocodeDatabaseTableOption,
} from './types.js';
import { extractList, firstNumber, firstString, isRecord, normalizeString } from './utils.js';

export class LocodeDatabaseService {
  constructor(
    private readonly options: {
      applicationId: string;
      client: LocodeBackendClient;
      getApplicationInfo: () => Promise<LocodeApplicationInfo>;
    },
  ) {}

  async listResources(): Promise<LocodeDatabaseResourceListResult> {
    const application = await this.options.getApplicationInfo();
    const [boundResources, allResources] = await Promise.all([
      this.readBoundResources(),
      application.topUnit ? this.readAllResources(application.topUnit).catch(() => []) : [],
    ]);
    const boundIds = new Set(boundResources.map((resource) => resource.serviceId));
    const referenceableResources = allResources.filter(
      (resource) => !boundIds.has(resource.serviceId),
    );
    const defaultResource =
      boundResources.find((resource) => resource.asDefault?.toUpperCase() === 'T') ??
      boundResources[0] ??
      referenceableResources[0];
    return {
      application,
      boundResources,
      referenceableResources,
      ...(defaultResource ? { defaultResource } : {}),
    };
  }

  async readContext(
    input: LocodeDatabaseReadContextInput = {},
  ): Promise<LocodeDatabaseReadContextResult> {
    const resource = await this.resolveResource(input.resourceId);
    const tables = await this.readMetadataTables(resource.serviceId);
    const table = selectTable(tables, input);
    const issues: string[] = [];
    let tableContext: LocodeDatabaseReadContextResult['tableContext'];
    if (hasTableSelector(input)) {
      if (!table) {
        issues.push(
          '未从元数据表列表中匹配到目标表；请确认 resourceId/tableId/tableName/tableKey。',
        );
      } else {
        tableContext = await this.readMetadataTableContext(table);
      }
    }
    return {
      resource,
      context: {
        type: 'database-er-ai-context',
        version: 1,
        resourceId: resource.serviceId,
        ...(resource.serviceName ? { resourceName: resource.serviceName } : {}),
        tables,
      },
      ...(tableContext ? { tableContext } : {}),
      issues,
    };
  }

  async readTableData(
    input: LocodeDatabaseReadTableDataInput,
  ): Promise<LocodeDatabaseReadTableDataResult> {
    const tableId = normalizeString(input.tableId);
    if (!tableId) throw new Error('tableId is required.');
    const pageNo = positiveInteger(input.pageNo, 1);
    const pageSize = positiveInteger(input.pageSize, 20);
    const payload = await this.options.client.request<unknown>(`/res/data/${tableId}/list`, {
      query: { pageNo, pageSize },
    });
    const rows = extractList<unknown>(payload)
      .filter(isRecord)
      .map((row) => ({ ...row }));
    const pageDesc = isRecord(payload) && isRecord(payload.pageDesc) ? payload.pageDesc : undefined;
    const total = firstNumber(pageDesc, [
      'totalRows',
      'totalCount',
      'total',
      'recordCount',
      'rowsCount',
    ]);
    return {
      tableId,
      rows,
      pageNo: firstNumber(pageDesc, ['pageNo', 'currentPage', 'pageIndex']) ?? pageNo,
      pageSize: firstNumber(pageDesc, ['pageSize']) ?? pageSize,
      ...(total !== undefined ? { total } : {}),
    };
  }

  private async resolveResource(
    resourceId: string | undefined,
  ): Promise<LocodeDatabaseResourceSummary> {
    const normalizedResourceId = normalizeString(resourceId);
    const resources = await this.listResources();
    const resource = normalizedResourceId
      ? [...resources.boundResources, ...resources.referenceableResources].find(
          (item) => item.serviceId === normalizedResourceId,
        )
      : resources.defaultResource;
    if (!resource) {
      throw new Error('当前应用没有可用数据库资源。');
    }
    return resource;
  }

  private async readBoundResources(): Promise<LocodeDatabaseResourceSummary[]> {
    const payload = await this.options.client.request<unknown>(
      `/app/info/resources/services/${this.options.applicationId}`,
      {
        query: { pageNo: 1, pageSize: 500, serviceType: 'D' },
      },
    );
    return normalizeResourceList(payload);
  }

  private async readAllResources(topUnit: string): Promise<LocodeDatabaseResourceSummary[]> {
    const payload = await this.options.client.request<unknown>('/res/service', {
      query: { topUnit, pageNo: 1, pageSize: 500, serviceType: 'D' },
    });
    return normalizeResourceList(payload);
  }

  private async readMetadataTables(resourceId: string): Promise<LocodeDatabaseTableOption[]> {
    const payload = await this.options.client.request<unknown>(`/res/meta/tables/${resourceId}`, {
      query: { pageNo: 1, pageSize: 500 },
    });
    return extractList<unknown>(payload).flatMap(normalizeMetadataTable);
  }

  private async readMetadataTableContext(
    table: LocodeDatabaseTableOption,
  ): Promise<NonNullable<LocodeDatabaseReadContextResult['tableContext']>> {
    const [rawTablePayload, rawColumnsPayload] = await Promise.all([
      this.options.client.request<unknown>(`/res/meta/table/${table.tableId}`),
      this.options.client.request<unknown>(`/res/meta/columns/${table.tableId}`, {
        query: { tableId: table.tableId, pageNo: 1, pageSize: 500 },
      }),
    ]);
    const rawTable = isRecord(rawTablePayload) ? rawTablePayload : table.raw;
    const columns = extractList<unknown>(rawColumnsPayload)
      .filter(isRecord)
      .map((column) => ({ ...column }));
    return {
      type: 'database-er-ai-table-context',
      version: 1,
      tableId: table.tableId,
      tableName: firstString(rawTable, ['tableName', 'name']) ?? table.tableName,
      ...((firstString(rawTable, ['tableLabelName']) ?? table.tableLabelName)
        ? { tableLabelName: firstString(rawTable, ['tableLabelName']) ?? table.tableLabelName }
        : {}),
      columns,
      rawTable,
    };
  }
}

function normalizeResourceList(value: unknown): LocodeDatabaseResourceSummary[] {
  return extractList<unknown>(value).flatMap(normalizeResource);
}

function normalizeResource(value: unknown): LocodeDatabaseResourceSummary[] {
  if (!isRecord(value)) return [];
  const serviceId = firstString(value, ['serviceId', 'databaseId', 'id']);
  if (!serviceId) return [];
  return [
    {
      serviceId,
      ...(firstString(value, ['serviceName', 'databaseName', 'name'])
        ? { serviceName: firstString(value, ['serviceName', 'databaseName', 'name']) }
        : {}),
      ...(firstString(value, ['dbtype', 'databaseType'])
        ? { dbtype: firstString(value, ['dbtype', 'databaseType']) }
        : {}),
      ...(firstString(value, ['serviceUrl', 'jdbcUrl'])
        ? { serviceUrl: firstString(value, ['serviceUrl', 'jdbcUrl']) }
        : {}),
      ...(firstString(value, ['serviceDesc', 'description'])
        ? { serviceDesc: firstString(value, ['serviceDesc', 'description']) }
        : {}),
      ...(firstString(value, ['asDefault'])
        ? { asDefault: firstString(value, ['asDefault']) }
        : {}),
      raw: { ...value },
    },
  ];
}

function normalizeMetadataTable(value: unknown): LocodeDatabaseTableOption[] {
  if (!isRecord(value)) return [];
  const tableId = firstString(value, ['tableId', 'id']);
  const tableName = firstString(value, ['tableName', 'name', 'tableLabelName']);
  if (!tableId || !tableName) return [];
  return [
    {
      tableId,
      tableName,
      ...(firstString(value, ['tableLabelName'])
        ? { tableLabelName: firstString(value, ['tableLabelName']) }
        : {}),
      raw: { ...value },
    },
  ];
}

function selectTable(
  tables: LocodeDatabaseTableOption[],
  input: LocodeDatabaseReadContextInput,
): LocodeDatabaseTableOption | undefined {
  const tableId = normalizeString(input.tableId);
  if (tableId) return tables.find((table) => table.tableId === tableId);
  const tableName = normalizeTableName(input.tableName ?? input.tableKey);
  if (!tableName) return undefined;
  return tables.find(
    (table) =>
      normalizeTableName(table.tableName) === tableName ||
      normalizeTableName(table.tableLabelName) === tableName,
  );
}

function hasTableSelector(input: LocodeDatabaseReadContextInput): boolean {
  return Boolean(
    normalizeString(input.tableId) ||
    normalizeString(input.tableName) ||
    normalizeString(input.tableKey),
  );
}

function normalizeTableName(value: unknown): string | undefined {
  const normalized = normalizeString(value);
  return normalized ? normalized.toUpperCase() : undefined;
}

function positiveInteger(value: unknown, fallback: number): number {
  if (typeof value === 'number' && Number.isInteger(value) && value > 0) return value;
  if (typeof value === 'string' && value.trim()) {
    const parsed = Number(value);
    if (Number.isInteger(parsed) && parsed > 0) return parsed;
  }
  return fallback;
}
