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
  loadingStateName: string;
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
  return (
    toLowerCamelIdentifier(sourceId ?? '') || toLowerCamelIdentifier(sourceLabel ?? '') || 'table'
  );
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
    },
    typeRef: {
      kind: 'component-state',
      id: 'component-table-data',
      label: '表格数据',
      fields: ['objList', 'pageDesc', 'selectedKeys'],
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
  const stateBaseName = tableBaseName === 'table' ? 'tableData' : `${tableBaseName}TableData`;
  const loadingBaseName =
    tableBaseName === 'table' ? 'tableLoading' : `${tableBaseName}TableLoading`;
  const stateName = ensureUniqueName(stateBaseName, stateNames);
  const loadingStateName = ensureUniqueName(loadingBaseName, stateNames);
  const queryBaseName = methodNames.has('query')
    ? `query${toPascalIdentifier(tableBaseName) || 'Table'}`
    : 'query';
  const queryMethodName = ensureUniqueName(queryBaseName, methodNames);
  const changeMethodName = ensureUniqueName(
    `handle${toPascalIdentifier(tableBaseName) || 'Table'}TableChange`,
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
    loadingStateName,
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
      loading: `{{ state.${preview.loadingStateName} }}`,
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
      key: field.key,
    })),
  };
}

function createQueryMethod(preview: TableQuickInsertPreview): MethodDef {
  const statePath = `state.${preview.stateName}`;
  return {
    params: [],
    body: [
      {
        type: 'tryCatch',
        body: [
          {
            type: 'setState',
            key: preview.loadingStateName,
            value: true,
          },
          {
            type: 'setState',
            key: preview.stateName,
            value: `{{ Object.assign({}, ${statePath}, { selectedKeys: [] }) }}`,
          },
          {
            type: 'callGateway',
            gatewayFileId: '',
            params: {
              pageNo: `{{ ${statePath}.pageDesc.pageNo }}`,
              pageSize: `{{ ${statePath}.pageDesc.pageSize }}`,
            },
            data: '',
            onSuccess: [
              {
                type: 'setState',
                key: preview.stateName,
                value:
                  `{{ Object.assign({}, ${statePath}, { objList: response.objList || [], ` +
                  `pageDesc: Object.assign({}, ${statePath}.pageDesc, response.pageDesc || {}) }) }}`,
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
            key: preview.loadingStateName,
            value: false,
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
          `pageSize: params.pagination?.pageSize || ${statePath}.pageDesc.pageSize }) }) }}`,
      },
      {
        type: 'callMethod',
        name: preview.queryMethodName,
      },
    ],
  };
}

function createTableState(preview: TableQuickInsertPreview): StateFieldDef {
  return {
    type: 'object',
    default: createComponentTableDataDefaultValue(),
    schema: createTableDataSchema(preview.stateName, preview.rowSchema),
  };
}

function createLoadingState(): StateFieldDef {
  return {
    type: 'boolean',
    default: false,
    schema: {
      kind: 'boolean',
      source: { type: 'component', id: 'table.loading', label: '表格加载状态' },
    },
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
    [preview.loadingStateName]: createLoadingState(),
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
