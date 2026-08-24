import { type LocodeBackendClient } from './client.js';
import type {
  LocodeApplicationInfo,
  LocodeDatabaseDeleteTableRowsInput,
  LocodeDatabaseDraftColumnInput,
  LocodeDatabaseDraftTableColumnsSaveInput,
  LocodeDatabaseDraftTableCreateInput,
  LocodeDatabaseDraftTableMutationResult,
  LocodeDatabaseInsertTableRowsInput,
  LocodeDatabaseMetadataRelationSaveInput,
  LocodeDatabaseMetadataRelationSaveResult,
  LocodeDatabaseMetadataColumnsUpdateInput,
  LocodeDatabaseMetadataColumnsUpdateResult,
  LocodeDatabaseMetadataSyncInput,
  LocodeDatabaseMetadataSyncResult,
  LocodeDatabasePublishSqlPreviewResult,
  LocodeDatabasePublishTableInput,
  LocodeDatabasePublishTableResult,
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
  LocodeDictionaryListInput,
  LocodeDictionaryListResult,
  LocodeDictionaryReadInput,
  LocodeDictionaryReadResult,
  LocodeMetadataColumnBehaviorField,
} from './types.js';
import {
  extractList,
  firstNumber,
  firstString,
  isRecord,
  normalizeString,
  parseOptionalJsonObject,
} from './utils.js';
import { LocodePartialWriteError } from './partialWrite.js';

export class LocodeDatabaseService {
  private readonly metadataTableContextCache = new Map<
    string,
    Promise<NonNullable<LocodeDatabaseReadContextResult['tableContext']> | undefined>
  >();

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

  async listDictionaries(
    input: LocodeDictionaryListInput = {},
  ): Promise<LocodeDictionaryListResult> {
    const application = await this.options.getApplicationInfo();
    const pageNo = positiveInteger(input.pageNo, 1);
    const pageSize = Math.min(500, positiveInteger(input.pageSize, 100));
    const payload = await this.options.client.request<unknown>('/res/dict', {
      query: {
        ...(application.topUnit ? { topUnit: application.topUnit } : {}),
        ...(normalizeString(input.catalogCode) ? { catalogCode: input.catalogCode } : {}),
        ...(normalizeString(input.catalogName) ? { catalogName: input.catalogName } : {}),
        pageNo,
        pageSize,
      },
    });
    const pageDesc = isRecord(payload) && isRecord(payload.pageDesc) ? payload.pageDesc : {};
    const catalogs = extractList<unknown>(payload).flatMap((value) => {
      if (!isRecord(value)) return [];
      const catalogCode = firstString(value, ['catalogCode', 'code']);
      if (!catalogCode) return [];
      return [
        {
          catalogCode,
          ...(firstString(value, ['catalogName', 'name'])
            ? { catalogName: firstString(value, ['catalogName', 'name']) }
            : {}),
          ...(firstString(value, ['catalogType'])
            ? { catalogType: firstString(value, ['catalogType']) }
            : {}),
          ...(firstString(value, ['topUnit']) ? { topUnit: firstString(value, ['topUnit']) } : {}),
          raw: { ...value },
        },
      ];
    });
    const requestedCatalogCode = normalizeString(input.catalogCode);
    if (
      requestedCatalogCode &&
      !catalogs.some((catalog) => catalog.catalogCode === requestedCatalogCode)
    ) {
      // GET /res/dict is scoped to the application's tenant and does not enumerate
      // platform-level dictionaries. The unified option endpoint applies the real
      // authenticated tenant-or-system visibility rule and also distinguishes an
      // existing empty catalog from a missing one.
      await this.assertDictionaryAccessible(requestedCatalogCode);
      catalogs.push({
        catalogCode: requestedCatalogCode,
        raw: { catalogCode: requestedCatalogCode, visibility: 'authenticated-tenant-or-system' },
      });
    }
    const totalFromPayload =
      firstNumber(pageDesc, ['totalRows', 'total']) ??
      firstNumber(isRecord(payload) ? payload : {}, ['total']);
    const total =
      totalFromPayload === undefined
        ? catalogs.length
        : Math.max(totalFromPayload, catalogs.length);
    return {
      ...(application.topUnit ? { topUnit: application.topUnit } : {}),
      pageNo,
      pageSize,
      ...(total !== undefined ? { total } : {}),
      catalogs,
    };
  }

  async readDictionary(input: LocodeDictionaryReadInput): Promise<LocodeDictionaryReadResult> {
    const catalogCode = normalizeString(input.catalogCode);
    if (!catalogCode) throw new Error('catalogCode is required.');
    await this.assertDictionaryAccessible(catalogCode);
    const payload = await this.options.client.request<unknown>(
      `/res/dict/details/${encodeURIComponent(catalogCode)}`,
    );
    return {
      catalogCode,
      entries: extractList<unknown>(payload).flatMap((value) => {
        if (!isRecord(value)) return [];
        const dataCode = firstString(value, ['dataCode', 'code']);
        if (!dataCode) return [];
        return [
          {
            dataCode,
            ...(firstString(value, ['dataValue', 'value', 'name'])
              ? { dataValue: firstString(value, ['dataValue', 'value', 'name']) }
              : {}),
            ...(firstString(value, ['extraCode'])
              ? { extraCode: firstString(value, ['extraCode']) }
              : {}),
            ...(firstNumber(value, ['dataOrder', 'sortNumber']) !== undefined
              ? { dataOrder: firstNumber(value, ['dataOrder', 'sortNumber']) }
              : {}),
            raw: { ...value },
          },
        ];
      }),
    };
  }

  private async assertDictionaryAccessible(catalogCode: string): Promise<void> {
    try {
      await this.options.client.request<unknown>('/res/options/query', {
        method: 'POST',
        body: {
          source: 'dictionary',
          catalogCode,
          pageNo: 1,
          pageSize: 1,
        },
      });
    } catch (error) {
      throw new Error(`数据字典不存在或当前用户不可访问：${catalogCode}`, { cause: error });
    }
  }

  async updateMetadataColumns(
    input: LocodeDatabaseMetadataColumnsUpdateInput,
  ): Promise<LocodeDatabaseMetadataColumnsUpdateResult> {
    const resource = await this.resolveResource(input.resourceId);
    const tables = await this.readMetadataTables(resource.serviceId);
    const table = selectTable(tables, input);
    if (!table) {
      throw new Error(
        '未从元数据表列表中匹配到目标表；请确认 resourceId/tableId/tableName/tableKey。',
      );
    }
    const tableContext = await this.readMetadataTableContext(table);
    const columnUpdates = normalizeMetadataColumnUpdates(input.updates);
    const prepared: LocodeDatabaseMetadataColumnsUpdateResult['columns'] = [];
    for (const update of columnUpdates) {
      const before = await this.readMetadataColumn(table.tableId, update.columnName);
      const merged = {
        ...before,
        ...update.changes,
        tableId: table.tableId,
        columnName: firstString(before, ['columnName']) ?? update.columnName,
      };
      await this.validateMetadataColumnConfiguration(merged, tableContext.columns);
      prepared.push({
        columnName: String(merged.columnName),
        endpoint: `/res/meta/column/${encodeURIComponent(table.tableId)}/${encodeURIComponent(
          String(merged.columnName),
        )}`,
        diff: metadataColumnDiff(before, merged, Object.keys(update.changes)),
        before,
        merged,
      });
    }

    const baseResult = {
      operation: 'update_metadata_columns' as const,
      resourceId: resource.serviceId,
      tableId: table.tableId,
      ...(table.tableName ? { tableName: table.tableName } : {}),
    };
    if (input.confirmWrite !== true) {
      return {
        ...baseResult,
        confirmed: false,
        requiresConfirmation: true,
        columns: prepared,
        completedCount: 0,
        issues: ['写入预览：传 confirmWrite:true 后才会逐字段更新真实元数据。'],
      };
    }

    let completedCount = 0;
    try {
      for (const item of prepared) {
        if (item.diff.length > 0) {
          await this.options.client.request<unknown>(item.endpoint, {
            method: 'PUT',
            body: item.merged,
          });
        }
        completedCount += 1;
      }
    } catch (error) {
      this.metadataTableContextCache.clear();
      const recovered = await this.rereadMetadataColumns(table.tableId, prepared);
      throw new LocodePartialWriteError(error, {
        completedCount,
        failureTarget: prepared[completedCount]?.columnName,
        result: {
          ...baseResult,
          confirmed: true,
          requiresConfirmation: false,
          columns: recovered,
          completedCount,
          issues: [
            '部分字段可能已提交；已清理元数据缓存并逐字段回读当前状态，请根据 after 继续修复。',
          ],
        } satisfies LocodeDatabaseMetadataColumnsUpdateResult,
      });
    }

    this.metadataTableContextCache.clear();
    const columns = await this.rereadMetadataColumns(table.tableId, prepared);
    return {
      ...baseResult,
      confirmed: true,
      requiresConfirmation: false,
      columns,
      completedCount,
      issues: [],
    };
  }

  async findMetadataTableContext(
    input: LocodeDatabaseReadContextInput,
  ): Promise<NonNullable<LocodeDatabaseReadContextResult['tableContext']> | undefined> {
    if (!hasTableSelector(input)) return undefined;
    const cacheKey = JSON.stringify({
      resourceId: normalizeString(input.resourceId),
      tableId: normalizeString(input.tableId),
      tableName: normalizeString(input.tableName),
      tableKey: normalizeString(input.tableKey),
    });
    const cached = this.metadataTableContextCache.get(cacheKey);
    if (cached) return await cached;
    const pending = (async () => {
      const resources = await this.listResources();
      const availableResources = [...resources.boundResources, ...resources.referenceableResources];
      const orderedResources = input.resourceId
        ? availableResources.filter((resource) => resource.serviceId === input.resourceId)
        : availableResources;
      for (const resource of orderedResources) {
        const tables = await this.readMetadataTables(resource.serviceId);
        const table = selectTable(tables, input);
        if (table) return await this.readMetadataTableContext(table);
      }
      return undefined;
    })();
    this.metadataTableContextCache.set(cacheKey, pending);
    try {
      return await pending;
    } catch (error) {
      this.metadataTableContextCache.delete(cacheKey);
      throw error;
    }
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
    await this.writeRowsWithPartialResult({
      operation: 'insert',
      resolved,
      rows,
      preview,
      method: 'POST',
    });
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
    await this.writeRowsWithPartialResult({
      operation: 'update',
      resolved,
      rows,
      preview,
      method: 'PUT',
    });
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
    await this.writeRowsWithPartialResult({
      operation: 'delete',
      resolved,
      rows: keys,
      preview,
      method: 'DELETE',
    });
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
    const written: NonNullable<LocodeDatabaseWriteResult['written']> = [];
    let completedCount = 0;
    for (const group of orderedGroups) {
      let groupWrittenCount = 0;
      try {
        for (const row of group.rows) {
          await this.options.client.request<unknown>(`/res/data/${group.resolved.table.tableId}`, {
            method: 'POST',
            body: row,
          });
          groupWrittenCount += 1;
          completedCount += 1;
        }
      } catch (error) {
        if (groupWrittenCount > 0) {
          written.push(createWrittenSummary(group.resolved, groupWrittenCount));
        }
        if (completedCount > 0) {
          throw new LocodePartialWriteError(error, {
            result: createWriteResult('seed', true, preview, relationResult.issues, written),
            completedCount,
            failureTarget: group.resolved.table.tableName,
          });
        }
        throw error;
      }
      written.push(createWrittenSummary(group.resolved, groupWrittenCount));
    }
    return createWriteResult('seed', true, preview, relationResult.issues, written);
  }

  private async writeRowsWithPartialResult(input: {
    operation: Extract<LocodeDatabaseWriteResult['operation'], 'insert' | 'update' | 'delete'>;
    resolved: ResolvedDatabaseTable;
    rows: Record<string, unknown>[];
    preview: LocodeDatabaseWriteResult['preview'];
    method: 'POST' | 'PUT' | 'DELETE';
  }): Promise<void> {
    let completedCount = 0;
    try {
      for (const row of input.rows) {
        await this.options.client.request<unknown>(
          `/res/data/${input.resolved.table.tableId}`,
          input.method === 'DELETE'
            ? { method: input.method, query: row }
            : { method: input.method, body: row },
        );
        completedCount += 1;
      }
    } catch (error) {
      if (completedCount > 0) {
        throw new LocodePartialWriteError(error, {
          result: createWriteResult(
            input.operation,
            true,
            input.preview,
            [],
            [createWrittenSummary(input.resolved, completedCount)],
          ),
          completedCount,
          failureTarget: input.resolved.table.tableName,
        });
      }
      throw error;
    }
  }

  async createDraftTable(
    input: LocodeDatabaseDraftTableCreateInput,
  ): Promise<LocodeDatabaseDraftTableMutationResult> {
    const resource = await this.resolveResource(input.resourceId);
    const tableName = requireNonEmptyString(input.tableName, 'tableName');
    const tableLabelName = requireNonEmptyString(input.tableLabelName, 'tableLabelName');
    const columns = normalizeDraftColumns(input.columns);
    const body: Record<string, unknown> = {
      serviceId: resource.serviceId,
      tableName,
      tableLabelName,
      tableComment: normalizeString(input.tableComment) ?? '',
      tableType: 'T',
      metadataJson: { columns },
    };
    if (input.confirmWrite !== true) {
      return createDraftMutationResult({
        operation: 'create_draft_table',
        confirmed: false,
        resourceId: resource.serviceId,
        tableName,
        tableLabelName,
        endpoint: '/res/table',
        method: 'POST',
        payload: body,
      });
    }

    const payload = await this.options.client.request<unknown>('/res/table', {
      method: 'POST',
      body,
    });
    const draftTable = isRecord(payload) ? { ...payload } : {};
    const tableId = firstString(draftTable, ['tableId', 'id']);
    return createDraftMutationResult({
      operation: 'create_draft_table',
      confirmed: true,
      resourceId: resource.serviceId,
      tableId,
      tableName: firstString(draftTable, ['tableName', 'name']) ?? tableName,
      tableLabelName: firstString(draftTable, ['tableLabelName']) ?? tableLabelName,
      endpoint: '/res/table',
      method: 'POST',
      payload: body,
      draftTable: {
        ...draftTable,
        ...(input.position ? { position: { ...input.position } } : {}),
      },
    });
  }

  async saveDraftTableColumns(
    input: LocodeDatabaseDraftTableColumnsSaveInput,
  ): Promise<LocodeDatabaseDraftTableMutationResult> {
    const resource = await this.resolveResource(input.resourceId);
    const draftTable = await this.resolveDraftTable(resource.serviceId, input);
    const columns = normalizeDraftColumns(input.columns);
    const currentPayload = await this.options.client.request<unknown>(
      `/res/table/${encodeURIComponent(draftTable.tableId)}`,
    );
    if (!isRecord(currentPayload)) {
      throw new Error('表结构草稿读取失败。');
    }
    const metadataJson = isRecord(currentPayload.metadataJson)
      ? { ...currentPayload.metadataJson }
      : {};
    metadataJson.columns = columns;
    const body = {
      ...currentPayload,
      tableId: draftTable.tableId,
      metadataJson,
    };
    if (input.confirmWrite !== true) {
      return createDraftMutationResult({
        operation: 'save_draft_table_columns',
        confirmed: false,
        resourceId: resource.serviceId,
        tableId: draftTable.tableId,
        tableName:
          firstString(currentPayload, ['tableName', 'name']) ??
          draftTable.tableName ??
          draftTable.tableId,
        tableLabelName: firstString(currentPayload, ['tableLabelName']),
        endpoint: '/res/table',
        method: 'PUT',
        payload: body,
      });
    }

    await this.options.client.request('/res/table', { method: 'PUT', body });
    let nextPayload: unknown;
    try {
      nextPayload = await this.options.client.request<unknown>(
        `/res/table/${encodeURIComponent(draftTable.tableId)}`,
      );
    } catch (error) {
      throw new LocodePartialWriteError(error, {
        result: createDraftMutationResult({
          operation: 'save_draft_table_columns',
          confirmed: true,
          resourceId: resource.serviceId,
          tableId: draftTable.tableId,
          tableName:
            firstString(currentPayload, ['tableName', 'name']) ??
            draftTable.tableName ??
            draftTable.tableId,
          tableLabelName: firstString(currentPayload, ['tableLabelName']),
          endpoint: '/res/table',
          method: 'PUT',
          payload: body,
          draftTable: body,
        }),
        completedCount: 1,
        failureTarget: '表结构草稿回读',
      });
    }
    const nextDraft = isRecord(nextPayload) ? { ...nextPayload } : body;
    return createDraftMutationResult({
      operation: 'save_draft_table_columns',
      confirmed: true,
      resourceId: resource.serviceId,
      tableId: draftTable.tableId,
      tableName:
        firstString(nextDraft, ['tableName', 'name']) ?? draftTable.tableName ?? draftTable.tableId,
      tableLabelName: firstString(nextDraft, ['tableLabelName']),
      endpoint: '/res/table',
      method: 'PUT',
      payload: body,
      draftTable: nextDraft,
    });
  }

  async previewPublishTableSql(
    input: LocodeDatabasePublishTableInput,
  ): Promise<LocodeDatabasePublishSqlPreviewResult> {
    const resource = await this.resolveResource(input.resourceId);
    const draftTable = await this.resolveDraftTable(resource.serviceId, input);
    const endpoint = `/res/table/publish/sql/${encodeURIComponent(draftTable.tableId)}`;
    const payload = await this.options.client.request<unknown>(endpoint);
    const sqlList = normalizeSqlList(payload);
    return {
      operation: 'preview_publish_table_sql',
      resourceId: resource.serviceId,
      tableId: draftTable.tableId,
      ...(draftTable.tableName ? { tableName: draftTable.tableName } : {}),
      endpoint,
      method: 'GET',
      sql: sqlList.join('\n\n'),
      sqlList,
    };
  }

  async publishTable(
    input: LocodeDatabasePublishTableInput,
  ): Promise<LocodeDatabasePublishTableResult> {
    const preview = await this.previewPublishTableSql(input);
    const endpoint = `/res/table/publish/${encodeURIComponent(preview.tableId)}`;
    if (input.confirmPublish !== true) {
      return {
        operation: 'publish_table',
        confirmed: false,
        requiresConfirmation: true,
        resourceId: preview.resourceId,
        tableId: preview.tableId,
        ...(preview.tableName ? { tableName: preview.tableName } : {}),
        endpoint,
        method: 'POST',
        sql: preview.sql,
        sqlList: preview.sqlList,
        issues: ['发布预览：传 confirmPublish:true 后才会发布真实物理表。'],
      };
    }
    const publishResult = await this.options.client.request<unknown>(endpoint, {
      method: 'POST',
      body: { tableId: preview.tableId },
    });
    return {
      operation: 'publish_table',
      confirmed: true,
      requiresConfirmation: false,
      resourceId: preview.resourceId,
      tableId: preview.tableId,
      ...(preview.tableName ? { tableName: preview.tableName } : {}),
      endpoint,
      method: 'POST',
      sql: preview.sql,
      sqlList: preview.sqlList,
      publishResult,
      issues: [],
    };
  }

  async syncMetadata(
    input: LocodeDatabaseMetadataSyncInput,
  ): Promise<LocodeDatabaseMetadataSyncResult> {
    const resource = await this.resolveResource(input.resourceId);
    const tableNames = normalizeTableNames(input.tableNames);
    if (tableNames.length === 0) {
      throw new Error('tableNames 至少需要包含一个有效表名。');
    }
    const payload = { databaseId: resource.serviceId, tableNames };
    if (input.confirmWrite !== true) {
      return {
        operation: 'sync_metadata',
        confirmed: false,
        requiresConfirmation: true,
        resourceId: resource.serviceId,
        endpoint: '/res/meta/syncTables',
        method: 'POST',
        payload,
        issues: ['写入预览：传 confirmWrite:true 后才会同步真实元数据。'],
      };
    }
    const result = await this.options.client.request<unknown>('/res/meta/syncTables', {
      method: 'POST',
      body: payload,
    });
    // The backend can commit a subset of tables before reporting another table as failed.
    // Invalidate cached table lookups as soon as a confirmed response arrives, even when the
    // strict postcondition below rejects the overall operation.
    this.metadataTableContextCache.clear();
    assertMetadataSyncPostcondition(result, resource.serviceId, tableNames);
    return {
      operation: 'sync_metadata',
      confirmed: true,
      requiresConfirmation: false,
      resourceId: resource.serviceId,
      endpoint: '/res/meta/syncTables',
      method: 'POST',
      payload,
      result,
      issues: [],
    };
  }

  async saveMetadataRelation(
    input: LocodeDatabaseMetadataRelationSaveInput,
  ): Promise<LocodeDatabaseMetadataRelationSaveResult> {
    const resource = await this.resolveResource(input.resourceId);
    const relationName = requireNonEmptyString(input.relationName, 'relationName');
    const relationDetail = normalizeReferenceColumns(input.referenceColumns);
    const tables = await this.readMetadataTables(resource.serviceId);
    const parentTableId = resolveMetadataTableId(
      tables,
      input.parentTableId,
      input.parentTableName,
    );
    const childTableId = resolveMetadataTableId(tables, input.childTableId, input.childTableName);
    const relationId = normalizeString(input.relationId);
    const payload = {
      ...(relationId ? { relationId } : {}),
      parentTableId,
      childTableId,
      relationName,
      relationDetail,
      ...(normalizeString(input.relationComment)
        ? { relationComment: normalizeString(input.relationComment) }
        : {}),
    };
    const method = relationId ? 'PUT' : 'POST';
    if (input.confirmWrite !== true) {
      return {
        operation: 'save_metadata_relation',
        confirmed: false,
        requiresConfirmation: true,
        resourceId: resource.serviceId,
        endpoint: '/res/meta/relation',
        method,
        payload,
        issues: ['写入预览：传 confirmWrite:true 后才会保存元数据关联关系。'],
      };
    }
    const result = await this.options.client.request<unknown>('/res/meta/relation', {
      method,
      body: payload,
    });
    return {
      operation: 'save_metadata_relation',
      confirmed: true,
      requiresConfirmation: false,
      resourceId: resource.serviceId,
      endpoint: '/res/meta/relation',
      method,
      payload,
      result,
      issues: [],
    };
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

  private async resolveDraftTable(
    resourceId: string,
    input: LocodeDatabaseTableSelector,
  ): Promise<LocodeDatabaseDraftTableOption> {
    const tableId = normalizeString(input.tableId);
    const tableName = normalizeString(input.tableName ?? input.tableKey);
    if (tableId) {
      return {
        tableId,
        ...(tableName ? { tableName } : {}),
      };
    }
    if (!tableName) {
      throw new Error('tableId/tableName/tableKey is required.');
    }
    const tables = await this.readDraftTables(resourceId);
    const normalizedName = normalizeTableName(tableName);
    const table = tables.find(
      (item) =>
        normalizeTableName(item.tableName) === normalizedName ||
        normalizeTableName(item.tableLabelName) === normalizedName,
    );
    if (!table) {
      throw new Error(`未从表结构草稿列表中匹配到 ${tableName}。`);
    }
    return table;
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

  private async readDraftTables(resourceId: string): Promise<LocodeDatabaseDraftTableOption[]> {
    const payload = await this.options.client.request<unknown>(`/res/table/list/${resourceId}`, {
      query: { pageNo: 1, pageSize: 500 },
    });
    return extractList<unknown>(payload).flatMap(normalizeDraftTable);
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

  private async readMetadataColumn(
    tableId: string,
    columnName: string,
  ): Promise<Record<string, unknown>> {
    const payload = await this.options.client.request<unknown>(
      `/res/meta/columns/${encodeURIComponent(tableId)}`,
      {
        query: { tableId, columnName, pageNo: 1, pageSize: 2 },
      },
    );
    const normalizedName = columnName.trim().toLowerCase();
    const matches = extractList<unknown>(payload)
      .filter(isRecord)
      .filter((column) =>
        [firstString(column, ['columnName']), firstString(column, ['propertyName'])].some(
          (candidate) => candidate?.trim().toLowerCase() === normalizedName,
        ),
      );
    if (matches.length !== 1) {
      throw new Error(
        matches.length === 0
          ? `元数据字段不存在：${tableId}.${columnName}`
          : `元数据字段选择不唯一：${tableId}.${columnName}`,
      );
    }
    return { ...matches[0]! };
  }

  private async validateMetadataColumnConfiguration(
    column: Record<string, unknown>,
    tableColumns: Record<string, unknown>[],
  ): Promise<void> {
    const columnName = String(column.columnName);
    const autoCreateRule = normalizeString(column.autoCreateRule) ?? 'N';
    const autoCreateParam = normalizeString(column.autoCreateParam);
    if (['C', 'F', 'S'].includes(autoCreateRule) && !autoCreateParam) {
      throw new Error(`字段 ${columnName} 的生成规则 ${autoCreateRule} 必须填写 autoCreateParam。`);
    }
    if (autoCreateRule === 'U') {
      const length = firstNumber(column, ['columnLength', 'maxLength', 'length']);
      const fieldType = (
        firstString(column, ['fieldType', 'columnType', 'type']) ?? ''
      ).toLowerCase();
      if (fieldType && !/char|string|text|varchar/.test(fieldType)) {
        throw new Error(`字段 ${columnName} 使用 UUID 规则时必须是字符串字段。`);
      }
      if (length !== undefined && length > 0 && length < 32) {
        throw new Error(`字段 ${columnName} 使用 UUID 规则时长度不能小于 32。`);
      }
    }
    if (autoCreateRule === 'A') {
      if (!readTruthy(column.primaryKey)) {
        throw new Error(`字段 ${columnName} 使用自增 ID 规则时必须是主键。`);
      }
      const autoIncrement = readOptionalTruthy(column, [
        'autoIncrement',
        'isAutoIncrement',
        'identity',
      ]);
      if (autoIncrement === false) {
        throw new Error(`字段 ${columnName} 使用自增 ID 规则时必须是真实物理自增列。`);
      }
    }
    if (autoCreateRule === 'O') {
      const primaryKeyCount = tableColumns.filter((item) => readTruthy(item.primaryKey)).length;
      if (!readTruthy(column.primaryKey) || primaryKeyCount < 2) {
        throw new Error(`字段 ${columnName} 使用子表顺序号规则时必须属于复合主键。`);
      }
    }

    const referenceType = normalizeString(column.referenceType) ?? '0';
    const referenceData = normalizeString(column.referenceData);
    if (referenceType === '0' && referenceData) {
      throw new Error(`字段 ${columnName} 的 referenceType=0 时必须清空 referenceData。`);
    }
    if (['1', '2', '3', '4'].includes(referenceType) && !referenceData) {
      throw new Error(
        `字段 ${String(column.columnName)} 的引用类型 ${referenceType} 必须填写 referenceData。`,
      );
    }
    if (referenceData && referenceData.length > 256) {
      throw new Error(`字段 ${columnName} 的 referenceData 长度不能超过 256。`);
    }
    const propertyName =
      firstString(column, ['propertyName']) ?? toLowerCamelIdentifier(columnName);
    let derivedNames: string[] = [];
    let catalogCodes: string[] = [];
    if (referenceType === '1' && referenceData) {
      if (referenceData.trimStart().startsWith('{')) {
        const mappings = parseMetadataReferenceObject(referenceData, {
          label: `字段 ${columnName} 的 type-1 引用映射`,
          requireNonEmpty: true,
          requireCatalogValues: true,
        });
        derivedNames = mappings.map(([key]) => key);
        catalogCodes = mappings.map(([, value]) => value!);
      } else {
        if (referenceData.trimStart().startsWith('[')) {
          throw new Error(`字段 ${columnName} 的 type-1 JSON 引用必须是对象。`);
        }
        derivedNames = [`${propertyName}Desc`];
        catalogCodes = [referenceData];
      }
    } else if (referenceType === '2' && referenceData) {
      parseMetadataReferenceObject(referenceData, {
        label: `字段 ${columnName} 的 type-2 JSON 引用`,
      });
      derivedNames = [`${propertyName}Desc`];
    } else if (referenceType === '3' && referenceData) {
      derivedNames = [`${propertyName}Desc`];
    } else if (referenceType === '4' && referenceData) {
      if (referenceData.trimStart().startsWith('{')) {
        const mappings = parseMetadataReferenceObject(referenceData, {
          label: `字段 ${columnName} 的复合字典映射`,
          requireNonEmpty: true,
          requireCatalogValues: true,
        });
        derivedNames = mappings.map(([key]) => key);
        catalogCodes = mappings.map(([, value]) => value!);
      } else {
        derivedNames = [`${propertyName}Desc`];
        catalogCodes = [referenceData];
      }
    }
    for (const derivedName of derivedNames) {
      const conflict = tableColumns.find((item) => {
        const itemColumnName = firstString(item, ['columnName']);
        if (itemColumnName?.toLowerCase() === columnName.toLowerCase()) return false;
        const itemPropertyName =
          firstString(item, ['propertyName']) ??
          (itemColumnName ? toLowerCamelIdentifier(itemColumnName) : undefined);
        return itemPropertyName?.toLowerCase() === derivedName.toLowerCase();
      });
      if (conflict) {
        throw new Error(
          `字段 ${columnName} 的派生属性 ${derivedName} 与物理字段 ${String(
            conflict.columnName,
          )} 冲突。`,
        );
      }
    }
    for (const catalogCode of new Set(catalogCodes)) {
      if (catalogCode === 'userCode' || catalogCode === 'unitCode') continue;
      await this.assertDictionaryAccessible(catalogCode);
    }
  }

  private async rereadMetadataColumns(
    tableId: string,
    prepared: LocodeDatabaseMetadataColumnsUpdateResult['columns'],
  ): Promise<LocodeDatabaseMetadataColumnsUpdateResult['columns']> {
    return await Promise.all(
      prepared.map(async (item) => {
        try {
          return { ...item, after: await this.readMetadataColumn(tableId, item.columnName) };
        } catch {
          return item;
        }
      }),
    );
  }
}

const METADATA_COLUMN_BEHAVIOR_FIELDS = new Set<LocodeMetadataColumnBehaviorField>([
  'autoCreateRule',
  'autoCreateCondition',
  'autoCreateParam',
  'referenceType',
  'referenceData',
  'checkRuleId',
  'checkRuleParams',
  'sensitiveType',
  'lazyFetch',
  'mandatory',
  'columnComment',
  'fieldLabelName',
]);

interface NormalizedMetadataColumnUpdate {
  columnName: string;
  changes: Partial<Record<LocodeMetadataColumnBehaviorField, unknown>>;
}

function normalizeMetadataColumnUpdates(value: unknown): NormalizedMetadataColumnUpdate[] {
  if (!Array.isArray(value) || value.length === 0) {
    throw new Error('updates must contain at least one metadata-column update.');
  }
  if (value.length > 100) throw new Error('updates cannot contain more than 100 items.');
  const seen = new Set<string>();
  return value.map((candidate, index) => {
    if (!isRecord(candidate)) throw new Error(`updates[${index}] must be an object.`);
    const columnName = normalizeString(candidate.columnName);
    if (!columnName) throw new Error(`updates[${index}].columnName is required.`);
    const normalizedName = columnName.toLowerCase();
    if (seen.has(normalizedName)) throw new Error(`columnName cannot repeat: ${columnName}`);
    seen.add(normalizedName);
    const changes: Partial<Record<LocodeMetadataColumnBehaviorField, unknown>> = {};
    for (const [field, rawValue] of Object.entries(candidate)) {
      if (field === 'columnName') continue;
      if (!METADATA_COLUMN_BEHAVIOR_FIELDS.has(field as LocodeMetadataColumnBehaviorField)) {
        throw new Error(`updates[${index}] contains unsupported field: ${field}`);
      }
      const typedField = field as LocodeMetadataColumnBehaviorField;
      if (
        (typedField === 'lazyFetch' || typedField === 'mandatory') &&
        rawValue !== null &&
        typeof rawValue !== 'boolean'
      ) {
        throw new Error(`updates[${index}].${field} must be a boolean or null.`);
      }
      if (
        typedField === 'checkRuleParams' &&
        rawValue !== null &&
        typeof rawValue !== 'string' &&
        !isRecord(rawValue)
      ) {
        throw new Error(`updates[${index}].checkRuleParams must be an object, string, or null.`);
      }
      if (
        typedField !== 'lazyFetch' &&
        typedField !== 'mandatory' &&
        typedField !== 'checkRuleParams' &&
        rawValue !== null &&
        typeof rawValue !== 'string'
      ) {
        throw new Error(`updates[${index}].${field} must be a string or null.`);
      }
      if (
        typedField === 'autoCreateRule' &&
        rawValue !== null &&
        (typeof rawValue !== 'string' ||
          !['N', 'C', 'F', 'U', 'S', 'A', 'O', 'W'].includes(rawValue))
      ) {
        throw new Error(`updates[${index}].autoCreateRule is invalid.`);
      }
      if (
        typedField === 'autoCreateCondition' &&
        rawValue !== null &&
        (typeof rawValue !== 'string' || !['N', 'A'].includes(rawValue))
      ) {
        throw new Error(`updates[${index}].autoCreateCondition is invalid.`);
      }
      if (
        typedField === 'referenceType' &&
        rawValue !== null &&
        (typeof rawValue !== 'string' || !['0', '1', '2', '3', '4'].includes(rawValue))
      ) {
        throw new Error(`updates[${index}].referenceType is invalid.`);
      }
      changes[typedField] = rawValue;
    }
    if (Object.keys(changes).length === 0) {
      throw new Error(`updates[${index}] must contain at least one allowlisted field.`);
    }
    return { columnName, changes };
  });
}

function metadataColumnDiff(
  before: Record<string, unknown>,
  after: Record<string, unknown>,
  fields: string[],
): LocodeDatabaseMetadataColumnsUpdateResult['columns'][number]['diff'] {
  return fields.flatMap((field) => {
    const typedField = field as LocodeMetadataColumnBehaviorField;
    if (!METADATA_COLUMN_BEHAVIOR_FIELDS.has(typedField)) return [];
    const previous = before[field] ?? null;
    const next = after[field] ?? null;
    return Object.is(previous, next) ? [] : [{ field: typedField, before: previous, after: next }];
  });
}

function readTruthy(value: unknown): boolean {
  return (
    value === true ||
    value === 1 ||
    value === '1' ||
    value === 'T' ||
    value === 'Y' ||
    (typeof value === 'string' && value.toLowerCase() === 'true')
  );
}

function readOptionalTruthy(value: Record<string, unknown>, keys: string[]): boolean | undefined {
  for (const key of keys) {
    if (Object.prototype.hasOwnProperty.call(value, key)) return readTruthy(value[key]);
  }
  return undefined;
}

function toLowerCamelIdentifier(value: string): string {
  const parts = value
    .trim()
    .split(/[^A-Za-z0-9$]+/)
    .filter(Boolean);
  if (parts.length === 0) return value.trim();
  return `${parts[0]!.toLowerCase()}${parts
    .slice(1)
    .map((part) => `${part.charAt(0).toUpperCase()}${part.slice(1).toLowerCase()}`)
    .join('')}`;
}

function parseMetadataReferenceObject(
  value: string,
  options: {
    label: string;
    requireNonEmpty?: boolean;
    requireCatalogValues?: boolean;
  },
): Array<[string, string | undefined]> {
  let parsed: unknown;
  try {
    parsed = JSON.parse(value);
  } catch {
    throw new Error(`${options.label} 必须是合法 JSON 对象。`);
  }
  if (!isRecord(parsed)) throw new Error(`${options.label} 必须是合法 JSON 对象。`);
  const entries = Object.entries(parsed);
  if (options.requireNonEmpty && entries.length === 0) {
    throw new Error(`${options.label} 不能为空。`);
  }
  return entries.map(([key, rawValue]) => {
    if (!/^[A-Za-z_$][\w$]*$/.test(key)) {
      throw new Error(`${options.label} 包含非法派生属性名：${key}`);
    }
    if (!options.requireCatalogValues) return [key, undefined];
    const catalogCode = normalizeString(rawValue);
    if (!catalogCode) throw new Error(`${options.label} 的字典代码不能为空：${key}`);
    return [key, catalogCode];
  });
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

interface LocodeDatabaseDraftTableOption {
  tableId: string;
  tableName?: string;
  tableLabelName?: string;
  publishStatus?: string;
  raw?: Record<string, unknown>;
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
    resourceId: resolved.resource.serviceId,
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
  const serviceName = firstString(value, ['serviceName', 'databaseName', 'name']);
  const dbtype = firstString(value, ['dbtype', 'databaseType']);
  const serviceDesc = firstString(value, ['serviceDesc', 'description']);
  const asDefault = firstString(value, ['asDefault']);
  const safeRaw: Record<string, unknown> = {
    serviceId,
    ...(serviceName ? { serviceName } : {}),
    ...(dbtype ? { dbtype } : {}),
    ...(serviceDesc ? { serviceDesc } : {}),
    ...(asDefault ? { asDefault } : {}),
  };
  return [
    {
      serviceId,
      ...(serviceName ? { serviceName } : {}),
      ...(dbtype ? { dbtype } : {}),
      ...(serviceDesc ? { serviceDesc } : {}),
      ...(asDefault ? { asDefault } : {}),
      raw: safeRaw,
    },
  ];
}

function requireNonEmptyString(value: unknown, fieldName: string): string {
  const normalized = normalizeString(value);
  if (!normalized) {
    throw new Error(`${fieldName} is required.`);
  }
  return normalized;
}

function normalizeDraftColumns(value: unknown): LocodeDatabaseDraftColumnInput[] {
  if (!Array.isArray(value) || value.length === 0) {
    throw new Error('columns is required.');
  }
  return value.map((column, index) => {
    if (!isRecord(column)) {
      throw new Error(`columns[${index}] must be an object.`);
    }
    return { ...column };
  });
}

function normalizeDraftTable(value: unknown): LocodeDatabaseDraftTableOption[] {
  if (!isRecord(value)) return [];
  const tableId = firstString(value, ['tableId', 'id']);
  if (!tableId) return [];
  return [
    {
      tableId,
      ...(firstString(value, ['tableName', 'name'])
        ? { tableName: firstString(value, ['tableName', 'name']) }
        : {}),
      ...(firstString(value, ['tableLabelName'])
        ? { tableLabelName: firstString(value, ['tableLabelName']) }
        : {}),
      ...(firstString(value, ['publishStatus'])
        ? { publishStatus: firstString(value, ['publishStatus']) }
        : {}),
      raw: { ...value },
    },
  ];
}

function createDraftMutationResult(input: {
  operation: LocodeDatabaseDraftTableMutationResult['operation'];
  confirmed: boolean;
  resourceId: string;
  tableId?: string;
  tableName: string;
  tableLabelName?: string;
  endpoint: string;
  method: 'POST' | 'PUT';
  payload: Record<string, unknown>;
  draftTable?: Record<string, unknown>;
}): LocodeDatabaseDraftTableMutationResult {
  return {
    operation: input.operation,
    confirmed: input.confirmed,
    requiresConfirmation: !input.confirmed,
    resourceId: input.resourceId,
    ...(input.tableId ? { tableId: input.tableId } : {}),
    tableName: input.tableName,
    ...(input.tableLabelName ? { tableLabelName: input.tableLabelName } : {}),
    endpoint: input.endpoint,
    method: input.method,
    payload: input.payload,
    ...(input.draftTable ? { draftTable: input.draftTable } : {}),
    issues: input.confirmed ? [] : ['写入预览：传 confirmWrite:true 后才会写入表结构草稿。'],
  };
}

function normalizeSqlList(value: unknown): string[] {
  if (Array.isArray(value)) {
    return value
      .filter((item): item is string => typeof item === 'string' && item.trim().length > 0)
      .map((item) => item.trim());
  }
  if (typeof value === 'string' && value.trim()) {
    return [value.trim()];
  }
  return [];
}

function normalizeTableNames(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  const names: string[] = [];
  const seen = new Set<string>();
  for (const item of value) {
    const tableName = normalizeString(item);
    const key = normalizeTableName(tableName);
    if (!tableName || !key || seen.has(key)) continue;
    seen.add(key);
    names.push(tableName);
  }
  return names;
}

function assertMetadataSyncPostcondition(
  result: unknown,
  resourceId: string,
  requestedTableNames: string[],
): void {
  if (!isRecord(result)) {
    throw new Error('元数据同步后置校验失败：后台未返回对象结果。');
  }

  const resultResourceId = firstString(result, ['databaseId', 'resourceId']);
  if (resultResourceId !== resourceId) {
    throw new Error(
      `元数据同步后置校验失败：返回资源 ${resultResourceId ?? '<empty>'} 与请求资源 ${resourceId} 不一致。`,
    );
  }

  if (!Array.isArray(result.tables) || result.tables.length === 0) {
    throw new Error('元数据同步后置校验失败：后台未返回任何表同步结果。');
  }

  const tableResultByName = new Map<string, Record<string, unknown>>();
  const duplicateTableNames = new Set<string>();
  for (const item of result.tables) {
    if (!isRecord(item)) continue;
    const tableName = firstString(item, ['tableName', 'name']);
    const tableKey = normalizeTableName(tableName);
    if (!tableKey) continue;
    if (tableResultByName.has(tableKey)) duplicateTableNames.add(tableName ?? tableKey);
    tableResultByName.set(tableKey, item);
  }

  const failures: string[] = [];
  if (duplicateTableNames.size > 0) {
    failures.push(`返回了重复表项：${[...duplicateTableNames].join(', ')}`);
  }
  for (const tableName of requestedTableNames) {
    const tableResult = tableResultByName.get(normalizeTableName(tableName)!);
    if (!tableResult) {
      failures.push(`${tableName}: 未返回同步结果`);
      continue;
    }

    const syncStatus = firstString(tableResult, ['syncStatus']);
    const metadataTableId = firstString(tableResult, ['metadataTableId']);
    if (syncStatus !== 'synced') {
      failures.push(`${tableName}: syncStatus=${syncStatus ?? '<empty>'}`);
    }
    if (!metadataTableId) {
      failures.push(`${tableName}: metadataTableId 为空`);
    }
    if (!isRecord(tableResult.physical) || Object.keys(tableResult.physical).length === 0) {
      failures.push(`${tableName}: physical 为空`);
    }
    if (!isRecord(tableResult.metadata) || Object.keys(tableResult.metadata).length === 0) {
      failures.push(`${tableName}: metadata 为空`);
    }
  }

  if (failures.length > 0) {
    throw new Error(`元数据同步后置校验失败：${failures.join('；')}`);
  }
}

function normalizeReferenceColumns(value: unknown): Record<string, string> {
  if (!Array.isArray(value) || value.length === 0) {
    throw new Error('referenceColumns is required.');
  }
  const detail: Record<string, string> = {};
  for (const [index, item] of value.entries()) {
    if (!isRecord(item)) {
      throw new Error(`referenceColumns[${index}] must be an object.`);
    }
    const parentColumn = normalizeString(item.parentColumn);
    const childColumn = normalizeString(item.childColumn);
    if (!parentColumn || !childColumn) {
      throw new Error(`referenceColumns[${index}] must include parentColumn and childColumn.`);
    }
    detail[parentColumn] = childColumn;
  }
  return detail;
}

function resolveMetadataTableId(
  tables: LocodeDatabaseTableOption[],
  tableId: unknown,
  tableName: unknown,
): string {
  const normalizedTableId = normalizeString(tableId);
  if (normalizedTableId) return normalizedTableId;
  const normalizedName = normalizeTableName(tableName);
  if (!normalizedName) {
    throw new Error('parent/child tableId or tableName is required.');
  }
  const table = tables.find(
    (item) =>
      normalizeTableName(item.tableName) === normalizedName ||
      normalizeTableName(item.tableLabelName) === normalizedName,
  );
  if (!table) {
    throw new Error(`未从元数据表列表中匹配到 ${String(tableName)}。`);
  }
  return table.tableId;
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
