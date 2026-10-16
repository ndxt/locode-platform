import type { LocodeGatewayDocument } from './gatewayDraft.js';
import { firstString, isRecord } from './utils.js';

export interface GatewayContractMetadataTableSelector {
  tableId?: string;
  tableName?: string;
  resourceId?: string;
}

export interface GatewayContractMetadataTableContext {
  tableId: string;
  tableName: string;
  tableLabelName?: string;
  columns: Record<string, unknown>[];
}

export interface GatewayContractSchemaSource {
  nodeId: string;
  kind: string;
  source: string;
  tableId?: string;
  tableName?: string;
}

export interface GatewayContractUnresolvedNode {
  nodeId: string;
  kind: string;
  reason: string;
}

export interface GatewayContractInferenceResult {
  requestSchema: Record<string, unknown>;
  responseSchema: Record<string, unknown>;
  nodeSchemas: Record<string, Record<string, unknown>>;
  schemaSources: GatewayContractSchemaSource[];
  unresolvedNodes: GatewayContractUnresolvedNode[];
  warnings: string[];
  responseContentType?: string;
  responseHeaders?: Record<string, unknown>;
}

export interface GatewayContractInferenceOptions {
  resolveMetadataTable?: (
    selector: GatewayContractMetadataTableSelector,
  ) => Promise<GatewayContractMetadataTableContext | undefined>;
}

interface GatewayNodeRecord extends Record<string, unknown> {
  id: string;
  kind: string;
  config: Record<string, unknown>;
}

interface MetadataTableSchema {
  context: GatewayContractMetadataTableContext;
  schema: Record<string, unknown>;
  propertyByAlias: Map<string, Record<string, unknown>>;
  primaryKeys: string[];
  insertRequired: string[];
}

const FILTER_SUFFIX_PATTERN = /_(?:eq|ne|gt|ge|gte|lt|le|lte|lk|like|in|nin|bt|between)$/i;
const REQUEST_REFERENCE_PATTERN = /__(request_params|request_body)\.([A-Za-z_$][\w$]*)/g;
const DYNAMIC_SQL_PATTERN = /\$\{|\{\{?|\[\[|<if\b|\bif\s*\(/i;
const UNSUPPORTED_RESULT_KINDS = new Set(['script', 'http', 'call-module', 'sql-run', 'sql-write']);

export async function inferGatewayContractSchemas(
  document: LocodeGatewayDocument,
  options: GatewayContractInferenceOptions = {},
): Promise<GatewayContractInferenceResult> {
  const nodes = normalizeNodes(document.nodes);
  const warnings: string[] = [];
  const schemaSources: GatewayContractSchemaSource[] = [];
  const unresolvedNodes: GatewayContractUnresolvedNode[] = [];
  const metadataByNodeId = await resolveNodeMetadata(
    nodes,
    options.resolveMetadataTable,
    schemaSources,
    unresolvedNodes,
    warnings,
  );
  const requestSchema = createRequestSchema(document.params);
  const contextSchema = isRecord(document.contextSchema) ? document.contextSchema : {};
  const hasExplicitResponseSchema = isRecord(contextSchema.response);

  for (const node of nodes) {
    collectRequestFields(node, metadataByNodeId.get(node.id), requestSchema, warnings);
  }

  const nodeSchemas: Record<string, Record<string, unknown>> = {};
  const roots: Record<string, Record<string, unknown>> = {
    __request_params: requestSchema,
    __request_body: requestSchema,
  };
  const orderedNodes = orderGatewayNodes(nodes, document.edges);
  for (const node of orderedNodes) {
    const schema = inferNodeSchema(
      node,
      roots,
      metadataByNodeId.get(node.id),
      warnings,
      unresolvedNodes,
    );
    if (schema) {
      nodeSchemas[node.id] = schema;
      roots[node.id] = schema;
    }
  }

  const endNodes = hasExplicitResponseSchema ? [] : nodes.filter((node) => node.kind === 'end');
  const responseSchemas: Record<string, unknown>[] = [];
  let responseContentType: string | undefined;
  let responseHeaders: Record<string, unknown> | undefined;
  for (const endNode of endNodes) {
    const resultType = firstString(endNode.config, ['resultType', 'resultOptions']) ?? 'model';
    if (resultType === 'file') {
      responseSchemas.push({ type: 'string', format: 'binary', description: '下载文件' });
      responseContentType = 'application/octet-stream';
      responseHeaders = {
        'Content-Disposition': {
          description: '下载文件名',
          schema: { type: 'string' },
        },
      };
      continue;
    }
    const resolved = resolveReferenceSchema(roots, endNode.config.returnData);
    if (resolved) {
      responseSchemas.push(resolved);
      nodeSchemas[endNode.id] = resolved;
      roots[endNode.id] = resolved;
      continue;
    }
    const existing = nodeSchemas[endNode.id];
    if (existing && hasMeaningfulSchema(existing)) {
      responseSchemas.push(existing);
      continue;
    }
    addUnresolved(
      unresolvedNodes,
      endNode,
      '无法从 returnData 定位返回节点，响应结构未能可靠推导。',
    );
  }

  let responseSchema: Record<string, unknown>;
  if (responseSchemas.length === 1) {
    responseSchema = responseSchemas[0] ?? genericObjectSchema();
  } else if (responseSchemas.length > 1) {
    responseSchema = { oneOf: responseSchemas.map(cloneSchema) };
  } else if (!hasExplicitResponseSchema) {
    responseSchema = genericObjectSchema();
    warnings.push(
      '未能从 Gateway 返回节点推导 response 结构，响应推断使用通用 object schema，尚非已审核契约。',
    );
  } else {
    responseSchema = genericObjectSchema();
  }

  if (!hasExplicitResponseSchema && !responseContentType) {
    for (const unresolved of unresolvedNodes) {
      warnings.push(`节点 ${unresolved.nodeId}（${unresolved.kind}）：${unresolved.reason}`);
    }
  }

  return {
    requestSchema,
    responseSchema,
    nodeSchemas,
    schemaSources,
    unresolvedNodes,
    warnings: uniqueStrings(warnings),
    ...(responseContentType ? { responseContentType } : {}),
    ...(responseHeaders ? { responseHeaders } : {}),
  };
}

function normalizeNodes(value: unknown): GatewayNodeRecord[] {
  if (!Array.isArray(value)) return [];
  return value.flatMap((item): GatewayNodeRecord[] => {
    if (!isRecord(item)) return [];
    const id = firstString(item, ['id']);
    const kind = firstString(item, ['kind', 'type']);
    if (!id || !kind) return [];
    return [{ ...item, id, kind, config: isRecord(item.config) ? item.config : {} }];
  });
}

async function resolveNodeMetadata(
  nodes: GatewayNodeRecord[],
  resolver: GatewayContractInferenceOptions['resolveMetadataTable'],
  schemaSources: GatewayContractSchemaSource[],
  unresolvedNodes: GatewayContractUnresolvedNode[],
  warnings: string[],
): Promise<Map<string, MetadataTableSchema>> {
  const result = new Map<string, MetadataTableSchema>();
  const cache = new Map<string, Promise<GatewayContractMetadataTableContext | undefined>>();

  await Promise.all(
    nodes.map(async (node) => {
      const selector = getNodeMetadataSelector(node);
      if (!selector) return;
      if (!resolver) {
        addUnresolved(unresolvedNodes, node, '未提供数据库元数据读取器。');
        return;
      }
      const cacheKey = JSON.stringify(selector);
      let pending = cache.get(cacheKey);
      if (!pending) {
        pending = resolver(selector);
        cache.set(cacheKey, pending);
      }
      try {
        const context = await pending;
        if (!context) {
          addUnresolved(unresolvedNodes, node, '未匹配到节点引用的数据库元数据表。');
          return;
        }
        const metadata = metadataContextToSchema(context);
        result.set(node.id, metadata);
        schemaSources.push({
          nodeId: node.id,
          kind: node.kind,
          source: 'database-metadata',
          tableId: context.tableId,
          tableName: context.tableName,
        });
      } catch (error) {
        const message = error instanceof Error ? error.message : String(error);
        addUnresolved(unresolvedNodes, node, `数据库元数据读取失败：${message}`);
        warnings.push(`节点 ${node.id} 的数据库元数据读取失败：${message}`);
      }
    }),
  );
  return result;
}

function getNodeMetadataSelector(
  node: GatewayNodeRecord,
): GatewayContractMetadataTableSelector | undefined {
  if (node.kind === 'query' || node.kind === 'update') {
    const tableId = firstString(node.config, ['tableId']);
    return tableId ? { tableId } : undefined;
  }
  if (node.kind !== 'sql-query') return undefined;
  const tableName = extractSqlTableName(firstString(node.config, ['querySql', 'sql']));
  if (!tableName) return undefined;
  const resourceId = firstString(node.config, ['databaseId', 'resourceId']);
  return { tableName, ...(resourceId ? { resourceId } : {}) };
}

function metadataContextToSchema(
  context: GatewayContractMetadataTableContext,
): MetadataTableSchema {
  const properties: Record<string, unknown> = {};
  const required: string[] = [];
  const primaryKeys: string[] = [];
  const insertRequired: string[] = [];
  const propertyByAlias = new Map<string, Record<string, unknown>>();
  for (const column of context.columns) {
    const columnName = firstString(column, ['columnName', 'fieldName', 'name']);
    const propertyName =
      firstString(column, [
        'propertyName',
        'propName',
        'fieldProperty',
        'property',
        'fieldName',
        'fieldCode',
        'javaFieldName',
      ]) ?? (columnName ? toLowerCamel(columnName) : undefined);
    if (!propertyName) continue;
    const schema = metadataColumnToSchema(column);
    properties[propertyName] = schema;
    for (const alias of [propertyName, columnName, firstString(column, ['fieldName'])]) {
      if (alias) propertyByAlias.set(normalizeIdentifier(alias), schema);
    }
    if (readBoolean(column, ['primaryKey', 'isPrimaryKey', 'pkFlag', 'isPk'])) {
      primaryKeys.push(propertyName);
    }
    const notNull = readBoolean(
      column,
      ['notNull', 'isNotNull', 'mandatory', 'required', 'nullable'],
      true,
    );
    if (notNull) {
      required.push(propertyName);
      const autoIncrement = readBoolean(column, ['autoIncrement', 'isAutoIncrement', 'identity']);
      const hasDefault = column.defaultValue !== undefined || column.columnDefault !== undefined;
      if (!autoIncrement && !hasDefault) insertRequired.push(propertyName);
    }
    for (const displayPropertyName of metadataDisplayPropertyNames(column, propertyName)) {
      if (!Object.prototype.hasOwnProperty.call(properties, displayPropertyName)) {
        properties[displayPropertyName] = { type: 'string', readOnly: true };
      }
    }
  }
  const schema: Record<string, unknown> = {
    type: 'object',
    description: context.tableLabelName ?? context.tableName,
    properties,
    ...(required.length > 0 ? { required: uniqueStrings(required) } : {}),
  };
  return { context, schema, propertyByAlias, primaryKeys, insertRequired };
}

function metadataColumnToSchema(column: Record<string, unknown>): Record<string, unknown> {
  const rawType =
    firstString(column, ['columnType', 'type', 'dataType', 'fieldType', 'jdbcType']) ?? 'string';
  const normalizedType = rawType.toLowerCase();
  const description = firstString(column, [
    'fieldLabelName',
    'columnLabel',
    'label',
    'columnComment',
    'comment',
    'description',
  ]);
  let schema: Record<string, unknown>;
  if (/bigint|int|long|short/.test(normalizedType)) {
    schema = { type: 'integer' };
  } else if (/decimal|numeric|double|float|real|number/.test(normalizedType)) {
    schema = { type: 'number' };
  } else if (/bool|bit/.test(normalizedType)) {
    schema = { type: 'boolean' };
  } else if (/timestamp|datetime/.test(normalizedType)) {
    schema = { type: 'string', format: 'date-time' };
  } else if (/\bdate\b/.test(normalizedType)) {
    schema = { type: 'string', format: 'date' };
  } else if (/json|object|map/.test(normalizedType)) {
    schema = { type: 'object', additionalProperties: true };
  } else if (/array|list/.test(normalizedType)) {
    schema = { type: 'array', items: {} };
  } else {
    schema = { type: 'string' };
  }
  const defaultValue = column.defaultValue ?? column.columnDefault;
  return {
    ...schema,
    ...(description ? { description } : {}),
    ...(defaultValue !== undefined && defaultValue !== null && defaultValue !== ''
      ? { default: defaultValue }
      : {}),
  };
}

function createRequestSchema(params: unknown): Record<string, unknown> {
  if (!isRecord(params)) return { type: 'object', properties: {} };
  return inferLiteralSchema(params);
}

function collectRequestFields(
  node: GatewayNodeRecord,
  metadata: MetadataTableSchema | undefined,
  requestSchema: Record<string, unknown>,
  warnings: string[],
): void {
  scanRequestReferences(node.config, (fieldName) => {
    addRequestProperty(requestSchema, fieldName, findMetadataProperty(metadata, fieldName));
  });

  if (node.kind === 'query') {
    const queryParams = isRecord(node.config.queryParams) ? node.config.queryParams : {};
    for (const [filterName, value] of Object.entries(queryParams)) {
      const requestField =
        getRequestReferenceField(value) ?? normalizeFilterPropertyName(filterName);
      const propertyName = normalizeFilterPropertyName(filterName);
      addRequestProperty(
        requestSchema,
        requestField,
        findMetadataProperty(metadata, propertyName) ??
          findMetadataProperty(metadata, requestField),
      );
    }
    const queryType = firstString(node.config, ['queryType']) ?? 'get';
    if (queryType === 'list') {
      addRequestProperty(requestSchema, 'pageNo', { type: 'integer', default: 1 });
      addRequestProperty(requestSchema, 'pageSize', { type: 'integer', default: 20 });
      collectConfiguredRequestField(node.config.sort, 'sort', requestSchema);
      collectConfiguredRequestField(node.config.order, 'order', requestSchema);
      if (node.config.isAppendRequestParams === true) {
        warnings.push(`节点 ${node.id} 开启了追加请求参数，未显式声明的动态查询字段无法完整列出。`);
      }
    } else if (node.config.isAppendRequestParams === true && metadata) {
      for (const key of metadata.primaryKeys) {
        addRequestProperty(requestSchema, key, findMetadataProperty(metadata, key), true);
      }
    }
  }

  if (node.kind === 'update' && metadata) {
    const dataReference = unwrapReference(node.config.data);
    if (dataReference === '__request_body' || dataReference === '__request_params') {
      const updateType = firstString(node.config, ['updateType']) ?? 'update';
      const properties = isRecord(metadata.schema.properties) ? metadata.schema.properties : {};
      const required =
        updateType === 'new'
          ? metadata.insertRequired
          : updateType === 'delete' || updateType === 'softDelete' || updateType === 'update'
            ? metadata.primaryKeys
            : [];
      for (const [propertyName, schema] of Object.entries(properties)) {
        if (isRecord(schema) && schema.readOnly === true) continue;
        if (
          (updateType === 'delete' || updateType === 'softDelete') &&
          !required.includes(propertyName)
        ) {
          continue;
        }
        addRequestProperty(requestSchema, propertyName, schema, required.includes(propertyName));
      }
    }
  }

  if (node.kind === 'sql-query' || node.kind === 'sql-run' || node.kind === 'sql-write') {
    const params = isRecord(node.config.queryParams)
      ? node.config.queryParams
      : isRecord(node.config.runParams)
        ? node.config.runParams
        : {};
    for (const [paramName, value] of Object.entries(params)) {
      const requestField = getRequestReferenceField(value) ?? paramName;
      addRequestProperty(
        requestSchema,
        requestField,
        findMetadataProperty(metadata, requestField) ?? { type: 'string' },
      );
    }
    const sql = firstString(node.config, ['querySql', 'runSql', 'sql']) ?? '';
    if (node.config.isAppendRequestParams === true) {
      for (const paramName of extractSqlParameterNames(sql)) {
        addRequestProperty(
          requestSchema,
          paramName,
          findMetadataProperty(metadata, paramName) ?? { type: 'string' },
        );
      }
    }
  }
}

function metadataDisplayPropertyNames(
  column: Record<string, unknown>,
  propertyName: string,
): string[] {
  const reference = isRecord(column.reference) ? column.reference : undefined;
  const normalizedDisplayProperty = firstString(reference ?? {}, ['displayPropertyName']);
  if (normalizedDisplayProperty) return [normalizedDisplayProperty];
  const referenceType = String(column.referenceType ?? '').trim();
  const kind = firstString(reference ?? {}, ['kind']);
  if (referenceType === '1') {
    const mappedProperties = readReferenceMappingPropertyNames(column.referenceData);
    if (mappedProperties.length > 0) return mappedProperties;
    return [`${propertyName}Desc`];
  }
  if (referenceType === '4') {
    return isReferenceMappingValue(column.referenceData)
      ? readReferenceMappingPropertyNames(column.referenceData)
      : [`${propertyName}Desc`];
  }
  if (referenceType === '2' || referenceType === '3') return [`${propertyName}Desc`];
  return kind === 'dictionary' || kind === 'user' || kind === 'unit' ? [`${propertyName}Desc`] : [];
}

function isReferenceMappingValue(value: unknown): boolean {
  return isRecord(value) || (typeof value === 'string' && value.trimStart().startsWith('{'));
}

function readReferenceMappingPropertyNames(value: unknown): string[] {
  let parsed = value;
  if (typeof value === 'string') {
    const trimmed = value.trim();
    if (!trimmed.startsWith('{')) return [];
    try {
      parsed = JSON.parse(trimmed);
    } catch {
      return [];
    }
  }
  if (!isRecord(parsed)) return [];
  return Object.keys(parsed).filter((key) => /^[A-Za-z_$][\w$]*$/.test(key));
}

function collectConfiguredRequestField(
  value: unknown,
  fallbackName: string,
  requestSchema: Record<string, unknown>,
): void {
  const requestField = getRequestReferenceField(value);
  if (requestField) {
    addRequestProperty(requestSchema, requestField, { type: 'string' });
  } else if (value !== undefined && value !== null && value !== '') {
    addRequestProperty(requestSchema, fallbackName, { type: 'string' });
  }
}

function inferNodeSchema(
  node: GatewayNodeRecord,
  roots: Record<string, Record<string, unknown>>,
  metadata: MetadataTableSchema | undefined,
  warnings: string[],
  unresolvedNodes: GatewayContractUnresolvedNode[],
): Record<string, unknown> | undefined {
  switch (node.kind) {
    case 'start':
      return undefined;
    case 'query':
      return inferMetadataQuerySchema(node, metadata, unresolvedNodes);
    case 'update':
      return inferMetadataUpdateSchema(node, metadata, roots, unresolvedNodes);
    case 'sql-query':
      return inferSqlQuerySchema(node, metadata, warnings, unresolvedNodes);
    case 'define-data':
    case 'data-definition':
      return inferConfiguredValueSchema(node.config.jsonValue, roots, warnings, node.id);
    case 'assignment':
      return inferAssignmentSchema(node, roots);
    case 'append':
      return inferAppendSchema(node, roots);
    case 'filter':
      return resolveReferenceSchema(roots, node.config.data) ?? arraySchema(genericObjectSchema());
    case 'check':
      return inferCheckSchema(node, roots);
    case 'map':
      return inferMapSchema(node, roots);
    case 'end':
      return resolveReferenceSchema(roots, node.config.returnData);
    default:
      if (UNSUPPORTED_RESULT_KINDS.has(node.kind)) {
        addUnresolved(
          unresolvedNodes,
          node,
          node.kind === 'script'
            ? '脚本结果无法可靠静态分析。'
            : node.kind === 'http' || node.kind === 'call-module'
              ? '远程调用结果未声明静态结构。'
              : '动态写入节点结果未声明静态结构。',
        );
      }
      return genericObjectSchema();
  }
}

function inferMetadataQuerySchema(
  node: GatewayNodeRecord,
  metadata: MetadataTableSchema | undefined,
  unresolvedNodes: GatewayContractUnresolvedNode[],
): Record<string, unknown> {
  if (!metadata) {
    addUnresolved(unresolvedNodes, node, '元数据查询缺少可用表结构。');
    return genericObjectSchema();
  }
  const rowSchema = cloneSchema(metadata.schema);
  if ((firstString(node.config, ['queryType']) ?? 'get') !== 'list') return rowSchema;
  const listSchema = arraySchema(rowSchema);
  if (node.config.isReturnPageInfo === false) return listSchema;
  return pagedListSchema(rowSchema);
}

function inferMetadataUpdateSchema(
  node: GatewayNodeRecord,
  metadata: MetadataTableSchema | undefined,
  roots: Record<string, Record<string, unknown>>,
  unresolvedNodes: GatewayContractUnresolvedNode[],
): Record<string, unknown> {
  const updateType = firstString(node.config, ['updateType']) ?? 'update';
  if (updateType === 'delete' || updateType === 'softDelete') {
    const primarySchema = metadata?.primaryKeys[0]
      ? findMetadataProperty(metadata, metadata.primaryKeys[0]!)
      : { type: 'string' };
    return {
      type: 'object',
      properties: {
        success: { type: 'boolean', description: '是否成功' },
        deletedCount: { type: 'integer', description: '删除数量' },
        deletedIds: { type: 'array', items: cloneSchema(primarySchema ?? { type: 'string' }) },
      },
      required: ['success', 'deletedCount'],
    };
  }
  if (metadata) return cloneSchema(metadata.schema);
  const resolved = resolveReferenceSchema(roots, node.config.data);
  if (resolved) return resolved;
  addUnresolved(unresolvedNodes, node, '元数据更新缺少可用表结构。');
  return genericObjectSchema();
}

function inferSqlQuerySchema(
  node: GatewayNodeRecord,
  metadata: MetadataTableSchema | undefined,
  warnings: string[],
  unresolvedNodes: GatewayContractUnresolvedNode[],
): Record<string, unknown> {
  const sql = firstString(node.config, ['querySql', 'sql']) ?? '';
  if (!sql) {
    addUnresolved(unresolvedNodes, node, 'SQL 查询文本为空。');
  }
  if (DYNAMIC_SQL_PATTERN.test(sql)) {
    warnings.push(`节点 ${node.id} 包含动态 SQL，契约仅推断可静态识别的 SELECT 字段。`);
  }
  const rowSchema = inferSqlSelectRowSchema(sql, metadata);
  if (!hasSchemaProperties(rowSchema)) {
    addUnresolved(unresolvedNodes, node, '未能可靠解析 SQL SELECT 字段。');
  }
  if (node.config.offlineFile === true) {
    return { type: 'string', format: 'binary', description: '离线查询文件' };
  }
  if (node.config.firstRowAsObject === true) return rowSchema;
  if (node.config.isPaging === true && node.config.isReturnPageInfo === true) {
    return pagedListSchema(rowSchema);
  }
  return arraySchema(rowSchema);
}

function inferSqlSelectRowSchema(
  sql: string,
  metadata: MetadataTableSchema | undefined,
): Record<string, unknown> {
  const match = sql.match(/\bselect\b([\s\S]+?)\bfrom\b/i);
  if (!match?.[1]) return genericObjectSchema();
  const properties: Record<string, unknown> = {};
  for (const projection of splitSqlProjection(match[1])) {
    const trimmed = projection.trim();
    if (!trimmed) continue;
    if (trimmed === '*' || /^[A-Za-z_$][\w$]*\.\*$/.test(trimmed)) {
      if (metadata && isRecord(metadata.schema.properties)) {
        Object.assign(properties, cloneSchema(metadata.schema.properties));
      }
      continue;
    }
    const aliasMatch = trimmed.match(/\s+as\s+(?:["`]|\[)?([\w$]+)(?:["`]|])?\s*$/i);
    const trailingAliasMatch = aliasMatch
      ? undefined
      : trimmed.match(/\s+(?:["`]|\[)?([A-Za-z_$][\w$]*)(?:["`]|])?\s*$/);
    const expression = aliasMatch
      ? trimmed.slice(0, aliasMatch.index).trim()
      : trailingAliasMatch && !/[)+*/-]\s*$/.test(trimmed.slice(0, trailingAliasMatch.index))
        ? trimmed.slice(0, trailingAliasMatch.index).trim()
        : trimmed;
    const directColumn = expression.match(
      /^(?:[A-Za-z_$][\w$]*\.)?(?:["`]|\[)?([\w$]+)(?:["`]|])?$/,
    )?.[1];
    const rawAlias = aliasMatch?.[1] ?? trailingAliasMatch?.[1] ?? directColumn;
    if (!rawAlias) continue;
    const propertyName = toLowerCamel(rawAlias);
    const metadataSchema = directColumn ? findMetadataProperty(metadata, directColumn) : undefined;
    properties[propertyName] = metadataSchema ?? inferSqlExpressionSchema(expression);
  }
  return { type: 'object', properties };
}

function inferSqlExpressionSchema(expression: string): Record<string, unknown> {
  if (/^count\s*\(/i.test(expression)) return { type: 'integer' };
  if (/^(?:sum|avg|min|max)\s*\(/i.test(expression)) return { type: 'number' };
  if (/^['"]/i.test(expression)) return { type: 'string' };
  if (/\bdate|time|timestamp\b/i.test(expression)) return { type: 'string', format: 'date-time' };
  return {};
}

function inferAssignmentSchema(
  node: GatewayNodeRecord,
  roots: Record<string, Record<string, unknown>>,
): Record<string, unknown> {
  const target = resolveReferenceSchema(roots, node.config.targetData) ?? genericObjectSchema();
  const assignType = firstString(node.config, ['assignType']) ?? 'assign';
  if (assignType === 'assign') {
    return inferConfiguredValueSchema(node.config.data, roots, [], node.id);
  }
  const next = cloneSchema(target);
  const property = firstString(node.config, ['property']);
  if (assignType === 'merge') {
    return mergeObjectSchemas(
      next,
      inferConfiguredValueSchema(node.config.data, roots, [], node.id),
    );
  }
  if (!property) return next;
  if (assignType === 'delete') {
    if (isRecord(next.properties)) delete next.properties[property];
    return next;
  }
  setSchemaProperty(
    next,
    property,
    assignType === 'append'
      ? arraySchema(inferConfiguredValueSchema(node.config.data, roots, [], node.id))
      : inferConfiguredValueSchema(node.config.data, roots, [], node.id),
  );
  return next;
}

function inferAppendSchema(
  node: GatewayNodeRecord,
  roots: Record<string, Record<string, unknown>>,
): Record<string, unknown> {
  const next = cloneSchema(
    resolveReferenceSchema(roots, node.config.targetData) ?? genericObjectSchema(),
  );
  const fieldMap = isRecord(node.config.fieldMap) ? node.config.fieldMap : {};
  for (const [fieldName, value] of Object.entries(fieldMap)) {
    setSchemaProperty(next, fieldName, inferConfiguredValueSchema(value, roots, [], node.id));
  }
  return next;
}

function inferCheckSchema(
  node: GatewayNodeRecord,
  roots: Record<string, Record<string, unknown>>,
): Record<string, unknown> {
  const next = cloneSchema(
    resolveReferenceSchema(roots, node.config.targetData) ?? genericObjectSchema(),
  );
  if (node.config.appendResult === true) {
    setSchemaProperty(next, firstString(node.config, ['resultFieldName']) ?? 'checkResult', {
      type: 'boolean',
      description: '校验结果',
    });
  }
  if (node.config.appendMsg === true) {
    setSchemaProperty(next, firstString(node.config, ['msgFieldName']) ?? 'checkMessage', {
      type: 'string',
      description: '校验消息',
    });
  }
  return next;
}

function inferMapSchema(
  node: GatewayNodeRecord,
  roots: Record<string, Record<string, unknown>>,
): Record<string, unknown> {
  const source =
    resolveReferenceSchema(roots, node.config.data) ??
    resolveReferenceSchema(roots, node.config.targetData);
  const fieldMap = isRecord(node.config.fieldMap) ? node.config.fieldMap : undefined;
  if (!fieldMap) return source ?? genericObjectSchema();
  const rowProperties = Object.fromEntries(
    Object.entries(fieldMap).map(([key, value]) => [
      key,
      inferConfiguredValueSchema(value, roots, [], node.id),
    ]),
  );
  const row = { type: 'object', properties: rowProperties };
  return source?.type === 'array' ? arraySchema(row) : row;
}

function inferConfiguredValueSchema(
  value: unknown,
  roots: Record<string, Record<string, unknown>>,
  warnings: string[],
  nodeId: string,
): Record<string, unknown> {
  const resolved = resolveReferenceSchema(roots, value);
  if (resolved) return resolved;
  if (typeof value === 'string') {
    const trimmed = value.trim();
    if (
      (trimmed.startsWith('{') && trimmed.endsWith('}')) ||
      (trimmed.startsWith('[') && trimmed.endsWith(']'))
    ) {
      try {
        return inferConfiguredValueSchema(JSON.parse(trimmed), roots, warnings, nodeId);
      } catch {
        warnings.push(`节点 ${nodeId} 的 JSON/模板文本无法静态解析。`);
      }
    }
    return { type: 'string' };
  }
  if (isRecord(value) && typeof value.__type__ === 'string') {
    const expression = typeof value.value === 'string' ? value.value : '';
    return inferExpressionSchema(expression, roots);
  }
  if (Array.isArray(value)) {
    return arraySchema(
      value.length > 0
        ? inferConfiguredValueSchema(value[0], roots, warnings, nodeId)
        : genericObjectSchema(),
    );
  }
  if (isRecord(value)) {
    return {
      type: 'object',
      properties: Object.fromEntries(
        Object.entries(value).map(([key, child]) => [
          key,
          inferConfiguredValueSchema(child, roots, warnings, nodeId),
        ]),
      ),
    };
  }
  return inferLiteralSchema(value);
}

function inferExpressionSchema(
  expression: string,
  roots: Record<string, Record<string, unknown>>,
): Record<string, unknown> {
  const resolved = resolveReferenceSchema(roots, expression);
  if (resolved) return resolved;
  if (/currentDate|date|time/i.test(expression)) return { type: 'string', format: 'date-time' };
  if (/^(?:=)?\s*(?:count|size|toNumber)\s*\(/i.test(expression)) return { type: 'number' };
  if (/^(?:=)?\s*(?:true|false|is\w+)\b/i.test(expression)) return { type: 'boolean' };
  return { type: 'string' };
}

function resolveReferenceSchema(
  roots: Record<string, Record<string, unknown>>,
  value: unknown,
): Record<string, unknown> | undefined {
  const reference = unwrapReference(value);
  if (!reference) return undefined;
  const normalized = reference
    .replace(/^=/, '')
    .replace(/^\$\{([\s\S]+)\}$/, '$1')
    .trim();
  if (!/^[A-Za-z_$][\w$]*(?:\.[A-Za-z_$][\w$]*|\[\d+\])*$/.test(normalized)) {
    return undefined;
  }
  const segments = normalized.replace(/\[(\d+)\]/g, '.$1').split('.');
  let schema = roots[segments[0] ?? ''];
  if (!schema) return undefined;
  for (const segment of segments.slice(1)) {
    if (schema.type === 'array' && isRecord(schema.items)) {
      schema = schema.items;
      if (/^\d+$/.test(segment)) continue;
    }
    const properties: Record<string, unknown> | undefined = isRecord(schema.properties)
      ? schema.properties
      : undefined;
    const next: unknown = properties?.[segment];
    if (!isRecord(next)) return undefined;
    schema = next;
  }
  return cloneSchema(schema);
}

function unwrapReference(value: unknown): string | undefined {
  if (isRecord(value) && typeof value.value === 'string') return value.value.trim() || undefined;
  if (typeof value === 'string') return value.trim() || undefined;
  return undefined;
}

function scanRequestReferences(value: unknown, visit: (fieldName: string) => void): void {
  if (typeof value === 'string') {
    REQUEST_REFERENCE_PATTERN.lastIndex = 0;
    let match: RegExpExecArray | null;
    while ((match = REQUEST_REFERENCE_PATTERN.exec(value))) {
      if (match[2]) visit(match[2]);
    }
    return;
  }
  if (Array.isArray(value)) {
    value.forEach((item) => scanRequestReferences(item, visit));
    return;
  }
  if (isRecord(value)) {
    Object.values(value).forEach((item) => scanRequestReferences(item, visit));
  }
}

function getRequestReferenceField(value: unknown): string | undefined {
  let result: string | undefined;
  scanRequestReferences(value, (fieldName) => {
    result ??= fieldName;
  });
  return result;
}

function addRequestProperty(
  requestSchema: Record<string, unknown>,
  fieldName: string,
  schema: unknown,
  required = false,
): void {
  if (!fieldName) return;
  const properties = isRecord(requestSchema.properties) ? requestSchema.properties : {};
  requestSchema.properties = properties;
  if (!isRecord(properties[fieldName]) || !hasMeaningfulSchema(properties[fieldName])) {
    properties[fieldName] = isRecord(schema) ? cloneSchema(schema) : { type: 'string' };
  }
  if (required) {
    const requiredFields = Array.isArray(requestSchema.required)
      ? requestSchema.required.filter((item): item is string => typeof item === 'string')
      : [];
    requestSchema.required = uniqueStrings([...requiredFields, fieldName]);
  }
}

function findMetadataProperty(
  metadata: MetadataTableSchema | undefined,
  fieldName: string,
): Record<string, unknown> | undefined {
  return metadata?.propertyByAlias.get(normalizeIdentifier(fieldName));
}

function normalizeFilterPropertyName(value: string): string {
  return value.replace(/^\([^)]+\)/, '').replace(FILTER_SUFFIX_PATTERN, '');
}

function pagedListSchema(rowSchema: Record<string, unknown>): Record<string, unknown> {
  return {
    type: 'object',
    properties: {
      objList: arraySchema(cloneSchema(rowSchema)),
      pageDesc: {
        type: 'object',
        properties: {
          pageNo: { type: 'integer', description: '当前页码' },
          pageSize: { type: 'integer', description: '每页条数' },
          totalRows: { type: 'integer', description: '总记录数' },
        },
        required: ['pageNo', 'pageSize', 'totalRows'],
      },
    },
    required: ['objList', 'pageDesc'],
  };
}

function arraySchema(items: Record<string, unknown>): Record<string, unknown> {
  return { type: 'array', items: cloneSchema(items) };
}

function genericObjectSchema(): Record<string, unknown> {
  return { type: 'object', additionalProperties: true };
}

function inferLiteralSchema(value: unknown): Record<string, unknown> {
  if (typeof value === 'string') return { type: 'string', ...(value ? { example: value } : {}) };
  if (typeof value === 'number') {
    return { type: Number.isInteger(value) ? 'integer' : 'number', example: value };
  }
  if (typeof value === 'boolean') return { type: 'boolean', example: value };
  if (Array.isArray(value)) {
    return arraySchema(value.length > 0 ? inferLiteralSchema(value[0]) : genericObjectSchema());
  }
  if (isRecord(value)) {
    return {
      type: 'object',
      properties: Object.fromEntries(
        Object.entries(value).map(([key, child]) => [key, inferLiteralSchema(child)]),
      ),
    };
  }
  return {};
}

function setSchemaProperty(
  schema: Record<string, unknown>,
  fieldName: string,
  fieldSchema: Record<string, unknown>,
): void {
  if (schema.type === 'array' && isRecord(schema.items)) {
    setSchemaProperty(schema.items, fieldName, fieldSchema);
    return;
  }
  schema.type = 'object';
  const properties = isRecord(schema.properties) ? schema.properties : {};
  schema.properties = properties;
  properties[fieldName] = cloneSchema(fieldSchema);
}

function mergeObjectSchemas(
  base: Record<string, unknown>,
  overlay: Record<string, unknown>,
): Record<string, unknown> {
  if (base.type !== 'object' || overlay.type !== 'object') return cloneSchema(overlay);
  return {
    ...cloneSchema(base),
    properties: {
      ...(isRecord(base.properties) ? cloneSchema(base.properties) : {}),
      ...(isRecord(overlay.properties) ? cloneSchema(overlay.properties) : {}),
    },
  };
}

function orderGatewayNodes(nodes: GatewayNodeRecord[], edgesValue: unknown): GatewayNodeRecord[] {
  if (!Array.isArray(edgesValue)) return nodes;
  const nodeById = new Map(nodes.map((node) => [node.id, node]));
  const incomingCount = new Map(nodes.map((node) => [node.id, 0]));
  const outgoing = new Map<string, string[]>();
  for (const edge of edgesValue) {
    if (!isRecord(edge)) continue;
    const source = firstString(edge, ['source']);
    const target = firstString(edge, ['target']);
    if (!source || !target || !nodeById.has(source) || !nodeById.has(target)) continue;
    outgoing.set(source, [...(outgoing.get(source) ?? []), target]);
    incomingCount.set(target, (incomingCount.get(target) ?? 0) + 1);
  }
  const queue = nodes.filter((node) => (incomingCount.get(node.id) ?? 0) === 0);
  const ordered: GatewayNodeRecord[] = [];
  while (queue.length > 0) {
    const node = queue.shift();
    if (!node) break;
    ordered.push(node);
    for (const target of outgoing.get(node.id) ?? []) {
      const nextCount = (incomingCount.get(target) ?? 1) - 1;
      incomingCount.set(target, nextCount);
      if (nextCount === 0) {
        const targetNode = nodeById.get(target);
        if (targetNode) queue.push(targetNode);
      }
    }
  }
  const seen = new Set(ordered.map((node) => node.id));
  return [...ordered, ...nodes.filter((node) => !seen.has(node.id))];
}

function extractSqlTableName(sql: string | undefined): string | undefined {
  if (!sql) return undefined;
  const match = sql.match(
    /\bfrom\s+(?:["`]|\[)?([A-Za-z_$][\w$]*)(?:(?:["`]|])?\.)?(?:["`]|\[)?([A-Za-z_$][\w$]*)?(?:["`]|])?/i,
  );
  return match?.[2] ?? match?.[1];
}

function extractSqlParameterNames(sql: string): string[] {
  return uniqueStrings(
    [...sql.matchAll(/:([A-Za-z_$][\w$]*)/g)].flatMap((match) => (match[1] ? [match[1]] : [])),
  );
}

function splitSqlProjection(value: string): string[] {
  const result: string[] = [];
  let start = 0;
  let depth = 0;
  let quote = '';
  for (let index = 0; index < value.length; index += 1) {
    const character = value[index] ?? '';
    if (quote) {
      if (character === quote && value[index - 1] !== '\\') quote = '';
      continue;
    }
    if (character === "'" || character === '"' || character === '`') {
      quote = character;
    } else if (character === '(') {
      depth += 1;
    } else if (character === ')') {
      depth = Math.max(0, depth - 1);
    } else if (character === ',' && depth === 0) {
      result.push(value.slice(start, index));
      start = index + 1;
    }
  }
  result.push(value.slice(start));
  return result;
}

function normalizeIdentifier(value: string): string {
  return value
    .replaceAll('"', '')
    .replaceAll('`', '')
    .replaceAll('[', '')
    .replaceAll(']', '')
    .replace(/[^A-Za-z0-9_$]/g, '')
    .toLowerCase();
}

function toLowerCamel(value: string): string {
  const words = value
    .replaceAll('"', '')
    .replaceAll('`', '')
    .replaceAll('[', '')
    .replaceAll(']', '')
    .split(/[_\s-]+/)
    .filter(Boolean);
  if (words.length === 0) return value;
  return `${words[0]!.toLowerCase()}${words
    .slice(1)
    .map((word) => `${word.charAt(0).toUpperCase()}${word.slice(1).toLowerCase()}`)
    .join('')}`;
}

function readBoolean(
  value: Record<string, unknown>,
  keys: string[],
  nullableMeansRequired = false,
): boolean {
  for (const key of keys) {
    const candidate = value[key];
    if (key === 'nullable' && nullableMeansRequired) {
      if (candidate === false || candidate === 'false' || candidate === 'F' || candidate === 0) {
        return true;
      }
      continue;
    }
    if (
      candidate === true ||
      candidate === 1 ||
      candidate === '1' ||
      candidate === 'T' ||
      candidate === 'Y'
    ) {
      return true;
    }
    if (typeof candidate === 'string' && candidate.toLowerCase() === 'true') return true;
  }
  return false;
}

function addUnresolved(
  unresolvedNodes: GatewayContractUnresolvedNode[],
  node: GatewayNodeRecord,
  reason: string,
): void {
  if (unresolvedNodes.some((item) => item.nodeId === node.id && item.reason === reason)) return;
  unresolvedNodes.push({ nodeId: node.id, kind: node.kind, reason });
}

function hasSchemaProperties(schema: Record<string, unknown>): boolean {
  return isRecord(schema.properties) && Object.keys(schema.properties).length > 0;
}

function hasMeaningfulSchema(value: unknown): boolean {
  if (!isRecord(value)) return false;
  return (
    hasSchemaProperties(value) ||
    value.type === 'array' ||
    value.format === 'binary' ||
    (Array.isArray(value.oneOf) && value.oneOf.length > 0)
  );
}

function cloneSchema<T extends Record<string, unknown>>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T;
}

function uniqueStrings(values: string[]): string[] {
  return [...new Set(values.filter(Boolean))];
}
