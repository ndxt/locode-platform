import { type LocodeBackendClient } from './client.js';
import { DATABASE_FIELD_TYPES, normalizeDatabaseDraftIndexes } from '@shenbi/schema';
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
  LocodeDictionaryCreateInput,
  LocodeDictionaryEntry,
  LocodeDictionaryEntryInput,
  LocodeDictionaryListInput,
  LocodeDictionaryListResult,
  LocodeDictionaryMutationDiff,
  LocodeDictionaryMutationResult,
  LocodeDictionaryReadInput,
  LocodeDictionaryReadResult,
  LocodeDictionaryUpdateInput,
  LocodeMetadataColumnBehaviorField,
} from './types.js';
import {
  canonicalJson,
  extractList,
  firstNumber,
  firstString,
  isRecord,
  normalizeString,
  parseOptionalJsonObject,
} from './utils.js';
import { LocodePartialWriteError } from './partialWrite.js';
import { isMetadataIntegerType, readExactInteger } from './exactInteger.js';
import { validateProjectGenerations } from './projectGeneration.js';
import { assertDatabaseDraftReadback } from '@shenbi/schema';
import { readDatabaseLayerComparison, type DatabaseComparisonInput } from './databaseComparison.js';
import {
  readDatabaseVerificationSnapshot,
  parseDatabaseVerificationTarget,
  databaseVerificationTarget,
  readCompleteDatabaseRows,
  type DatabaseVerificationTarget,
} from './databaseVerification.js';

export interface LocodeDatabaseSessionState {
  resourceGenerations: Map<string, Record<string, string>>;
  resourceGenerationChanged: boolean;
  metadataEpoch: number;
}

export class LocodeDatabaseService {
  private get resourceGenerations() {
    return this.state.resourceGenerations;
  }
  private readonly resourceGenerationReads = new Map<string, Promise<void>>();
  private get resourceGenerationChanged() {
    return this.state.resourceGenerationChanged;
  }
  private set resourceGenerationChanged(value: boolean) {
    this.state.resourceGenerationChanged = value;
  }
  private readonly metadataTableContextCache = new Map<
    string,
    Promise<NonNullable<LocodeDatabaseReadContextResult['tableContext']> | undefined>
  >();
  private metadataTableContextEpoch = -1;

  constructor(
    private readonly options: {
      applicationId: string;
      client: LocodeBackendClient;
      getApplicationInfo: () => Promise<LocodeApplicationInfo>;
      expectedGeneration: () => string;
    },
    private readonly state: LocodeDatabaseSessionState = {
      resourceGenerations: new Map(),
      resourceGenerationChanged: false,
      metadataEpoch: 0,
    },
  ) {}

  async listResources(): Promise<LocodeDatabaseResourceListResult> {
    return await this.loadResources();
  }

  private async loadResources(): Promise<LocodeDatabaseResourceListResult> {
    const application = await this.options.getApplicationInfo();
    const boundResources = await this.readBoundResources();
    const defaultResource =
      boundResources.find((resource) => resource.asDefault?.toUpperCase() === 'T') ??
      boundResources[0];
    return {
      application,
      boundResources,
      ...(defaultResource ? { defaultResource } : {}),
    };
  }

  async readContext(
    input: LocodeDatabaseReadContextInput = {},
  ): Promise<LocodeDatabaseReadContextResult> {
    const resource = await this.resolveResource(input.resourceId);
    await this.captureResourceGenerations(resource.serviceId);
    const [metadataTables, draftTables] = await Promise.all([
      this.readMetadataTables(resource.serviceId),
      this.readDraftTables(resource.serviceId),
    ]);
    const tables: LocodeDatabaseTableOption[] = metadataTables.map((table) => ({
      ...table,
      metadataTableId: table.tableId,
      hasMetadata: true,
      hasDraft: false,
    }));
    const tableById = new Map(tables.map((table) => [table.tableId, table]));
    const tableByName = new Map(
      tables.map((table) => [normalizeTableName(table.tableName), table]),
    );
    for (const draft of draftTables) {
      if (!draft.tableName) continue;
      const table =
        tableById.get(draft.tableId) ?? tableByName.get(normalizeTableName(draft.tableName));
      if (table) {
        table.draftTableId = draft.tableId;
        table.hasDraft = true;
      } else {
        tables.push({
          ...draft,
          raw: draft.raw ?? {},
          tableName: draft.tableName,
          draftTableId: draft.tableId,
          hasMetadata: false,
          hasDraft: true,
        });
      }
    }
    const selected = hasTableSelector(input);
    const table = selectTable(tables, input);
    const issues: string[] = [];
    let tableContext: LocodeDatabaseReadContextResult['tableContext'];
    if (selected) {
      if (!table) {
        issues.push(
          '未从元数据或表结构草稿列表中匹配到目标表；请确认 resourceId/tableId/tableName/tableKey。',
        );
      } else {
        tableContext = table.hasMetadata
          ? await this.readMetadataTableContext(table)
          : {
              type: 'database-er-ai-table-context',
              version: 1,
              tableId: table.tableId,
              tableName: table.tableName,
              columns: [],
              rawTable: table.raw,
            };
        Object.assign(tableContext, {
          hasMetadata: table.hasMetadata,
          hasDraft: table.hasDraft,
          ...(table.metadataTableId
            ? {
                metadataTableId: table.metadataTableId,
                columnsSource: 'metadata',
                metadataColumns: tableContext.columns,
              }
            : {}),
        });
        if (table.draftTableId) {
          const draft = await this.options.client.request<unknown>(
            `/res/table/${encodeURIComponent(table.draftTableId)}`,
          );
          const definition = isRecord(draft)
            ? parseOptionalJsonObject(draft.metadataJson)
            : undefined;
          if (!Array.isArray(definition?.columns) || !definition.columns.every(isRecord)) {
            throw new Error(
              `表结构草稿 ${table.draftTableId} 缺少完整 columns，不能作为编辑基线。`,
            );
          }
          tableContext.draftTableId = table.draftTableId;
          tableContext.draftFingerprint = requireNonEmptyString(
            isRecord(draft) ? draft.draftFingerprint : undefined,
            'draftFingerprint',
          );
          tableContext.draftColumns = definition.columns;
          if (!table.hasMetadata) {
            tableContext.columns = definition.columns;
            tableContext.columnsSource = 'draft';
          }
        }
      }
    }
    let relations: LocodeDatabaseRelationContext[];
    if (selected) {
      relations =
        table?.hasMetadata && tableContext
          ? this.selectedMetadataRelations(table, tableContext.rawTable, metadataTables)
          : [];
    } else {
      const result = await this.readMetadataRelations(metadataTables);
      relations = result.relations;
      issues.push(...result.issues);
    }
    return {
      resource,
      context: {
        type: 'database-er-ai-context',
        version: 1,
        resourceId: resource.serviceId,
        ...(resource.serviceName ? { resourceName: resource.serviceName } : {}),
        tables,
        ...(relations.length > 0 ? { relations } : {}),
      },
      ...(tableContext ? { tableContext } : {}),
      issues,
    };
  }

  async readVerification(input: DatabaseVerificationTarget, signal?: AbortSignal) {
    signal?.throwIfAborted();
    const target = parseDatabaseVerificationTarget(databaseVerificationTarget(input));
    await this.resolveResource(target.resourceId);
    return await readDatabaseVerificationSnapshot(this.options.client, target, signal);
  }

  async compareLayers(input: DatabaseComparisonInput, signal?: AbortSignal) {
    signal?.throwIfAborted();
    await this.resolveResource(input.resourceId);
    return await readDatabaseLayerComparison(this.options.client, input, signal);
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
      const catalogName = firstString(value, ['catalogName', 'name']);
      const catalogType = firstString(value, ['catalogType']);
      const topUnit = firstString(value, ['topUnit']);
      return [
        {
          catalogCode,
          ...(catalogName ? { catalogName } : {}),
          ...(catalogType ? { catalogType } : {}),
          ...(topUnit ? { topUnit } : {}),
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
    // Tenant catalog enumeration is the authoritative visibility check for user-owned
    // dictionaries. The option endpoint is retained only as the platform/system fallback:
    // some PAT-backed sessions can enumerate a valid tenant catalog while the generic option
    // query rejects it because it lacks the application tenant context.
    const tenantCatalog = await this.findTenantDictionaryCatalog(catalogCode);
    if (!tenantCatalog) await this.assertDictionaryAccessible(catalogCode);
    const payload = await this.options.client.request<unknown>(
      `/res/dict/details/${encodeURIComponent(catalogCode)}`,
    );
    return {
      catalogCode,
      entries: extractList<unknown>(payload).flatMap((value) => {
        if (!isRecord(value)) return [];
        const dataCode = firstString(value, ['dataCode', 'code']);
        if (!dataCode) return [];
        const dataValue = firstString(value, ['dataValue', 'value', 'name']);
        const parentCode = firstString(value, ['parentCode']);
        const extraCode = firstString(value, ['extraCode']);
        const dataStatus = firstString(value, ['dataStatus']);
        const dataStyle = firstString(value, ['dataStyle']);
        const dataDesc = firstString(value, ['dataDesc']);
        const dataOrder = firstNumber(value, ['dataOrder', 'sortNumber']);
        return [
          {
            dataCode,
            ...(dataValue ? { dataValue } : {}),
            ...(parentCode ? { parentCode } : {}),
            ...(extraCode ? { extraCode } : {}),
            ...(dataStatus ? { dataStatus } : {}),
            ...(dataStyle ? { dataStyle } : {}),
            ...(dataDesc ? { dataDesc } : {}),
            ...(dataOrder !== undefined ? { dataOrder } : {}),
            raw: { ...value },
          },
        ];
      }),
    };
  }

  async createDictionary(
    input: LocodeDictionaryCreateInput,
  ): Promise<LocodeDictionaryMutationResult> {
    if (input.confirmWrite === true) this.options.expectedGeneration();
    const application = await this.requireDictionaryApplicationContext();
    const catalogCode = requiredDictionaryText(input.catalogCode, 'catalogCode');
    const catalogName = requiredDictionaryText(input.catalogName, 'catalogName');
    const catalogType = normalizeDictionaryCatalogType(input.catalogType);
    const catalogDesc = optionalDictionaryText(input.catalogDesc);
    const entries = normalizeDictionaryEntryInputs(input.entries ?? [], {
      catalogCode,
      requireValues: true,
    });
    validateDictionaryTree(catalogType, entries);

    const payload = buildNewDictionaryPayload({
      catalogCode,
      catalogName,
      catalogType,
      catalogDesc,
      topUnit: application.topUnit,
      entries,
    });
    const existingCatalog = await this.findTenantDictionaryCatalog(catalogCode);
    let existingDictionary: LocodeDictionaryReadResult | undefined;
    if (existingCatalog) {
      const existingTopUnit = firstString(existingCatalog, ['topUnit']);
      const existingStyle = firstString(existingCatalog, ['catalogStyle']);
      if (
        (existingTopUnit && existingTopUnit !== application.topUnit) ||
        (existingStyle && existingStyle !== 'D')
      ) {
        throw new Error(`数据字典编码已被系统或其他租户占用，不能创建：${catalogCode}`);
      }
      existingDictionary = await this.readDictionary({ catalogCode });
      if (!isSameDictionaryPayload(payload, existingCatalog, existingDictionary.entries)) {
        throw new Error(
          `数据字典编码已存在且内容不同，拒绝覆盖：${catalogCode}。请改用 dictionary__update 或选择新的编码。`,
        );
      }
    } else if (await this.dictionaryCatalogCodeExists(catalogCode)) {
      throw new Error(`数据字典编码已被系统或其他可见目录占用，不能创建：${catalogCode}`);
    }

    const alreadyAssociated = await this.isDictionaryAssociated(catalogCode);
    const endpoint = '/res/dict';
    const associationEndpoint = '/app/info/resources';
    const diff = existingCatalog ? [] : dictionaryCreateDiff(payload, entries);
    const baseResult: Omit<
      LocodeDictionaryMutationResult,
      'confirmed' | 'requiresConfirmation' | 'created' | 'completedCount' | 'issues'
    > = {
      operation: 'create',
      applicationId: this.options.applicationId,
      topUnit: application.topUnit,
      catalogCode,
      endpoint,
      method: 'POST',
      payload,
      diff,
      updated: false,
      idempotent: Boolean(existingCatalog),
      association: {
        endpoint: associationEndpoint,
        resourceType: '2',
        associationType: 'W',
        associated: alreadyAssociated,
        alreadyAssociated,
      },
    };
    if (input.confirmWrite !== true) {
      return {
        ...baseResult,
        confirmed: false,
        requiresConfirmation: true,
        created: false,
        completedCount: 0,
        issues: ['写入预览：传 confirmWrite:true 后才会创建字典并关联当前应用。'],
      };
    }

    let created = false;
    let completedCount = 0;
    if (!existingCatalog) {
      await this.options.client.request<unknown>(endpoint, {
        method: 'POST',
        body: payload,
        expectedGeneration: this.options.expectedGeneration(),
      });
      created = true;
      completedCount += 1;
    }
    let associated = alreadyAssociated;
    try {
      if (!associated) {
        await this.options.client.request<unknown>(associationEndpoint, {
          method: 'POST',
          expectedGeneration: this.options.expectedGeneration(),
          body: {
            applicationId: this.options.applicationId,
            resourceId: catalogCode,
            resourceType: '2',
            associationType: 'W',
            topUnit: application.topUnit,
          },
        });
        associated = await this.isDictionaryAssociated(catalogCode);
        if (!associated) throw new Error('后台未返回新的应用字典关联。');
        completedCount += 1;
      }
    } catch (error) {
      const after = await this.readDictionary({ catalogCode }).catch(() => existingDictionary);
      throw new LocodePartialWriteError(error, {
        completedCount,
        failureTarget: `${this.options.applicationId}:${catalogCode}:association`,
        result: {
          ...baseResult,
          confirmed: true,
          requiresConfirmation: false,
          created,
          completedCount,
          association: {
            ...baseResult.association!,
            associated: false,
          },
          ...(after ? { after } : {}),
          issues: [
            '字典目录已存在或已创建，但关联当前应用失败；未自动删除或回滚目录，请修复权限后以相同参数重试。',
          ],
        } satisfies LocodeDictionaryMutationResult,
      });
    }

    const after = await this.readDictionary({ catalogCode });
    return {
      ...baseResult,
      confirmed: true,
      requiresConfirmation: false,
      created,
      completedCount,
      association: {
        ...baseResult.association!,
        associated,
      },
      after,
      issues: [],
    };
  }

  async updateDictionary(
    input: LocodeDictionaryUpdateInput,
  ): Promise<LocodeDictionaryMutationResult> {
    if (input.confirmWrite === true) this.options.expectedGeneration();
    if (
      input.catalogName === undefined &&
      input.catalogType === undefined &&
      input.catalogDesc === undefined &&
      input.entries === undefined
    ) {
      throw new Error(
        'dictionary update requires catalogName, catalogType, catalogDesc, or entries.',
      );
    }
    const application = await this.requireDictionaryApplicationContext();
    const catalogCode = requiredDictionaryText(input.catalogCode, 'catalogCode');
    const catalog = await this.findTenantDictionaryCatalog(catalogCode);
    if (!catalog) {
      if (await this.isNonTenantDictionaryAccessible(catalogCode)) {
        throw new Error(`系统或平台数据字典不允许通过 MCP 修改：${catalogCode}`);
      }
      throw new Error(`数据字典不存在或当前用户不可访问：${catalogCode}`);
    }
    const catalogStyle = firstString(catalog, ['catalogStyle']);
    if (catalogStyle !== 'D') {
      throw new Error(`仅允许修改 catalogStyle=D 的租户字典：${catalogCode}`);
    }
    const catalogTopUnit = firstString(catalog, ['topUnit']);
    if (catalogTopUnit && catalogTopUnit !== application.topUnit) {
      throw new Error(`字典不属于当前应用租户，拒绝修改：${catalogCode}`);
    }

    const before = await this.readDictionary({ catalogCode });
    const beforeType = normalizeDictionaryCatalogType(firstString(catalog, ['catalogType']) ?? 'L');
    const catalogType = input.catalogType
      ? normalizeDictionaryCatalogType(input.catalogType)
      : beforeType;
    if (catalogType !== beforeType && before.entries.length > 0) {
      throw new Error('已有条目的数据字典不允许切换 catalogType；请新建字典或先由管理员迁移数据。');
    }
    const upserts = normalizeDictionaryEntryInputs(input.entries ?? [], {
      catalogCode,
      requireValues: false,
      existingEntries: before.entries,
    });
    const entries = mergeDictionaryEntries(catalogCode, before.entries, upserts);
    validateDictionaryTree(catalogType, entries);
    const payload = buildUpdatedDictionaryPayload({
      catalog,
      catalogCode,
      catalogName:
        input.catalogName !== undefined
          ? requiredDictionaryText(input.catalogName, 'catalogName')
          : requiredDictionaryText(firstString(catalog, ['catalogName']), 'catalogName'),
      catalogType,
      catalogDesc:
        input.catalogDesc !== undefined
          ? optionalDictionaryText(input.catalogDesc)
          : optionalDictionaryText(firstString(catalog, ['catalogDesc'])),
      topUnit: application.topUnit,
      entries,
    });
    const diff = dictionaryUpdateDiff(catalog, before.entries, payload, entries);
    const endpoint = `/res/dict/${encodeURIComponent(catalogCode)}`;
    const baseResult: Omit<
      LocodeDictionaryMutationResult,
      'confirmed' | 'requiresConfirmation' | 'updated' | 'completedCount' | 'issues'
    > = {
      operation: 'update',
      applicationId: this.options.applicationId,
      topUnit: application.topUnit,
      catalogCode,
      endpoint,
      method: 'PUT',
      payload,
      diff,
      created: false,
      idempotent: diff.length === 0,
    };
    if (input.confirmWrite !== true) {
      return {
        ...baseResult,
        confirmed: false,
        requiresConfirmation: true,
        updated: false,
        completedCount: 0,
        issues: ['写入预览：传 confirmWrite:true 后才会提交合并后的完整字典。'],
      };
    }
    if (diff.length === 0) {
      return {
        ...baseResult,
        confirmed: true,
        requiresConfirmation: false,
        updated: false,
        completedCount: 0,
        after: before,
        issues: [],
      };
    }
    await this.options.client.request<unknown>(endpoint, {
      method: 'PUT',
      body: payload,
      expectedGeneration: this.options.expectedGeneration(),
    });
    const after = await this.readDictionary({ catalogCode });
    return {
      ...baseResult,
      confirmed: true,
      requiresConfirmation: false,
      updated: true,
      completedCount: 1,
      after,
      issues: [],
    };
  }

  private async requireDictionaryApplicationContext(): Promise<
    LocodeApplicationInfo & { topUnit: string }
  > {
    const application = await this.options.getApplicationInfo();
    const topUnit = normalizeString(application.topUnit);
    if (!topUnit) throw new Error('当前应用缺少 topUnit，不能安全写入租户数据字典。');
    return { ...application, topUnit };
  }

  private async findTenantDictionaryCatalog(
    catalogCode: string,
  ): Promise<Record<string, unknown> | undefined> {
    const application = await this.options.getApplicationInfo();
    const payload = await this.options.client.request<unknown>('/res/dict', {
      query: {
        ...(application.topUnit ? { topUnit: application.topUnit } : {}),
        catalogCode,
        pageNo: 1,
        pageSize: 10,
      },
    });
    return extractList<unknown>(payload).find(
      (value): value is Record<string, unknown> =>
        isRecord(value) && firstString(value, ['catalogCode', 'code']) === catalogCode,
    );
  }

  private async isNonTenantDictionaryAccessible(catalogCode: string): Promise<boolean> {
    try {
      await this.assertDictionaryAccessible(catalogCode);
      return true;
    } catch {
      return false;
    }
  }

  private async dictionaryCatalogCodeExists(catalogCode: string): Promise<boolean> {
    const payload = await this.options.client.request<unknown>(
      `/res/dict/exists/${encodeURIComponent(catalogCode)}`,
    );
    if (typeof payload === 'boolean') return payload;
    if (typeof payload === 'number') return payload !== 0;
    if (typeof payload === 'string') return payload.toLowerCase() === 'true' || payload === '1';
    return (
      isRecord(payload) &&
      (payload.exists === true || payload.exists === 1 || payload.exists === 'true')
    );
  }

  private async isDictionaryAssociated(catalogCode: string): Promise<boolean> {
    const payload = await this.options.client.request<unknown>(
      `/app/info/resources/dictionaries/${encodeURIComponent(this.options.applicationId)}`,
      {
        query: {
          applicationId: this.options.applicationId,
          pageNo: 1,
          pageSize: 500,
        },
      },
    );
    return extractList<unknown>(payload).some(
      (value) =>
        isRecord(value) &&
        firstString(value, ['catalogCode', 'resourceId', 'code']) === catalogCode,
    );
  }

  private async assertDictionaryAccessible(catalogCode: string): Promise<void> {
    try {
      await this.options.client.request<unknown>('/res/options/query', {
        method: 'POST',
        body: {
          source: 'dictionary',
          catalogCode,
          applicationId: this.options.applicationId,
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
    if (input.confirmWrite === true) this.requireResourceGenerations(input.resourceId);
    const resource = await this.resolveResource(input.resourceId);
    if (input.confirmWrite !== true) await this.captureResourceGenerations(resource.serviceId);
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
            expectedGenerations: this.requireResourceGenerations(resource.serviceId),
            body: item.merged,
          });
        }
        completedCount += 1;
      }
    } catch (error) {
      this.invalidateMetadataTableContexts();
      const recovered = await this.rereadMetadataColumns(table.tableId, prepared);
      const failureTarget = prepared[completedCount]?.columnName;
      throw new LocodePartialWriteError(error, {
        completedCount,
        ...(failureTarget !== undefined ? { failureTarget } : {}),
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

    this.invalidateMetadataTableContexts();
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
    this.options.client.requestSignal?.throwIfAborted();
    const epoch = this.state.metadataEpoch;
    if (this.metadataTableContextEpoch !== epoch) {
      this.metadataTableContextCache.clear();
      this.metadataTableContextEpoch = epoch;
    }
    const cacheKey = JSON.stringify({
      resourceId: normalizeString(input.resourceId),
      tableId: normalizeString(input.tableId),
      tableName: normalizeString(input.tableName),
      tableKey: normalizeString(input.tableKey),
    });
    const pending =
      this.metadataTableContextCache.get(cacheKey) ??
      (async () => {
        const resource = await this.resolveResource(input.resourceId);
        const tables = await this.readMetadataTables(resource.serviceId);
        const table = selectTable(tables, input);
        if (table) return await this.readMetadataTableContext(table);
        return undefined;
      })();
    this.metadataTableContextCache.set(cacheKey, pending);
    try {
      const context = await pending;
      this.options.client.requestSignal?.throwIfAborted();
      if (this.state.metadataEpoch !== epoch)
        throw new Error(
          'METADATA_CONTEXT_CHANGED: Metadata changed during this read; request the current context again.',
        );
      return context;
    } catch (error) {
      if (this.metadataTableContextCache.get(cacheKey) === pending)
        this.metadataTableContextCache.delete(cacheKey);
      throw error;
    }
  }

  private invalidateMetadataTableContexts(): void {
    this.state.metadataEpoch += 1;
    this.metadataTableContextCache.clear();
    this.metadataTableContextEpoch = this.state.metadataEpoch;
  }

  async readTableData(
    input: LocodeDatabaseReadTableDataInput,
  ): Promise<LocodeDatabaseReadTableDataResult> {
    const resolved = await this.resolveDatabaseTable(input);
    const { table } = resolved;
    const pageNo = positiveInteger(input.pageNo, 1);
    const pageSize = positiveInteger(input.pageSize, 20);
    const query = isRecord(input.query) ? input.query : {};
    validateTableIntegerQueryValues(query, resolved);
    const payload = await this.options.client.request<unknown>(`/res/data/${table.tableId}/list`, {
      query: { ...query, pageNo, pageSize },
    });
    const rows = extractList<unknown>(payload)
      .filter(isRecord)
      .map((row) => ({ ...row }));
    for (const row of rows) validateTableIntegerValues(row, resolved);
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
          ...(input.resourceId !== undefined ? { resourceId: input.resourceId } : {}),
          ...(tableInput.tableId !== undefined ? { tableId: tableInput.tableId } : {}),
          ...(tableInput.tableName !== undefined ? { tableName: tableInput.tableName } : {}),
          ...(tableInput.tableKey !== undefined ? { tableKey: tableInput.tableKey } : {}),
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
    for (const group of groups)
      for (const row of group.rows) validateTableIntegerValues(row, group.resolved);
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
    if (input.confirmWrite === true) this.requireResourceGenerations(input.resourceId);
    const resource = await this.resolveResource(input.resourceId);
    if (input.confirmWrite !== true) await this.captureResourceGenerations(resource.serviceId);
    const tableName = requireNonEmptyString(input.tableName, 'tableName').toUpperCase();
    const tableLabelName = requireNonEmptyString(input.tableLabelName, 'tableLabelName');
    const columns = normalizeDraftColumns(input.columns);
    const indexes = normalizeDatabaseDraftIndexes(
      input.indexes,
      columns.map((column) => column.columnName ?? ''),
    );
    const body: Record<string, unknown> = {
      serviceId: resource.serviceId,
      tableName,
      tableLabelName,
      tableComment: normalizeString(input.tableComment) ?? '',
      tableType: 'T',
      metadataJson: { columns, ...(indexes !== undefined ? { indexes } : {}) },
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
      expectedGenerations: this.requireResourceGenerations(resource.serviceId),
      body,
    });
    const draftTable = isRecord(payload) ? { ...payload } : {};
    const tableId = firstString(draftTable, ['tableId', 'id']);
    let readback: unknown;
    try {
      if (!tableId)
        throw new Error(
          'Database draft creation receipt has no stable tableId. Read the draft catalog before retrying.',
        );
      readback = await this.options.client.request(`/res/table/${encodeURIComponent(tableId)}`);
      assertDatabaseDraftReadback({ ...body, tableId }, readback);
    } catch (error) {
      throw new LocodePartialWriteError(error, {
        result: createDraftMutationResult({
          operation: 'create_draft_table',
          confirmed: true,
          resourceId: resource.serviceId,
          ...(tableId !== undefined ? { tableId } : {}),
          tableName,
          tableLabelName,
          endpoint: '/res/table',
          method: 'POST',
          payload: body,
        }),
        completedCount: 1,
        failureTarget: 'Database draft creation readback',
      });
    }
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
        ...readback,
        ...(input.position ? { position: { ...input.position } } : {}),
      },
    });
  }

  async saveDraftTableColumns(
    input: LocodeDatabaseDraftTableColumnsSaveInput,
  ): Promise<LocodeDatabaseDraftTableMutationResult> {
    if (input.confirmWrite === true) this.requireResourceGenerations(input.resourceId);
    const resource = await this.resolveResource(input.resourceId);
    if (input.confirmWrite !== true) await this.captureResourceGenerations(resource.serviceId);
    const expectedFingerprint = requireNonEmptyString(
      input.expectedFingerprint,
      'expectedFingerprint',
    );
    const draftTable = await this.resolveDraftTable(resource.serviceId, input);
    const columns = normalizeDraftColumns(input.columns);
    const currentPayload = await this.options.client.request<unknown>(
      `/res/table/${encodeURIComponent(draftTable.tableId)}`,
    );
    if (!isRecord(currentPayload)) {
      throw new Error('表结构草稿读取失败。');
    }
    if (currentPayload.serviceId !== resource.serviceId)
      throw new Error('Draft table does not belong to the selected database.');
    const currentDefinition = parseOptionalJsonObject(currentPayload.metadataJson);
    if (!currentDefinition) throw new Error('Database draft metadataJson is unavailable.');
    const metadataJson = { ...currentDefinition };
    metadataJson.columns = columns;
    if (input.indexes !== undefined) {
      metadataJson.indexes = normalizeDatabaseDraftIndexes(
        input.indexes,
        columns.map((column) => column.columnName ?? ''),
      );
    }
    const body = {
      ...currentPayload,
      tableId: draftTable.tableId,
      expectedFingerprint,
      metadataJson,
    };
    const tableLabelName = firstString(currentPayload, ['tableLabelName']);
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
        ...(tableLabelName !== undefined ? { tableLabelName } : {}),
        endpoint: '/res/table',
        method: 'PUT',
        payload: body,
      });
    }

    await this.options.client.request('/res/table', {
      method: 'PUT',
      body,
      expectedGenerations: this.requireResourceGenerations(resource.serviceId),
    });
    let nextPayload: unknown;
    try {
      nextPayload = await this.options.client.request<unknown>(
        `/res/table/${encodeURIComponent(draftTable.tableId)}`,
      );
      assertDatabaseDraftReadback(body, nextPayload);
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
          ...(tableLabelName !== undefined ? { tableLabelName } : {}),
          endpoint: '/res/table',
          method: 'PUT',
          payload: body,
        }),
        completedCount: 1,
        failureTarget: 'Database draft save readback; reread before retrying the confirmed write',
      });
    }
    const nextDraft = { ...nextPayload };
    const nextTableLabelName = firstString(nextDraft, ['tableLabelName']);
    return createDraftMutationResult({
      operation: 'save_draft_table_columns',
      confirmed: true,
      resourceId: resource.serviceId,
      tableId: draftTable.tableId,
      tableName:
        firstString(nextDraft, ['tableName', 'name']) ?? draftTable.tableName ?? draftTable.tableId,
      ...(nextTableLabelName !== undefined ? { tableLabelName: nextTableLabelName } : {}),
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
    if (input.confirmPublish !== true) await this.captureResourceGenerations(resource.serviceId);
    const draftTable = await this.resolveDraftTable(resource.serviceId, input);
    const endpoint = `/res/table/publish/sql/${encodeURIComponent(draftTable.tableId)}`;
    const payload = await this.options.client.request<unknown>(endpoint);
    if (
      !isRecord(payload) ||
      typeof payload.fingerprint !== 'string' ||
      !Array.isArray(payload.sql)
    ) {
      throw new Error(
        'Incomplete publication preview. tableId must be the draft table ID (draftTableId), not the metadataTableId; if the draft ID is correct, update the server before publishing.',
      );
    }
    if (payload.resourceId !== resource.serviceId || payload.draftTableId !== draftTable.tableId)
      throw new Error('Publication preview identity does not match the selected database/table.');
    const sqlList = normalizeSqlList(payload.sql);
    return {
      operation: 'preview_publish_table_sql',
      fingerprint: payload.fingerprint,
      metadataBefore: payload.metadataBefore,
      metadataAfter: payload.metadataAfter,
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
    if (input.confirmPublish === true) this.requireResourceGenerations(input.resourceId);
    const preview = await this.previewPublishTableSql(input);
    const endpoint = `/res/table/publish/${encodeURIComponent(preview.tableId)}`;
    if (input.confirmPublish !== true) {
      return {
        operation: 'publish_table',
        fingerprint: preview.fingerprint,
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
    if (!input.fingerprint || input.fingerprint !== preview.fingerprint) {
      throw new Error(
        'Publish preview is missing or expired. Review the new SQL and metadata changes first.',
      );
    }
    let publishResult: unknown;
    try {
      publishResult = await this.options.client.request<unknown>(endpoint, {
        method: 'POST',
        expectedGenerations: this.requireResourceGenerations(preview.resourceId),
        body: { fingerprint: input.fingerprint },
      });
    } finally {
      this.invalidateMetadataTableContexts();
    }
    if (!isRecord(publishResult) || publishResult.status !== 'published') {
      throw new Error(
        `Publication is not verified: ${JSON.stringify(publishResult)}. Inspect state before retrying.`,
      );
    }
    return {
      operation: 'publish_table',
      fingerprint: preview.fingerprint,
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

  async revertTable(input: {
    resourceId: string;
    draftTableId?: string;
    metadataTableId?: string;
    fingerprint?: string;
    confirmWrite?: boolean;
  }) {
    if (input.confirmWrite === true) this.requireResourceGenerations(input.resourceId);
    const resource = await this.resolveResource(input.resourceId);
    if (input.confirmWrite !== true) await this.captureResourceGenerations(resource.serviceId);
    const target = {
      resourceId: resource.serviceId,
      draftTableId: input.draftTableId,
      metadataTableId: input.metadataTableId,
      fingerprint: input.fingerprint,
    };
    if (!target.draftTableId && !target.metadataTableId)
      throw new Error('A draftTableId or metadataTableId is required.');
    const confirmed = input.confirmWrite === true;
    if (confirmed && !input.fingerprint)
      throw new Error('Review the revert preview before writing.');
    try {
      const result = await this.options.client.request<unknown>(
        confirmed ? '/res/table/revert' : '/res/table/revert/preview',
        {
          method: 'POST',
          ...(confirmed
            ? { expectedGenerations: this.requireResourceGenerations(resource.serviceId) }
            : {}),
          body: { targets: [target] },
        },
      );
      return {
        operation: 'revert_table',
        confirmed,
        requiresConfirmation: !confirmed,
        resourceId: resource.serviceId,
        result,
      };
    } finally {
      if (confirmed) this.invalidateMetadataTableContexts();
    }
  }

  async syncMetadata(
    input: LocodeDatabaseMetadataSyncInput,
  ): Promise<LocodeDatabaseMetadataSyncResult> {
    if (input.confirmWrite === true) this.requireResourceGenerations(input.resourceId);
    const resource = await this.resolveResource(input.resourceId);
    if (input.confirmWrite !== true) await this.captureResourceGenerations(resource.serviceId);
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
    let result: unknown;
    try {
      result = await this.options.client.request<unknown>('/res/meta/syncTables', {
        method: 'POST',
        expectedGenerations: this.requireResourceGenerations(resource.serviceId),
        body: payload,
      });
    } finally {
      this.invalidateMetadataTableContexts();
    }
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
    if (input.confirmWrite === true) this.requireResourceGenerations(input.resourceId);
    const resource = await this.resolveResource(input.resourceId);
    if (input.confirmWrite !== true) await this.captureResourceGenerations(resource.serviceId);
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
    const relationComment = normalizeString(input.relationComment);
    const payload = {
      ...(relationId ? { relationId } : {}),
      parentTableId,
      childTableId,
      relationName,
      relationDetail,
      ...(relationComment ? { relationComment } : {}),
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
      expectedGenerations: this.requireResourceGenerations(resource.serviceId),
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
    const resources = await this.loadResources();
    if (!normalizedResourceId && resources.boundResources.length > 1) {
      throw new Error('resourceId is required when multiple databases are available.');
    }
    const resource = normalizedResourceId
      ? resources.boundResources.find((item) => item.serviceId === normalizedResourceId)
      : resources.defaultResource;
    if (!resource) {
      throw new Error('当前应用没有可用数据库资源。');
    }
    return resource;
  }

  private async captureResourceGenerations(resourceId: string): Promise<void> {
    if (this.resourceGenerations.has(resourceId)) {
      this.requireResourceGenerations(resourceId);
      return;
    }
    let pending = this.resourceGenerationReads.get(resourceId);
    if (!pending) {
      pending = (async () => {
        const observed = await this.options.client.request<unknown>(
          `/res/service/${encodeURIComponent(resourceId)}/write-state`,
        );
        if (!isRecord(observed) || observed.serviceId !== resourceId)
          throw new Error(
            'PROJECT_WRITE_REQUEST_INVALID: shared resource baseline identity differs.',
          );
        const generations = validateProjectGenerations(observed.expectedGenerations);
        const current = this.options.expectedGeneration();
        if (
          generations[this.options.applicationId] !== undefined &&
          generations[this.options.applicationId] !== current
        ) {
          this.resourceGenerationChanged = true;
          throw new Error(
            'PROJECT_GENERATION_CHANGED: shared resource baseline differs from the original project session.',
          );
        }
        for (const previous of this.resourceGenerations.values()) {
          for (const [applicationId, generation] of Object.entries(generations))
            if (previous[applicationId] !== undefined && previous[applicationId] !== generation) {
              this.resourceGenerationChanged = true;
              throw new Error(
                'PROJECT_GENERATION_CHANGED: shared resource baselines disagree; start a new session and review again.',
              );
            }
        }
        this.resourceGenerations.set(resourceId, generations);
      })();
      this.resourceGenerationReads.set(resourceId, pending);
    }
    try {
      await pending;
    } finally {
      if (this.resourceGenerationReads.get(resourceId) === pending)
        this.resourceGenerationReads.delete(resourceId);
    }
  }

  private requireResourceGenerations(resourceId?: string): Record<string, string> {
    if (this.resourceGenerationChanged)
      throw new Error(
        'PROJECT_GENERATION_CHANGED: preserve the original shared resource request and review in a new session.',
      );
    const current = this.options.expectedGeneration();
    const selected =
      normalizeString(resourceId) ??
      (this.resourceGenerations.size === 1
        ? this.resourceGenerations.keys().next().value
        : undefined);
    const generations = selected ? this.resourceGenerations.get(selected) : undefined;
    if (!generations)
      throw new Error(
        'PROJECT_GENERATION_REQUIRED: read the selected database context or preview before preparing a shared resource write.',
      );
    if (
      generations[this.options.applicationId] !== undefined &&
      generations[this.options.applicationId] !== current
    )
      throw new Error(
        'PROJECT_GENERATION_CHANGED: preserve the original shared resource request and review in a new session.',
      );
    return { ...generations };
  }

  private async readBoundResources(): Promise<LocodeDatabaseResourceSummary[]> {
    const rows = await readCompleteDatabaseRows(
      this.options.client,
      `/app/info/resources/services/${this.options.applicationId}`,
      'serviceId',
      undefined,
      { serviceType: 'D' },
    );
    return rows.map((row) => {
      if (
        typeof row.serviceId !== 'string' ||
        !row.serviceId.trim() ||
        row.serviceId !== row.serviceId.trim() ||
        (row.serviceType !== undefined && row.serviceType !== 'D') ||
        (row.applicationId !== undefined && row.applicationId !== this.options.applicationId)
      )
        throw new Error(
          'Database resource catalog has invalid native identity, application or service type.',
        );
      return normalizeResource(row);
    });
  }

  private async readMetadataTables(resourceId: string): Promise<LocodeDatabaseTableOption[]> {
    const rows = await readCompleteDatabaseRows(
      this.options.client,
      `/res/meta/tables/${encodeURIComponent(resourceId)}`,
      'tableId',
    );
    return rows.flatMap(normalizeMetadataTable);
  }

  private async readDraftTables(resourceId: string): Promise<LocodeDatabaseDraftTableOption[]> {
    const rows = await readCompleteDatabaseRows(
      this.options.client,
      `/res/table/list/${encodeURIComponent(resourceId)}`,
      'tableId',
    );
    return rows.flatMap(normalizeDraftTable);
  }

  private selectedMetadataRelations(
    table: LocodeDatabaseTableOption,
    rawTable: Record<string, unknown>,
    tables: LocodeDatabaseTableOption[],
  ): LocodeDatabaseRelationContext[] {
    const tableById = new Map(tables.map((item) => [item.tableId, item]));
    const relationById = new Map<string, LocodeDatabaseRelationContext>();
    // The native table endpoint includes outgoing relations and incoming parents; null means none.
    for (const key of ['relations', 'parents'] as const) {
      const references = rawTable[key];
      if (references === null) continue;
      if (!Array.isArray(references)) {
        throw new Error(`Native table ${table.tableId} has incomplete ${key} references.`);
      }
      for (const item of references) {
        const relation = normalizeMetadataRelation(item, tableById);
        if (
          !relation ||
          (relation.parentTableId !== table.tableId && relation.childTableId !== table.tableId)
        ) {
          throw new Error(`Native table ${table.tableId} contains an invalid ${key} relation.`);
        }
        const previous = relationById.get(relation.relationId);
        if (previous && canonicalJson(previous) !== canonicalJson(relation)) {
          throw new Error(`Native table ${table.tableId} has conflicting relation identities.`);
        }
        relationById.set(relation.relationId, relation);
      }
    }
    return [...relationById.values()];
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
    const [rawTablePayload, columns] = await Promise.all([
      this.options.client.request<unknown>(`/res/meta/table/${table.tableId}`),
      readCompleteDatabaseRows(
        this.options.client,
        `/res/meta/columns/${encodeURIComponent(table.tableId)}`,
        'columnName',
      ),
    ]);
    const rawTable = isRecord(rawTablePayload) ? rawTablePayload : table.raw;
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
  fieldType?: string;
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
  const fieldType = firstString(value, ['fieldType']);
  const aliases = new Set<string>();
  for (const alias of [propertyName, columnName]) {
    const normalized = normalizeColumnAlias(alias);
    if (normalized) aliases.add(normalized);
  }
  return [
    {
      propertyName,
      ...(columnName ? { columnName } : {}),
      ...(fieldType ? { fieldType } : {}),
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
    validateColumnIntegerValue(value, column, resolved);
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

function validateTableIntegerValues(
  values: Record<string, unknown>,
  resolved: ResolvedDatabaseTable,
): void {
  for (const [key, value] of Object.entries(values)) {
    const alias = normalizeColumnAlias(key);
    const column = alias ? resolved.columnByAlias.get(alias) : undefined;
    if (column) validateColumnIntegerValue(value, column, resolved);
  }
}

function validateTableIntegerQueryValues(
  query: Record<string, unknown>,
  resolved: ResolvedDatabaseTable,
): void {
  for (const [key, value] of Object.entries(query)) {
    if (value == null) continue;
    const { propertyName, suffix } = parseMetadataQueryField(key);
    const alias = normalizeColumnAlias(propertyName);
    const column = alias ? resolved.columnByAlias.get(alias) : undefined;
    if (!column || !isMetadataIntegerType(column.fieldType)) continue;
    if (['_nv', '_nn', '_bk'].includes(suffix)) continue;
    // These native operators bind text patterns, not integer values. Preserve pattern strings.
    if (['_lk', '_nk', '_ft'].includes(suffix)) {
      const items = Array.isArray(value) ? value : [value];
      for (const item of items)
        if (
          typeof item === 'number' &&
          (!Number.isFinite(item) || Math.abs(item) > Number.MAX_SAFE_INTEGER)
        )
          validateColumnIntegerValue(item, column, resolved);
    } else validateColumnIntegerValue(value, column, resolved, true);
  }
}

/** Match GeneralJsonObjectDao.buildFilterSqlPieces, including unknown _xx equality suffixes. */
function parseMetadataQueryField(key: string): { propertyName: string; suffix: string } {
  if (key.length <= 3) return { propertyName: key, suffix: 'none' };
  const grouped =
    (key[0] === 'g' || key[0] === 'G') &&
    key[1]! >= '0' &&
    key[1]! <= '9' &&
    (key[2] === '_' || key[3] === '_');
  const start = grouped ? (key[3] === '_' ? 4 : 3) : 0;
  const suffix = key.slice(-3).toLowerCase();
  return {
    propertyName: key.slice(start, suffix[0] === '_' ? -3 : undefined),
    suffix,
  };
}

function validateColumnIntegerValue(
  value: unknown,
  column: ResolvedColumn,
  resolved: ResolvedDatabaseTable,
  allowArrays = false,
): void {
  if (value == null || !isMetadataIntegerType(column.fieldType)) return;
  if (allowArrays && Array.isArray(value)) {
    for (const item of value) validateColumnIntegerValue(item, column, resolved);
    return;
  }
  readExactInteger(value, column.fieldType, `${resolved.table.tableName}.${column.propertyName}`);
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

function normalizeResource(value: Record<string, unknown>): LocodeDatabaseResourceSummary {
  const serviceId = value.serviceId as string;
  const serviceName = firstString(value, ['serviceName']);
  const dbtype = firstString(value, ['dbtype']);
  const serviceDesc = firstString(value, ['serviceDesc']);
  const asDefault = firstString(value, ['asDefault']);
  const safeRaw: Record<string, unknown> = {
    serviceId,
    ...(serviceName ? { serviceName } : {}),
    ...(dbtype ? { dbtype } : {}),
    ...(serviceDesc ? { serviceDesc } : {}),
    ...(asDefault ? { asDefault } : {}),
  };
  return {
    serviceId,
    ...(serviceName ? { serviceName } : {}),
    ...(dbtype ? { dbtype } : {}),
    ...(serviceDesc ? { serviceDesc } : {}),
    ...(asDefault ? { asDefault } : {}),
    raw: safeRaw,
  };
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
    const fieldType = requireNonEmptyString(column.fieldType, `columns[${index}].fieldType`);
    if (!DATABASE_FIELD_TYPES.some((type) => type === fieldType)) {
      throw new Error(`columns[${index}].fieldType must be a supported common database type.`);
    }
    return {
      ...column,
      fieldType,
      ...(fieldType === 'identity' ? { mandatory: true } : {}),
      columnName: requireNonEmptyString(
        column.columnName,
        `columns[${index}].columnName`,
      ).toUpperCase(),
    };
  });
}

function normalizeDraftTable(value: unknown): LocodeDatabaseDraftTableOption[] {
  if (!isRecord(value)) return [];
  const tableId = firstString(value, ['tableId', 'id']);
  if (!tableId) return [];
  const tableName = firstString(value, ['tableName', 'name']);
  const tableLabelName = firstString(value, ['tableLabelName']);
  const publishStatus = firstString(value, ['publishStatus']);
  return [
    {
      tableId,
      ...(tableName ? { tableName } : {}),
      ...(tableLabelName ? { tableLabelName } : {}),
      ...(publishStatus ? { publishStatus } : {}),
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
  const tableLabelName = firstString(value, ['tableLabelName']);
  return [
    {
      tableId,
      tableName,
      ...(tableLabelName ? { tableLabelName } : {}),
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
  if (tableId)
    return tables.find((table) => table.tableId === tableId || table.draftTableId === tableId);
  const tableName = normalizeTableName(input.tableName ?? input.tableKey?.replace(/^table:/, ''));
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

type NormalizedDictionaryEntryRecord = Record<string, unknown> & {
  catalogCode: string;
  dataCode: string;
  dataValue: string;
  parentCode: string;
  extraCode: string;
  dataStatus: 'T' | 'F';
  dataStyle: 'U';
  dataDesc: string;
  dataOrder: number;
};

function requiredDictionaryText(value: unknown, field: string): string {
  const normalized = normalizeString(value);
  if (!normalized) throw new Error(`${field} is required.`);
  return normalized;
}

function optionalDictionaryText(value: unknown): string {
  return typeof value === 'string' ? value.trim() : '';
}

function normalizeDictionaryCatalogType(value: unknown): 'L' | 'T' {
  if (value === 'L' || value === 'T') return value;
  throw new Error('catalogType must be L or T.');
}

function normalizeDictionaryEntryInputs(
  inputs: LocodeDictionaryEntryInput[],
  options: {
    catalogCode: string;
    requireValues: boolean;
    existingEntries?: LocodeDictionaryEntry[];
  },
): NormalizedDictionaryEntryRecord[] {
  if (!Array.isArray(inputs)) throw new Error('entries must be an array.');
  const existingByCode = new Map(
    (options.existingEntries ?? []).map((entry) => [entry.dataCode, entry]),
  );
  const greatestExistingOrder = Math.max(
    0,
    ...(options.existingEntries ?? []).map((entry) => entry.dataOrder ?? 0),
  );
  const seen = new Set<string>();
  return inputs.map((input, index) => {
    if (!isRecord(input)) throw new Error(`entries[${index}] must be an object.`);
    const dataCode = requiredDictionaryText(input.dataCode, `entries[${index}].dataCode`);
    if (seen.has(dataCode)) throw new Error(`entries contains duplicate dataCode: ${dataCode}`);
    seen.add(dataCode);
    const existing = existingByCode.get(dataCode);
    const dataValue =
      input.dataValue !== undefined
        ? requiredDictionaryText(input.dataValue, `entries[${index}].dataValue`)
        : existing?.dataValue;
    if (!dataValue && (options.requireValues || !existing)) {
      throw new Error(`entries[${index}].dataValue is required.`);
    }
    const rawOrder = input.dataOrder ?? existing?.dataOrder ?? greatestExistingOrder + index + 1;
    if (!Number.isInteger(rawOrder)) {
      throw new Error(`entries[${index}].dataOrder must be an integer.`);
    }
    const dataStatus = input.dataStatus ?? existing?.dataStatus ?? 'T';
    if (dataStatus !== 'T' && dataStatus !== 'F') {
      throw new Error(`entries[${index}].dataStatus must be T or F.`);
    }
    return {
      ...(existing?.raw ?? {}),
      catalogCode: options.catalogCode,
      dataCode,
      dataValue: dataValue ?? '',
      parentCode:
        input.parentCode !== undefined
          ? optionalDictionaryText(input.parentCode)
          : optionalDictionaryText(existing?.parentCode),
      extraCode:
        input.extraCode !== undefined
          ? optionalDictionaryText(input.extraCode)
          : optionalDictionaryText(existing?.extraCode),
      dataStatus,
      dataStyle: 'U',
      dataDesc:
        input.dataDesc !== undefined
          ? optionalDictionaryText(input.dataDesc)
          : optionalDictionaryText(existing?.dataDesc),
      dataOrder: rawOrder,
    };
  });
}

function normalizeExistingDictionaryEntries(
  catalogCode: string,
  entries: LocodeDictionaryEntry[],
): NormalizedDictionaryEntryRecord[] {
  return entries.map((entry, index) => ({
    ...entry.raw,
    catalogCode,
    dataCode: entry.dataCode,
    dataValue: entry.dataValue ?? '',
    parentCode: entry.parentCode ?? '',
    extraCode: entry.extraCode ?? '',
    dataStatus: entry.dataStatus === 'F' ? 'F' : 'T',
    dataStyle: 'U',
    dataDesc: entry.dataDesc ?? '',
    dataOrder: entry.dataOrder ?? index + 1,
  }));
}

function mergeDictionaryEntries(
  catalogCode: string,
  existing: LocodeDictionaryEntry[],
  upserts: NormalizedDictionaryEntryRecord[],
): NormalizedDictionaryEntryRecord[] {
  const upsertsByCode = new Map(upserts.map((entry) => [entry.dataCode, entry]));
  const merged = normalizeExistingDictionaryEntries(catalogCode, existing).map(
    (entry) => upsertsByCode.get(entry.dataCode) ?? entry,
  );
  const existingCodes = new Set(existing.map((entry) => entry.dataCode));
  for (const entry of upserts) {
    if (!existingCodes.has(entry.dataCode)) merged.push(entry);
  }
  return merged;
}

function validateDictionaryTree(
  catalogType: 'L' | 'T',
  entries: NormalizedDictionaryEntryRecord[],
): void {
  if (catalogType !== 'T') return;
  const parentByCode = new Map(entries.map((entry) => [entry.dataCode, entry.parentCode]));
  for (const entry of entries) {
    if (!entry.parentCode) continue;
    if (entry.parentCode === entry.dataCode) {
      throw new Error(`树型字典条目不能以自身为父节点：${entry.dataCode}`);
    }
    if (!parentByCode.has(entry.parentCode)) {
      throw new Error(`树型字典父节点不存在：${entry.dataCode} -> ${entry.parentCode}`);
    }
  }
  for (const entry of entries) {
    const path = new Set<string>([entry.dataCode]);
    let parentCode = entry.parentCode;
    while (parentCode) {
      if (path.has(parentCode)) {
        throw new Error(`树型字典存在父子循环：${[...path, parentCode].join(' -> ')}`);
      }
      path.add(parentCode);
      parentCode = parentByCode.get(parentCode) ?? '';
    }
  }
}

function buildNewDictionaryPayload(input: {
  catalogCode: string;
  catalogName: string;
  catalogType: 'L' | 'T';
  catalogDesc: string;
  topUnit: string;
  entries: NormalizedDictionaryEntryRecord[];
}): Record<string, unknown> {
  return {
    catalogCode: input.catalogCode,
    catalogName: input.catalogName,
    catalogType: input.catalogType,
    catalogStyle: 'D',
    catalogDesc: input.catalogDesc,
    topUnit: input.topUnit,
    dataDictionaries: input.entries,
  };
}

function buildUpdatedDictionaryPayload(input: {
  catalog: Record<string, unknown>;
  catalogCode: string;
  catalogName: string;
  catalogType: 'L' | 'T';
  catalogDesc: string;
  topUnit: string;
  entries: NormalizedDictionaryEntryRecord[];
}): Record<string, unknown> {
  return {
    ...input.catalog,
    catalogCode: input.catalogCode,
    catalogName: input.catalogName,
    catalogType: input.catalogType,
    catalogStyle: 'D',
    catalogDesc: input.catalogDesc,
    topUnit: input.topUnit,
    dataDictionaries: input.entries,
  };
}

function canonicalDictionaryPayload(
  catalog: Record<string, unknown>,
  entries: NormalizedDictionaryEntryRecord[],
): Record<string, unknown> {
  return {
    catalogCode: firstString(catalog, ['catalogCode']) ?? '',
    catalogName: firstString(catalog, ['catalogName']) ?? '',
    catalogType: firstString(catalog, ['catalogType']) ?? 'L',
    catalogStyle: firstString(catalog, ['catalogStyle']) ?? 'D',
    catalogDesc: firstString(catalog, ['catalogDesc']) ?? '',
    entries: entries
      .map((entry) => ({
        dataCode: entry.dataCode,
        dataValue: entry.dataValue,
        parentCode: entry.parentCode,
        extraCode: entry.extraCode,
        dataStatus: entry.dataStatus,
        dataStyle: entry.dataStyle,
        dataDesc: entry.dataDesc,
        dataOrder: entry.dataOrder,
      }))
      .sort((left, right) => left.dataCode.localeCompare(right.dataCode)),
  };
}

function isSameDictionaryPayload(
  desired: Record<string, unknown>,
  existingCatalog: Record<string, unknown>,
  existingEntries: LocodeDictionaryEntry[],
): boolean {
  const catalogCode = requiredDictionaryText(desired.catalogCode, 'catalogCode');
  const desiredEntries = Array.isArray(desired.dataDictionaries)
    ? (desired.dataDictionaries as NormalizedDictionaryEntryRecord[])
    : [];
  const normalizedExisting = normalizeExistingDictionaryEntries(catalogCode, existingEntries);
  return (
    JSON.stringify(canonicalDictionaryPayload(desired, desiredEntries)) ===
    JSON.stringify(canonicalDictionaryPayload(existingCatalog, normalizedExisting))
  );
}

function dictionaryCreateDiff(
  payload: Record<string, unknown>,
  entries: NormalizedDictionaryEntryRecord[],
): LocodeDictionaryMutationDiff[] {
  const fields = ['catalogName', 'catalogType', 'catalogDesc'] as const;
  return [
    ...fields.map((field) => ({
      target: 'catalog' as const,
      key: String(payload.catalogCode),
      field,
      before: undefined,
      after: payload[field],
    })),
    ...entries.map((entry) => ({
      target: 'entry' as const,
      key: entry.dataCode,
      field: 'entry',
      before: undefined,
      after: dictionaryEntryComparable(entry),
    })),
  ];
}

function dictionaryUpdateDiff(
  catalog: Record<string, unknown>,
  beforeEntries: LocodeDictionaryEntry[],
  payload: Record<string, unknown>,
  afterEntries: NormalizedDictionaryEntryRecord[],
): LocodeDictionaryMutationDiff[] {
  const diff: LocodeDictionaryMutationDiff[] = [];
  const catalogFields = ['catalogName', 'catalogType', 'catalogDesc'] as const;
  for (const field of catalogFields) {
    const before = firstString(catalog, [field]) ?? '';
    const after = typeof payload[field] === 'string' ? payload[field] : '';
    if (before !== after) {
      diff.push({
        target: 'catalog',
        key: String(payload.catalogCode),
        field,
        before,
        after,
      });
    }
  }
  const beforeByCode = new Map(
    normalizeExistingDictionaryEntries(String(payload.catalogCode), beforeEntries).map((entry) => [
      entry.dataCode,
      entry,
    ]),
  );
  for (const entry of afterEntries) {
    const beforeEntry = beforeByCode.get(entry.dataCode);
    const beforeComparable = beforeEntry ? dictionaryEntryComparable(beforeEntry) : undefined;
    const afterComparable = dictionaryEntryComparable(entry);
    if (JSON.stringify(beforeComparable) !== JSON.stringify(afterComparable)) {
      diff.push({
        target: 'entry',
        key: entry.dataCode,
        field: 'entry',
        before: beforeComparable,
        after: afterComparable,
      });
    }
  }
  return diff;
}

function dictionaryEntryComparable(
  entry: NormalizedDictionaryEntryRecord,
): Record<string, unknown> {
  return {
    dataCode: entry.dataCode,
    dataValue: entry.dataValue,
    parentCode: entry.parentCode,
    extraCode: entry.extraCode,
    dataStatus: entry.dataStatus,
    dataStyle: entry.dataStyle,
    dataDesc: entry.dataDesc,
    dataOrder: entry.dataOrder,
  };
}

function positiveInteger(value: unknown, fallback: number): number {
  if (typeof value === 'number' && Number.isInteger(value) && value > 0) return value;
  if (typeof value === 'string' && value.trim()) {
    const parsed = Number(value);
    if (Number.isInteger(parsed) && parsed > 0) return parsed;
  }
  return fallback;
}
