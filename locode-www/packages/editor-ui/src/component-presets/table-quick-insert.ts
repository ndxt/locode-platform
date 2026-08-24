import {
  cloneContextValueSchema,
  createSchemaNodeFromContract,
  type ComponentContract,
  type ContextValueSchema,
  type MethodDef,
  type PageSchema,
  type SchemaNode,
  type StateFieldDef,
} from '@shenbi/schema';
import { insertSchemaNodeAt } from '@shenbi/editor-core';
import {
  createMetadataObjectContextSchema,
  getMetadataSchemaFields,
  type MetadataSchemaField,
} from '../panels/page-context-schema-presets';
import {
  createComponentTableDataDefaultValue,
  createComponentTableDataSchema,
} from '../panels/schema-type-picker-utils';

export interface TableQuickInsertConfig {
  metadataSchema: ContextValueSchema;
  selectedFieldKeys: readonly string[];
  rowKey?: string | undefined;
}

export interface TableQuickInsertPreview {
  metadataFields: MetadataSchemaField[];
  selectedFields: MetadataSchemaField[];
  rowSchema: ContextValueSchema;
  tableBaseName: string;
  stateName: string;
  queryMethodName: string;
  changeMethodName: string;
  rowKey: string;
  tableLabel: string;
}

export interface TableQuickInsertApplyOptions extends TableQuickInsertConfig {
  contract: ComponentContract;
  insertPosition: {
    parentTreeId?: string | undefined;
    index: number;
  };
}

export interface TableQuickInsertApplyResult {
  schema: PageSchema;
  nodeId?: string | undefined;
  preview: TableQuickInsertPreview;
}

function deepClone<T>(value: T): T {
  if (typeof structuredClone === 'function') {
    return structuredClone(value);
  }
  return JSON.parse(JSON.stringify(value)) as T;
}

function toLowerCamelIdentifier(value: string): string {
  const trimmed = value.trim();
  if (!trimmed) {
    return '';
  }
  if (/^[a-z$][a-zA-Z0-9$]*$/.test(trimmed)) {
    return `${trimmed.slice(0, 1).toLowerCase()}${trimmed.slice(1)}`;
  }
  const parts = trimmed
    .split(/[^a-zA-Z0-9]+/)
    .map((part) => part.trim())
    .filter(Boolean);
  if (parts.length === 0) {
    return '';
  }
  const [first = '', ...rest] = parts;
  return [
    first.toLowerCase(),
    ...rest.map((part) => `${part.slice(0, 1).toUpperCase()}${part.slice(1).toLowerCase()}`),
  ].join('');
}

function toPascalIdentifier(value: string): string {
  const lowerCamel = toLowerCamelIdentifier(value);
  if (!lowerCamel) {
    return '';
  }
  return `${lowerCamel.slice(0, 1).toUpperCase()}${lowerCamel.slice(1)}`;
}

function isLikelyOpaqueIdentifier(value: string): boolean {
  const trimmed = value.trim();
  if (!trimmed) {
    return false;
  }
  if (/^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(trimmed)) {
    return true;
  }
  if (
    /^[A-Za-z0-9]{18,}$/.test(trimmed) &&
    /[a-z]/.test(trimmed) &&
    /[A-Z]/.test(trimmed) &&
    /\d/.test(trimmed)
  ) {
    return true;
  }
  return /^[A-Za-z0-9]{24,}$/.test(trimmed);
}

function getDescriptionValue(description: string | undefined, key: string): string | undefined {
  if (!description) {
    return undefined;
  }
  const match = description.match(new RegExp(`(?:^|;\\s*)${key}=([^;]+)`));
  return match?.[1]?.trim() || undefined;
}

function getIdentifierCandidates(value: string | undefined): string[] {
  if (!value) {
    return [];
  }
  const candidates: string[] = [];
  const parenthesizedMatches = value.matchAll(/\(([^()]+)\)/g);
  for (const match of parenthesizedMatches) {
    if (match[1]) {
      candidates.push(match[1]);
    }
  }
  const pathParts = value
    .split(/[/|]+/)
    .map((part) => part.trim())
    .filter(Boolean);
  if (pathParts.length > 1) {
    candidates.push(...pathParts.reverse());
  }
  candidates.push(value);
  candidates.push(...value.split(/[,，;；\s]+/).reverse());
  return candidates.map((candidate) => candidate.trim()).filter(Boolean);
}

function resolveIdentifierCandidate(value: string | undefined, allowOpaque = false): string {
  for (const candidate of getIdentifierCandidates(value)) {
    if (!allowOpaque && isLikelyOpaqueIdentifier(candidate)) {
      continue;
    }
    const identifier = toLowerCamelIdentifier(candidate);
    if (identifier) {
      return identifier;
    }
  }
  return '';
}

function trimTableSuffix(value: string): string {
  if (value !== 'table' && value.endsWith('Table')) {
    return value.slice(0, -5);
  }
  return value;
}

function ensureUniqueName(baseName: string, existingNames: ReadonlySet<string>): string {
  const fallback = baseName || 'tableData';
  if (!existingNames.has(fallback)) {
    return fallback;
  }
  for (let index = 2; index < 1000; index += 1) {
    const candidate = `${fallback}${index}`;
    if (!existingNames.has(candidate)) {
      return candidate;
    }
  }
  return `${fallback}${Date.now()}`;
}

function resolveTableBaseName(schema: ContextValueSchema): string {
  const sourceId = schema.source?.id;
  const sourceLabel = schema.source?.label;
  const sourceDescription = schema.source?.description;
  const baseName =
    resolveIdentifierCandidate(getDescriptionValue(sourceDescription, 'tableName')) ||
    resolveIdentifierCandidate(getDescriptionValue(sourceDescription, 'tableCode')) ||
    resolveIdentifierCandidate(getDescriptionValue(sourceDescription, 'table')) ||
    resolveIdentifierCandidate(getDescriptionValue(sourceDescription, 'name')) ||
    resolveIdentifierCandidate(getDescriptionValue(sourceDescription, 'code')) ||
    resolveIdentifierCandidate(sourceLabel) ||
    resolveIdentifierCandidate(schema.description) ||
    resolveIdentifierCandidate(sourceId);
  return trimTableSuffix(baseName || 'table');
}

function createStateBaseName(tableBaseName: string): string {
  return tableBaseName === 'table' ? 'tableData' : `${tableBaseName}TableData`;
}

function createQueryBaseName(tableBaseName: string): string {
  const pascalName = toPascalIdentifier(tableBaseName) || 'Table';
  return tableBaseName === 'table' ? 'queryTable' : `query${pascalName}Table`;
}

function createChangeBaseName(tableBaseName: string): string {
  const pascalName = toPascalIdentifier(tableBaseName) || 'Table';
  return tableBaseName === 'table' ? 'handleTableChange' : `handle${pascalName}TableChange`;
}

function getPreferredRowKey(fields: readonly MetadataSchemaField[]): string {
  const exact = fields.find((field) => ['id', 'key', 'code'].includes(field.key.toLowerCase()));
  if (exact) {
    return exact.key;
  }
  const fuzzy = fields.find((field) => /(^|_|\b)(id|key|code)($|_|\b)/i.test(field.key));
  return fuzzy?.key ?? fields[0]?.key ?? 'id';
}

function getTableLabel(schema: ContextValueSchema): string {
  return schema.source?.label ?? schema.description ?? schema.source?.id ?? '表格';
}

function createTableDataSchema(
  stateName: string,
  rowSchema: ContextValueSchema,
): ContextValueSchema {
  const tableDataSchema = createComponentTableDataSchema(stateName);
  return {
    ...tableDataSchema,
    properties: {
      ...(tableDataSchema.properties ?? {}),
      objList: {
        ...(tableDataSchema.properties?.objList ?? { kind: 'array' as const }),
        kind: 'array',
        items: cloneContextValueSchema(rowSchema),
      },
      filters: {
        kind: 'object',
        properties: {},
        allowUnknownChildren: true,
        source: { type: 'component', id: `${stateName}.filters`, label: '表格筛选' },
      },
      sorter: {
        kind: 'object',
        properties: {},
        allowUnknownChildren: true,
        source: { type: 'component', id: `${stateName}.sorter`, label: '表格排序' },
      },
    },
    typeRef: {
      kind: 'component-state',
      id: 'component-table-data',
      label: '表格数据',
      fields: ['loading', 'objList', 'pageDesc', 'selectedKeys', 'filters', 'sorter'],
      ...(rowSchema.typeRef ? { params: { rowTypeRef: rowSchema.typeRef } } : {}),
    },
  };
}

export function createTableQuickInsertPreview(
  pageSchema: PageSchema,
  config: TableQuickInsertConfig,
): TableQuickInsertPreview {
  const metadataFields = getMetadataSchemaFields(config.metadataSchema);
  const selectedKeySet = new Set(config.selectedFieldKeys);
  const selectedFields = metadataFields.filter((field) => selectedKeySet.has(field.key));
  const selectedFieldKeys = selectedFields.map((field) => field.key);
  const rowSchema = createMetadataObjectContextSchema(config.metadataSchema, selectedFieldKeys);
  const tableBaseName = resolveTableBaseName(config.metadataSchema);
  const stateNames = new Set(Object.keys(pageSchema.state ?? {}));
  const methodNames = new Set(Object.keys(pageSchema.methods ?? {}));
  const stateBaseName = createStateBaseName(tableBaseName);
  const stateName = ensureUniqueName(stateBaseName, stateNames);
  const queryBaseName = createQueryBaseName(tableBaseName);
  const queryMethodName = ensureUniqueName(queryBaseName, methodNames);
  const changeMethodName = ensureUniqueName(
    createChangeBaseName(tableBaseName),
    new Set([...methodNames, queryMethodName]),
  );
  const rowKey =
    config.rowKey && selectedKeySet.has(config.rowKey)
      ? config.rowKey
      : getPreferredRowKey(selectedFields);

  return {
    metadataFields,
    selectedFields,
    rowSchema,
    tableBaseName,
    stateName,
    queryMethodName,
    changeMethodName,
    rowKey,
    tableLabel: getTableLabel(config.metadataSchema),
  };
}

function createTableNode(
  contract: ComponentContract,
  preview: TableQuickInsertPreview,
): SchemaNode {
  const node = createSchemaNodeFromContract(contract);
  const statePath = `state.${preview.stateName}`;
  const selectedKeysExpression = `{{ ${statePath}.selectedKeys }}`;

  return {
    ...node,
    props: {
      ...(node.props ?? {}),
      dataSource: `{{ ${statePath}.objList }}`,
      loading: `{{ ${statePath}.loading }}`,
      rowKey: preview.rowKey,
      size: 'middle',
      bordered: false,
      pagination: {
        current: `{{ ${statePath}.pageDesc.pageNo }}`,
        pageSize: `{{ ${statePath}.pageDesc.pageSize }}`,
        total: `{{ ${statePath}.pageDesc.totalRows }}`,
        showSizeChanger: true,
        showQuickJumper: true,
      },
      rowSelection: {
        type: 'checkbox',
        selectedRowKeys: selectedKeysExpression,
      },
    },
    events: {
      onChange: [
        {
          type: 'callMethod',
          name: preview.changeMethodName,
          params: {
            pagination: '{{ event[0] }}',
            filters: '{{ event[1] }}',
            sorter: '{{ event[2] }}',
          },
        },
      ],
      'rowSelection.onChange': [
        {
          type: 'setState',
          key: preview.stateName,
          value: `{{ Object.assign({}, ${statePath}, { selectedKeys: event[0] || [] }) }}`,
        },
      ],
    },
    columns: preview.selectedFields.map((field) => ({
      title: field.label ?? field.description ?? field.key,
      dataIndex: field.key,
      key: field.displayFor ?? field.key,
      ...(field.displayFor ? { sorter: true } : {}),
    })),
  };
}

function createQueryMethod(preview: TableQuickInsertPreview): MethodDef {
  const statePath = `state.${preview.stateName}`;
  const requestParams =
    `{{ Object.assign({}, params.filters || ${statePath}.filters, ` +
    `{ pageNo: (params.pagination || ${statePath}.pageDesc).current || ` +
    `(params.pagination || ${statePath}.pageDesc).pageNo || 1, ` +
    `pageSize: (params.pagination || ${statePath}.pageDesc).pageSize }, ` +
    `(((params.sorter || ${statePath}.sorter).columnKey || ` +
    `(params.sorter || ${statePath}.sorter).field) && ` +
    `(params.sorter || ${statePath}.sorter).order ? ` +
    `{ sort: (params.sorter || ${statePath}.sorter).columnKey || ` +
    `(params.sorter || ${statePath}.sorter).field, ` +
    `order: (params.sorter || ${statePath}.sorter).order === 'ascend' ? 'asc' : ` +
    `(params.sorter || ${statePath}.sorter).order === 'descend' ? 'desc' : ` +
    `(params.sorter || ${statePath}.sorter).order } : {})) }}`;
  return {
    params: ['pagination', 'filters', 'sorter'],
    body: [
      {
        type: 'tryCatch',
        body: [
          {
            type: 'setState',
            key: preview.stateName,
            value: `{{ Object.assign({}, ${statePath}, { loading: true, selectedKeys: [] }) }}`,
          },
          {
            type: 'callGateway',
            method: 'GET',
            gatewayFileId: '',
            params: requestParams as unknown as Record<string, string>,
            data: '',
            onSuccess: [
              {
                type: 'setState',
                key: preview.stateName,
                value:
                  `{{ Object.assign({}, ${statePath}, { objList: response.objList || [], ` +
                  `pageDesc: Object.assign({}, ${statePath}.pageDesc, ` +
                  `params.pagination ? { pageNo: params.pagination.current || params.pagination.pageNo, ` +
                  `pageSize: params.pagination.pageSize } : {}, response.pageDesc || {}) }) }}`,
              },
            ],
            onError: [
              {
                type: 'message',
                level: 'error',
                content: "{{ '查询失败: ' + (error.message || '未知错误') }}",
              },
            ],
          },
        ],
        catch: [
          {
            type: 'message',
            level: 'error',
            content: "{{ '请求异常: ' + error.message }}",
          },
        ],
        finally: [
          {
            type: 'setState',
            key: preview.stateName,
            value: `{{ Object.assign({}, ${statePath}, { loading: false }) }}`,
          },
        ],
      },
    ],
  };
}

function createChangeMethod(preview: TableQuickInsertPreview): MethodDef {
  const statePath = `state.${preview.stateName}`;
  return {
    params: ['pagination', 'filters', 'sorter'],
    body: [
      {
        type: 'setState',
        key: preview.stateName,
        value:
          `{{ Object.assign({}, ${statePath}, { pageDesc: Object.assign({}, ${statePath}.pageDesc, ` +
          `{ pageNo: params.pagination?.current || 1, ` +
          `pageSize: params.pagination?.pageSize || ${statePath}.pageDesc.pageSize }), ` +
          `filters: params.filters || {}, sorter: params.sorter || {} }) }}`,
      },
      {
        type: 'callMethod',
        name: preview.queryMethodName,
        params: {
          pagination: '{{ params.pagination }}',
          filters: '{{ params.filters || {} }}',
          sorter: '{{ params.sorter || {} }}',
        },
      },
    ],
  };
}

function createTableState(preview: TableQuickInsertPreview): StateFieldDef {
  return {
    type: 'object',
    default: {
      ...createComponentTableDataDefaultValue(),
      filters: {},
      sorter: {},
    },
    schema: createTableDataSchema(preview.stateName, preview.rowSchema),
  };
}

export function applyTableQuickInsertPreset(
  pageSchema: PageSchema,
  options: TableQuickInsertApplyOptions,
): TableQuickInsertApplyResult {
  const preview = createTableQuickInsertPreview(pageSchema, options);
  const tableNode = createTableNode(options.contract, preview);
  const schemaWithNode = insertSchemaNodeAt(
    pageSchema,
    tableNode,
    options.insertPosition.index,
    options.insertPosition.parentTreeId,
  );
  const nextSchema = deepClone(schemaWithNode);

  nextSchema.state = {
    ...(nextSchema.state ?? {}),
    [preview.stateName]: createTableState(preview),
  };
  nextSchema.methods = {
    ...(nextSchema.methods ?? {}),
    [preview.queryMethodName]: createQueryMethod(preview),
    [preview.changeMethodName]: createChangeMethod(preview),
  };

  return {
    schema: nextSchema,
    nodeId: tableNode.id,
    preview,
  };
}
