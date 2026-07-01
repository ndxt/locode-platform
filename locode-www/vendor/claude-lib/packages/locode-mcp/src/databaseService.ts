import { type LocodeBackendClient } from './client.js';
import type {
  LocodeApplicationInfo,
  LocodeDatabaseDeleteTableRowsInput,
  LocodeDatabaseInsertTableRowsInput,
  LocodeDatabaseRelationContext,
  LocodeDatabaseReadContextInput,
  LocodeDatabaseReadContextResult,
  LocodeDatabaseReadTableDataInput,
  LocodeDatabaseReadTableDataResult,
  LocodeDatabaseResourceListResult,
  LocodeDatabaseResourceSummary,
  LocodeDatabaseSeedMockDataInput,
  LocodeDatabaseTableOption,
  LocodeDatabaseTableSelector,
  LocodeDatabaseUpdateTableRowsInput,
  LocodeDatabaseWriteResult,
} from './types.js';
import {
  extractList,
  firstNumber,
  firstString,
  isRecord,
  normalizeString,
  parseOptionalJsonObject,
} from './utils.js';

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
    const relationResult = await this.readMetadataRelations(tables);
    const table = selectTable(tables, input);
    const issues: string[] = [...relationResult.issues];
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
        ...(relationResult.relations.length > 0 ? { relations: relationResult.relations } : {}),
      },
      ...(tableContext ? { tableContext } : {}),
      issues,
    };
  }

  async readTableData(
    input: LocodeDatabaseReadTableDataInput,
  ): Promise<LocodeDatabaseReadTableDataResult> {
    const { table } = await this.resolveDatabaseTable(input);
    const pageNo = positiveInteger(input.pageNo, 1);
    const pageSize = positiveInteger(input.pageSize, 20);
    const payload = await this.options.client.request<unknown>(`/res/data/${table.tableId}/list`, {
      query: { ...(isRecord(input.query) ? input.query : {}), pageNo, pageSize },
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
      tableId: table.tableId,
      tableName: table.tableName,
      rows,
      pageNo: firstNumber(pageDesc, ['pageNo', 'currentPage', 'pageIndex']) ?? pageNo,
      pageSize: firstNumber(pageDesc, ['pageSize']) ?? pageSize,
      ...(total !== undefined ? { total } : {}),
    };
  }

  async insertTableRows(
    input: LocodeDatabaseInsertTableRowsInput,
  ): Promise<LocodeDatabaseWriteResult> {
    const resolved = await this.resolveDatabaseTable(input);
    const rows = normalizeRowsInput(input.rows, 'rows').map((row) =>
      normalizeRowForTable(row, resolved),
    );
    const preview = [createWritePreview(resolved, rows)];
    if (input.confirmWrite !== true) return createWriteResult('insert', false, preview);
    for (const row of rows) {
      await this.options.client.request<unknown>(`/res/data/${resolved.table.tableId}`, {
        method: 'POST',
        body: row,
      });
    }
    return createWriteResult(
      'insert',
      true,
      preview,
      [],
      [createWrittenSummary(resolved, rows.length)],
    );
  }

  async updateTableRows(
    input: LocodeDatabaseUpdateTableRowsInput,
  ): Promise<LocodeDatabaseWriteResult> {
    const resolved = await this.resolveDatabaseTable(input);
    const updates = Array.isArray(input.updates) ? input.updates : [];
    if (updates.length === 0) throw new Error('updates is required.');
    const rows = updates.map((update, index) => {
      if (!isRecord(update.pk) || Object.keys(update.pk).length === 0) {
        throw new Error(`updates[${index}].pk is required.`);
      }
      if (!isRecord(update.values) || Object.keys(update.values).length === 0) {
        throw new Error(`updates[${index}].values is required.`);
      }
      return {
        ...normalizeRowForTable(update.pk, resolved),
        ...normalizeRowForTable(update.values, resolved),
      };
    });
    const preview = [createWritePreview(resolved, rows)];
    if (input.confirmWrite !== true) return createWriteResult('update', false, preview);
    for (const row of rows) {
      await this.options.client.request<unknown>(`/res/data/${resolved.table.tableId}`, {
        method: 'PUT',
        body: row,
      });
    }
    return createWriteResult(
      'update',
      true,
      preview,
      [],
      [createWrittenSummary(resolved, rows.length)],
    );
  }

  async deleteTableRows(
    input: LocodeDatabaseDeleteTableRowsInput,
  ): Promise<LocodeDatabaseWriteResult> {
    const resolved = await this.resolveDatabaseTable(input);
    const keys = normalizeRowsInput(input.keys, 'keys').map((row) =>
      normalizeRowForTable(row, resolved),
    );
    const preview = [createWritePreview(resolved, keys)];
    if (input.confirmWrite !== true) return createWriteResult('delete', false, preview);
    for (const key of keys) {
      await this.options.client.request<unknown>(`/res/data/${resolved.table.tableId}`, {
        method: 'DELETE',
        query: key,
      });
    }
    return createWriteResult(
      'delete',
      true,
      preview,
      [],
      [createWrittenSummary(resolved, keys.length)],
    );
  }

  async seedMockData(input: LocodeDatabaseSeedMockDataInput): Promise<LocodeDatabaseWriteResult> {
    const tablesInput = Array.isArray(input.tables) ? input.tables : [];
    if (tablesInput.length === 0) throw new Error('tables is required.');

    const resource = await this.resolveResource(input.resourceId);
    const tables = await this.readMetadataTables(resource.serviceId);
    const relationResult = await this.readMetadataRelations(tables);
    const groups = await Promise.all(
      tablesInput.map(async (tableInput, tableIndex) => {
        const table = selectTable(tables, {
          resourceId: input.resourceId,
          tableId: tableInput.tableId,
          tableName: tableInput.tableName,
          tableKey: tableInput.tableKey,
        });
        if (!table) {
          throw new Error(`tables[${tableIndex}] 未匹配到元数据表。`);
        }
        const columns = await this.readMetadataTableContext(table).then(
          (context) => context.columns,
        );
        const resolved = createResolvedDatabaseTable(resource, table, columns);
        const rawRows = normalizeRowsInput(tableInput.rows, `tables[${tableIndex}].rows`);
        const rows = rawRows.map((row) =>
          normalizeRowForTable(row, resolved, new Set(['_mockRef', '_relationRefs'])),
        );
        return {
          input: tableInput,
          resolved,
          rawRows,
          rows,
          originalIndex: tableIndex,
        };
      }),
    );

    applySeedRelationRefs(groups, relationResult.relations);
    const orderedGroups = orderSeedGroups(groups, relationResult.relations);
    const preview = orderedGroups.map((group) => createWritePreview(group.resolved, group.rows));
    if (input.confirmWrite !== true)
      return createWriteResult('seed', false, preview, relationResult.issues);
    for (const group of orderedGroups) {
      for (const row of group.rows) {
        await this.options.client.request<unknown>(`/res/data/${group.resolved.table.tableId}`, {
          method: 'POST',
          body: row,
        });
      }
    }
    return createWriteResult(
      'seed',
      true,
      preview,
      relationResult.issues,
      orderedGroups.map((group) => createWrittenSummary(group.resolved, group.rows.length)),
    );
  }

  private async resolveDatabaseTable(
    input: LocodeDatabaseTableSelector,
  ): Promise<ResolvedDatabaseTable> {
    if (!hasTableSelector(input)) {
      throw new Error('tableId/tableName/tableKey is required.');
    }
    const resource = await this.resolveResource(input.resourceId);
    const tables = await this.readMetadataTables(resource.serviceId);
    const table = selectTable(tables, input);
    if (!table) {
      throw new Error(
        '未从元数据表列表中匹配到目标表；请确认 resourceId/tableId/tableName/tableKey。',
      );
    }
    const tableContext = await this.readMetadataTableContext(table);
    return createResolvedDatabaseTable(resource, table, tableContext.columns);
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

  private async readMetadataRelations(tables: LocodeDatabaseTableOption[]): Promise<{
    relations: LocodeDatabaseRelationContext[];
    issues: string[];
  }> {
    const tableById = new Map(tables.map((table) => [table.tableId, table]));
    const relationById = new Map<string, LocodeDatabaseRelationContext>();
    const issues: string[] = [];
    const batchSize = 8;

    for (let offset = 0; offset < tables.length; offset += batchSize) {
      const batch = tables.slice(offset, offset + batchSize);
      await Promise.all(
        batch.map(async (table) => {
          try {
            const payload = await this.options.client.request<unknown>(
              `/res/meta/relations/${encodeURIComponent(table.tableId)}`,
              {
                query: { pageSize: -1 },
              },
            );
            for (const item of extractList<unknown>(payload)) {
              const relation = normalizeMetadataRelation(item, tableById);
              if (!relation) continue;
              relationById.set(relation.relationId, relation);
            }
          } catch (error) {
            issues.push(
              `读取表 ${table.tableName} 的元数据关联关系失败：${
                error instanceof Error ? error.message : String(error)
              }`,
            );
          }
        }),
      );
    }

    return {
      relations: [...relationById.values()],
      issues,
    };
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

interface ResolvedColumn {
  propertyName: string;
  columnName?: string;
  aliases: Set<string>;
}

interface ResolvedDatabaseTable {
  resource: LocodeDatabaseResourceSummary;
  table: LocodeDatabaseTableOption;
  columns: ResolvedColumn[];
  columnByAlias: Map<string, ResolvedColumn>;
}

interface SeedTableGroup {
  input: LocodeDatabaseSeedMockDataInput['tables'][number];
  resolved: ResolvedDatabaseTable;
  rawRows: Record<string, unknown>[];
  rows: Record<string, unknown>[];
  originalIndex: number;
}

function createResolvedDatabaseTable(
  resource: LocodeDatabaseResourceSummary,
  table: LocodeDatabaseTableOption,
  rawColumns: Record<string, unknown>[],
): ResolvedDatabaseTable {
  const columns = rawColumns.flatMap(normalizeResolvedColumn);
  const columnByAlias = new Map<string, ResolvedColumn>();
  for (const column of columns) {
    for (const alias of column.aliases) {
      if (!columnByAlias.has(alias)) columnByAlias.set(alias, column);
    }
  }
  return { resource, table, columns, columnByAlias };
}

function normalizeResolvedColumn(value: Record<string, unknown>): ResolvedColumn[] {
  const propertyName =
    firstString(value, ['propertyName', 'fieldName', 'name']) ??
    firstString(value, ['columnName', 'columnCode']);
  if (!propertyName) return [];
  const columnName = firstString(value, ['columnName', 'columnCode']);
  const aliases = new Set<string>();
  for (const alias of [propertyName, columnName]) {
    const normalized = normalizeColumnAlias(alias);
    if (normalized) aliases.add(normalized);
  }
  return [
    {
      propertyName,
      ...(columnName ? { columnName } : {}),
      aliases,
    },
  ];
}

function normalizeRowsInput(value: unknown, fieldName: string): Record<string, unknown>[] {
  if (!Array.isArray(value) || value.length === 0) {
    throw new Error(`${fieldName} is required.`);
  }
  return value.map((row, index) => {
    if (!isRecord(row)) throw new Error(`${fieldName}[${index}] must be an object.`);
    return { ...row };
  });
}

function normalizeRowForTable(
  row: Record<string, unknown>,
  resolved: ResolvedDatabaseTable,
  ignoredKeys = new Set<string>(),
): Record<string, unknown> {
  const normalizedRow: Record<string, unknown> = {};
  const unknownKeys: string[] = [];
  for (const [rawKey, value] of Object.entries(row)) {
    if (ignoredKeys.has(rawKey)) continue;
    const alias = normalizeColumnAlias(rawKey);
    const column = alias ? resolved.columnByAlias.get(alias) : undefined;
    if (!column) {
      unknownKeys.push(rawKey);
      continue;
    }
    const previousValue = normalizedRow[column.propertyName];
    if (previousValue !== undefined && previousValue !== value) {
      throw new Error(
        `表 ${resolved.table.tableName} 字段 ${column.propertyName} 同时收到多个不同值。`,
      );
    }
    normalizedRow[column.propertyName] = value;
  }
  if (unknownKeys.length > 0) {
    throw new Error(`表 ${resolved.table.tableName} 包含未知字段：${unknownKeys.join(', ')}`);
  }
  if (Object.keys(normalizedRow).length === 0) {
    throw new Error(`表 ${resolved.table.tableName} 的行数据不能为空。`);
  }
  return normalizedRow;
}

function createWritePreview(
  resolved: ResolvedDatabaseTable,
  rows: Record<string, unknown>[],
): LocodeDatabaseWriteResult['preview'][number] {
  return {
    tableId: resolved.table.tableId,
    tableName: resolved.table.tableName,
    rowCount: rows.length,
    rows: rows.map((row) => ({ ...row })),
  };
}

function createWrittenSummary(
  resolved: ResolvedDatabaseTable,
  rowCount: number,
): NonNullable<LocodeDatabaseWriteResult['written']>[number] {
  return {
    tableId: resolved.table.tableId,
    tableName: resolved.table.tableName,
    rowCount,
  };
}

function createWriteResult(
  operation: LocodeDatabaseWriteResult['operation'],
  confirmed: boolean,
  preview: LocodeDatabaseWriteResult['preview'],
  issues: string[] = [],
  written?: LocodeDatabaseWriteResult['written'],
): LocodeDatabaseWriteResult {
  return {
    operation,
    confirmed,
    requiresConfirmation: !confirmed,
    preview,
    issues: confirmed
      ? issues
      : [...issues, '写入预览：传 confirmWrite:true 后才会调用后台 /res/data 写入真实业务表。'],
    ...(written ? { written } : {}),
  };
}

function applySeedRelationRefs(
  groups: SeedTableGroup[],
  relations: LocodeDatabaseRelationContext[],
): void {
  const parentRowsByRef = new Map<
    string,
    { group: SeedTableGroup; row: Record<string, unknown> }
  >();

  for (const group of groups) {
    group.rawRows.forEach((rawRow, rowIndex) => {
      const ref = normalizeString(rawRow._mockRef);
      if (!ref) return;
      if (parentRowsByRef.has(ref)) {
        throw new Error(`模拟数据引用 ${ref} 重复。`);
      }
      parentRowsByRef.set(ref, { group, row: group.rows[rowIndex] ?? {} });
    });
  }

  for (const childGroup of groups) {
    childGroup.rawRows.forEach((rawRow, rowIndex) => {
      if (!isRecord(rawRow._relationRefs)) return;
      const childRow = childGroup.rows[rowIndex];
      if (!childRow) return;
      for (const [parentSelector, rawRef] of Object.entries(rawRow._relationRefs)) {
        const ref = normalizeString(rawRef);
        if (!ref)
          throw new Error(
            `表 ${childGroup.resolved.table.tableName} 的 _relationRefs 包含空引用。`,
          );
        const parent = parentRowsByRef.get(ref);
        if (!parent) throw new Error(`未找到 _mockRef=${ref} 的父表模拟数据。`);
        const parentGroup = parent.group;
        if (!matchesTableSelector(parentGroup.resolved.table, parentSelector)) {
          throw new Error(`_relationRefs.${parentSelector} 与 _mockRef=${ref} 所在父表不匹配。`);
        }
        const relation = relations.find(
          (item) =>
            item.parentTableId === parentGroup.resolved.table.tableId &&
            item.childTableId === childGroup.resolved.table.tableId,
        );
        if (!relation) {
          throw new Error(
            `未找到 ${parentGroup.resolved.table.tableName} -> ${childGroup.resolved.table.tableName} 的元数据关联关系。`,
          );
        }
        for (const [parentColumn, childColumn] of Object.entries(relation.relationDetail)) {
          const parentField = resolveColumnProperty(parentGroup.resolved, parentColumn);
          const childField = resolveColumnProperty(childGroup.resolved, childColumn);
          const parentValue = parent.row[parentField];
          if (parentValue === undefined || parentValue === null) {
            throw new Error(
              `父表 ${parentGroup.resolved.table.tableName}.${parentField} 没有可用于填充子表外键的值。`,
            );
          }
          const currentValue = childRow[childField];
          if (currentValue !== undefined && currentValue !== parentValue) {
            throw new Error(
              `子表 ${childGroup.resolved.table.tableName}.${childField} 已有值，与父表引用值不一致。`,
            );
          }
          childRow[childField] = parentValue;
        }
      }
    });
  }
}

function orderSeedGroups(
  groups: SeedTableGroup[],
  relations: LocodeDatabaseRelationContext[],
): SeedTableGroup[] {
  const remaining = new Map(groups.map((group) => [group.resolved.table.tableId, group]));
  const ordered: SeedTableGroup[] = [];
  const selectedTableIds = new Set(remaining.keys());
  while (remaining.size > 0) {
    const next = groups.find((group) => {
      if (!remaining.has(group.resolved.table.tableId)) return false;
      return !relations.some(
        (relation) =>
          relation.childTableId === group.resolved.table.tableId &&
          selectedTableIds.has(relation.parentTableId) &&
          remaining.has(relation.parentTableId),
      );
    });
    if (!next) throw new Error('模拟数据表之间存在环形关系，无法自动排序写入。');
    ordered.push(next);
    remaining.delete(next.resolved.table.tableId);
  }
  return ordered;
}

function resolveColumnProperty(resolved: ResolvedDatabaseTable, columnName: string): string {
  const alias = normalizeColumnAlias(columnName);
  const column = alias ? resolved.columnByAlias.get(alias) : undefined;
  if (!column) {
    throw new Error(`表 ${resolved.table.tableName} 未找到关联字段 ${columnName}。`);
  }
  return column.propertyName;
}

function matchesTableSelector(table: LocodeDatabaseTableOption, selector: string): boolean {
  const normalizedSelector = normalizeTableName(selector);
  return Boolean(
    normalizedSelector &&
    (normalizeTableName(table.tableId) === normalizedSelector ||
      normalizeTableName(table.tableName) === normalizedSelector ||
      normalizeTableName(table.tableLabelName) === normalizedSelector),
  );
}

function normalizeColumnAlias(value: unknown): string | undefined {
  const normalized = normalizeString(value);
  return normalized ? normalized.replace(/[^a-z0-9]/gi, '').toLowerCase() : undefined;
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

function normalizeMetadataRelation(
  value: unknown,
  tableById: Map<string, LocodeDatabaseTableOption>,
): LocodeDatabaseRelationContext | undefined {
  if (!isRecord(value)) return undefined;
  const relationId = firstString(value, ['relationId', 'id']);
  const relationName = firstString(value, ['relationName', 'name']);
  const parentTableId = firstString(value, ['parentTableId']);
  const childTableId = firstString(value, ['childTableId']);
  const relationDetail = normalizeRelationDetail(value.relationDetail);
  if (!relationId || !relationName || !parentTableId || !childTableId || !relationDetail) {
    return undefined;
  }
  const parentTableName =
    firstRelationTableName(value, ['parentTableName', 'parentTable', 'parentName']) ??
    tableById.get(parentTableId)?.tableName;
  const childTableName =
    firstRelationTableName(value, ['childTableName', 'childTable', 'childName']) ??
    tableById.get(childTableId)?.tableName;
  const relationComment = firstString(value, ['relationComment', 'comment']);
  return {
    relationId,
    relationName,
    ...(relationComment ? { relationComment } : {}),
    parentTableId,
    ...(parentTableName ? { parentTableName } : {}),
    childTableId,
    ...(childTableName ? { childTableName } : {}),
    relationDetail,
  };
}

function firstRelationTableName(
  record: Record<string, unknown>,
  keys: string[],
): string | undefined {
  for (const key of keys) {
    const value = record[key];
    if (typeof value === 'string' && value.trim()) return value.trim();
    if (isRecord(value)) {
      const nestedName = firstString(value, ['tableName', 'name', 'tableLabelName']);
      if (nestedName) return nestedName;
    }
  }
  return undefined;
}

function normalizeRelationDetail(value: unknown): Record<string, string> | undefined {
  const rawDetail = parseOptionalJsonObject(value);
  if (!rawDetail) return undefined;
  const relationDetail: Record<string, string> = {};
  for (const [rawParentColumn, rawChildColumn] of Object.entries(rawDetail)) {
    const parentColumn = normalizeString(rawParentColumn);
    const childColumn = normalizeString(rawChildColumn);
    if (parentColumn && childColumn) {
      relationDetail[parentColumn] = childColumn;
    }
  }
  return Object.keys(relationDetail).length > 0 ? relationDetail : undefined;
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
