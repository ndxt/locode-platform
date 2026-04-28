import type { ContextValueSchema, ContextValueSchemaKind } from '@shenbi/schema';
import {
  getContextTypeRefDisplayLabel,
  getContextTypeRefKindLabel,
} from '../context-schema-ref-utils';

export const METADATA_OBJECT_TYPE_VALUE = 'metadata-object';
export const COMPONENT_TABLE_DATA_TYPE_VALUE = 'component-table-data';

export type ContextSchemaTypeValue =
  | ContextValueSchemaKind
  | typeof METADATA_OBJECT_TYPE_VALUE
  | typeof COMPONENT_TABLE_DATA_TYPE_VALUE;

export interface SchemaTypeCatalogOption {
  value: ContextSchemaTypeValue;
  label: string;
  description: string;
  group: 'basic' | 'complex' | 'component' | 'reference';
}

export const BASIC_CONTEXT_SCHEMA_TYPE_OPTIONS: Array<{
  value: ContextValueSchemaKind;
  label: string;
}> = [
  { value: 'string', label: '字符串' },
  { value: 'number', label: '数字' },
  { value: 'boolean', label: '布尔' },
  { value: 'any', label: '任意' },
  { value: 'void', label: '空值' },
];

export const CONTEXT_SCHEMA_TYPE_OPTIONS: SchemaTypeCatalogOption[] = [
  {
    value: 'string',
    label: '字符串',
    description: '用于文本、标识符和普通字符内容。',
    group: 'basic',
  },
  {
    value: 'number',
    label: '数字',
    description: '用于整数、小数和需要计算的数值。',
    group: 'basic',
  },
  {
    value: 'boolean',
    label: '布尔',
    description: '用于开关、判断结果和 true / false 状态。',
    group: 'basic',
  },
  {
    value: 'any',
    label: '任意',
    description: '暂不约束具体类型，适合早期占位。',
    group: 'basic',
  },
  {
    value: 'void',
    label: '空值',
    description: '表示无返回值或无有效内容。',
    group: 'basic',
  },
  {
    value: 'object',
    label: '对象',
    description: '用于包含多个字段的结构化数据。',
    group: 'complex',
  },
  {
    value: 'array',
    label: '数组',
    description: '用于同类元素的列表集合。',
    group: 'complex',
  },
  {
    value: COMPONENT_TABLE_DATA_TYPE_VALUE,
    label: '表格数据',
    description: '表格组件常用数据，包含加载状态、数据列表、分页信息和选中键。',
    group: 'component',
  },
  {
    value: METADATA_OBJECT_TYPE_VALUE,
    label: '全局类型',
    description: '引用元数据表、Gateway 入参/返回等固定来源类型。',
    group: 'reference',
  },
];

export function getSchemaTypePickerValue(schema: ContextValueSchema): ContextSchemaTypeValue {
  if (schema.typeRef) {
    return METADATA_OBJECT_TYPE_VALUE;
  }
  if (schema.customType === COMPONENT_TABLE_DATA_TYPE_VALUE) {
    return COMPONENT_TABLE_DATA_TYPE_VALUE;
  }
  if (schema.kind === 'object' && schema.source?.type === 'metadata-table') {
    return METADATA_OBJECT_TYPE_VALUE;
  }
  return schema.kind;
}

function createComponentSchemaSource(id: string, label: string) {
  return { type: 'component' as const, id, label };
}

export function createComponentTableDataSchema(sourceId = 'tableData'): ContextValueSchema {
  return {
    kind: 'object',
    customType: COMPONENT_TABLE_DATA_TYPE_VALUE,
    source: createComponentSchemaSource(sourceId, '表格数据'),
    properties: {
      loading: {
        kind: 'boolean',
        source: createComponentSchemaSource(`${sourceId}.loading`, '加载状态'),
      },
      objList: {
        kind: 'array',
        source: createComponentSchemaSource(`${sourceId}.objList`, '对象列表'),
        items: {
          kind: 'object',
          allowUnknownChildren: true,
          source: createComponentSchemaSource(`${sourceId}.objList.item`, '行数据'),
          properties: {},
        },
      },
      pageDesc: {
        kind: 'object',
        source: createComponentSchemaSource(`${sourceId}.pageDesc`, '分页信息'),
        properties: {
          pageNo: {
            kind: 'number',
            source: createComponentSchemaSource(`${sourceId}.pageDesc.pageNo`, '当前页码'),
          },
          pageSize: {
            kind: 'number',
            source: createComponentSchemaSource(`${sourceId}.pageDesc.pageSize`, '每页条数'),
          },
          totalRows: {
            kind: 'number',
            source: createComponentSchemaSource(`${sourceId}.pageDesc.totalRows`, '总条数'),
          },
        },
      },
      selectedKeys: {
        kind: 'array',
        source: createComponentSchemaSource(`${sourceId}.selectedKeys`, '选中键'),
        items: {
          kind: 'string',
          source: createComponentSchemaSource(`${sourceId}.selectedKeys.item`, '选中键'),
        },
      },
    },
  };
}

export function createComponentTableDataDefaultValue(): {
  loading: boolean;
  objList: unknown[];
  pageDesc: {
    pageNo: number;
    pageSize: number;
    totalRows: number;
  };
  selectedKeys: string[];
} {
  return {
    loading: false,
    objList: [],
    pageDesc: {
      pageNo: 1,
      pageSize: 10,
      totalRows: 0,
    },
    selectedKeys: [],
  };
}

export function getSchemaTypeLabel(typeValue: ContextSchemaTypeValue): string {
  return CONTEXT_SCHEMA_TYPE_OPTIONS.find((option) => option.value === typeValue)?.label ?? '任意';
}

export function getSchemaTypeDescription(typeValue: ContextSchemaTypeValue): string {
  return (
    CONTEXT_SCHEMA_TYPE_OPTIONS.find((option) => option.value === typeValue)?.description ??
    '未定义类型说明'
  );
}

export function getSchemaTypeTriggerSummary(
  schema: ContextValueSchema | null | undefined,
  typeValue: ContextSchemaTypeValue,
): {
  title: string;
  subtitle: string;
  kindLabel: string;
} {
  if (schema?.typeRef) {
    return {
      title: getContextTypeRefDisplayLabel(schema),
      subtitle: `全局类型 · ${getContextTypeRefKindLabel(schema.typeRef)}`,
      kindLabel: '全局类型',
    };
  }
  return {
    title: getSchemaTypeLabel(typeValue),
    subtitle: getSchemaTypeDescription(typeValue),
    kindLabel: getSchemaTypeLabel(typeValue),
  };
}
