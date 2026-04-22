import { cloneContextValueSchema, type ContextValueSchema } from '@shenbi/schema';

export interface MetadataSchemaField {
  key: string;
  schema: ContextValueSchema;
  label?: string | undefined;
  description?: string | undefined;
  required: boolean;
}

export interface TableStateContextPreset {
  defaultValue: {
    loading: boolean;
    pagination: {
      current: number;
      pageSize: number;
      total: number;
    };
    selectedRowKeys: unknown[];
    selectedRows: unknown[];
    sorter: Record<string, unknown>;
    tableData: unknown[];
  };
  schema: ContextValueSchema;
}

export function getMetadataSchemaFields(schema: ContextValueSchema | undefined): MetadataSchemaField[] {
  if (schema?.kind !== 'object') {
    return [];
  }
  return Object.entries(schema.properties ?? {}).map(([key, fieldSchema]) => ({
    key,
    schema: cloneContextValueSchema(fieldSchema),
    label: fieldSchema.source?.label,
    description: fieldSchema.description ?? fieldSchema.source?.description,
    required: fieldSchema.required === true,
  }));
}

export function createMetadataObjectContextSchema(
  metadataSchema: ContextValueSchema,
  selectedKeys: Iterable<string>,
): ContextValueSchema {
  const selected = new Set(selectedKeys);
  const properties =
    metadataSchema.kind === 'object'
      ? Object.fromEntries(
          Object.entries(metadataSchema.properties ?? {})
            .filter(([key]) => selected.has(key))
            .map(([key, fieldSchema]) => [key, cloneContextValueSchema(fieldSchema)]),
        )
      : {};

  return {
    kind: 'object',
    properties,
    ...(metadataSchema.source ? { source: { ...metadataSchema.source } } : {}),
    ...(metadataSchema.description ? { description: metadataSchema.description } : {}),
  };
}

export function createTableStateContextPreset(rowSchema: ContextValueSchema): TableStateContextPreset {
  const safeRowSchema = cloneContextValueSchema(rowSchema);
  return {
    defaultValue: {
      loading: false,
      pagination: {
        current: 1,
        pageSize: 10,
        total: 0,
      },
      selectedRowKeys: [],
      selectedRows: [],
      sorter: {},
      tableData: [],
    },
    schema: {
      kind: 'object',
      source: { type: 'component', id: 'table-state', label: 'Table State' },
      properties: {
        loading: {
          kind: 'boolean',
          source: { type: 'component', id: 'table.loading', label: 'loading' },
        },
        pagination: {
          kind: 'object',
          source: { type: 'component', id: 'table.pagination', label: 'pagination' },
          properties: {
            current: { kind: 'number', source: { type: 'component', id: 'table.pagination.current' } },
            pageSize: { kind: 'number', source: { type: 'component', id: 'table.pagination.pageSize' } },
            total: { kind: 'number', source: { type: 'component', id: 'table.pagination.total' } },
          },
        },
        selectedRowKeys: {
          kind: 'array',
          items: { kind: 'any' },
          source: { type: 'component', id: 'table.selectedRowKeys', label: 'selectedRowKeys' },
        },
        selectedRows: {
          kind: 'array',
          items: cloneContextValueSchema(safeRowSchema),
          source: { type: 'component', id: 'table.selectedRows', label: 'selectedRows' },
        },
        sorter: {
          kind: 'object',
          properties: {},
          allowUnknownChildren: true,
          source: { type: 'component', id: 'table.sorter', label: 'sorter' },
        },
        tableData: {
          kind: 'array',
          items: cloneContextValueSchema(safeRowSchema),
          source: { type: 'component', id: 'table.tableData', label: 'tableData' },
        },
      },
    },
  };
}
