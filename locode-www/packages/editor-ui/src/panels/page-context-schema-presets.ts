import { cloneContextValueSchema, type ContextValueSchema } from '@shenbi/schema';

export interface MetadataSchemaField {
  key: string;
  sourceKey: string;
  schema: ContextValueSchema;
  label?: string | undefined;
  description?: string | undefined;
  required: boolean;
  referenceKind?: string | undefined;
  catalogCode?: string | undefined;
  displayPropertyName?: string | undefined;
  displayFor?: string | undefined;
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

function toLowerCamelIdentifier(value: string): string {
  const trimmed = value.trim();
  if (!trimmed) {
    return trimmed;
  }
  if (/^[a-z$][a-zA-Z0-9$]*$/.test(trimmed)) {
    return trimmed;
  }

  const parts = trimmed
    .split(/[^a-zA-Z0-9]+/)
    .map((part) => part.trim())
    .filter(Boolean);
  if (parts.length === 0) {
    return trimmed;
  }

  const [first = '', ...rest] = parts;
  return [
    first.toLowerCase(),
    ...rest.map((part) => `${part.slice(0, 1).toUpperCase()}${part.slice(1).toLowerCase()}`),
  ].join('');
}

function getPropertyNameFromSourceDescription(description: string | undefined): string | undefined {
  if (!description) {
    return undefined;
  }
  const match = description.match(/(?:^|;\s*)property=([^;]+)/);
  return match?.[1]?.trim() || undefined;
}

function getSourceDescriptionValue(
  description: string | undefined,
  key: string,
): string | undefined {
  if (!description) return undefined;
  const match = description.match(new RegExp(`(?:^|;\\s*)${key}=([^;]+)`));
  return match?.[1]?.trim() || undefined;
}

function getMetadataSchemaPropertyKey(sourceKey: string, schema: ContextValueSchema): string {
  return toLowerCamelIdentifier(
    getPropertyNameFromSourceDescription(schema.source?.description) ?? sourceKey,
  );
}

export function getMetadataSchemaFields(
  schema: ContextValueSchema | undefined,
): MetadataSchemaField[] {
  if (schema?.kind !== 'object') {
    return [];
  }
  return Object.entries(schema.properties ?? {}).map(([key, fieldSchema]) => {
    const sourceDescription = fieldSchema.source?.description;
    const customType = fieldSchema.customType;
    const catalogCode = customType?.startsWith('dict:')
      ? customType.slice('dict:'.length).trim()
      : getSourceDescriptionValue(sourceDescription, 'dict');
    const referenceKind = getSourceDescriptionValue(sourceDescription, 'referenceKind');
    const displayPropertyName = getSourceDescriptionValue(sourceDescription, 'displayProperty');
    const displayFor = getSourceDescriptionValue(sourceDescription, 'displayFor');
    return {
      key: getMetadataSchemaPropertyKey(key, fieldSchema),
      sourceKey: key,
      schema: cloneContextValueSchema(fieldSchema),
      label: fieldSchema.source?.label,
      description: fieldSchema.description ?? sourceDescription,
      required: fieldSchema.required === true,
      ...(referenceKind ? { referenceKind } : {}),
      ...(catalogCode ? { catalogCode } : {}),
      ...(displayPropertyName ? { displayPropertyName } : {}),
      ...(displayFor ? { displayFor } : {}),
    };
  });
}

export function getDefaultMetadataTableFieldKeys(fields: readonly MetadataSchemaField[]): string[] {
  const replacedBaseFields = new Set(
    fields.map((field) => field.displayFor).filter((value): value is string => Boolean(value)),
  );
  return fields
    .filter((field) => field.displayFor || !replacedBaseFields.has(field.key))
    .map((field) => field.key);
}

export function getDefaultMetadataFormFieldKeys(fields: readonly MetadataSchemaField[]): string[] {
  return fields.filter((field) => !field.displayFor).map((field) => field.key);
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
            .filter(([key, fieldSchema]) => {
              const propertyKey = getMetadataSchemaPropertyKey(key, fieldSchema);
              return selected.has(key) || selected.has(propertyKey);
            })
            .map(([key, fieldSchema]) => [
              getMetadataSchemaPropertyKey(key, fieldSchema),
              cloneContextValueSchema(fieldSchema),
            ]),
        )
      : {};

  return {
    kind: 'object',
    properties,
    ...(metadataSchema.source ? { source: { ...metadataSchema.source } } : {}),
    ...(metadataSchema.source?.id
      ? {
          typeRef: {
            kind: 'metadata-table',
            id: metadataSchema.source.id,
            label: metadataSchema.source.label,
            fields: [...selected],
          },
        }
      : {}),
    ...(metadataSchema.description ? { description: metadataSchema.description } : {}),
  };
}

export function createTableStateContextPreset(
  rowSchema: ContextValueSchema,
): TableStateContextPreset {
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
      typeRef: {
        kind: 'component-state',
        id: 'table-state',
        label: 'Table State',
        fields: ['loading', 'pagination', 'selectedRowKeys', 'selectedRows', 'sorter', 'tableData'],
        ...(safeRowSchema.typeRef ? { params: { rowTypeRef: safeRowSchema.typeRef } } : {}),
      },
      properties: {
        loading: {
          kind: 'boolean',
          source: { type: 'component', id: 'table.loading', label: 'loading' },
        },
        pagination: {
          kind: 'object',
          source: { type: 'component', id: 'table.pagination', label: 'pagination' },
          properties: {
            current: {
              kind: 'number',
              source: { type: 'component', id: 'table.pagination.current' },
            },
            pageSize: {
              kind: 'number',
              source: { type: 'component', id: 'table.pagination.pageSize' },
            },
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
