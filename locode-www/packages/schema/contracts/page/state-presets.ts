import type { ContextValueSchema } from '../../types/context';
import { cloneContextValueSchema } from '../../types/context';

// ---------------------------------------------------------------------------
// StatePresetTemplate – declarative component state template system
// ---------------------------------------------------------------------------

/**
 * A single field within a component state preset template.
 *
 * Each field declares its schema shape, default value, and whether it
 * should be enabled by default when the user picks this template.
 */
export interface StatePresetField {
  /** Field key in the generated state object. */
  key: string;
  /** Human-readable label (Chinese). */
  label: string;
  /** Short description of what this field holds. */
  description: string;
  /** Whether this field is checked by default when the template is selected. */
  defaultOn: boolean;
  /** Schema shape for this field. */
  schema: ContextValueSchema;
  /** Default value for this field. */
  defaultValue: unknown;
  /**
   * If true, the `items` of this field's schema should be replaced with
   * the row schema that the user selects (e.g. from a metadata table).
   * Only meaningful when `schema.kind === 'array'`.
   */
  injectRowSchema?: boolean | undefined;
}

/**
 * A component state preset template.
 *
 * Templates are registered declaratively and resolved by the editor's
 * `context-type-resolver` when inferring context schemas.
 */
export interface StatePresetTemplate {
  /** Unique template identifier. */
  id: string;
  /** Human-readable label. */
  label: string;
  /** Lucide icon name for the UI. */
  icon: string;
  /** Short description of the template's purpose. */
  description: string;
  /**
   * Whether this template requires a row/data schema to be selected
   * (e.g. from a metadata table) to type array item fields.
   */
  requiresRowSchema: boolean;
  /** The fields that compose this template. */
  fields: StatePresetField[];
}

/**
 * Result of building a preset from a template with user-selected fields.
 */
export interface StatePresetBuildResult {
  defaultValue: Record<string, unknown>;
  schema: ContextValueSchema;
}

// ---------------------------------------------------------------------------
// Built-in Templates
// ---------------------------------------------------------------------------

export const TABLE_STATE_PRESET: StatePresetTemplate = {
  id: 'table-state',
  label: '表格状态 (Table)',
  icon: 'Table',
  description: '表格组件常用状态：加载、分页、选中行、排序、数据等',
  requiresRowSchema: true,
  fields: [
    {
      key: 'loading',
      label: '加载状态',
      description: '表格是否正在加载数据',
      defaultOn: true,
      schema: {
        kind: 'boolean',
        source: { type: 'component', id: 'table.loading', label: 'loading' },
      },
      defaultValue: false,
    },
    {
      key: 'pagination',
      label: '分页信息',
      description: '包含 pageNo / pageSize / totalRows',
      defaultOn: true,
      schema: {
        kind: 'object',
        source: { type: 'component', id: 'table.pagination', label: 'pagination' },
        properties: {
          pageNo: {
            kind: 'number',
            source: { type: 'component', id: 'table.pagination.pageNo' },
          },
          pageSize: {
            kind: 'number',
            source: { type: 'component', id: 'table.pagination.pageSize' },
          },
          totalRows: {
            kind: 'number',
            source: { type: 'component', id: 'table.pagination.totalRows' },
          },
        },
      },
      defaultValue: { pageNo: 1, pageSize: 10, totalRows: 0 },
    },
    {
      key: 'selectedRowKeys',
      label: '选中行 Keys',
      description: '当前选中行的 key 数组',
      defaultOn: true,
      schema: {
        kind: 'array',
        items: { kind: 'any' },
        source: { type: 'component', id: 'table.selectedRowKeys', label: 'selectedRowKeys' },
      },
      defaultValue: [],
    },
    {
      key: 'selectedRows',
      label: '选中行数据',
      description: '当前选中行的完整数据对象数组',
      defaultOn: true,
      injectRowSchema: true,
      schema: {
        kind: 'array',
        items: { kind: 'any' },
        source: { type: 'component', id: 'table.selectedRows', label: 'selectedRows' },
      },
      defaultValue: [],
    },
    {
      key: 'sorter',
      label: '排序信息',
      description: '当前排序字段和方向',
      defaultOn: true,
      schema: {
        kind: 'object',
        properties: {},
        allowUnknownChildren: true,
        source: { type: 'component', id: 'table.sorter', label: 'sorter' },
      },
      defaultValue: {},
    },
    {
      key: 'tableData',
      label: '表格数据',
      description: '表格的数据源数组',
      defaultOn: true,
      injectRowSchema: true,
      schema: {
        kind: 'array',
        items: { kind: 'any' },
        source: { type: 'component', id: 'table.tableData', label: 'tableData' },
      },
      defaultValue: [],
    },
  ],
};

export const SELECT_OPTIONS_PRESET: StatePresetTemplate = {
  id: 'select-options',
  label: '选项列表 (Select)',
  icon: 'ListFilter',
  description: '适用于 Select、Checkbox.Group、Radio.Group 等组件的 options 数据',
  requiresRowSchema: false,
  fields: [
    {
      key: 'options',
      label: '选项数组',
      description: '{ value, label } 形式的选项列表',
      defaultOn: true,
      schema: {
        kind: 'array',
        source: { type: 'component', id: 'select.options', label: 'options' },
        items: {
          kind: 'object',
          properties: {
            value: {
              kind: 'any',
              required: true,
              source: { type: 'component', id: 'option.value', label: 'value' },
            },
            label: {
              kind: 'string',
              required: true,
              source: { type: 'component', id: 'option.label', label: 'label' },
            },
          },
        },
      },
      defaultValue: [],
    },
    {
      key: 'loading',
      label: '加载状态',
      description: '选项是否正在加载',
      defaultOn: false,
      schema: {
        kind: 'boolean',
        source: { type: 'component', id: 'select.loading', label: 'loading' },
      },
      defaultValue: false,
    },
    {
      key: 'selectedValue',
      label: '选中值',
      description: '当前选中的值',
      defaultOn: false,
      schema: {
        kind: 'any',
        source: { type: 'component', id: 'select.selectedValue', label: 'selectedValue' },
      },
      defaultValue: null,
    },
  ],
};

// ---------------------------------------------------------------------------
// All built-in templates
// ---------------------------------------------------------------------------

export const BUILTIN_STATE_PRESETS: StatePresetTemplate[] = [
  TABLE_STATE_PRESET,
  SELECT_OPTIONS_PRESET,
];

// ---------------------------------------------------------------------------
// Builder function
// ---------------------------------------------------------------------------

/**
 * Build a `StatePresetBuildResult` from a template, a set of selected field
 * keys, and an optional row schema (for templates that require it).
 *
 * Fields with `injectRowSchema: true` will have their array `items` replaced
 * with the provided `rowSchema`.
 */
export function buildPresetFromTemplate(
  template: StatePresetTemplate,
  selectedFieldKeys: ReadonlySet<string>,
  rowSchema?: ContextValueSchema | undefined,
): StatePresetBuildResult {
  const defaultValue: Record<string, unknown> = {};
  const properties: Record<string, ContextValueSchema> = {};

  for (const field of template.fields) {
    if (!selectedFieldKeys.has(field.key)) {
      continue;
    }

    defaultValue[field.key] = structuredClone(field.defaultValue);

    let fieldSchema = cloneContextValueSchema(field.schema);

    if (field.injectRowSchema && rowSchema && fieldSchema.kind === 'array') {
      fieldSchema = {
        ...fieldSchema,
        items: cloneContextValueSchema(rowSchema),
      };
    }

    properties[field.key] = fieldSchema;
  }

  return {
    defaultValue,
    schema: {
      kind: 'object',
      source: { type: 'component', id: template.id, label: template.label },
      typeRef: {
        kind: 'component-state',
        id: template.id,
        label: template.label,
        fields: [...selectedFieldKeys],
        ...(rowSchema?.typeRef ? { params: { rowTypeRef: rowSchema.typeRef } } : {}),
      },
      properties,
    },
  };
}

/**
 * Get the default selected field keys for a template.
 */
export function getDefaultSelectedFieldKeys(template: StatePresetTemplate): Set<string> {
  return new Set(template.fields.filter((field) => field.defaultOn).map((field) => field.key));
}
